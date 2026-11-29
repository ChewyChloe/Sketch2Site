// Starts the real local generation server with limits taken from what is left of the round's caps.
// Usage: node scripts/acceptance/start-api.mjs <wantCalls>   (never more than 5 per server, the server's own cap)
import { spawn } from "node:child_process";
import { openSync, readdirSync } from "node:fs";
import { ledger, CAP_CALLS, CAP_USD } from "./ledger.mjs";
const want = Math.max(1, Math.min(5, Number(process.argv[2] ?? 5)));
const l = ledger();
const calls = Math.min(want, CAP_CALLS - l.calls), usd = Math.min(0.25, Number((CAP_USD - l.usd).toFixed(6)));
if (calls < 1 || usd <= 0.0005) { console.error("CAP REACHED", JSON.stringify({ calls: l.calls, usd: l.usd })); process.exit(2); }
const dir = new URL("../../outputs/acceptance-ai/", import.meta.url).pathname;
const n = readdirSync(dir).filter((f) => /^server-\d+\.log$/.test(f)).length + 1;
const out = openSync(`${dir}server-${String(n).padStart(2, "0")}.log`, "a");
const child = spawn("npx", ["tsx", "server/index.ts"], {
  cwd: new URL("../../", import.meta.url).pathname, detached: true, stdio: ["ignore", out, out],
  env: { ...process.env, NODE_USE_ENV_PROXY: "1", SKETCH_AI_ENABLED: "true", SKETCH_AI_API_KEY: "proxy-injected", SKETCH_AI_MODEL_REVIEWED: "true", SKETCH_AI_PRICING_REVIEWED: "true",
    SKETCH_AI_INPUT_USD_PER_MILLION: "0.1", SKETCH_AI_OUTPUT_USD_PER_MILLION: "0.5", SKETCH_AI_CACHED_INPUT_USD_PER_MILLION: "0.01",
    SKETCH_AI_MAX_CALLS: String(calls), SKETCH_AI_BUDGET_USD: String(usd), CHROMIUM_PATH: "/opt/pw-browsers/chromium" },
});
child.unref();
console.log(JSON.stringify({ server: n, pid: child.pid, maxCalls: calls, budgetUsd: usd, usedSoFar: { calls: l.calls, usd: Number(l.usd.toFixed(6)) } }));
