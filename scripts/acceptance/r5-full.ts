// Round 5 paid test (2026-12-04, owner: "verification must include the web research"): the whole
// path a visitor's request takes, with the real model at every paid step.
//   1 search the web for real sites on this subject      (paid, web_search)
//   2 take screenshots of them                            (free, local browser)
//   3 the model reads the screenshots                     (paid)
//   4 generate the three directions with what was learnt  (paid)
//   5, 6 the interactive direction looks at a picture of its own screens and revises them (paid, twice)
// Every paid call is written to the same ledger as round 4 (outputs/acceptance-r4/calls.jsonl) and
// counted against the same cap. PAID_CALLS is the number of paid calls the owner authorised for
// this run: the script stops before making one more. RESUME=<tag> reuses a run's saved research
// and generation instead of paying for them again. The key is injected by the environment's proxy.
//
//   PAID_CALLS=5 SKETCH_AI_MODEL=gpt-6.2-sol NODE_USE_ENV_PROXY=1 CHROMIUM_PATH=… npx tsx scripts/acceptance/r5-full.ts <book|cafe|club> [app address]
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { openAIProvider, type ProviderUsage } from "../../server/provider";
import { activeModel, SOL_MODEL, SOL_RATES, LUNA_MAX_OUTPUT_TOKENS } from "../../server/lunaPolicy";
import { captureAll, captureWithPlaywright } from "../../server/inspirationCapture";
import { gatherInspiration, type AutoInspiration } from "../../src/autoInspiration";
import { prepareIntent, materializeWithFill } from "../../src/generation";
import { applyDirection, cleanDirections, tokenDirections, type Direction } from "../../src/directions";
import { knownRefs } from "../../src/outline";
import { starterDrafts } from "../../src/starters";
import { reviewedRoom, reviewedScreens, STAGE_REVIEWS, type RoomReviewRequest, type StageHas } from "../../src/stageReview";
import type { PageSpec } from "../../src/pageSpec";
import type { CanvasSpec } from "../../src/spec";

if (activeModel() !== SOL_MODEL) { console.error("Set SKETCH_AI_MODEL=gpt-6.2-sol"); process.exit(1); }
const allowed = Number(process.env.PAID_CALLS);
if (!Number.isInteger(allowed) || allowed < 1) { console.error("Set PAID_CALLS to the number of paid calls authorised for this run"); process.exit(1); }
const dir = new URL("../../outputs/acceptance-r4/", import.meta.url).pathname;
mkdirSync(dir + "sites/", { recursive: true });
const CAP_USD = 4.77, M = 1e6, R = SOL_RATES, ledgerFile = dir + "calls.jsonl";
const ledger = () => { const rows = existsSync(ledgerFile) ? readFileSync(ledgerFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []; return { calls: rows.length, usd: rows.reduce((a: number, r: { costUsd: number }) => a + r.costUsd, 0) }; };
const reserveOf = (inTok: number, outTok: number, fee = 0) => inTok * R.cacheWrite30m / M + outTok * R.output / M + fee;
const [which = "club", app = "http://127.0.0.1:5199"] = process.argv.slice(2);
const cases: Record<string, { draft: () => CanvasSpec; brief: Record<string, string> }> = {
  book: { draft: () => { const raw = JSON.parse(readFileSync(new URL("../../outputs/rec/state/draft.sketch2site.json", import.meta.url), "utf8")).draft as CanvasSpec; return { ...raw, nodes: raw.nodes.map((n) => (n.type === "form" && !n.href ? { ...n, href: "https://formspree.io/f/bookswap" } : n)) } as CanvasSpec; }, brief: { audience: "校內學生", purpose: "圖書館二手書交換活動，讓人報名", mood: "溫暖、像在書店", focus: "報名按鈕和活動流程", note: "" } },
  cafe: { draft: () => starterDrafts()[0], brief: { audience: "附近上班族與學生", purpose: "讓人知道營業時間與招牌飲品", mood: "溫暖", focus: "招牌手沖", note: "" } },
  club: { draft: () => starterDrafts()[1], brief: { audience: "大一新生", purpose: "招募新社員報名", mood: "活潑", focus: "報名按鈕", note: "" } },
};
const c = cases[which];
if (!c) { console.error("unknown case"); process.exit(1); }
const provider = openAIProvider("proxy-injected", SOL_MODEL);
const run = process.env.RESUME || `${String(ledger().calls + 1).padStart(2, "0")}-${which}-full`;
let made = 0;
/** One paid call: refused past the authorised count or the cap, and always written to the ledger. */
async function paid<T extends ProviderUsage>(step: string, reserve: number, call: () => Promise<T>, fee: (r: T) => number = () => 0): Promise<T> {
  const l = ledger();
  if (made >= allowed) { console.log(`STOP before ${step}: ${allowed} paid call(s) authorised and made`); process.exit(3); }
  if (l.usd + reserve > CAP_USD) { console.log("CAP REACHED", JSON.stringify(l)); process.exit(2); }
  made++;
  const started = Date.now(), row: Record<string, unknown> = { at: new Date().toISOString(), tag: `${run}-${step}`, model: SOL_MODEL, case: which, step };
  try {
    const r = await call(), cached = r.cachedInputTokens ?? 0;
    const costUsd = (r.inputTokens - cached) * R.cacheWrite30m / M + cached * R.cachedInput / M + r.outputTokens * R.output / M + fee(r);
    appendFileSync(ledgerFile, JSON.stringify({ ...row, outcome: "PASS", inputTokens: r.inputTokens, outputTokens: r.outputTokens, cachedInputTokens: cached, reasoningTokens: r.reasoningTokens ?? null, costUsd, latencyMs: Date.now() - started }) + "\n");
    console.log(step, "PASS", JSON.stringify({ in: r.inputTokens, out: r.outputTokens, usd: Number(costUsd.toFixed(4)), s: Math.round((Date.now() - started) / 1000) }));
    return r;
  } catch (e) {
    appendFileSync(ledgerFile, JSON.stringify({ ...row, outcome: "FAIL", error: e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 400) : String(e), costUsd: reserve, latencyMs: Date.now() - started }) + "\n");
    console.log(step, "FAIL", e instanceof Error ? e.message.slice(0, 300) : e);
    throw e;
  }
}
const keep = (name: string, data: unknown) => writeFileSync(`${dir}${run}-${name}.json`, JSON.stringify(data, null, 1));
const kept = <T,>(name: string): T | null => (existsSync(`${dir}${run}-${name}.json`) ? JSON.parse(readFileSync(`${dir}${run}-${name}.json`, "utf8")) as T : null);

