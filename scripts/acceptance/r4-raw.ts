// One generation request on Sol with reference sites in the brief; prints the model's raw motion
// and references (before trusted code cleans them) and logs the call in the round-4 ledger.
import OpenAI from "openai";
import { appendFileSync, readFileSync } from "node:fs";
import { buildLunaRequest } from "../../server/provider";
import { SOL_RATES } from "../../server/lunaPolicy";
import { prepareIntent } from "../../src/generation";
import type { CanvasSpec } from "../../src/spec";
const raw = JSON.parse(readFileSync("outputs/rec/state/draft.sketch2site.json", "utf8")).draft as CanvasSpec;
const draft = { ...raw, nodes: raw.nodes.map((n) => (n.type === "form" && !n.href ? { ...n, href: "https://formspree.io/f/bookswap" } : n)), metadata: { ...raw.metadata, layoutMode: "reflow", brief: { audience: "校內學生", purpose: "圖書館二手書交換活動，讓人報名", mood: "溫暖、像在書店", focus: "報名按鈕和活動流程", note: "", mode: "fill", inspiration: { sources: ["muuuuu.org", "tokyoartbookfair.com", "locomotive.ca", "siteinspire.com"], patterns: ["日本書籍出版類網站收錄", "藝術書展的主視覺與資訊層級", "捲動時大字與圖片的節奏", "精選的書店與出版網站"] } } } } as CanvasSpec;
const req = buildLunaRequest(prepareIntent(draft));
const client = new OpenAI({ apiKey: "proxy-injected" });
const t = Date.now();
const r = await client.responses.create(req as never) as OpenAI.Responses.Response;
const u = r.usage!; const cached = u.input_tokens_details?.cached_tokens ?? 0;
const cost = ((u.input_tokens - cached) * SOL_RATES.cacheWrite30m + cached * SOL_RATES.cachedInput + u.output_tokens * SOL_RATES.output) / 1e6;
appendFileSync("outputs/acceptance-r4/calls.jsonl", JSON.stringify({ at: new Date().toISOString(), tag: "raw-refs", model: req.model, outcome: r.status, inputTokens: u.input_tokens, outputTokens: u.output_tokens, cachedInputTokens: cached, costUsd: cost, latencyMs: Date.now() - t }) + "\n");
const a = JSON.parse(r.output_text);
for (const d of a.directions) console.log(d.name, JSON.stringify(d.motion));
console.log("COST", cost.toFixed(4));
