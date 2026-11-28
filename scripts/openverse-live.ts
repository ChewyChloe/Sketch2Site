// Real, free Openverse check (anonymous, no key): three picture briefs searched once each, the
// best result downloaded once. Run: NODE_USE_ENV_PROXY=1 npx tsx scripts/openverse-live.ts
// Writes docs/live-20261128/openverse/ (results and downloaded pictures). No OpenAI call.
import { mkdirSync, writeFileSync } from "node:fs";
import { fetchPicture, searchPictures, type PictureQuery } from "../server/openverse";

const out = "docs/live-20261128/openverse";
mkdirSync(out, { recursive: true });
const briefs: (PictureQuery & { name: string })[] = [
  { name: "cafe-hero", query: "pour over coffee", ratio: "4:5", style: "photo", look: ["warm", "wood"], skip: 0 },
  { name: "club-gallery", query: "camera photography", ratio: "3:2", style: "photo", look: ["film"], skip: 0 },
  { name: "course-cover", query: "notebook desk study", ratio: "16:9", style: "photo", look: ["light"], skip: 0 },
];
const report: unknown[] = [];
for (const b of briefs) {
  const started = Date.now();
  try {
    const { name: _n, ...query } = b;
    const { pictures, rejected } = await searchPictures(query);
    const entry: Record<string, unknown> = { brief: b, ms: Date.now() - started, rejected, pictures };
    if (pictures[0]) {
      const got = await fetchPicture(pictures[0].id);
      const file = `${b.name}.${got.type === "image/png" ? "png" : "jpg"}`;
      writeFileSync(`${out}/${file}`, got.bytes);
      entry.downloaded = { file, bytes: got.bytes.length, type: got.type, license: got.picture.license, creator: got.picture.creator, landingUrl: got.picture.landingUrl };
    }
    report.push(entry);
    console.log(b.name, "kept", pictures.length, "rejected", JSON.stringify(rejected), pictures[0] ? `→ ${pictures[0].license} ${pictures[0].width}x${pictures[0].height} ${pictures[0].provider} "${pictures[0].title}"` : "→ none");
  } catch (e) {
    report.push({ brief: b, error: (e as Error).message });
    console.log(b.name, "error", (e as Error).message);
    if ((e as Error).message === "THROTTLED") break;
  }
}
writeFileSync(`${out}/results.json`, JSON.stringify({ at: new Date().toISOString(), note: "Real anonymous Openverse API, no key; CC0 / PDM only.", report }, null, 2));
