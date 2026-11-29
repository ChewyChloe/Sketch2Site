// Paid AI ledger for the second acceptance round (authorised 2026-11-30): hard caps for the whole
// round, however many times the local server restarts: US$0.50 in all, 60 text/vision requests,
// 4 generated images. Every request a server reports (PASS or failure) counts; a failed one counts
// its full reserve. Preview has no AI configuration, so every paid call of the round is local and
// this one ledger is the whole round.
import { readFileSync, readdirSync, existsSync, mkdirSync } from "node:fs";
export const dir = new URL("../../outputs/acceptance-r2/", import.meta.url).pathname;
mkdirSync(dir, { recursive: true });
export const CAP_TEXT = 60, CAP_IMAGES = 4, CAP_USD = 0.50;
export function ledger() {
  const rows = [];
  if (existsSync(dir)) for (const f of readdirSync(dir).filter((f) => /^server-\d+\.log$/.test(f)).sort())
    for (const line of readFileSync(dir + f, "utf8").split("\n")) {
      if (!line.includes('"generation_usage"')) continue;
      try { rows.push({ file: f, ...JSON.parse(line) }); } catch { /* partial line */ }
    }
  const cost = (r) => (r.outcome === "PASS" ? Number(r.estimatedCostUsd ?? 0) : Number(r.reservedUsd ?? 0));
  const images = rows.filter((r) => r.kind === "image");
  return { text: rows.length - images.length, images: images.length, usd: rows.reduce((a, r) => a + cost(r), 0), rows, cost };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const l = ledger();
  console.log(JSON.stringify({ text: l.text, images: l.images, usd: Number(l.usd.toFixed(6)), left: { text: CAP_TEXT - l.text, images: CAP_IMAGES - l.images, usd: Number((CAP_USD - l.usd).toFixed(6)) } }));
  if (process.argv.includes("--rows")) for (const r of l.rows) console.log([r.file, r.kind ?? "generate", r.outcome, Number(l.cost(r)).toFixed(6), r.inputTokens ?? "", r.outputTokens ?? "", r.latencyMs ?? ""].join("\t"));
}
