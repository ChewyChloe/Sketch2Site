import { z } from "zod";
// Whole-page 3D worlds (worldScene.ts draws them; names only here, so the page format and the
// server never load three.js). A world turns the site into one continuous room: scrolling moves
// the camera through it and each section has its own corner. The content stays real HTML on top.
// A world is not a fixed theme: the direction furnishes the room for the site it is for (owner,
// 2026-12-01: "why is the bookshop its own category?"). It says what stands on the shelves and
// what the opening wall is; the corners come from what each section holds.
export const worldShelves = ["books", "objects", "plants", "records", "boxes"] as const;
export type WorldShelves = (typeof worldShelves)[number];
export const worldShelfLabels: Record<WorldShelves, string> = { books: "書", objects: "擺件", plants: "植物", records: "唱片", boxes: "木箱" };
export const worldWalls = ["shelves", "pictures"] as const;
export type WorldWall = (typeof worldWalls)[number];
export const worldWallLabels: Record<WorldWall, string> = { shelves: "一整面層架", pictures: "照片牆" };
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

// Furnished by the direction itself (2026-12-04, owner: "every site is the same study"): what the
// things on the shelves are shaped like, and up to twelve objects it places in the room, built
// from plain solids in the site's own colours. Sizes and places are in metres.
const n = (min: number, max: number) => z.number().min(min).max(max);
export const worldFillShapes = ["block", "cylinder", "sphere", "cone"] as const;
export const WorldFillSchema = z.object({ shape: z.enum(worldFillShapes), wide: n(0.04, 0.5), tall: n(0.08, 0.7) }).strict();
export type WorldFill = z.infer<typeof WorldFillSchema>;
export const worldPropShapes = ["block", "cylinder", "sphere", "cone", "torus"] as const;
export const worldTones = ["accent", "accent2", "ink", "paper", "wood", "glow"] as const;
/** corner: which section's corner (0 = the opening); x: metres from that corner's left edge; y: its base above the floor; z: -3 is the back wall, 2 is near the viewer. */
export const WorldPropSchema = z.object({ shape: z.enum(worldPropShapes), corner: z.number().int().min(0).max(7), x: n(-1, 8), y: n(0, 6), z: n(-3, 2.5), w: n(0.05, 6), h: n(0.05, 5), d: n(0.05, 4), tone: z.enum(worldTones), turn: n(-180, 180) }).strict();
export type WorldProp = z.infer<typeof WorldPropSchema>;
