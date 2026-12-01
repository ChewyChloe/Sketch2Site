// Whole-page 3D worlds (worldScene.ts draws them; names only here, so the page format and the
// server never load three.js). A world turns the site into one continuous place: scrolling moves
// the camera through it and each section has its own corner. The content stays real HTML on top.
export const worlds = ["bookshop", "showroom"] as const;
export type WorldId = (typeof worlds)[number];
export const worldLabels: Record<WorldId, string> = { bookshop: "走進一座書店", showroom: "走進一間展間" };
export const worldLights = ["day", "dusk", "night"] as const;
export type WorldLight = (typeof worldLights)[number];
export const worldLightLabels: Record<WorldLight, string> = { day: "白天", dusk: "黃昏", night: "夜晚" };

/** What a section becomes in the bookshop, from its role and what it holds. */
export type WorldCorner = "wall" | "table" | "pictures" | "counter" | "nook" | "over";
export function worldCorner(index: number, role: string, items: number, images: number): WorldCorner {
  if (index === 0 || role === "hero") return "wall";
  if (role === "footer") return "over";
  if (images >= 2) return "pictures";
  if (role === "contact") return "counter";
  if (items >= 2 && role !== "faq") return "table";
  return "nook";
}
/** Where the words sit while the corner fills the rest of the screen. */
export const cornerWords: Record<WorldCorner, "left" | "right" | "top" | "bottom"> = { wall: "left", table: "right", pictures: "top", counter: "right", nook: "left", over: "bottom" };
