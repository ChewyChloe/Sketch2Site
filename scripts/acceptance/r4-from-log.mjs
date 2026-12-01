// Adds the paid calls a Sol server logged (outputs/rec/sol-server.log) to the round-4 ledger,
// priced from their real token counts at Sol's standard rates (uncached input at the 30-minute
// cache-write rate, the conservative reading) plus web search fees as the server reported them.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
const ledger = "outputs/acceptance-r4/calls.jsonl", log = process.argv[2] ?? "outputs/rec/sol-server.log";
const seen = new Set(existsSync(ledger) ? readFileSync(ledger, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).requestId).filter(Boolean) : []);
const R = { write: 2.5, cached: 0.1, out: 10 };
let added = 0;
for (const line of readFileSync(log, "utf8").split("\n")) {
  if (!line.startsWith("{")) continue;
  const e = JSON.parse(line);
  if (!e.requestId || seen.has(e.requestId) || e.inputTokens === undefined) continue;
  const cached = e.cachedInputTokens ?? 0;
  const tokensUsd = ((e.inputTokens - cached) * R.write + cached * R.cached + e.outputTokens * R.out) / 1e6;
  const searchFee = Math.max(0, (e.estimatedCostUsd ?? 0) - ((e.inputTokens - cached) * 2 + cached * R.cached + e.outputTokens * R.out) / 1e6);
  const row = { at: new Date().toISOString(), tag: "ui-" + (e.event ?? "call"), requestId: e.requestId, model: e.model, outcome: e.outcome, inputTokens: e.inputTokens, outputTokens: e.outputTokens, cachedInputTokens: cached, costUsd: Number((tokensUsd + searchFee).toFixed(6)), latencyMs: e.latencyMs };
  appendFileSync(ledger, JSON.stringify(row) + "\n"); seen.add(e.requestId); added++;
  console.log(JSON.stringify(row));
}
const rows = readFileSync(ledger, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const usd = rows.reduce((a, r) => a + r.costUsd, 0);
console.log("ADDED", added, "LEDGER", JSON.stringify({ calls: rows.length, usd: Number(usd.toFixed(4)), left: Number((4.77 - usd).toFixed(4)) }));
