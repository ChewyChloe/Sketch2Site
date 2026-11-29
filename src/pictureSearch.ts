import { GenerationError, generationCodes } from "./generation";
import { importImage } from "./assets";
import { isBlank, type AssetBrief, type AssetCredit } from "./smartFill";
import type { CanvasSpec } from "./spec";
import type { PageNode, PageSpec } from "./pageSpec";

// Licensed pictures for 智慧補全: the server searches Openverse (free, no key) and downloads a
// chosen picture by id; the browser stores it like an uploaded photo (re-encoded, no metadata)
// and keeps its credit. Nothing is placed when nothing fits.

export type FoundPicture = { id: string; title: string; width: number; height: number; creator: string | null; creatorUrl: string | null; license: "cc0" | "pdm"; licenseVersion: string | null; licenseUrl: string | null; landingUrl: string; provider: string; score: number };

export async function token(signal?: AbortSignal) {
  let state: { csrfToken?: string; code?: string };
  try { state = await (await fetch("/api/generation/check", { credentials: "same-origin", cache: "no-store", signal })).json(); }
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
  const asset = await importImage(new File([bytes], "openverse." + (got.type === "image/png" ? "png" : "jpg"), { type: got.type }));
  const p = got.picture;
  return { ref: asset.ref, credit: { source: "openverse", id: p.id, title: p.title.slice(0, 120), creator: p.creator, creatorUrl: p.creatorUrl, license: p.license, licenseVersion: p.licenseVersion, licenseUrl: p.licenseUrl, landingUrl: p.landingUrl, provider: p.provider.slice(0, 30) } };
}

/**
 * 智慧補全, pictures: each empty frame whose brief allows a stand-in (not a real shop, product,
 * person or work) gets the best licensed picture, if one is good enough. One at a time, stopping
 * when Openverse asks to slow down. Returns the draft with pictures and credits, and what was done.
 */
export async function fillPictures(draft: CanvasSpec, signal?: AbortSignal, only?: Set<string>) {
  const ai = draft.metadata.aiContent ?? {};
  const frames = draft.nodes.filter((n) => n.type === "image" && (!only || only.has(n.id)) && isBlank(n, draft) && ai[n.id]?.brief && !ai[n.id]!.brief!.mustBeReal && pictureQuery(ai[n.id]!.brief!)).slice(0, 6);
  const placed = new Map<string, string>(), credits: Record<string, AssetCredit> = {};
  let none = 0, stopped: string | null = null;
  if (!frames.length) return { draft, placed, none, stopped };
  let csrf: string;
  try { csrf = await token(signal); } catch (e) { return { draft, placed, none, stopped: e instanceof GenerationError ? e.code : "UNAVAILABLE" }; }
  const used = new Set<string>();
  for (const n of frames) {
    try {
      const pick = (await searchPictures(ai[n.id]!.brief!, 0, signal, csrf)).find((p) => !used.has(p.id));
      if (!pick) { none++; continue; }
      used.add(pick.id);
      const got = await takePicture(pick.id, signal, csrf);
      placed.set(n.id, got.ref);
      credits[got.ref] = got.credit;
    } catch (e) {
      stopped = e instanceof GenerationError ? e.code : "UNAVAILABLE";
      if (stopped === "LIMIT" || signal?.aborted) break;
    }
  }
  if (!placed.size) return { draft, placed, none, stopped };
  return {
    draft: { ...draft, nodes: draft.nodes.map((n) => (placed.has(n.id) ? { ...n, assetId: placed.get(n.id)! } : n)), metadata: { ...draft.metadata, assetCredits: { ...(draft.metadata.assetCredits ?? {}), ...credits } } } as CanvasSpec,
    placed, none, stopped,
  };
}

/** The same pictures on the generated site (same element ids) with their credits. */
export function pageWithPictures(page: PageSpec, placed: Map<string, string>, credits: Record<string, AssetCredit>): PageSpec {
  const walk = (n: PageNode): PageNode => ({ ...n, ...(placed.has(n.id) ? { src: placed.get(n.id) } : {}), ...(n.children ? { children: n.children.map(walk) } : {}) });
  const used = Object.fromEntries(Object.entries(credits).filter(([ref]) => [...placed.values()].includes(ref)));
  return { ...page, sections: page.sections.map(walk), ...(page.subpages ? { subpages: page.subpages.map((p) => ({ ...p, sections: p.sections.map(walk) })) } : {}), ...(Object.keys(used).length ? { credits: { ...(page.credits ?? {}), ...used } } : {}) } as PageSpec;
}
