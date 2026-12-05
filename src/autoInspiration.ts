import { cuesFromMotion, hintsFrom, observedLines, pickBoard, type CaseAnalysis, type FoundCase, type InspirationBoard, type InspirationHints, type InspirationQuery, type MotionObserved, type StyleObserved } from "./inspiration";
import type { EvidenceType } from "./designSources";

// 生成前自動找參考 (2026-12-01): when the author has not built an inspiration board, generating a
// site first looks for real sites on the author's design platforms, takes screenshots and has
// them analysed, the same three steps as 上網找靈感 (WebInspiration.tsx). What they teach goes
// into brief.inspiration, so every direction can learn from, and cite, sites that really exist.
// Search and analysis are paid steps under the server's ledger; screenshots are free.

/** The owner's design platforms, searched first (designSources.ts ids). */
export const ownerSources = ["muuuuu", "awwwards", "godly", "siteinspire", "land-book", "locomotive"];

type Shot = { url: string; jpeg?: string; phone?: string; skipped?: string; evidence?: EvidenceType; capturedUrl?: string; motion?: MotionObserved; style?: StyleObserved };
export type InspirationSteps = {
  search(query: InspirationQuery): Promise<{ keywords: string[]; cases: FoundCase[] }>;
  capture(urls: string[]): Promise<{ shots: Shot[] }>;
  analyse(query: InspirationQuery, images: { n: number; view: "desktop" | "phone"; jpeg: string }[], observed: { n: number; cues: string[] }[]): Promise<{ cases: CaseAnalysis[] }>;
};
export type AutoInspiration = { hints: InspirationHints; board: InspirationBoard; studied: string[]; seen: boolean };

/** Runs search, capture and analysis; null when nothing usable was found. */
export async function gatherInspiration(query: InspirationQuery, steps: InspirationSteps, now = new Date().toISOString()): Promise<AutoInspiration | null> {
  const q: InspirationQuery = { ...query, sources: query.sources?.length ? query.sources : ownerSources };
  const found = await steps.search(q);
  const cases = found.cases.slice(0, 5);
  if (!cases.length) return null;
  const { shots } = await steps.capture(cases.map((c) => c.workUrl ?? c.url));
  const images = shots.flatMap((x, i) => (x.jpeg ? [{ n: i + 1, view: "desktop" as const, jpeg: x.jpeg }, ...(x.phone ? [{ n: i + 1, view: "phone" as const, jpeg: x.phone }] : [])] : [])).slice(0, 8);
  const boardOf = (analyses: CaseAnalysis[]): InspirationBoard => ({
    id: crypto.randomUUID(), keywords: found.keywords.slice(0, 10), cases: cases.slice(0, 8),
    shots: shots.slice(0, 8).map((x) => ({ url: x.url, ...(x.skipped ? { skipped: x.skipped as never } : {}), ...(x.evidence ? { evidence: x.evidence } : {}), ...(x.capturedUrl ? { capturedUrl: x.capturedUrl } : {}), ...(x.motion ? { motion: x.motion } : {}), ...(x.style ? { style: x.style } : {}) })),
    analyses: analyses.slice(0, 8), choices: {}, createdAt: now, updatedAt: now,
  });
  // No screenshot could be taken (the sites refuse or cannot be reached): the sites the search
  // found and what it says about them still go along, named as such, never as a visual analysis.
  if (!images.length) {
    const hosts = cases.map((c) => c.host).filter(Boolean).slice(0, 5);
    const patterns = cases.map((c) => c.why.slice(0, 60)).filter(Boolean).slice(0, 5);
    return hosts.length ? { hints: { sources: hosts, ...(patterns.length ? { patterns } : {}) }, board: boardOf([]), studied: hosts, seen: false } : null;
  }
  const observed = shots.flatMap((x, i) => { const cues = cuesFromMotion(x.motion); return x.jpeg && cues.length ? [{ n: i + 1, cues }] : []; });
  const { cases: analyses } = await steps.analyse(q, images, observed);
  const board = pickBoard(analyses, {});
  if (!board.length) return null;
  const hosts = Object.fromEntries(cases.map((c, i) => [i + 1, c.host]));
  const ai = hintsFrom(board, {}, hosts);
  // Motion actually seen while scrolling and hovering the captured sites.
  const seen = [...new Set(shots.flatMap((x) => cuesFromMotion(x.motion)))];
  const interaction = [...new Set([...(ai.interaction ?? []), ...seen])].slice(0, 3);
  // Colours and type read from the rendered pages of the sites that made the board.
  const kept = new Set(board.map((a) => a.n));
  const read = observedLines(shots, hosts, (n) => !kept.has(n));
  const hints: InspirationHints = { ...ai, ...(interaction.length ? { interaction: interaction as InspirationHints["interaction"] } : {}), ...(read.length ? { observed: read } : {}) };
  return { hints, board: boardOf(analyses), studied: board.map((a) => hosts[a.n]).filter(Boolean), seen: true };
}

/** True when two drafts differ only in what reference sites taught (brief.inspiration, the board). */
export function onlyInspirationChanged(a: { nodes: unknown; constraints?: unknown; metadata: Record<string, unknown> }, b: typeof a): boolean {
  if (a.nodes !== b.nodes || a.constraints !== b.constraints) return false;
  const keys = new Set([...Object.keys(a.metadata), ...Object.keys(b.metadata)]);
  for (const k of keys) {
    if (k === "inspirationBoard") continue;
    if (k === "brief") {
      const x = (a.metadata.brief ?? {}) as Record<string, unknown>, y = (b.metadata.brief ?? {}) as Record<string, unknown>;
      for (const j of new Set([...Object.keys(x), ...Object.keys(y)])) if (j !== "inspiration" && x[j] !== y[j]) return false;
      continue;
    }
    if (a.metadata[k] !== b.metadata[k]) return false;
  }
  return true;
}
