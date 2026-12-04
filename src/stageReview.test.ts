import { describe, expect, it } from "vitest";
import { reviewedRoom, reviewedScreens, roomReviewJSONSchema, RoomReviewRequestSchema, stageReviewJSONSchema, StageReviewRequestSchema } from "./stageReview";
import { buildRoomReviewRequest, buildStageReviewRequest } from "../server/stageReviewProvider";
import type { IxPart } from "./ixStaging";

const from = { zoom: 1, x: 0, y: 0, tilt: 0 };
const part = (what: IxPart["what"], x = 50): IxPart => ({ what, x, y: 50, w: 30, h: 0, turn: 0, round: 0, from });
const screens = [{ parts: [part("title"), part("picture")] }, { parts: [part("title"), part("text")] }];
const has = [[{ what: "title" as const, n: 1, words: "開場" }, { what: "picture" as const, n: 1, words: "" }], [{ what: "title" as const, n: 1, words: "報名" }, { what: "text" as const, n: 1, words: "三分鐘填完" }]];
const jpeg = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";

describe("the direction looks at its own screens", () => {
  it("uses revised numbers for the same screens", () => {
    const got = reviewedScreens({ screens, has }, { seen: "標題太小，放大並靠左。", screens: [{ parts: [part("title", 30), part("picture", 70)] }, { parts: [part("title", 28), part("text", 28)] }] });
    expect(got?.screens[0].parts[0].x).toBe(30);
    expect(got?.seen).toBe("標題太小，放大並靠左。");
  });
  it("refuses an answer with another number of screens, or one that is not screens at all", () => {
    expect(reviewedScreens({ screens, has }, { seen: "少一屏", screens: [screens[0]] })).toBeNull();
    expect(reviewedScreens({ screens, has }, { seen: "加了樣式", screens, css: "body{}" })).toBeNull();
    expect(reviewedScreens({ screens, has }, { seen: "x", screens: [{ parts: [{ ...part("title"), html: "<b>" }] }, screens[1]] })).toBeNull();
  });
  it("drops parts of a kind the screen does not have and never empties a screen", () => {
    const got = reviewedScreens({ screens, has }, { seen: "多放了卡片", screens: [{ parts: [part("items"), part("title", 20)] }, { parts: [part("items")] }] });
    expect(got?.screens[0].parts.map((p) => p.what)).toEqual(["title"]);
    expect(got?.screens[1]).toEqual(screens[1]);
  });
  it("accepts only a JPEG picture, numbers and short words in a request", () => {
    const ok = { requestId: crypto.randomUUID(), image: jpeg, screens, has, brief: { purpose: "招募新社員", audience: "大一新生", mood: "活潑" }, round: 1 };
    expect(StageReviewRequestSchema.safeParse(ok).success).toBe(true);
    expect(StageReviewRequestSchema.safeParse({ ...ok, image: "data:image/png;base64,AAAA" }).success).toBe(false);
    expect(StageReviewRequestSchema.safeParse({ ...ok, round: 3 }).success).toBe(false);
    expect(StageReviewRequestSchema.safeParse({ ...ok, page: {} }).success).toBe(false);
  });
  it("asks the model for numbers only: one call, no tools, nothing stored, every key required", () => {
    const req = buildStageReviewRequest({ image: jpeg, screens, has, brief: { purpose: "a", audience: "b", mood: "c" }, round: 1 });
    expect(req.store).toBe(false); expect(req.tools).toEqual([]); expect(req.tool_choice).toBe("none");
    expect(req.text.format.strict).toBe(true);
    const text = JSON.stringify(stageReviewJSONSchema);
    for (const word of ["html", "css", "href", "url", "style"]) expect(text.toLowerCase()).not.toContain(`"${word}"`);
    const walk = (s: Record<string, unknown>) => { if (s.type === "object") { expect(s.additionalProperties).toBe(false); expect([...(s.required as string[])].sort()).toEqual(Object.keys(s.properties as object).sort()); Object.values(s.properties as Record<string, Record<string, unknown>>).forEach(walk); } if (s.items) walk(s.items as Record<string, unknown>); };
    walk(stageReviewJSONSchema as Record<string, unknown>);
  });
});

describe("the 3D direction looks at its own room", () => {
  const prop = (corner: number, shape = "block") => ({ shape, corner, x: 3, y: 0, z: -1, w: 1, h: 1, d: 1, tone: "wood", turn: 0 });
  const props = Array.from({ length: 8 }, (_, i) => prop(i % 2));
  const corners = [{ title: "開場", role: "hero", pictures: 1 }, { title: "作品", role: "gallery", pictures: 3 }];
  it("uses revised solids for the corners the site has", () => {
    const got = reviewedRoom({ props: props as never, corners }, { seen: "角落太空，補上桌子與相機。", props: [...props, prop(5)] });
    expect(got?.props).toHaveLength(8);
    expect(got?.props.every((p) => p.corner < 2)).toBe(true);
  });
  it("refuses an answer that empties the room or is not solids", () => {
    expect(reviewedRoom({ props: props as never, corners }, { seen: "全部拿掉", props: [prop(0)] })).toBeNull();
    expect(reviewedRoom({ props: props as never, corners }, { seen: "加了模型", props: [{ ...prop(0), model: "https://example.com/a.glb" }, ...props] })).toBeNull();
    expect(reviewedRoom({ props: props as never, corners }, { seen: "x", props: [{ ...prop(0), shape: "teapot" }, ...props] })).toBeNull();
  });
  it("accepts only a JPEG picture, solids and short words, and asks for solids only", () => {
    const ok = { requestId: crypto.randomUUID(), image: jpeg, props, corners, brief: { purpose: "招募", audience: "新生", mood: "活潑" }, round: 2 };
    expect(RoomReviewRequestSchema.safeParse(ok).success).toBe(true);
    expect(RoomReviewRequestSchema.safeParse({ ...ok, image: "data:image/png;base64,AAAA" }).success).toBe(false);
    expect(RoomReviewRequestSchema.safeParse({ ...ok, page: {} }).success).toBe(false);
    const req = buildRoomReviewRequest({ image: jpeg, props: props as never, corners, brief: ok.brief, round: 1 });
    expect(req.store).toBe(false); expect(req.tools).toEqual([]); expect(req.text.format.strict).toBe(true);
    const text = JSON.stringify(roomReviewJSONSchema).toLowerCase();
    for (const word of ["html", "css", "href", "url", "src", "model"]) expect(text).not.toContain(`"${word}"`);
  });
});