// 1 to 3: what real sites on this subject teach.
let research = kept<AutoInspiration | { none: true }>("research");
if (!research) {
  const query = { purpose: c.brief.purpose.slice(0, 20), audience: c.brief.audience.slice(0, 20), mood: c.brief.mood.slice(0, 20) };
  const found = await gatherInspiration(query, {
    search: async (q) => { const r = await paid("search", reserveOf(30000, 2000, 0.03), () => provider.searchInspiration!(q, [], AbortSignal.timeout(120000)), (x) => x.searchCalls * 0.01); return { keywords: r.keywords, cases: r.cases }; },
    capture: async (urls) => ({ shots: await captureAll(urls, (u) => captureWithPlaywright(u)) as never }),
    analyse: async (q, images, observed) => { const r = await paid("analyse", reserveOf(3000 + 1600 * images.length, 4000), () => provider.analyseInspiration!(images, q, AbortSignal.timeout(120000), observed.length ? observed : undefined)); return { cases: r.cases }; },
  });
  research = found ?? { none: true };
  keep("research", research);
}
const learnt = "hints" in research ? research : null;
console.log("RESEARCH", learnt ? JSON.stringify({ studied: learnt.studied, seen: learnt.seen, hints: learnt.hints }) : "nothing usable found");

// 4: the three directions.
const base = c.draft();
const draft = { ...base, metadata: { ...base.metadata, layoutMode: "reflow", brief: { ...c.brief, mode: process.env.MODE ?? "fill", ...(learnt ? { inspiration: learnt.hints } : {}) } } } as CanvasSpec;
let gen = kept<{ layout: unknown; fill: unknown }>("answer");
if (!gen) {
  const r = await paid("generate", (24576 / 2) * R.cacheWrite30m / M + LUNA_MAX_OUTPUT_TOKENS * R.output / M, () => provider.generate(prepareIntent(draft), AbortSignal.timeout(180000)));
  gen = { layout: r.layout, fill: r.fill ?? null };
  keep("answer", gen);
}
// (A resumed run draws the pages it saved: a starter draft gets new ids every time it is made.)
const saved = [1, 2, 3].map((i) => `${dir}sites/${run}-d${i}.json`).filter((f) => existsSync(f)).map((f) => JSON.parse(readFileSync(f, "utf8")) as PageSpec);
let pages: PageSpec[] = saved;
if (!pages.length) {
  const raw = (gen.layout as { directions?: unknown }).directions ?? null;
  const directions = (tokenDirections(raw, knownRefs(draft)) ?? cleanDirections(raw)) as Direction[] | null;
  if (!directions) { console.log("NO DIRECTIONS"); process.exit(4); }
  const { page } = materializeWithFill(draft, gen.layout as never, (gen.fill ?? undefined) as never);
  pages = directions.map((d) => applyDirection(page, d, undefined));
  pages.forEach((p, i) => writeFileSync(`${dir}sites/${run}-d${i + 1}.json`, JSON.stringify(p)));
  console.log("DIRECTIONS", JSON.stringify(directions.map((d) => ({ name: d.name, why: d.why }))));
}

