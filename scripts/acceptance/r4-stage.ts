// Free check of the 3D scenes: the three directions of a saved run, each given one scene.
import { readFileSync, writeFileSync } from "node:fs";
import { applyDirection, cleanDirections } from "../../src/directions";
const r = JSON.parse(readFileSync("outputs/rec/sol/run4/resp-4-generation.json", "utf8"));
const base = JSON.parse(readFileSync("outputs/rec/state/draft.sketch2site.json", "utf8"));
const ds = cleanDirections(r.directions)!;
const scenes = [{ kind: "light-dust", strength: 0.8, why: "像午後書店的光塵" }, { kind: "photo-wave", strength: 0.8, why: "照片像紙一樣起伏" }, { kind: "floating-gallery", strength: 0.9, why: "書櫃照片在空中漂浮" }] as const;
ds.forEach((d, i) => {
  const page = applyDirection(r.page, { ...d, motion: { ...(d.motion ?? { picks: [], refs: [] }), scene: scenes[i] } } as never, undefined);
  writeFileSync(`outputs/acceptance-r4/stage/s${i + 1}.sketch2site.json`, JSON.stringify({ ...base, page }));
  console.log(i + 1, d.name, scenes[i].kind, JSON.stringify(page.extras?.stage));
});
