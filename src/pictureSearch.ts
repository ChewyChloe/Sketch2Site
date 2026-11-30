import { GenerationError, generationCodes } from "./generation";
import { importImage, isOwnUpload, listAssetRefs, readAsset } from "./assets";
import type { Taste } from "./taste";
import { isBlank, type AssetBrief, type AssetCredit } from "./smartFill";
import type { CanvasSpec } from "./spec";
import type { PageNode, PageSpec } from "./pageSpec";

// Licensed pictures for 智慧補全: the server searches Openverse (free, no key) and downloads a
// chosen picture by id; the browser stores it like an uploaded photo (re-encoded, no metadata)
// and keeps its credit. Nothing is placed when nothing fits.

export type FoundPicture = { id: string; title: string; width: number; height: number; creator: string | null; creatorUrl: string | null; license: "cc0" | "pdm"; licenseVersion: string | null; licenseUrl: string | null; landingUrl: string; provider: string; score: number };

// One check at a time: two at once can each start a new session, and a request then carries the
// other session's token and is refused (2026-12-01: the picker's sources came back 403).
let checking: Promise<{ csrfToken?: string; code?: string }> | null = null;
export async function token(signal?: AbortSignal) {
  let state: { csrfToken?: string; code?: string };
  try {
    checking ??= fetch("/api/generation/check", { credentials: "same-origin", cache: "no-store" }).then((r) => r.json()).finally(() => { checking = null; });
    state = await (signal ? Promise.race([checking, new Promise<never>((_, no) => signal.addEventListener("abort", () => no(signal.reason), { once: true }))]) : checking);
  }
  catch { throw new GenerationError("UNAVAILABLE"); }
  if (!/^[a-f0-9]{64}$/.test(state.csrfToken ?? "")) throw new GenerationError(generationCodes.includes(state.code as never) ? (state.code as (typeof generationCodes)[number]) : "NOT_CONFIGURED");
  return state.csrfToken!;
}
export async function post<T>(path: string, body: unknown, csrf: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try { res = await fetch(path, { method: "POST", credentials: "same-origin", signal, headers: { "Content-Type": "application/json", "X-Sketch-CSRF": csrf }, body: JSON.stringify(body) }); }
  catch { throw new GenerationError("UNAVAILABLE"); }
  let data: Record<string, unknown>;
  try { data = await res.json(); } catch { throw new GenerationError("INVALID_OUTPUT"); }
  if (!res.ok) throw new GenerationError(generationCodes.includes(data.code as never) ? (data.code as (typeof generationCodes)[number]) : "UNAVAILABLE");
  return data as T;
}

/**
 * How much detail a picture has: the mean strength of its edges on a small grey copy (0 to 255).
 * This is not a measure of quality: a soft, minimal or low-contrast photograph is often the point
 * (the starter's own leaf-shadow photo measures 5.9), while two blurred macro shots that should not
 * have been placed measured 9. So only a picture with almost no detail at all (a broken or blank
 * file) is refused; a low reading only asks the owner to look (lowDetail), and the fill is not
 * counted as done.
 */
export function detailScore(grey: ArrayLike<number>, width: number, height: number): number {
  let sum = 0, n = 0;
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const i = y * width + x;
    sum += Math.abs(grey[i - 1] + grey[i + 1] + grey[i - width] + grey[i + width] - 4 * grey[i]); n++;
  }
  return n ? sum / n : 0;
}
export const minDetail = 3;
export const lowDetail = 10;
/** The detail of a stored picture, or null where it cannot be measured (no canvas). */
async function storedDetail(ref: string): Promise<number | null> {
  try {
    const asset = await readAsset(ref);
    if (!asset?.blob || typeof createImageBitmap !== "function" || typeof document === "undefined") return null;
    const bitmap = await createImageBitmap(asset.blob);
    const w = 160, h = Math.max(8, Math.round(160 * bitmap.height / bitmap.width));
    const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d"); if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data, grey = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) grey[i] = (data[i * 4] * 299 + data[i * 4 + 1] * 587 + data[i * 4 + 2] * 114) / 1000;
    return detailScore(grey, w, h);
  } catch { return null; }
}

