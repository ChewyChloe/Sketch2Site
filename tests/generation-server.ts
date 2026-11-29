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
  // Picture sources stand-in (Mock, not Unsplash / Logo.dev / OpenAI): fake keys and a fake fetch
  // answering like the real services, so the server routes, checks and credits run for real.
  imageSources: { unsplashKey: "mock-access-key", logoPublishableKey: "pk_mockpublishable", images: { model: "gpt-image-2" } },
  imageKey: "mock-key-not-real",
  imageFetch: (async (input: string | URL) => {
    const u = String(input);
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "x-ratelimit-remaining": "40" } });
    const photo = (id: string, w: number, h: number) => ({ id, width: w, height: h, color: "#8a7560", alt_description: `Mock photo ${id}`, urls: { regular: `https://images.unsplash.com/photo-${id}?ixid=mock123&w=1080&fit=max`, small: `https://images.unsplash.com/photo-${id}?ixid=mock123&w=400&fit=max` }, links: { html: `https://unsplash.com/photos/${id}`, download_location: `https://api.unsplash.com/photos/${id}/download?ixid=mock123` }, user: { name: `Mock Photographer ${id.slice(-1)}`, links: { html: `https://unsplash.com/@mock${id.slice(-1)}` } } });
    if (u.startsWith("https://api.unsplash.com/search/photos")) return reply({ results: [photo("mocktall1", 2000, 3000), photo("mockwide2", 4000, 2250), photo("mocksqr3", 3000, 3000)] });
    if (/^https:\/\/api\.unsplash\.com\/photos\/[a-z0-9]+\/download/.test(u)) return reply({ url: "https://images.unsplash.com/x" });
    const m = u.match(/^https:\/\/api\.unsplash\.com\/photos\/([a-z0-9]+)$/);
    if (m) return reply(photo(m[1], 4000, 2250));
    if (u === "https://api.openai.com/v1/images/generations") return reply({ data: [{ b64_json: readFileSync("public/assets/samples/coffee-tonic.jpg").toString("base64") }], usage: { input_tokens: 70, output_tokens: 1200 } });
    return new Response("{}", { status: 404 });
  }) as typeof fetch,
  // Case discovery stand-in (Mock): the parser runs on a saved excerpt of a real MUUUUU listing.
  discover: async (words, sources) => { const { parseMuuuuuListing } = await import("../server/caseDiscovery"); const cases = sources.includes("muuuuu") ? parseMuuuuuListing(readFileSync("tests/fixtures/muuuuu-listing-20261129.html", "utf8")) : []; return { cases, sources: sources.map((source) => source === "muuuuu" ? { source, status: "ok" as const, listing: "https://muuuuu.org/category/industry/restaurant", found: cases.length } : { source, status: "unreachable" as const, listing: "https://www.awwwards.com/websites/", found: 0 }) }; },
  capture: async (url) => (url.includes("studio-three") ? { url, skipped: "robots" as const } : { url, capturedUrl: url, evidence: "work-site" as const, jpeg: shot, phone: shot }),
}).listen(8788, "127.0.0.1");
