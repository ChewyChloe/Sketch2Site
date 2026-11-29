// Paid AI ledger for the 2026-11-29 acceptance round: hard caps 32 calls and US$0.30 across the
// whole round, however many times the local server restarts. Every request the server reports
// (PASS or failure) counts as a call; a failed call counts its full reserve as cost.
import { readFileSync, readdirSync, existsSync } from "node:fs";
const dir = new URL("../../outputs/acceptance-ai/", import.meta.url).pathname;
export const CAP_CALLS = 32, CAP_USD = 0.30;
export function ledger() {
  const rows = [];
  if (existsSync(dir)) for (const f of readdirSync(dir).filter((f) => /^server-\d+\.log$/.test(f)).sort())
    for (const line of readFileSync(dir + f, "utf8").split("\n")) {
      if (!line.includes('"generation_usage"')) continue;
      try { rows.push({ file: f, ...JSON.parse(line) }); } catch { /* partial line */ }
    }
  const usd = rows.reduce((a, r) => a + (r.outcome === "PASS" ? Number(r.estimatedCostUsd ?? 0) : Number(r.reservedUsd ?? 0)), 0);
  return { calls: rows.length, usd, rows };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const l = ledger();
  console.log(JSON.stringify({ calls: l.calls, usd: Number(l.usd.toFixed(6)), remainingCalls: CAP_CALLS - l.calls, remainingUsd: Number((CAP_USD - l.usd).toFixed(6)) }));
  if (process.argv.includes("--rows")) for (const r of l.rows) console.log(r.file, r.kind ?? "generate", r.outcome, r.estimatedCostUsd ?? r.reservedUsd, r.inputTokens ?? "", r.outputTokens ?? "");
}
