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
  // Licensed pictures stand-in (Mock, not Openverse): two fixed results; the bytes are a local sample.
  pictures: {
    search: async (q) => ({ rejected: {}, pictures: q.query.includes("cafe seating") ? [] : [1, 2].map((i) => ({ id: `00000000-0000-4000-8000-00000000000${i}`, title: `Mock picture ${i}`, width: 2400, height: 3000, creator: `Mock creator ${i}`, creatorUrl: null, license: "cc0" as const, licenseVersion: "1.0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", landingUrl: `https://openverse.org/image/mock-${i}`, provider: "mock", score: 5 - i })) }),
    fetch: async (id) => ({ bytes: readFileSync(id.endsWith("1") ? "public/assets/samples/coffee-pourover.jpg" : "public/assets/samples/coffee-flatwhite.jpg"), type: "image/jpeg", picture: { id, title: `Mock picture ${id.slice(-1)}`, width: 2400, height: 3000, creator: `Mock creator ${id.slice(-1)}`, creatorUrl: null, license: "cc0" as const, licenseVersion: "1.0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", landingUrl: `https://openverse.org/image/mock-${id.slice(-1)}`, provider: "mock", score: 1 } }),
  },
  capture: async (url) => (url.includes("studio-three") ? { url, skipped: "robots" as const } : { url, capturedUrl: url, evidence: "work-site" as const, jpeg: shot, phone: shot }),
}).listen(8788, "127.0.0.1");
