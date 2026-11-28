import { afterEach, expect, it } from "vitest";
import { createGenerationServer } from "./api";
import { buildLunaRequest, fillRules, systemRules } from "./provider";
import { mockProvider } from "../tests/fixtures/generation";
import { prepareIntent, GenerationResponseSchema, verifyPreservation } from "../src/generation";
import { applyFill } from "../src/smartFill";
import { createBlock } from "../src/blockTemplates";
import { CanvasSchema, type CanvasSpec } from "../src/spec";
import { refineJSONSchema } from "../src/outline";
import { LUNA_MAX_REQUEST_BYTES } from "./lunaPolicy";

// 智慧補全 through the real local server path (owner session, CSRF, schemas) with the Mock provider.
// Mock: the copy is fixed test text, not evidence of AI writing quality.
const servers: ReturnType<typeof createGenerationServer>[] = [];
afterEach(() => { for (const s of servers.splice(0)) { s.closeAllConnections(); s.close(); } });

/** Only blank headings, text, buttons and picture frames: three template sections, untouched. */
function blankDraft(mode?: "fill" | "faithful" | "create"): CanvasSpec {
  let c = CanvasSchema.parse({ schemaVersion: 1, metadata: { name: "未命名草稿", width: 1440, height: 2400 }, nodes: [], constraints: [] });
  for (const t of ["hero", "features", "cta"] as const) { const b = createBlock(c, t)!; c = { ...c, nodes: [...c.nodes, ...b.nodes], metadata: { ...c.metadata, height: b.height } }; }
  return mode ? { ...c, metadata: { ...c.metadata, brief: { audience: "附近居民", purpose: "介紹小店", mood: "安靜", focus: "", note: "", mode } } } : c;
}

it("faithful requests are unchanged: no fill rules, no fill in the schema", () => {
  const r = buildLunaRequest(prepareIntent(blankDraft("faithful")));
  expect(r.input[0].content).toBe(systemRules);
  expect(JSON.stringify(r.text.format.schema)).not.toContain('"fill"');
  expect(r.text.format.schema).toBe(refineJSONSchema);
  expect(LUNA_MAX_REQUEST_BYTES).toBe(16384);
  expect(JSON.stringify(r).length).toBeLessThan(LUNA_MAX_REQUEST_BYTES);
});

it("a draft of only blanks gets a fill request inside the limits", () => {
  const r = buildLunaRequest(prepareIntent(blankDraft("fill")));
  expect(r.input[0].content).toContain(fillRules);
  const outline = JSON.parse(r.input[1].content as string);
  expect(outline.fill.mode).toBe("fill");
  const types = outline.fill.blanks.map((b: string) => b.split(" ")[1]);
  expect(types).toEqual(expect.arrayContaining(["heading", "text", "button", "image"]));
  // Every blank knows its section, and no element id reaches the model.
  expect(outline.fill.blanks.every((b: string) => /^b\d+ \w+ [\dx]+ s\d+$/.test(b))).toBe(true);
  expect(JSON.stringify(outline.fill)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
  expect(new TextEncoder().encode(JSON.stringify(r)).length).toBeLessThan(LUNA_MAX_REQUEST_BYTES);
});

it("create mode adds the proposable sections and still fits the request limit; other modes drop proposals", () => {
  const r = buildLunaRequest(prepareIntent(blankDraft("create")));
  const outline = JSON.parse(r.input[1].content as string);
  expect(Object.keys(outline.fill.proposals)).toContain("faq");
  expect(new TextEncoder().encode(JSON.stringify(r)).length).toBeLessThan(LUNA_MAX_REQUEST_BYTES);
});

it("the server fills blanks, keeps facts pending, briefs empty frames and the browser can verify it", async () => {
  const server = createGenerationServer({ provider: mockProvider, testMode: true });
  servers.push(server);
  await new Promise<void>((res) => server.listen(0, "127.0.0.1", res));
  const base = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const status = await fetch(base + "/api/generation/status");
  const info = await status.json();
  const draft = blankDraft("fill");
  const res = await fetch(base + "/api/generation", { method: "POST", headers: { Origin: "http://127.0.0.1:5173", "Content-Type": "application/json", Cookie: status.headers.get("set-cookie")!.split(";")[0], "X-Sketch-CSRF": info.csrfToken }, body: JSON.stringify({ requestId: crypto.randomUUID(), canvasSpec: draft }) });
  expect(res.status).toBe(200);
  const data = GenerationResponseSchema.parse(await res.json());
  expect(data.mode).toBe("mock");
  expect(data.fill!.applied.length).toBeGreaterThan(4);
  const texts = JSON.stringify(data.page);
  expect(texts).toContain("Mock 標題：每天一杯");
  expect(texts).toContain("［待確認：營業時間］");
  const imageId = draft.nodes.find((n) => n.type === "image")!.id;
  expect(data.page.aiContent?.[imageId]).toMatchObject({ kind: "image-brief", brief: { mustBeReal: false, ratio: "4:5" } });
  // The browser applies the same answer to the same draft and checks the site against it.
  const filled = applyFill(draft, data.fill!.answer, "fill");
  expect(filled.applied).toEqual(data.fill!.applied);
  expect(() => verifyPreservation(filled.canvas, data.page)).not.toThrow();
  // Against the unfilled draft the same site does not verify (the AI copy is new text).
  expect(() => verifyPreservation(draft, data.page)).toThrow();
});

it("faithful ignores a fill even if the model returns one", async () => {
  const draft = blankDraft("faithful");
  const r = applyFill(draft, { fill: [{ ref: "b1", text: "不該出現", pending: [] }], imageBriefs: [], proposals: [], siteName: null }, "faithful");
  expect(r.canvas).toBe(draft);
});

// The cafe and club samples used to exceed the 16 KB guard; the rules, schema and outline were
// made smaller (the limit itself is unchanged).
it("sample drafts (cafe, club, course) in every mode fit the unchanged 16 KB limit; written content is never a blank", async () => {
  const { starterDrafts } = await import("../src/starters");
  const { blanksOf } = await import("../src/smartFill");
  for (const d of starterDrafts()) {
    for (const mode of ["faithful", "fill", "create"] as const) {
      const draft = { ...d, metadata: { ...d.metadata, brief: { audience: "附近居民", purpose: "介紹小店給附近的人", mood: "安靜", focus: "", note: "", ...(mode === "faithful" ? {} : { mode }) } } };
      const r = buildLunaRequest(prepareIntent(draft));
      expect(new TextEncoder().encode(JSON.stringify(r)).length).toBeLessThan(LUNA_MAX_REQUEST_BYTES);
    }
    // The samples carry the author's own words and photos: nothing in them counts as blank text.
    const blankTexts = blanksOf(d).filter((b) => b.type !== "image");
    expect(blankTexts, d.metadata.name).toEqual([]);
  }
});
