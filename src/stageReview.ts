import { z } from "zod";
import { InspirationHintsSchema } from "./inspiration";
import { IxScreenSchema, ixPartKinds, type IxScreen } from "./ixStaging";

// The direction looks at its own screens (2026-12-04, owner: "two more calls per generation").
// It composed them in numbers without seeing them; here it is shown a picture of how they were
// drawn (every screen arrived, stacked top to bottom) and answers with the same numbers, revised.
// Nothing else can change: no words, pictures, links or styles, and the number of screens stays.

const jpegUrl = z.string().regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/).max(1_200_000);
const short = (n: number) => z.string().trim().max(n);
/** What a screen has to place: how many of each kind, with a few of its words. */
export const StageHasSchema = z.array(z.object({ what: z.enum(ixPartKinds), n: z.number().int().min(1).max(24), words: short(40) }).strict()).max(6);
export type StageHas = z.infer<typeof StageHasSchema>;
export const StageReviewRequestSchema = z.object({
  requestId: z.string().uuid(),
  image: jpegUrl,
  screens: z.array(IxScreenSchema).min(1).max(8),
  has: z.array(StageHasSchema).min(1).max(8),
  brief: z.object({ purpose: short(60), audience: short(60), mood: short(60) }).strict(),
  references: InspirationHintsSchema.optional(),
  round: z.number().int().min(1).max(2),
}).strict();
export type StageReviewRequest = z.infer<typeof StageReviewRequestSchema>;
export const StageReviewAnswerSchema = z.object({
  // What it saw wrong, in one or two short sentences (shown to the owner).
  seen: z.string().trim().min(2).max(160),
  screens: z.array(IxScreenSchema).min(1).max(8),
}).strict();
export const stageReviewJSONSchema = z.toJSONSchema(StageReviewAnswerSchema, { target: "draft-7" });
export const STAGE_REVIEWS = 2;

/** The revised screens, only if they are the same screens: as many of them, and no part of a kind the screen does not have. */
export function reviewedScreens(input: Pick<StageReviewRequest, "screens" | "has">, answer: unknown): { seen: string; screens: IxScreen[] } | null {
  const a = StageReviewAnswerSchema.safeParse(answer);
  if (!a.success || a.data.screens.length !== input.screens.length) return null;
  const screens = a.data.screens.map((s, i) => {
    const kinds = new Set<string>([...(input.has[i] ?? []).map((h) => h.what), ...input.screens[i].parts.map((p) => p.what)]);
    return { parts: s.parts.filter((p) => kinds.has(p.what)) };
  });
  // A screen that had parts keeps some: an answer that empties one is not used for that screen.
  return { seen: a.data.seen, screens: screens.map((s, i) => (s.parts.length || !input.screens[i].parts.length ? s : input.screens[i])) };
}
