// Round 3 paid AI test (authorised 2026-12-01: at most 50 paid calls and US$3 for the round).
// Stage 3 asks the real model for design strategies and tokens; this sends real generation
// requests for the starter drafts and the held-out drafts, and keeps every answer, its checked
// directions and the pages they draw. The ledger (outputs/acceptance-r3/calls.jsonl) is read
// before every call: the round stops at the cap, counting each call at its full reserve until its
// real usage is known. The OpenAI key is injected by the environment's network proxy; it never
// appears here. Preview's own quota is separate and untouched.
//
//   NODE_USE_ENV_PROXY=1 npx tsx scripts/acceptance/r3-generate.ts <case|all> <faithful|fill|create> [repeat]
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { openAIProvider } from "../../server/provider";
import { LUNA_MODEL } from "../../server/lunaPolicy";
import { prepareIntent, materializeWithFill } from "../../src/generation";
import { applyDirection, cleanDirections } from "../../src/directions";
import { starterDrafts } from "../../src/starters";
import { CanvasSchema, type CanvasSpec } from "../../src/spec";
import { createBlock } from "../../src/blockTemplates";

export const dir = new URL("../../outputs/acceptance-r3/", import.meta.url).pathname;
mkdirSync(dir + "sites/", { recursive: true });
export const CAP_CALLS = 50, CAP_USD = 3;
// Twice the published gpt-6-luna rates (conservative), as in round 2.
const IN = 0.1 / 1e6, OUT = 0.5 / 1e6, CACHED = 0.01 / 1e6;
const RESERVE = 8192 * IN + 4096 * OUT;
const ledgerFile = dir + "calls.jsonl";
export function ledger() {
  const rows = existsSync(ledgerFile) ? readFileSync(ledgerFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  return { calls: rows.length, usd: rows.reduce((a, r) => a + r.costUsd, 0), rows };
}

// Briefs written for each case (what an owner would type); the model sees nothing else of ours.
const briefs: Record<string, { audience: string; purpose: string; mood: string; focus: string; note: string }> = {
  "巷口咖啡小店": { audience: "附近上班族與學生", purpose: "讓人知道營業時間與招牌飲品", mood: "溫暖", focus: "招牌手沖", note: "" },
  "社團招生頁": { audience: "大一新生", purpose: "招募新社員報名", mood: "活潑", focus: "報名按鈕", note: "" },
  "課程專題展示": { audience: "老師與業界評審", purpose: "展示期末專題成果", mood: "專業", focus: "作品", note: "" },
  "林與陳法律事務所": { audience: "有法律糾紛、第一次找律師的人", purpose: "預約諮詢", mood: "專業", focus: "預約諮詢", note: "不要冷冰冰" },
  "空白草稿": { audience: "想學陶藝的上班族", purpose: "招生週末陶藝課", mood: "自然", focus: "報名", note: "" },
  "小手手兒童美術教室": { audience: "四到十歲孩子的家長", purpose: "預約體驗課", mood: "活潑", focus: "孩子的作品", note: "" },
};
function cases(): { id: string; draft: CanvasSpec }[] {
  const starters = starterDrafts().map((d) => ({ id: d.metadata.name, draft: d }));
  const held = ["law-firm", "kids-art", "indie-games"].map((f) => {
    const p = JSON.parse(readFileSync(new URL(`../../tests/fixtures/heldout/${f}.sketch2site.json`, import.meta.url), "utf8"));
    return { id: p.draft.metadata.name as string, draft: p.draft as CanvasSpec };
  });
  // Stress case: only template blanks (headings, text, buttons, cards, picture frames) to fill.
  let blankDraft = CanvasSchema.parse({ schemaVersion: 1, metadata: { name: "未命名草稿", width: 1440, height: 2400 }, nodes: [], constraints: [] });
  for (const t of ["hero", "features", "gallery", "pricing", "faq", "cta"] as const) { const b = createBlock(blankDraft, t); if (b) blankDraft = { ...blankDraft, nodes: [...blankDraft.nodes, ...b.nodes], metadata: { ...blankDraft.metadata, height: b.height } }; }
  return [...starters, ...held, { id: "空白草稿", draft: blankDraft }];
}

const [which = "all", mode = "faithful", repeat = "1"] = process.argv.slice(2);
const provider = openAIProvider("proxy-injected", LUNA_MODEL);
for (const c of cases().filter((c) => which === "all" || c.id === which)) {
  for (let n = 0; n < Number(repeat); n++) {
    const l = ledger();
    if (l.calls >= CAP_CALLS || l.usd + RESERVE > CAP_USD) { console.log("CAP REACHED", JSON.stringify({ calls: l.calls, usd: l.usd })); process.exit(2); }
    const brief = briefs[c.id] ?? { audience: "", purpose: "", mood: "", focus: "", note: "" };
    const draft = { ...c.draft, metadata: { ...c.draft.metadata, layoutMode: "reflow", brief: { ...brief, mode } } } as CanvasSpec;
    const intent = prepareIntent(draft);
    const started = Date.now();
    const tag = `${String(l.calls + 1).padStart(2, "0")}-${c.id}-${mode}`;
    let row: Record<string, unknown> = { at: new Date().toISOString(), tag, case: c.id, mode };
    try {
      const r = await provider.generate(intent, AbortSignal.timeout(60000));
      const cost = (r.inputTokens - (r.cachedInputTokens ?? 0)) * IN + (r.cachedInputTokens ?? 0) * CACHED + r.outputTokens * OUT;
      const layout = r.layout as { directions?: unknown };
      const directions = cleanDirections(layout.directions);
      const { page } = materializeWithFill(draft, r.layout, r.fill);
      row = { ...row, outcome: "PASS", inputTokens: r.inputTokens, outputTokens: r.outputTokens, cachedInputTokens: r.cachedInputTokens ?? 0, reasoningTokens: r.reasoningTokens ?? null, costUsd: cost, latencyMs: Date.now() - started, tokenDirections: Boolean(directions?.every((d) => d.tokens)) };
      writeFileSync(`${dir}${tag}.json`, JSON.stringify({ case: c.id, mode, layout: r.layout, fill: r.fill ?? null, directions }, null, 1));
      directions?.forEach((d, i) => writeFileSync(`${dir}sites/${tag}-d${i + 1}.json`, JSON.stringify(applyDirection(page, d, undefined))));
    } catch (e) {
      // A failure counts at its full reserve (we cannot know what was billed).
      row = { ...row, outcome: "FAIL", error: e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 300) : String(e), costUsd: RESERVE, latencyMs: Date.now() - started };
    }
    appendFileSync(ledgerFile, JSON.stringify(row) + "\n");
    console.log(JSON.stringify(row));
  }
}
const l = ledger();
console.log("LEDGER", JSON.stringify({ calls: l.calls, usd: Number(l.usd.toFixed(6)), left: { calls: CAP_CALLS - l.calls, usd: Number((CAP_USD - l.usd).toFixed(6)) } }));
