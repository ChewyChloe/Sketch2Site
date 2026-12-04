// Round 4 paid test on gpt-6.2-sol (owner's choice and budget, 2026-12-01: US$4.77 in all).
// Sends real generation requests and keeps every answer, its checked directions (with motion and
// references) and the page each one draws. The ledger (outputs/acceptance-r4/calls.jsonl) is read
// before every call; a call counts at its full reserve until its real usage is known. The key is
// injected by the environment's network proxy and never appears here.
//
//   SKETCH_AI_MODEL=gpt-6.2-sol NODE_USE_ENV_PROXY=1 npx tsx scripts/acceptance/r4-sol.ts <case> <faithful|fill|create> <keep|reflow>
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { openAIProvider } from "../../server/provider";
import { activeModel, SOL_MODEL, SOL_RATES, LUNA_MAX_OUTPUT_TOKENS } from "../../server/lunaPolicy";
import { prepareIntent, materializeWithFill } from "../../src/generation";
import { applyDirection, cleanDirections, tokenDirections } from "../../src/directions";
import { knownRefs } from "../../src/outline";
import { starterDrafts } from "../../src/starters";
import type { CanvasSpec } from "../../src/spec";

if (activeModel() !== SOL_MODEL) { console.error("Set SKETCH_AI_MODEL=gpt-6.2-sol"); process.exit(1); }
export const dir = new URL("../../outputs/acceptance-r4/", import.meta.url).pathname;
mkdirSync(dir + "sites/", { recursive: true });
export const CAP_USD = 4.77;
const M = 1e6, R = SOL_RATES;
// Worst case: every input token written to the 30-minute cache, the full output allowance.
const RESERVE = (24576 / 2) * R.cacheWrite30m / M + LUNA_MAX_OUTPUT_TOKENS * R.output / M;
const ledgerFile = dir + "calls.jsonl";
export function ledger() {
  const rows = existsSync(ledgerFile) ? readFileSync(ledgerFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  return { calls: rows.length, usd: rows.reduce((a, r) => a + r.costUsd, 0), rows };
}
const bookRaw = JSON.parse(readFileSync(new URL("../../outputs/rec/state/draft.sketch2site.json", import.meta.url), "utf8")).draft as CanvasSpec;
// The signup form needs a receiving address before generating (the app asks for one): an example.
const book = { ...bookRaw, nodes: bookRaw.nodes.map((n) => (n.type === "form" && !n.href ? { ...n, href: "https://formspree.io/f/bookswap" } : n)) } as CanvasSpec;
const cases: Record<string, { draft: CanvasSpec; brief: Record<string, string> }> = {
  book: { draft: book, brief: { audience: "校內學生", purpose: "圖書館二手書交換活動，讓人報名", mood: "溫暖、像在書店", focus: "報名按鈕和活動流程", note: "" } },
  cafe: { draft: starterDrafts()[0], brief: { audience: "附近上班族與學生", purpose: "讓人知道營業時間與招牌飲品", mood: "溫暖", focus: "招牌手沖", note: "" } },
  club: { draft: starterDrafts()[1], brief: { audience: "大一新生", purpose: "招募新社員報名", mood: "活潑", focus: "報名按鈕", note: "" } },
};
const [which = "book", mode = "fill", freedom = "reflow", label = ""] = process.argv.slice(2);
const c = cases[which];
if (!c) { console.error("unknown case"); process.exit(1); }
const l = ledger();
if (l.usd + RESERVE > CAP_USD) { console.log("CAP REACHED", JSON.stringify({ calls: l.calls, usd: l.usd })); process.exit(2); }
const draft = { ...c.draft, metadata: { ...c.draft.metadata, layoutMode: freedom === "keep" ? "keep" : "reflow", brief: { ...c.brief, mode, ...(process.env.LOOK ? { look: process.env.LOOK } : {}) } } } as CanvasSpec;
// LOOK=<style id> adds a picked style from the 風格清單 (brief.look) to the brief.
const intent = prepareIntent(draft);
const provider = openAIProvider("proxy-injected", SOL_MODEL);
const started = Date.now();
const tag = `${String(l.calls + 1).padStart(2, "0")}-${which}-${mode}-${freedom}${label ? "-" + label : ""}`;
let row: Record<string, unknown> = { at: new Date().toISOString(), tag, model: SOL_MODEL, case: which, mode, freedom };
try {
  const r = await provider.generate(intent, AbortSignal.timeout(120000));
  const cached = r.cachedInputTokens ?? 0;
  // Uncached input billed at the 30-minute cache-write rate (the request asks for implicit caching).
  const cost = (r.inputTokens - cached) * R.cacheWrite30m / M + cached * R.cachedInput / M + r.outputTokens * R.output / M;
  const layout = r.layout as { directions?: unknown };
  const raw = (layout.directions ?? null) as unknown;
  const directions = tokenDirections(raw, knownRefs(draft)) ?? cleanDirections(raw);
  const { page } = materializeWithFill(draft, r.layout, r.fill);
  row = { ...row, outcome: "PASS", inputTokens: r.inputTokens, outputTokens: r.outputTokens, cachedInputTokens: cached, reasoningTokens: r.reasoningTokens ?? null, costUsd: cost, latencyMs: Date.now() - started, directions: directions?.map((d) => d.name) ?? null, motion: directions?.map((d) => d.motion?.picks.length ?? 0) };
  writeFileSync(`${dir}${tag}.json`, JSON.stringify({ case: which, mode, freedom, layout: r.layout, fill: r.fill ?? null, directions }, null, 1));
  directions?.forEach((d, i) => writeFileSync(`${dir}sites/${tag}-d${i + 1}.json`, JSON.stringify(applyDirection(page, d, undefined))));
} catch (e) {
  row = { ...row, outcome: "FAIL", error: e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 400) : String(e), costUsd: RESERVE, latencyMs: Date.now() - started };
}
appendFileSync(ledgerFile, JSON.stringify(row) + "\n");
console.log(JSON.stringify(row));
const after = ledger();
console.log("LEDGER", JSON.stringify({ calls: after.calls, usd: Number(after.usd.toFixed(4)), left: Number((CAP_USD - after.usd).toFixed(4)) }));
