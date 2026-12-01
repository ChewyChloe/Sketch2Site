// Builds one project file per direction from a saved generation response (server JSON), with the
// draft's own photos, for scripts/design/view.mjs.  npx tsx scripts/acceptance/r4-render.ts <resp.json> <outDir> <tag>
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname } from "node:path";
import { applyDirection, cleanDirections } from "../../src/directions";
const [resp, out, tag] = process.argv.slice(2);
const r = JSON.parse(readFileSync(resp, "utf8"));
const base = JSON.parse(readFileSync("outputs/rec/state/draft.sketch2site.json", "utf8"));
const ds = cleanDirections(r.directions) ?? r.directions;
mkdirSync(out, { recursive: true });
// The picture the UI run fetched for the empty gallery slot (resp-*-fetch.json next to the
// response), so the frame shows what the owner saw instead of the placeholder.
const fetchFile = [5, 6, 7, 8, 9].map((n) => `${dirname(resp)}/resp-${n}-fetch.json`).find(existsSync);
const got = fetchFile ? JSON.parse(readFileSync(fetchFile, "utf8")) : null;
const fetched = got ? { ref: `/assets/local/${createHash("sha256").update(Buffer.from(got.data, "base64")).digest("hex")}.${got.type === "image/png" ? "png" : "jpg"}`, type: got.type, data: got.data, own: false } : null;
const fill = (n: { src?: string; children?: unknown[] }): unknown => ({ ...n, ...(fetched && n.src?.startsWith("/assets/workspace") ? { src: fetched.ref } : {}), ...(n.children ? { children: n.children.map((c) => fill(c as never)) } : {}) });
ds.forEach((d: never, i: number) => {
  let page = applyDirection(r.page, d, undefined);
  if (fetched) page = { ...page, sections: page.sections.map((s: never) => fill(s)) } as typeof page;
  writeFileSync(`${out}/${tag}-d${i + 1}.sketch2site.json`, JSON.stringify({ ...base, page, pictures: fetched ? [...base.pictures, fetched] : base.pictures }));
  console.log(`${tag}-d${i + 1}`, (d as { name: string }).name);
});
