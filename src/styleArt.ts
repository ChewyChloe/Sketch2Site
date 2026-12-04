import { styleBook, type StyleLook } from "./styleBook";

// 風格清單 pictures: supplied by the owner as public/styles/NN.jpg (NN = the style's place in the
// list, from 1; 720 × 480). A style without a picture yet is shown read-only and cannot be picked.
export const ownerPictures: ReadonlySet<number> = new Set([1, 2, 3, 4, 5, 6, 7, 11, 12, 13, 18, 19, 20, 27]);
const numberOf = (look: StyleLook) => styleBook.findIndex((x) => x.id === look.id) + 1;

/** The style's picture address, or undefined while it has none. */
export function styleArt(look: StyleLook): string | undefined {
  const no = numberOf(look);
  return ownerPictures.has(no) ? `${import.meta.env.BASE_URL}styles/${String(no).padStart(2, "0")}.jpg` : undefined;
}
/** Styles that can be picked now (they have a picture). */
export const pickable = (look: StyleLook) => ownerPictures.has(numberOf(look));
