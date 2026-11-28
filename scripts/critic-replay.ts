// Free replay of the saved real AI Visual Critic answer (docs/live-20261128/critic): its design
// advice, translated into the design-fix vocabulary (replay-translation.json, labelled as written
// by the developer), goes through the same trusted path as a live answer: schema check, semantic
// patches, the patch engine (locks, scope, history). No AI call.
// Writes outputs/critic-replay/{before,after}.json and items.json (findings, patches, probes).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { PageSchema } from "../src/pageSpec";
import { applyPatchBatch, createPageSession, travelPage } from "../src/patch";
import { CriticAnswerSchema, criticResultFrom } from "../src/visualCriticAi";

const out = "outputs/critic-replay";
await mkdir(out, { recursive: true });
const page = PageSchema.parse(JSON.parse(await readFile("outputs/art-direction-live/candidate-2.json", "utf8")));
const raw = JSON.parse(await readFile("docs/live-20261128/critic/raw-response.json", "utf8"));
const translation = JSON.parse(await readFile("docs/live-20261128/critic/replay-translation.json", "utf8"));
const saved = JSON.parse(raw.output_text);
const answer = CriticAnswerSchema.parse({ ...saved, designFixes: translation.designFixes.map(({ from: _f, ...f }: Record<string, string>) => f) });
const result = criticResultFrom(page, answer);
const session = createPageSession(page);
const applied = applyPatchBatch(session, { schemaVersion: 1, sessionId: session.sessionId, baseRevision: session.revision, patches: result.patches }, [...new Set(result.patches.map((p) => p.targetId))]);
if (!applied.ok) { console.log(JSON.stringify({ status: "PATCH_REJECTED", code: applied.code, patches: result.patches }, null, 2)); process.exit(1); }
const undone = travelPage(applied.state, "undo");
await writeFile(`${out}/before.json`, JSON.stringify(page));
await writeFile(`${out}/after.json`, JSON.stringify(applied.state.history.present));
await writeFile(`${out}/items.json`, JSON.stringify({ findings: result.findings, patches: result.patches, advice: result.advice, undoRestoresOriginal: JSON.stringify(undone.history.present) === JSON.stringify(page), changes: applied.diff.changes.map((c) => c.property) }, null, 2));
console.log(JSON.stringify({ status: "APPLIED", patches: result.patches.length, changes: applied.diff.changes.map((c) => `${c.property}`), undoRestoresOriginal: JSON.stringify(undone.history.present) === JSON.stringify(page) }, null, 2));
