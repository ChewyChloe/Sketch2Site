import { createGenerationServer } from "../server/api";
import { readFileSync } from "node:fs";
import { mockProvider } from "./fixtures/generation";
// Screenshot stand-in: a real small JPEG from the repository (test server only).
const shot = "data:image/jpeg;base64," + readFileSync("public/assets/samples/course-slide.jpg").toString("base64");
// This executable is ONLY started by Playwright. Production index.ts cannot select Mock mode.
createGenerationServer({
  provider: mockProvider,
  testMode: true,
  inputRate: 0.4,
  outputRate: 1.6,
  maxCalls: 1000,
  maxPerMinute: 1000,
  budgetUsd: 100,
  capture: async (url) => (url.includes("studio-three") ? { url, skipped: "robots" as const } : { url, capturedUrl: url, evidence: "work-site" as const, jpeg: shot, phone: shot }),
}).listen(8788, "127.0.0.1");