/** A photographer's series: the same creator and the same start of the title. */
export const series = (p: { creator?: string | null; title: string }) => (p.creator ?? "") + "|" + p.title.replace(/[^\p{L}\p{N} ]/gu, "").slice(0, 18).toLowerCase();
/** The first unused picture from a series not on the site yet; on the last try, any unused one. */
export function choosePicture<P extends { id: string; creator?: string | null; title: string }>(list: readonly P[], used: ReadonlySet<string>, seen: ReadonlySet<string>, last: boolean): P | undefined {
  const fresh = list.filter((p) => !used.has(p.id));
  return fresh.find((p) => !seen.has(series(p))) ?? (last ? fresh[0] : undefined);
}

/** The search for a brief: its English words; none when the brief has none (nothing is guessed). */
export function pictureQuery(brief: AssetBrief, skip = 0) {
  const words = (brief.query ?? "").toLowerCase().replace(/[^a-z0-9 ,'-]/g, " ").replace(/\s+/g, " ").trim();
  if (words.length < 2) return null;
  return { query: words.slice(0, 80), ratio: brief.ratio, style: brief.style, look: words.split(/[ ,]+/).filter((w) => w.length > 2).slice(1, 7), skip };
}

export async function searchPictures(brief: AssetBrief, skip = 0, signal?: AbortSignal, csrf?: string): Promise<FoundPicture[]> {
  const q = pictureQuery(brief, skip);
  if (!q) return [];
  const answer = await post<{ pictures?: FoundPicture[] }>("/api/generation/assets/search", q, csrf ?? await token(signal), signal);
  return Array.isArray(answer.pictures) ? answer.pictures.slice(0, 3) : [];
}

/** Downloads one picture by id and stores it as a local asset; returns its reference and credit. */
export async function takePicture(id: string, signal?: AbortSignal, csrf?: string): Promise<{ ref: string; credit: AssetCredit }> {
  const got = await post<{ picture: FoundPicture; type: string; data: string }>("/api/generation/assets/fetch", { id }, csrf ?? await token(signal), signal);
  if (!["image/jpeg", "image/png"].includes(got.type) || typeof got.data !== "string") throw new GenerationError("INVALID_OUTPUT");
  const bytes = Uint8Array.from(atob(got.data), (c) => c.charCodeAt(0));
  const asset = await importImage(new File([bytes], "openverse." + (got.type === "image/png" ? "png" : "jpg"), { type: got.type }), "other");
  const p = got.picture;
  return { ref: asset.ref, credit: { source: "openverse", id: p.id, title: p.title.slice(0, 120), creator: p.creator, creatorUrl: p.creatorUrl, license: p.license, licenseVersion: p.licenseVersion, licenseUrl: p.licenseUrl, landingUrl: p.landingUrl, provider: p.provider.slice(0, 30) } };
}

/** The look words a picture search adds from the owner's taste (reference pictures, inspiration board). */
export function lookWords(aesthetic?: Taste): string[] {
  const out: string[] = [];
  const st = aesthetic?.style, h = aesthetic?.inspiration;
  if (st?.temperature === "warm") out.push("warm");
  if (st?.temperature === "cool") out.push("cool");
  if ((st?.lightness ?? h?.lightness) === "dark") out.push("dark");
  if ((st?.lightness ?? h?.lightness) === "light") out.push("bright");
  if ((st?.space ?? h?.space) === "airy") out.push("minimal");
  if (st?.mood === "natural") out.push("natural");
  return [...new Set(out)].slice(0, 4);
}
const ratios = ["21:9", "16:9", "3:2", "4:3", "1:1", "4:5", "3:4", "9:16"] as const;
/** The listed ratio closest to a drawn frame. */
export function frameRatio(w: number, h: number): AssetBrief["ratio"] {
  return ratios.reduce((best, r) => { const [a, b] = r.split(":").map(Number), [x, y] = best.split(":").map(Number); return Math.abs(Math.log(a / b / (w / h))) < Math.abs(Math.log(x / y / (w / h))) ? r : best; }, "3:2" as (typeof ratios)[number]) as AssetBrief["ratio"];
}
export type Upload = { ref: string; width: number; height: number };

/**
 * 智慧補全 and 自由創作, pictures. For each empty frame (never a locked one, never one with the
 * author's picture; the starter's sample photos count as empty):
 * 1. A frame that must show the author's own shop, product, people or work gets one of the author's
 *    uploaded photos that no element uses yet, closest in shape; nothing else is put there.
 * 2. Other frames get the best licensed picture (Openverse, CC0 / public domain) for the brief, in
 *    the frame's drawn shape, with the owner's taste as look words; a picture is never used twice.
 * One request at a time; it stops at Openverse's limit (no repeats after a 429). Nothing paid runs
 * here. Returns the draft with pictures and credits, and what was done.
 */
export async function fillPictures(draft: CanvasSpec, signal?: AbortSignal, only?: Set<string>, opts: { uploads?: Upload[]; aesthetic?: Taste } = {}) {
  const ai = draft.metadata.aiContent ?? {};
  const empty = draft.nodes.filter((n) => n.type === "image" && (!only || only.has(n.id)) && isBlank(n, draft));
  const placed = new Map<string, string>(), credits: Record<string, AssetCredit> = {};
  let none = 0, own = 0, check = 0, stopped: string | null = null;
  // 1. The author's unused uploads, for frames that need the real thing.
  const inUse = new Set(draft.nodes.map((n) => n.assetId).filter(Boolean) as string[]);
  // Only the owner's own photos: nothing credited to a library or a generator.
  const credited = new Set(Object.keys(draft.metadata.assetCredits ?? {}));
  const free = (opts.uploads ?? []).filter((u) => !inUse.has(u.ref) && !credited.has(u.ref));
  for (const n of empty.filter((n) => ai[n.id]?.brief?.mustBeReal)) {
    if (!free.length) break;
    const want = n.width / Math.max(1, n.height);
    free.sort((a, b) => Math.abs(Math.log(a.width / a.height / want)) - Math.abs(Math.log(b.width / b.height / want)));
    const pick = free.shift()!;
    placed.set(n.id, pick.ref); own++;
  }
  // 2. Licensed pictures for the rest.
  const frames = empty.filter((n) => !placed.has(n.id) && ai[n.id]?.brief && !ai[n.id]!.brief!.mustBeReal && pictureQuery(ai[n.id]!.brief!)).slice(0, 6);
  const used = new Set<string>(Object.values(draft.metadata.assetCredits ?? {}).flatMap((c) => (c.source === "openverse" ? [c.id] : [])));
  // Variety: a site filled from one photographer's series looks like one shoot repeated
  // (2026-12-01: every frame came from the same 「Revolver, Gastown」 set). Another creator or series
  // is preferred; the same one only when nothing else fits.
  const seen = new Set<string>(Object.values(draft.metadata.assetCredits ?? {}).flatMap((c) => (c.source === "openverse" ? [series({ creator: c.creator, title: c.title })] : [])));
  if (frames.length) {
    let csrf: string | null = null;
    try { csrf = await token(signal); } catch (e) { stopped = e instanceof GenerationError ? e.code : "UNAVAILABLE"; }
    const look = lookWords(opts.aesthetic);
    for (const n of csrf ? frames : []) {
      const brief = { ...ai[n.id]!.brief!, ratio: frameRatio(n.width, n.height) };
      try {
        const q = pictureQuery(brief)!;
        // The brief's full words first; when nothing fits, its first three, then first two words
        // (Openverse matches long phrases poorly). Free requests, paced by the server; a limit stops it.
        const words = q.query.split(" ");
        const tries = [...new Set([q.query, words.slice(0, 3).join(" "), words.slice(0, 2).join(" ")])].filter((w) => w.length >= 2);
        // Up to two candidates per frame: one that cannot be downloaded or is a blur all over is
        // passed over for the next (never more, so a bad search does not become many requests).
        let done = false, tried = 0;
        for (const query of tries) {
          if (done || tried >= 2) break;
          const answer = await post<{ pictures?: FoundPicture[] }>("/api/generation/assets/search", { ...q, query, look: [...new Set([...q.look, ...look])].slice(0, 6) }, csrf!, signal);
          const last = query === tries[tries.length - 1];
          for (let pick = choosePicture(answer.pictures ?? [], used, seen, last); pick && tried < 2; pick = choosePicture(answer.pictures ?? [], used, seen, last)) {
            used.add(pick.id); tried++;
            let got: Awaited<ReturnType<typeof takePicture>>;
            try { got = await takePicture(pick.id, signal, csrf!); }
            catch (e) { if (e instanceof GenerationError && e.code === "LIMIT") throw e; continue; }
            const detail = await storedDetail(got.ref);
            if (detail !== null && detail < minDetail) continue;
            if (detail !== null && detail < lowDetail) check++;
            seen.add(series(pick));
            placed.set(n.id, got.ref);
            credits[got.ref] = got.credit;
            done = true;
            break;
          }
        }
        if (!done) none++;
      } catch (e) {
        stopped = e instanceof GenerationError ? e.code : "UNAVAILABLE";
        if (stopped === "LIMIT" || signal?.aborted) break;
      }
    }
  }
  // Frames that must show the author's own photo and got none (no unused upload): still to do.
  const needOwn = empty.filter((n) => ai[n.id]?.brief?.mustBeReal && !placed.has(n.id)).length;
  if (!placed.size) return { draft, placed, none, own, needOwn, check, stopped };
  return {
    draft: { ...draft, nodes: draft.nodes.map((n) => (placed.has(n.id) ? { ...n, assetId: placed.get(n.id)! } : n)), metadata: { ...draft.metadata, assetCredits: { ...(draft.metadata.assetCredits ?? {}), ...credits } } } as CanvasSpec,
    placed, none, own, needOwn, check, stopped,
  };
}

/** The author's uploaded photos with their sizes (for 智慧補全 to prefer them). */
/** The owner's own uploaded photos (assets.ts records which those are). */
export async function uploadsForFill(): Promise<Upload[]> {
  try {
    const refs = (await listAssetRefs()).filter((ref) => isOwnUpload(ref));
    const out: Upload[] = [];
    for (const ref of refs.slice(0, 20)) { const a = await readAsset(ref).catch(() => null); if (a) out.push({ ref, width: a.width, height: a.height }); }
    return out;
  } catch { return []; }
}

/** The same pictures on the generated site (same element ids) with their credits. */
export function pageWithPictures(page: PageSpec, placed: Map<string, string>, credits: Record<string, AssetCredit>): PageSpec {
  const walk = (n: PageNode): PageNode => ({ ...n, ...(placed.has(n.id) ? { src: placed.get(n.id) } : {}), ...(n.children ? { children: n.children.map(walk) } : {}) });
  const used = Object.fromEntries(Object.entries(credits).filter(([ref]) => [...placed.values()].includes(ref)));
  return { ...page, sections: page.sections.map(walk), ...(page.subpages ? { subpages: page.subpages.map((p) => ({ ...p, sections: p.sections.map(walk) })) } : {}), ...(Object.keys(used).length ? { credits: { ...(page.credits ?? {}), ...used } } : {}) } as PageSpec;
}