// 5 and 6: the interactive direction looks at its own screens, drawn by the real app.
const mine = pages.findIndex((p) => p.extras?.interact?.screens?.length);
let site: PageSpec = pages[Math.max(0, mine)];
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  const tab = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await tab.goto(app); await tab.waitForTimeout(1500);
  // (A resumed run goes on from the last look it saved.)
  let first = mine < 0 ? STAGE_REVIEWS + 1 : 1;
  for (let r = 1; r <= STAGE_REVIEWS; r++) { const f = `${dir}sites/${run}-d${mine + 1}-look${r}.json`; if (existsSync(f)) { site = JSON.parse(readFileSync(f, "utf8")) as PageSpec; first = r + 1; } }
  for (let round = first; round <= STAGE_REVIEWS; round++) {
    const screens = site.extras!.interact!.screens!;
    const shot = await tab.evaluate(async (p) => { const m = await import(/* @vite-ignore */ "/src/stageLook.tsx" as string); return await m.stagePicture(p); }, site as never) as { image: string; has: StageHas[] } | null;
    if (!shot) { console.log("NO PICTURE of the screens: stopped looking"); break; }
    const n = Math.min(screens.length, shot.has.length);
    writeFileSync(`${dir}${run}-look${round}.jpg`, Buffer.from(shot.image.split(",")[1], "base64"));
    const ask = { image: shot.image, screens: screens.slice(0, n), has: shot.has.slice(0, n), brief: { purpose: c.brief.purpose, audience: c.brief.audience, mood: c.brief.mood }, ...(learnt ? { references: learnt.hints } : {}), round };
    const r = await paid(`look${round}`, reserveOf(12000, 6000), () => provider.reviewStage!(ask, AbortSignal.timeout(180000)));
    keep(`look${round}`, r.answer);
    const got = reviewedScreens(ask, r.answer);
    if (!got) { console.log("ANSWER NOT USABLE: stopped looking"); break; }
    console.log(`LOOK ${round}:`, got.seen);
    site = { ...site, extras: { ...site.extras, interact: { ...site.extras!.interact!, screens: [...got.screens, ...screens.slice(n)] } } };
    writeFileSync(`${dir}sites/${run}-d${mine + 1}-look${round}.json`, JSON.stringify(site));
  }
  // 7 and 8: the 3D direction looks at every corner of the room it built.
  const roomAt = pages.findIndex((p) => p.extras?.world?.props?.length);
  let room: PageSpec | null = roomAt >= 0 ? pages[roomAt] : null, from = 1;
  for (let r = 1; r <= STAGE_REVIEWS && room; r++) { const f = `${dir}sites/${run}-d${roomAt + 1}-room${r}.json`; if (existsSync(f)) { room = JSON.parse(readFileSync(f, "utf8")) as PageSpec; from = r + 1; } }
  for (let round = from; round <= STAGE_REVIEWS && room; round++) {
    const props = room.extras!.world!.props!;
    const shot = await tab.evaluate(async (p) => { const m = await import(/* @vite-ignore */ "/src/stageLook.tsx" as string); return await m.roomPicture(p); }, room as never) as { image: string; corners: RoomReviewRequest["corners"] } | null;
    if (!shot) { console.log("NO PICTURE of the room: stopped looking"); break; }
    writeFileSync(`${dir}${run}-room${round}.jpg`, Buffer.from(shot.image.split(",")[1], "base64"));
    const ask = { image: shot.image, props, corners: shot.corners, brief: { purpose: c.brief.purpose, audience: c.brief.audience, mood: c.brief.mood }, round };
    const r = await paid(`room${round}`, reserveOf(12000, 6000), () => provider.reviewRoom!(ask, AbortSignal.timeout(180000)));
    keep(`room${round}`, r.answer);
    const got = reviewedRoom(ask, r.answer);
    if (!got) { console.log("ANSWER NOT USABLE: stopped looking"); break; }
    console.log(`ROOM ${round}:`, got.seen);
    room = { ...room, extras: { ...room.extras, world: { ...room.extras!.world!, props: got.props } } };
    writeFileSync(`${dir}sites/${run}-d${roomAt + 1}-room${round}.json`, JSON.stringify(room));
  }
} finally { await browser.close(); }
const after = ledger();
console.log("LEDGER", JSON.stringify({ run, paidThisRun: made, calls: after.calls, usd: Number(after.usd.toFixed(4)), left: Number((CAP_USD - after.usd).toFixed(4)) }));
