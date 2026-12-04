// How the flat, interactive kind of site stages its page, chosen per site by its direction
// (2026-12-04, owner: "they all look the same, is this a template?"). Drawn by Interact.tsx.
/** The opening: a full-bleed picture, words beside a framed picture, a poster of large type around a cut-out picture, or the choices as picture tiles. */
export const ixOpens = ["full", "split", "poster", "tiles"] as const;
/** The mark that travels down the page with the scroll. */
export const ixMarks = ["ribbon", "beads", "count", "rule"] as const;
/** How one screen gives way to the next. */
export const ixCuts = ["cover", "wipe", "zoom", "turn"] as const;
/** How a screen's parts come together as it arrives. */
export const ixBuilds = ["rise", "fan", "drop", "slide"] as const;
export type IxStaging = { open?: (typeof ixOpens)[number]; mark?: (typeof ixMarks)[number]; cut?: (typeof ixCuts)[number]; build?: (typeof ixBuilds)[number] };
/** A staging for ideas that named none (older sites): steady for the same words, varied between sites. */
export function stagingFor(seed: string, given: IxStaging = {}): Required<IxStaging> {
  let h = 7; for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { open: given.open ?? ixOpens[h % 4], mark: given.mark ?? ixMarks[(h >>> 3) % 4], cut: given.cut ?? ixCuts[(h >>> 6) % 4], build: given.build ?? ixBuilds[(h >>> 9) % 4] };
}
