// One real AI Visual Critic call on a real candidate (paid; never retried; local ledger).
// Inputs: the app's own page pictures (desktop + phone) from scripts/critic-snapshot.cjs, and the
// references the generation used (outputs/inspiration-live/analysis.json hints).
// The raw response is written to disk before any check, so nothing paid for can be lost.
// Usage: npx tsx scripts/critic-live.ts <page.json> <snapshot-prefix>
import { existsSync } from "node:fs";
import { open, readFile, writeFile } from "node:fs/promises";
import OpenAI from "openai";
import { PageSchema } from "../src/pageSpec";
import { createPageSession, applyPatchBatch } from "../src/patch";
import { criticResultFrom, CriticAnswerSchema } from "../src/visualCriticAi";
import { buildCriticRequest, critiqueScreenshot } from "../server/criticProvider";
import { lunaUsageUsd } from "../server/lunaPolicy";

const root = "outputs/critic-live";
const [pageFile = "outputs/art-direction-live/candidate-2.json", prefix = `${root}/c2-before`] = process.argv.slice(2);
if (existsSync(`${root}/paid-once.json`) || existsSync(`${root}/raw-response.json`)) { console.log(JSON.stringify({ status: "ALREADY_ATTEMPTED_NO_RETRY" })); process.exit(1); }
const page = PageSchema.parse(JSON.parse(await readFile(pageFile, "utf8")));
const jpeg = async (f: string) => "data:image/jpeg;base64," + (await readFile(f)).toString("base64");
const input = { image: await jpeg(`${prefix}-desktop-snapshot.jpg`), mobile: await jpeg(`${prefix}-phone-snapshot.jpg`), references: JSON.parse(await readFile("outputs/inspiration-live/analysis.json", "utf8")).hints };
// The exact request text (without the pictures) is kept for the record.
const req = buildCriticRequest(input, page) as unknown as { input: { content: unknown }[] };
await writeFile(`${root}/request-text.json`, JSON.stringify({ rules: req.input[0].content, data: (req.input[1].content as { type: string; text?: string }[]).filter((c) => c.type === "input_text").map((c) => c.text) }, null, 2));
const ledger = await open(`${root}/paid-once.json`, "wx", 0o600);
await ledger.writeFile(JSON.stringify({ status: "RESERVED", page: pageFile, at: new Date().toISOString() })); await ledger.close();
const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0, timeout: 120000 });
const started = Date.now();
try {
  const r = await critiqueScreenshot(client, input, page, AbortSignal.timeout(120000), (raw) => writeFile(`${root}/raw-response.json`, JSON.stringify(raw, null, 2)));
  const answer = CriticAnswerSchema.parse(r.answer);
  const result = criticResultFrom(page, answer);
  const session = createPageSession(page);
  const applied = result.patches.length ? applyPatchBatch(session, { schemaVersion: 1, sessionId: session.sessionId, baseRevision: session.revision, patches: result.patches }, result.patches.map((p) => p.targetId)) : null;
  if (applied?.ok) await writeFile(`${root}/after.json`, JSON.stringify(applied.state.history.present));
  const usage = { inputTokens: r.inputTokens, outputTokens: r.outputTokens, cachedInputTokens: r.cachedInputTokens, reasoningTokens: r.reasoningTokens, costUsd: lunaUsageUsd(r), latencyMs: Date.now() - started };
  const report = { status: "LIVE_CRITIC_PASS", page: pageFile, answer, findings: result.findings, patches: result.patches, advice: result.advice, applied: applied ? applied.ok : "no patch", patchError: applied && !applied.ok ? applied.code : null, usage, retries: 0 };
  await writeFile(`${root}/result.json`, JSON.stringify(report, null, 2));
  await writeFile(`${root}/paid-once.json`, JSON.stringify({ status: "DONE", usage }));
  console.log(JSON.stringify(report, null, 2));
} catch (e) {
  await writeFile(`${root}/paid-once.json`, JSON.stringify({ status: "FAILED", error: String(e).slice(0, 300) }));
  console.log(JSON.stringify({ status: "FAILED", error: String(e).slice(0, 300) }));
  process.exit(1);
}
