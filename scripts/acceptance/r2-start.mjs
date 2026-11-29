// Starts the real local server for round 2 with limits taken from what is left of the round's caps.
// Usage: node scripts/acceptance/r2-start.mjs text <calls≤5> | images <pictures>
// A server never gets more than the round has left; images get their own server (only it can make
// pictures, with at most the pictures left), so the image cap holds too.
import { spawn } from "node:child_process";
import { openSync, readdirSync } from "node:fs";
import { ledger, dir, CAP_TEXT, CAP_IMAGES, CAP_USD } from "./r2-ledger.mjs";
const mode = process.argv[2] === "images" ? "images" : "text";
const want = Math.max(1, Math.min(5, Number(process.argv[3] ?? 5)));
const l = ledger();
const calls = mode === "images" ? Math.min(want, CAP_IMAGES - l.images) : Math.min(want, CAP_TEXT - l.text);
const usd = Number(Math.min(0.25, CAP_USD - l.usd).toFixed(6));
if (calls < 1 || usd <= 0.002) { console.error("CAP REACHED", JSON.stringify({ text: l.text, images: l.images, usd: l.usd })); process.exit(2); }
const n = readdirSync(dir).filter((f) => /^server-\d+\.log$/.test(f)).length + 1;
const out = openSync(`${dir}server-${String(n).padStart(2, "0")}.log`, "a");
const child = spawn("npx", ["tsx", "server/index.ts"], {
  cwd: new URL("../../", import.meta.url).pathname, detached: true, stdio: ["ignore", out, out],
  env: { ...process.env, NODE_USE_ENV_PROXY: "1", SKETCH_AI_ENABLED: "true", SKETCH_AI_API_KEY: "proxy-injected", SKETCH_AI_MODEL_REVIEWED: "true", SKETCH_AI_PRICING_REVIEWED: "true",
    // Twice the published gpt-6-luna rates (US$0.05 / 0.25 / 0.005 per 1M on 2026-11-30): conservative.
    SKETCH_AI_INPUT_USD_PER_MILLION: "0.1", SKETCH_AI_OUTPUT_USD_PER_MILLION: "0.5", SKETCH_AI_CACHED_INPUT_USD_PER_MILLION: "0.01",
    SKETCH_AI_MAX_CALLS: String(calls), SKETCH_AI_BUDGET_USD: String(usd), CHROMIUM_PATH: "/opt/pw-browsers/chromium",
    ...(mode === "images" ? { SKETCH_AI_IMAGES_ENABLED: "true", SKETCH_IMAGE_PRICING_REVIEWED: "true", SKETCH_IMAGE_MODEL: "gpt-image-2" } : {}),
    ...(process.env.LOGO_DEV_PUBLISHABLE_KEY ? { LOGO_DEV_PUBLISHABLE_KEY: process.env.LOGO_DEV_PUBLISHABLE_KEY } : {}) },
});
child.unref();
console.log(JSON.stringify({ server: n, mode, pid: child.pid, maxCalls: calls, budgetUsd: usd, usedSoFar: { text: l.text, images: l.images, usd: Number(l.usd.toFixed(6)) } }));
