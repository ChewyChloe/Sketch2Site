import { afterEach, expect, it } from "vitest";
import { createGenerationServer } from "./api";
import { buildRegionRequest, regionRules } from "./provider";
import { mockProvider } from "../tests/fixtures/generation";
import { createBlock } from "../src/blockTemplates";
import { regionFrom, regionInput } from "../src/regionPlan";
import { CanvasSchema, type CanvasSpec } from "../src/spec";
import { LUNA_MAX_REQUEST_BYTES } from "./lunaPolicy";

// 圈選生成 through the local server (session, CSRF, paid-call limits, schemas) with the Mock planner.
const servers: ReturnType<typeof createGenerationServer>[] = [];
afterEach(() => { for (const s of servers.splice(0)) { s.closeAllConnections(); s.close(); } });
const draft = (): CanvasSpec => {
  const c = CanvasSchema.parse({ schemaVersion: 1, metadata: { name: "x", width: 1440, height: 1200 }, nodes: [], constraints: [] });
  return { ...c, nodes: createBlock(c, "hero")!.nodes };
};
const region = (spec: CanvasSpec, instruction = "放一段介紹") => ({ ...regionFrom(spec, [[80, 420], [1300, 700]], null)!, instruction });
async function setup(provider = mockProvider) {
  const server = createGenerationServer({ provider, testMode: true, maxCalls: 10, maxPerMinute: 10, budgetUsd: 1 });
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const status = await fetch(base + "/api/generation/status");
  const info = await status.json();
  const headers = { Origin: "http://127.0.0.1:5173", "Content-Type": "application/json", Cookie: status.headers.get("set-cookie")!.split(";")[0], "X-Sketch-CSRF": info.csrfToken };
  return (body: unknown, extra: Record<string, string> = {}) => fetch(base + "/api/generation/region", { method: "POST", headers: { ...headers, ...extra }, body: JSON.stringify(body) });
}

it("returns checked plans for the areas; needs the session's CSRF token", async () => {
  const post = await setup();
  const spec = draft();
  const ok = await post({ requestId: crypto.randomUUID(), canvasSpec: spec, regions: [region(spec)] });
  expect(ok.status).toBe(200);
  const data = await ok.json();
  expect(data.plans[0]).toMatchObject({ n: 1, summary: "Mock：新增標題、說明與圖片" });
  expect(data.usage.estimatedCostUsd).toBeGreaterThan(0);
  const forged = await post({ requestId: crypto.randomUUID(), canvasSpec: spec, regions: [region(spec)] }, { "X-Sketch-CSRF": "0".repeat(64) });
  expect(forged.status).toBe(403);
});

it("refuses malformed areas and more than six at once", async () => {
  const post = await setup();
  const spec = draft();
  expect((await post({ requestId: crypto.randomUUID(), canvasSpec: spec, regions: [{ ...region(spec), width: 5 }] })).status).toBe(400);
  expect((await post({ requestId: crypto.randomUUID(), canvasSpec: spec, regions: Array.from({ length: 7 }, () => region(spec)) })).status).toBe(400);
});

it("an answer outside the fixed choices is refused, never applied", async () => {
  const post = await setup({ ...mockProvider, planRegions: async () => ({ answer: { regions: [{ n: 1, html: "<script>" }] }, inputTokens: 10, outputTokens: 10 }) });
  const spec = draft();
  expect((await post({ requestId: crypto.randomUUID(), canvasSpec: spec, regions: [region(spec)] })).status).toBe(502);
});

it("the request for six areas stays within the 16 KB limit, with the rules and schema", () => {
  const spec = draft();
  const r = buildRegionRequest(regionInput(spec, Array.from({ length: 6 }, (_, i) => region(spec, "放三張卡片介紹我們的特色，每張一句話說明".repeat(1) + i))));
  expect(r.input[0].content).toBe(regionRules);
  expect(new TextEncoder().encode(JSON.stringify(r)).length).toBeLessThan(LUNA_MAX_REQUEST_BYTES);
});
