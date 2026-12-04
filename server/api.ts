import { LUNA_GENERATION_TIMEOUT_MS, LUNA_MAX_OUTPUT_TOKENS } from "./lunaPolicy";
import { cleanDirections } from "../src/directions";
import {generationProtocol} from '../src/generationProtocol';
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { handleAuth, type AuthConfig } from "./auth";
import { z } from "zod";
import { RoomReviewRequestSchema, StageReviewRequestSchema, reviewedRoom, reviewedScreens } from "../src/stageReview";
import { CanvasSchema } from "../src/spec";
import { CopyRequestSchema, cleanOptions, type CopyRequest } from "../src/copySuggest.ts";
import { finishRewrite, prepareRewrite, type RewriteJob } from "./rewriteCore";
import { imageRoutePaths, imageSourceRoute, type ImageSourceConfig } from "./imageRoutes";
import type { Discovery, DiscoverySource } from "./caseDiscovery";
import { generateImage, imageCostUsd, imageReserveUsd, ImageRequestSchema } from "./imageProviders";
import { compactSite, fromCompact, normalizeRewriteAnswer, RewriteError, RewriteOutputSchema, RewriteRequestSchema, sectionOf, type RewriteRequest } from "../src/sectionRewrite";
import { PageSchema, type PageNode, type PageSpec } from "../src/pageSpec";
import { CriticAnswerSchema, CriticRequestSchema, criticResultFrom } from "../src/visualCriticAi";
import { DiscoverRequestSchema, InspirationAnalyseRequestSchema, InspirationCaptureRequestSchema, InspirationSearchRequestSchema, type InspirationQuery } from "../src/inspiration";
import { captureAll, type Capture } from "./inspirationCapture";
import { snapshotLimits, SnapshotSchemaPattern } from "../src/draftSnapshotRules";
import { ReferenceRequestSchema, styleFromAnswer, type ReferenceRequest } from "../src/referenceStyle";
import {
  prepareIntent,
  materialize,
  materializeWithFill,
  GenerationError,
  type GenerationCode,
} from "../src/generation";
import {
  inputTokenBound,
  buildRegionRequest,
  validUsage,
  ProviderFailure,
  type ProviderUsage,
  type LayoutProvider,
} from "./provider";
import { RegionAnswerSchema, RegionRequestSchema, regionInput } from "../src/regionPlan";
import { PictureError, PictureQuerySchema, type Picture, type PictureQuery } from "./openverse";
const requestSchema = z
  // snapshot: a small JPEG drawn from the author's own draft (src/draftSnapshot.ts), optional.
  .object({ requestId: z.string().uuid(), canvasSpec: CanvasSchema, snapshot: z.string().max(snapshotLimits.maxChars).regex(SnapshotSchemaPattern).optional() })
  .strict();
