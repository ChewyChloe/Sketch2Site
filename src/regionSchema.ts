import { z } from "zod";

// A circled area of the draft with what the author wants there (圈選生成, regionPlan.ts). Kept
// apart (zod only) so the draft schema can store saved areas without an import cycle.
export const RegionSchema = z.object({
  id: z.string().uuid(),
  pageId: z.string().uuid().nullable(),
  // Canvas coordinates (1440 wide), independent of zoom, pan and scroll.
  x: z.number().int().min(0).max(1440),
  y: z.number().int().min(0).max(4800),
  width: z.number().int().min(24).max(1440),
  height: z.number().int().min(24).max(4800),
  // The stroke as drawn (a few points, canvas coordinates), for showing it again.
  points: z.array(z.tuple([z.number().int(), z.number().int()])).max(48),
  // Elements the area covers when it was drawn (re-checked when applied).
  nodeIds: z.array(z.string().uuid()).max(40),
  instruction: z.string().trim().min(1).max(200),
}).strict();
export type Region = z.infer<typeof RegionSchema>;
