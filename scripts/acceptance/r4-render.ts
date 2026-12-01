// Builds one project file per direction from a saved generation response (server JSON), with the
// draft's own photos, for scripts/design/view.mjs.  npx tsx scripts/acceptance/r4-render.ts <resp.json> <outDir> <tag>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { applyDirection, cleanDirections } from "../../src/directions";
const [resp, out, tag] = process.argv.slice(2);
const r = JSON.parse(readFileSync(resp, "utf8"));
const base = JSON.parse(readFileSync("outputs/rec/state/draft.sketch2site.json", "utf8"));
const ds = cleanDirections(r.directions) ?? r.directions;
mkdirSync(out, { recursive: true });
ds.forEach((d: never, i: number) => {
  const page = applyDirection(r.page, d, undefined);
  writeFileSync(`${out}/${tag}-d${i + 1}.sketch2site.json`, JSON.stringify({ ...base, page }));
  console.log(`${tag}-d${i + 1}`, (d as { name: string }).name);
});