function isJpeg(dataUrl: string) {
  const bytes = Buffer.from(dataUrl.split(",")[1] ?? "", "base64");
  return bytes.length >= 100 && bytes[0] === 0xff && bytes[1] === 0xd8;
}
type Options = {
  provider?: LayoutProvider;
  inputRate?: number;
  outputRate?: number;
  cachedInputRate?: number;
  timeoutMs?: number;
  maxCalls?: number;
  maxPerMinute?: number;
  budgetUsd?: number;
  testMode?: boolean;
  auth?: AuthConfig | null;
  onUsage?: (usage: Record<string, number | string | null>) => void;
  /** Fee per web_search tool call in USD (OpenAI pricing page); added to the estimate. */
  searchCallUsd?: number;
  /** Screenshot of one public page for web inspiration (local: Playwright). */
  capture?: (url: string) => Promise<Capture>;
  /** Case discovery on design galleries (free, no AI); the test server passes a stand-in. */
  discover?: (words: string, sources: DiscoverySource[]) => Promise<Discovery>;
  /** Licensed pictures (Openverse, free, no key): search and download by id. */
  /** Logo.dev and OpenAI Images (imageRoutes.ts); keys stay here. */
  imageSources?: ImageSourceConfig;
  /** The OpenAI key for OpenAI Images (same server-side key as the AI). */
  imageKey?: string;
  imageFetch?: typeof fetch;
  pictures?: { search: (q: PictureQuery) => Promise<{ pictures: Picture[]; rejected: Record<string, number> }>; fetch: (id: string) => Promise<{ bytes: Uint8Array; type: string; picture: Picture }> };
};
export function createGenerationServer(options: Options = {}) {
  let pictureActive = 0;
  const sessions = new Map<string, { csrf: string; expires: number }>(),
    used = new Set<string>();
  let active = 0,
    calls = 0,
    reserved = 0;
  const arrivals: number[] = [];
  const allowedOrigins = ["http://127.0.0.1:5173", "http://localhost:5173"];
  const json = (res: ServerResponse, status: number, value: unknown) => {
    if (res.destroyed || res.writableEnded) return;
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    });
    res.end(JSON.stringify(value));
  };
  const failure = (res: ServerResponse, status: number, code: GenerationCode) =>
    json(res, status, { code });
  // The per-minute limit only: nothing was sent to the AI; the client may send it again after this wait.
  const tooSoon = (res: ServerResponse) => {
    const wait = Math.max(1, Math.ceil(((arrivals[0] ?? Date.now()) + 60000 - Date.now()) / 1000));
    res.setHeader("Retry-After", String(wait));
    return json(res, 429, { code: "RATE", retryAfterMs: wait * 1000 });
  };
  const server = createServer(async (req, res) => {
    const host = req.headers.host ?? "",
      origin = req.headers.origin,
      site = req.headers["sec-fetch-site"];
    if (
      !/^(127\.0\.0\.1|localhost):\d+$/.test(host) ||
      (origin && !allowedOrigins.includes(origin)) ||
      // GitHub's sign-in redirect is the one cross-site GET allowed in (its state is checked).
      (site === "cross-site" && !(req.method === "GET" && req.url?.startsWith("/api/auth/github/callback?")))
    )
      return failure(res, 403, "FORBIDDEN");
    const address = req.socket.remoteAddress;
    if (
      address !== "127.0.0.1" &&
      address !== "::1" &&
      address !== "::ffff:127.0.0.1"
    )
      return failure(res, 403, "FORBIDDEN");
    // Google sign-in (same rules as the rest: loopback host, allowed origin, same-site POSTs).
    if (req.url?.startsWith("/api/auth/")) {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) { size += (chunk as Buffer).length; if (size > 8192) return json(res, 413, { code: "BAD_REQUEST" }); chunks.push(chunk as Buffer); }
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
      const request = new Request(`http://${host}${req.url}`, { method: req.method, headers, body: req.method === "POST" ? Buffer.concat(chunks) : undefined });
      const answer = await handleAuth(request, options.auth ?? null, { sameOrigin: Boolean(origin && allowedOrigins.includes(origin)), clientKey: address ?? "anon" });
      if (!answer || res.destroyed) return;
      const out: Record<string, string | string[]> = {};
      answer.headers.forEach((v, k) => { if (k !== "set-cookie") out[k] = v; });
      const cookies = answer.headers.getSetCookie();
      if (cookies.length) out["set-cookie"] = cookies;
      res.writeHead(answer.status, out);
      return res.end(await answer.text());
    }
    // Read-only availability check for the editor (no session is created).
    if (req.method === "GET" && req.url === "/api/generation/ready")
      return json(res, 200, { configured: Boolean(options.provider) });
    if (req.method === "GET" && (req.url === "/api/generation/status" || req.url === "/api/generation/check")) {
      for (const [key, s] of sessions)
        if (s.expires < Date.now()) sessions.delete(key);
      const existing = req.headers.cookie?.match(
        /(?:^|; )sketch_generation_session=([a-f0-9]{64})(?:;|$)/,
      )?.[1];
      const id =
        existing && sessions.has(existing)
          ? existing
          : randomBytes(32).toString("hex");
      if (!sessions.has(id)) {
        if (sessions.size >= 32) return failure(res, 429, "LIMIT");
        sessions.set(id, {
          csrf: randomBytes(32).toString("hex"),
          expires: Date.now() + 30 * 60000,
        });
      }
      res.setHeader(
        "Set-Cookie",
        `sketch_generation_session=${id}; HttpOnly; SameSite=Strict; Path=/api/generation`,
      );
      return json(res, 200, {
        protocol:generationProtocol,
        configured: Boolean(options.provider),
        csrfToken: sessions.get(id)!.csrf,
        // This server can look at a draft snapshot; other back ends leave it out.
        snapshot: true,
      });
    }
    const extra = [...imageRoutePaths, "/api/generation/assets/image", "/api/generation/inspiration/discover", "/api/generation/critic", "/api/generation/restage", "/api/generation/reroom", "/api/generation/inspiration/search", "/api/generation/inspiration/capture", "/api/generation/inspiration/analyse", "/api/generation/assets/search", "/api/generation/assets/fetch", "/api/generation/region"];
    if ((req.url !== "/api/generation" && req.url !== "/api/generation/check" && req.url !== "/api/generation/copy" && req.url !== "/api/generation/rewrite" && req.url !== "/api/generation/reference" && !extra.includes(req.url ?? "")) || req.method !== "POST")
      return json(res, 404, { code: "UNAVAILABLE" });
    const id = req.headers.cookie?.match(
      /(?:^|; )sketch_generation_session=([a-f0-9]{64})(?:;|$)/,
    )?.[1];
    const session = id ? sessions.get(id) : undefined,
      csrf = req.headers["x-sketch-csrf"];
    if (
      !origin ||
      !session ||
      session.expires < Date.now() ||
      typeof csrf !== "string" ||
      !/^[a-f0-9]{64}$/.test(csrf) ||
      !timingSafeEqual(Buffer.from(csrf), Buffer.from(session.csrf))
    )
      return failure(res, 403, "FORBIDDEN");
    // A reference picture is a small JPEG; every other request is short text.
    const maxBody = req.url === "/api/generation/reference" ? 1250000 : req.url === "/api/generation/inspiration/analyse" || req.url === "/api/generation/critic" ? 2500000 : req.url === "/api/generation/rewrite" || req.url === "/api/generation/region" ? 300000 : req.url === "/api/generation" ? 32768 + snapshotLimits.maxChars + 1024 : 32768;
    if (
      req.headers["content-type"] !== "application/json" ||
      Number(req.headers["content-length"] ?? 0) > maxBody
    )
      return failure(res, 413, "INVALID_INPUT");
    let body = "";
    try {
      const chunks: Buffer[] = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        chunks.push(chunk);
        if (bytes > maxBody) {
          failure(res, 413, "INVALID_INPUT");
          req.resume();
          return;
        }
      }
      body = Buffer.concat(chunks).toString("utf8");
    } catch {
      return failure(res, 400, "INVALID_INPUT");
    }
    // One paid call under the shared limits (calls, per minute, budget, one at a time); never retried.
    const paid = async (kind: string, requestId: string, reserve: number, run: (signal: AbortSignal) => Promise<ProviderUsage & Record<string, unknown>>, answer: (r: ProviderUsage & Record<string, unknown>) => unknown, opts: { maxOutput?: number; cost?: (r: ProviderUsage) => number } = {}) => {
      if (used.has(requestId)) return failure(res, 409, "DUPLICATE");
      if (active >= 1) return failure(res, 429, "BUSY");
      const now = Date.now();
      while (arrivals[0] && arrivals[0] < now - 60000) arrivals.shift();
      if (arrivals.length >= (options.maxPerMinute ?? 3)) return tooSoon(res);
      if (calls >= (options.maxCalls ?? 5) || reserved + reserve > (options.budgetUsd ?? 0.25)) return failure(res, 429, "LIMIT");
      arrivals.push(now); calls++; reserved += reserve; used.add(requestId); active++;
      const started = Date.now(), controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const result = await Promise.race([
          run(controller.signal),
          new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new GenerationError("TIMEOUT")); }, options.timeoutMs ?? 60000); }),
        ]);
        if (!validUsage(result) || result.outputTokens > (opts.maxOutput ?? 2000)) throw new GenerationError("INVALID_OUTPUT");
        const body = answer(result);
        if (!body) throw new GenerationError("INVALID_OUTPUT");
        const cached = result.cachedInputTokens ?? 0;
        // web_search tool calls are billed per call on top of tokens (rate in options.searchCallUsd).
        const searchFee = typeof result.searchCalls === "number" ? result.searchCalls * (options.searchCallUsd ?? 0.01) : 0;
        const usage = {
          inputTokens: result.inputTokens, outputTokens: result.outputTokens,
          cachedInputTokens: result.cachedInputTokens ?? null, reasoningTokens: result.reasoningTokens ?? null,
          estimatedCostUsd: opts.cost ? opts.cost(result) : ((result.inputTokens - cached) * (options.inputRate ?? 2) + cached * (options.cachedInputRate ?? options.inputRate ?? 2) + result.outputTokens * (options.outputRate ?? 8)) / 1e6 + searchFee,
          latencyMs: Date.now() - started,
        };
        options.onUsage?.({ requestId, kind, outcome: "PASS", ...usage });
        json(res, 200, { requestId, ...(body as object), usage });
      } catch (error) {
        const code = error instanceof GenerationError ? error.code : error instanceof ProviderFailure ? error.code : "UNAVAILABLE";
        // Why a provider call failed (type, HTTP status, start of the message; never keys or bodies).
        if (code === "UNAVAILABLE") console.warn(JSON.stringify({ event: "provider_error", kind, name: (error as Error)?.name, status: (error as { status?: number })?.status, message: String((error as Error)?.message ?? "").slice(0, 160) }));
        options.onUsage?.({ requestId, kind, outcome: code, reservedUsd: reserve, latencyMs: Date.now() - started });
        failure(res, code === "TIMEOUT" ? 504 : 502, code);
      } finally {
        active--;
        if (timer) clearTimeout(timer);
      }
    };
    const rate = (inTok: number, outTok: number) => (inTok * (options.inputRate ?? 2)) / 1e6 + (outTok * (options.outputRate ?? 8)) / 1e6;
    // Visual Critic, AI pass: a picture of the page as drawn; fixed choices become set-style patches.
    if (req.url === "/api/generation/critic") {
      let input: z.infer<typeof CriticRequestSchema>, page: PageSpec;
      try {
        input = CriticRequestSchema.parse(JSON.parse(body));
        page = PageSchema.parse(input.page);
        if (!isJpeg(input.image) || (input.mobile && !isJpeg(input.mobile))) throw new Error("not a jpeg");
      } catch { return failure(res, 400, "INVALID_INPUT"); }
      const provider = options.provider;
      if (!provider?.critique) return failure(res, 503, "NOT_CONFIGURED");
      return paid("critic", input.requestId, rate(9000, 2000), (signal) => provider.critique!({ image: input.image, mobile: input.mobile, references: input.references, aesthetic: input.aesthetic }, page, signal), (r) => {
        const answer = CriticAnswerSchema.safeParse(r.answer);
        return answer.success ? { overall: answer.data.overall, critic: criticResultFrom(page, answer.data) } : null;
      });
    }
    // The direction looks at its own screens and revises their numbers (two looks per generation).
    if (req.url === "/api/generation/restage") {
      let input: z.infer<typeof StageReviewRequestSchema>;
      try { input = StageReviewRequestSchema.parse(JSON.parse(body)); if (!isJpeg(input.image) || input.has.length !== input.screens.length) throw new Error("bad input"); } catch { return failure(res, 400, "INVALID_INPUT"); }
      const provider = options.provider;
      if (!provider?.reviewStage) return failure(res, 503, "NOT_CONFIGURED");
      const { requestId, ...ask } = input;
      return paid("restage", requestId, rate(12000, 6000), (signal) => provider.reviewStage!(ask, signal), (r) => reviewedScreens(input, r.answer));
    }
    // The 3D direction looks at pictures of its own room and revises its solids.
    if (req.url === "/api/generation/reroom") {
      let input: z.infer<typeof RoomReviewRequestSchema>;
      try { input = RoomReviewRequestSchema.parse(JSON.parse(body)); if (!isJpeg(input.image)) throw new Error("bad input"); } catch { return failure(res, 400, "INVALID_INPUT"); }
      const provider = options.provider;
      if (!provider?.reviewRoom) return failure(res, 503, "NOT_CONFIGURED");
      const { requestId, ...ask } = input;
      return paid("reroom", requestId, rate(12000, 6000), (signal) => provider.reviewRoom!(ask, signal), (r) => reviewedRoom(input, r.answer));
    }
    // 圈選生成: plans for circled areas (one paid call for one area or several saved ones).
    if (req.url === "/api/generation/region") {
      let input: z.infer<typeof RegionRequestSchema>;
      try { input = RegionRequestSchema.parse(JSON.parse(body)); } catch { return failure(res, 400, "INVALID_INPUT"); }
      const provider = options.provider;
      if (!provider?.planRegions) return failure(res, 503, "NOT_CONFIGURED");
      let prompt: ReturnType<typeof regionInput>;
      try { prompt = regionInput(input.canvasSpec, input.regions); buildRegionRequest(prompt); } catch { return failure(res, 413, "LIMIT"); }
      return paid("region", input.requestId, rate(6000, 2000), (signal) => provider.planRegions!(prompt, signal), (r) => {
        const answer = RegionAnswerSchema.safeParse(r.answer);
        return answer.success ? { plans: answer.data.regions } : null;
      });
    }
    // Web inspiration, step 1: real web search; only addresses the search tool cited are kept.
    if (req.url === "/api/generation/inspiration/search") {
      let input: { requestId: string; query: InspirationQuery; seen: string[] };
      try { input = InspirationSearchRequestSchema.parse(JSON.parse(body)); } catch { return failure(res, 400, "INVALID_INPUT"); }
      const provider = options.provider;
      if (!provider?.searchInspiration) return failure(res, 503, "NOT_CONFIGURED");
      return paid("inspiration-search", input.requestId, rate(30000, 2000) + 0.03, (signal) => provider.searchInspiration!(input.query, input.seen, signal), (r) => ({ keywords: r.keywords, cases: r.cases, searchCalls: r.searchCalls }));
    }
    // Logo.dev (free; keys stay here) and what is set up.
    if ((imageRoutePaths as readonly string[]).includes(req.url ?? "")) {
      let parsed: unknown = {};
      try { parsed = body ? JSON.parse(body) : {}; } catch { return failure(res, 400, "INVALID_INPUT"); }
      if (pictureActive >= 2) return failure(res, 429, "BUSY");
      pictureActive++;
      try { const out = await imageSourceRoute(req.url!, parsed, options.imageSources ?? {}, options.imageFetch); return json(res, out.status, out.body); }
      finally { pictureActive--; }
    }
    // OpenAI Images: a paid step under the same limits; the owner confirmed the estimate shown.
    if (req.url === "/api/generation/assets/image") {
      const parsed = ImageRequestSchema.safeParse((() => { try { return JSON.parse(body); } catch { return null; } })());
      if (!parsed.success) return failure(res, 400, "INVALID_INPUT");
      const cfg = options.imageSources?.images;
      if (!cfg || !options.imageKey) return failure(res, 503, "NOT_CONFIGURED");
      const reserve = imageReserveUsd(parsed.data);
      if (parsed.data.confirmedUsd + 1e-9 < reserve) return failure(res, 400, "INVALID_INPUT");
      return paid("image", parsed.data.requestId, reserve, async (signal) => {
        const got = await generateImage(parsed.data, options.imageKey!, cfg.model, options.imageFetch, signal);
        return { inputTokens: got.inputTokens, outputTokens: got.outputTokens, cachedInputTokens: 0, reasoningTokens: 0, image: got.b64, type: got.type };
      }, (r) => ({ image: r.image, type: r.type, model: cfg.model }), { maxOutput: 20000, cost: imageCostUsd });
    }
    // Licensed pictures (free, no AI): same session and CSRF; one request at a time per server.
    if (req.url === "/api/generation/assets/search" || req.url === "/api/generation/assets/fetch") {
      if (!options.pictures) return failure(res, 503, "NOT_CONFIGURED");
      let parsed: unknown;
      try { parsed = JSON.parse(body); } catch { return failure(res, 400, "INVALID_INPUT"); }
      if (pictureActive >= 2) return failure(res, 429, "BUSY");
      pictureActive++;
      try {
        if (req.url === "/api/generation/assets/search") {
          const q = PictureQuerySchema.safeParse(parsed);
          if (!q.success) return failure(res, 400, "INVALID_INPUT");
          return json(res, 200, await options.pictures.search(q.data));
        }
        const id = z.object({ id: z.string().uuid() }).strict().safeParse(parsed);
        if (!id.success) return failure(res, 400, "INVALID_INPUT");
        const got = await options.pictures.fetch(id.data.id);
        return json(res, 200, { picture: got.picture, type: got.type, data: Buffer.from(got.bytes).toString("base64") });
      } catch (e) {
        const code = e instanceof PictureError ? e.code : "UNAVAILABLE";
        return failure(res, code === "THROTTLED" ? 429 : code === "INVALID" ? 400 : 502, code === "THROTTLED" ? "LIMIT" : code === "INVALID" ? "INVALID_INPUT" : "UNAVAILABLE");
      } finally { pictureActive--; }
    }
    // Step 1 without AI: cases from design galleries (robots.txt respected, cached, paced).
    if (req.url === "/api/generation/inspiration/discover") {
      const parsed = DiscoverRequestSchema.safeParse((() => { try { return JSON.parse(body); } catch { return null; } })());
      if (!parsed.success) return failure(res, 400, "INVALID_INPUT");
      if (!options.discover) return failure(res, 503, "NOT_CONFIGURED");
      try { return json(res, 200, await options.discover(parsed.data.words, parsed.data.sources)); }
      catch { return failure(res, 502, "UNAVAILABLE"); }
    }
    // Step 2 (free): screenshots of the found pages, robots.txt respected, nothing stored.
    if (req.url === "/api/generation/inspiration/capture") {
      let urls: string[];
      try { urls = InspirationCaptureRequestSchema.parse(JSON.parse(body)).urls; } catch { return failure(res, 400, "INVALID_INPUT"); }
      if (!options.capture) return failure(res, 503, "NOT_CONFIGURED");
      if (active >= 1) return failure(res, 429, "BUSY");
      active++;
      try {
        const shots = await captureAll(urls, options.capture);
        return json(res, 200, { shots });
      } finally { active--; }
    }
    // Step 3: the model looks at the screenshots and answers fixed choices per case.
    if (req.url === "/api/generation/inspiration/analyse") {
      let input: z.infer<typeof InspirationAnalyseRequestSchema>;
      try {
        input = InspirationAnalyseRequestSchema.parse(JSON.parse(body));
        if (!input.images.every((i) => isJpeg(i.jpeg))) throw new Error("not a jpeg");
      } catch { return failure(res, 400, "INVALID_INPUT"); }
      const provider = options.provider;
      if (!provider?.analyseInspiration) return failure(res, 503, "NOT_CONFIGURED");
      return paid("inspiration-analyse", input.requestId, rate(3000 + 1600 * input.images.length, 4000), (signal) => provider.analyseInspiration!(input.images, input.owner, signal, input.observed), (r) => ({ cases: r.cases }), { maxOutput: 4000 });
    }
    // Reference picture: the AI answers only fixed style choices; the picture is not stored or logged.
    if (req.url === "/api/generation/reference") {
      let input: ReferenceRequest;
      try {
        input = ReferenceRequestSchema.parse(JSON.parse(body));
        for (const image of input.images) {
          const bytes = Buffer.from(image.slice(image.indexOf(",") + 1), "base64");
          if (bytes.length < 100 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error("not a jpeg");
        }
      } catch {
        return failure(res, 400, "INVALID_INPUT");
      }
      const provider = options.provider;
      if (!provider?.describeReference) return failure(res, 503, "NOT_CONFIGURED");
      if (used.has(input.requestId)) return failure(res, 409, "DUPLICATE");
      if (active >= 1) return failure(res, 429, "BUSY");
      const now = Date.now();
      while (arrivals[0] && arrivals[0] < now - 60000) arrivals.shift();
      // Low-detail pictures (up to five) plus the rules: reserve generously.
      const reserve = ((3000 + 1000 * input.images.length) * (options.inputRate ?? 2)) / 1e6 + (1024 * (options.outputRate ?? 8)) / 1e6;
      if (arrivals.length >= (options.maxPerMinute ?? 3)) return tooSoon(res);
      if (calls >= (options.maxCalls ?? 5) || reserved + reserve > (options.budgetUsd ?? 0.25))
        return failure(res, 429, "LIMIT");
      arrivals.push(now);
      calls++;
      reserved += reserve;
      used.add(input.requestId);
      active++;
      const started = Date.now(), controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const result = await Promise.race([
          provider.describeReference(input, controller.signal),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
              controller.abort();
              reject(new GenerationError("TIMEOUT"));
            }, options.timeoutMs ?? 30000);
          }),
        ]);
        if (!validUsage(result) || result.outputTokens > 1024) throw new GenerationError("INVALID_OUTPUT");
        const style = styleFromAnswer(result.answer);
        if (!style) throw new GenerationError("INVALID_OUTPUT");
        const cached = result.cachedInputTokens ?? 0;
        const usage = {
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          cachedInputTokens: result.cachedInputTokens ?? null,
          reasoningTokens: result.reasoningTokens ?? null,
          estimatedCostUsd: ((result.inputTokens - cached) * (options.inputRate ?? 2) + cached * (options.cachedInputRate ?? options.inputRate ?? 2) + result.outputTokens * (options.outputRate ?? 8)) / 1e6,
          latencyMs: Date.now() - started,
        };
        options.onUsage?.({ requestId: input.requestId, kind: "reference", outcome: "PASS", ...usage });
        json(res, 200, { requestId: input.requestId, style, usage });
      } catch (error) {
        const code = error instanceof GenerationError ? error.code : "UNAVAILABLE";
        options.onUsage?.({ requestId: input.requestId, kind: "reference", outcome: code, reservedUsd: reserve, latencyMs: Date.now() - started });
        failure(res, code === "TIMEOUT" ? 504 : 502, code);
      } finally {
        active--;
        if (timer) clearTimeout(timer);
      }
      return;
    }
    // AI notes: the model reads the whole site and returns new versions of the sections with notes.
    // Its answer is converted back and checked here (and again when the patch is applied).
    if (req.url === "/api/generation/rewrite") {
      let job: RewriteJob;
      try { job = prepareRewrite(JSON.parse(body)); } catch { return failure(res, 400, "INVALID_INPUT"); }
      const { input, ask } = job;
      const provider = options.provider;
      if (!provider?.rewriteSections) return failure(res, 503, "NOT_CONFIGURED");
      if (used.has(input.requestId)) return failure(res, 409, "DUPLICATE");
      if (active >= 1) return failure(res, 429, "BUSY");
      const now = Date.now();
      while (arrivals[0] && arrivals[0] < now - 60000) arrivals.shift();
      const reserve = ((Buffer.byteLength(JSON.stringify(ask)) + 3000) * (options.inputRate ?? 2)) / 1e6 + (8000 * (options.outputRate ?? 8)) / 1e6;
      if (arrivals.length >= (options.maxPerMinute ?? 3)) return tooSoon(res);
      if (calls >= (options.maxCalls ?? 5) || reserved + reserve > (options.budgetUsd ?? 0.25))
        return failure(res, 429, "LIMIT");
      arrivals.push(now);
      calls++;
      reserved += reserve;
      used.add(input.requestId);
      active++;
      const started = Date.now(), controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      let why = "provider";
      try {
        const result = await Promise.race([
          provider.rewriteSections(ask, controller.signal),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
              controller.abort();
              reject(new GenerationError("TIMEOUT"));
            }, (options.timeoutMs ?? 30000) * 3); // a whole section takes longer to write
          }),
        ]);
        why = "usage";
        if (!validUsage(result) || result.outputTokens > 8000) throw new GenerationError("INVALID_OUTPUT");
        const { sections, notes, requirements, refused, dropped } = finishRewrite(job, result.answer, (w) => { why = w; });
        why = "";
        const cached = result.cachedInputTokens ?? 0;
        const usage = {
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          cachedInputTokens: result.cachedInputTokens ?? null,
          reasoningTokens: result.reasoningTokens ?? null,
          estimatedCostUsd: ((result.inputTokens - cached) * (options.inputRate ?? 2) + cached * (options.cachedInputRate ?? options.inputRate ?? 2) + result.outputTokens * (options.outputRate ?? 8)) / 1e6,
          latencyMs: Date.now() - started,
        };
        options.onUsage?.({ requestId: input.requestId, kind: "rewrite", outcome: "PASS", ...usage, ...(dropped.length ? { dropped: dropped.slice(0, 3).join(" | ") } : {}) });
        json(res, 200, { requestId: input.requestId, sections, notes, requirements, refused, usage });
      } catch (error) {
        const code = error instanceof GenerationError ? error.code : "UNAVAILABLE";
        options.onUsage?.({ requestId: input.requestId, kind: "rewrite", outcome: code, reservedUsd: reserve, latencyMs: Date.now() - started, why: why + (why === "provider" && error instanceof Error ? ":" + error.constructor.name + ":" + error.message.slice(0, 80) : "") });
        failure(res, code === "TIMEOUT" ? 504 : 502, code);
      } finally {
        active--;
        if (timer) clearTimeout(timer);
      }
      return;
    }
    // Copy suggestions share the session, CSRF, size, rate, call-count and budget guards.
    if (req.url === "/api/generation/copy") {
      let copy: CopyRequest;
      try {
        copy = CopyRequestSchema.parse(JSON.parse(body));
      } catch {
        return failure(res, 400, "INVALID_INPUT");
      }
      const provider = options.provider;
      if (!provider?.suggestCopy) return failure(res, 503, "NOT_CONFIGURED");
      if (used.has(copy.requestId)) return failure(res, 409, "DUPLICATE");
      if (active >= 1) return failure(res, 429, "BUSY");
      const now = Date.now();
      while (arrivals[0] && arrivals[0] < now - 60000) arrivals.shift();
      const reserve = ((Buffer.byteLength(JSON.stringify(copy)) + 2000) * (options.inputRate ?? 2)) / 1e6 + (1024 * (options.outputRate ?? 8)) / 1e6;
      if (arrivals.length >= (options.maxPerMinute ?? 3)) return tooSoon(res);
      if (calls >= (options.maxCalls ?? 5) || reserved + reserve > (options.budgetUsd ?? 0.25))
        return failure(res, 429, "LIMIT");
      arrivals.push(now);
      calls++;
      reserved += reserve;
      used.add(copy.requestId);
      active++;
      const started = Date.now(), controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const result = await Promise.race([
          provider.suggestCopy(copy, controller.signal),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
              controller.abort();
              reject(new GenerationError("TIMEOUT"));
            }, options.timeoutMs ?? 30000);
          }),
        ]);
        if (!validUsage(result) || result.outputTokens > 1024) throw new GenerationError("INVALID_OUTPUT");
        const cleaned = cleanOptions(copy.kind, copy.text, result.options);
        if (!cleaned.length) throw new GenerationError("INVALID_OUTPUT");
        const cached = result.cachedInputTokens ?? 0;
        const usage = {
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          cachedInputTokens: result.cachedInputTokens ?? null,
          reasoningTokens: result.reasoningTokens ?? null,
          estimatedCostUsd: ((result.inputTokens - cached) * (options.inputRate ?? 2) + cached * (options.cachedInputRate ?? options.inputRate ?? 2) + result.outputTokens * (options.outputRate ?? 8)) / 1e6,
          latencyMs: Date.now() - started,
        };
        options.onUsage?.({ requestId: copy.requestId, kind: "copy", outcome: "PASS", ...usage });
        json(res, 200, { requestId: copy.requestId, options: cleaned, usage });
      } catch (error) {
        const code = error instanceof GenerationError ? error.code : "UNAVAILABLE";
        options.onUsage?.({ requestId: copy.requestId, kind: "copy", outcome: code, reservedUsd: reserve, latencyMs: Date.now() - started });
        failure(res, code === "TIMEOUT" ? 504 : 502, code);
      } finally {
        active--;
        if (timer) clearTimeout(timer);
      }
      return;
    }
    let request: z.infer<typeof requestSchema>;
    try {
      request = requestSchema.parse(JSON.parse(body));
      prepareIntent(request.canvasSpec);
      if (request.snapshot && !isJpeg(request.snapshot)) throw new Error("not a jpeg");
    } catch {
      return failure(res, 400, "INVALID_INPUT");
    }
    if (req.url === "/api/generation/check") return json(res,200,{code:"DRAFT_APPROVED",schemaVersion:1}); // Local dev only; no provider or quota.
    if (!options.provider) return failure(res, 503, "NOT_CONFIGURED");
    if (used.has(request.requestId)) return failure(res, 409, "DUPLICATE");
    if (active >= 1) return failure(res, 429, "BUSY");
    const now = Date.now();
    while (arrivals[0] && arrivals[0] < now - 60000) arrivals.shift();
    // Reserve a conservative byte-based token bound plus schema/protocol overhead; failures consume reservations.
    const intent = prepareIntent(request.canvasSpec);
    const inputBound = inputTokenBound(intent, Boolean(request.snapshot));
    const reserve =
      (inputBound * (options.inputRate ?? 2)) / 1e6 +
      (LUNA_MAX_OUTPUT_TOKENS * (options.outputRate ?? 8)) / 1e6;
    if (arrivals.length >= (options.maxPerMinute ?? 3)) return tooSoon(res);
    if (
      calls >= (options.maxCalls ?? 5) ||
      reserved + reserve > (options.budgetUsd ?? 0.25) ||
      // One call's worst case; scaled with the output cap (4,096 → 8,192 tokens) and the request
      // limit (24 → 40 KB), both 2026-12-01. A real call costs about US$0.04 to 0.08.
      reserve > 0.2
    )
      return failure(res, 429, "LIMIT");
    arrivals.push(now);
    calls++;
    reserved += reserve;
    used.add(request.requestId);
    active++;
    const started = Date.now(),
      controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let observedUsage: ProviderUsage | undefined;
    const account = (usage: ProviderUsage) => {
      const cached = usage.cachedInputTokens ?? 0;
      return {
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        cachedInputTokens: usage.cachedInputTokens ?? null,
        reasoningTokens: usage.reasoningTokens ?? null,
        estimatedCostUsd:
          ((usage.inputTokens - cached) * (options.inputRate ?? 2) +
            cached * (options.cachedInputRate ?? options.inputRate ?? 2) +
            usage.outputTokens * (options.outputRate ?? 8)) / 1e6,
      };
    };
    try {
      const task = Promise.resolve().then(() =>
        options.provider!.generate(intent, controller.signal, request.snapshot),
      );
      void task.then(
        () => active--,
        () => active--,
      );
      const result = await Promise.race([
        task,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(new GenerationError("TIMEOUT"));
          }, options.timeoutMs ?? LUNA_GENERATION_TIMEOUT_MS);
        }),
      ]);
      if (validUsage(result)) observedUsage = result;
      if (
        result.outputTokens > LUNA_MAX_OUTPUT_TOKENS ||
        result.inputTokens > inputBound ||
        !validUsage(result)
      )
        throw new GenerationError("INVALID_OUTPUT");
      let built: ReturnType<typeof materializeWithFill>;
      try { built = materializeWithFill(request.canvasSpec, result.layout, result.fill); }
      catch (e) { console.warn(JSON.stringify({ event: "materialize_invalid", message: e instanceof Error ? e.message.slice(0, 120) : "?" })); throw e; }
      const { page, fill } = built;
      const usage = {
        ...account(result),
        latencyMs: Date.now() - started,
      };
      options.onUsage?.({ requestId: request.requestId, outcome: "PASS", ...usage });
      const directions = cleanDirections((result.layout as { directions?: unknown }).directions);
      json(res, 200, {
        requestId: request.requestId,
        page,
        ...(directions ? { directions } : {}),
        ...(fill ? { fill } : {}),
        usage,
        mode: options.testMode ? "mock" : "live",
      });
    } catch (error) {
      const code =
        error instanceof GenerationError ? error.code : "UNAVAILABLE";
      if (
        error instanceof ProviderFailure &&
        error.usage &&
        validUsage(error.usage)
      )
        observedUsage = error.usage;
      options.onUsage?.({
        requestId: request.requestId,
        latencyMs: Date.now() - started,
        outcome: code,
        reservedUsd: reserve,
        ...(observedUsage
          ? account(observedUsage)
          : {
              inputTokens: null,
              outputTokens: null,
              cachedInputTokens: null,
              reasoningTokens: null,
              estimatedCostUsd: null,
            }),
      });
      failure(res, code === "TIMEOUT" ? 504 : 502, code);
    } finally {
      if (timer) clearTimeout(timer);
    }
  });
  server.requestTimeout = 35000;
  server.headersTimeout = 5000;
  server.maxHeadersCount = 30;
  return server;
}
