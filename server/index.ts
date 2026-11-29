import { fetchPicture, searchPictures, useOpenverseAuth } from "./openverse";
import { imageSourceConfig } from "./imageRoutes";
import { configFromEnv } from "./config";
import { createGenerationServer } from "./api";
import { openAIProvider } from "./provider";
import { authConfigFrom } from "./auth";
import { captureWithPlaywright } from "./inspirationCapture";
import { discoverCases } from "./caseDiscovery";
const config = configFromEnv(process.env);
// Registered Openverse access when OPENVERSE_CLIENT_ID / OPENVERSE_CLIENT_SECRET are set (else anonymous).
useOpenverseAuth({ clientId: process.env.OPENVERSE_CLIENT_ID, clientSecret: process.env.OPENVERSE_CLIENT_SECRET });
const server = createGenerationServer({
  provider: config.enabled
    ? openAIProvider(config.apiKey!, config.model)
    : undefined,
  inputRate: config.enabled ? config.inputRate : undefined,
  outputRate: config.enabled ? config.outputRate : undefined,
  cachedInputRate: config.enabled ? config.cachedInputRate : undefined,
  maxCalls: config.maxCalls,
  // Web inspiration screenshots (free; robots.txt respected). web_search calls: US$10 per 1,000.
  // Free (no AI): screenshots with this machine's Chromium, and case discovery on design galleries.
  capture: (url) => captureWithPlaywright(url),
  discover: (words, sources) => discoverCases(words, sources),
  // Licensed pictures: Openverse anonymous search (free, no key), CC0 and public domain only.
  pictures: { search: (q) => searchPictures(q), fetch: (id) => fetchPicture(id) },
  searchCallUsd: 0.01,
  // Unsplash, Logo.dev and (when enabled and reviewed) OpenAI Images; keys from this process only.
  imageSources: imageSourceConfig(process.env),
  imageKey: config.enabled ? config.apiKey : undefined,
  budgetUsd: config.budgetUsd,
  // Sign-in: SESSION_SECRET (≥32 chars) plus GOOGLE_CLIENT_ID and/or GITHUB_CLIENT_ID + GITHUB_CLIENT_SECRET.
  auth: authConfigFrom({ PUBLIC_ORIGIN: "http://127.0.0.1:5173", ...process.env }),
  onUsage: (usage) =>
    console.info(
      JSON.stringify({ event: "generation_usage", model: config.model, ...usage }),
    ),
});
server.listen(8787, "127.0.0.1", () =>
  console.info("Sketch2Site generation API listening on loopback:8787"),
);
