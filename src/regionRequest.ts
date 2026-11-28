import { aiPost } from "./aiRequest";
import { GenerationError } from "./generation";
import { applyRegionPlan, onlyInside, RegionAnswerSchema, type Region, type RegionResult } from "./regionPlan";
import { fillPictures } from "./pictureSearch";
import { CanvasSchema, type CanvasSpec } from "./spec";

export type RegionPreview = { before: CanvasSpec; spec: CanvasSpec; regions: Region[]; results: (RegionResult | null)[]; added: string[]; changed: string[]; pictures: number };

/**
 * 圈選生成 in the browser: one request for one or several areas, then the same trusted checks as
 * on the server, applied area by area to a copy of the draft. Nothing reaches the draft until the
 * author accepts the preview. New picture frames get licensed pictures when that is allowed.
 */
export async function previewRegions(draft: CanvasSpec, regions: Region[], signal?: AbortSignal): Promise<RegionPreview> {
  const before = CanvasSchema.parse(structuredClone(draft));
  const answer = await aiPost<{ plans?: unknown }>("/api/generation/region", { requestId: crypto.randomUUID(), canvasSpec: before, regions }, signal);
  const plans = RegionAnswerSchema.safeParse({ regions: answer.plans });
  if (!plans.success) throw new GenerationError("INVALID_OUTPUT");
  let spec = before;
  const results = regions.map((r, i) => {
    const plan = plans.data.regions.find((p) => p.n === i + 1);
    if (!plan) return null;
    const res = applyRegionPlan(spec, r, plan);
    spec = res.spec;
    return res;
  });
  if (!onlyInside(before, spec, regions)) throw new GenerationError("INVALID_OUTPUT");
  const added = results.flatMap((r) => r?.added ?? []);
  let pictures = 0;
  if (added.length) {
    const pics = await fillPictures(spec, signal, new Set(added)).catch(() => null);
    if (pics?.placed.size) { spec = pics.draft; pictures = pics.placed.size; }
  }
  return { before, spec, regions, results, added, changed: results.flatMap((r) => r?.changed ?? []), pictures };
}
