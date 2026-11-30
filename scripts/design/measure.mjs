// Stage 0 (2026-12-01): objective quality checks and design measurements of a generated site,
// taken from its real rendering in the app's 預覽 (clean preview) at desktop, tablet and phone.
//
//   node scripts/design/measure.mjs <base-url> <out-dir> <file> [<file> ...]
//
// <file> is a project file (*.sketch2site.json, opened as a new project) or a site file (PageSpec
// JSON). For each file and width it writes a screenshot and one JSON record:
//   quality: only objective problems — text overflowing its box, text overlapping other text,
//            contrast below WCAG AA, touch targets under 44px on phones, stretched pictures,
//            horizontal scrolling, pictures without alt. Anything an element declares as
//            intended (data-intent="overlap|bleed") is not counted.
//   measure: numbers describing the design itself, used to compare designs: type scale, body
//            size, heading weight, section spacing, corner radius, border weight, shadow use,
//            distinct colours, text density, picture area, centred share, columns.
// No network beyond the base URL; every /api request is aborted (no AI, nothing paid).
import { chromium } from "playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";

const [base, out, ...files] = process.argv.slice(2);
if (!base || !out || !files.length) {
  console.error("usage: measure.mjs <base-url> <out-dir> <file> [<file> ...]");
  process.exit(2);
}
mkdirSync(out, { recursive: true });
const widths = [1440, 768, 390];

// Runs inside the page: everything measured from the rendered site only.
function inspect() {
  const root = document.querySelector('[data-testid="preview-frame"] .rendered-page') || document.querySelector(".rendered-page");
  if (!root) return { error: "no rendered page" };
  const rootBox = root.getBoundingClientRect();
  const visible = (el) => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05 && r.width > 1 && r.height > 1; };
  const intended = (el, what) => Boolean(el.closest(`[data-intent~="${what}"]`));
  // Word pieces of a split Chinese heading (.ph) are measured as the heading, not one by one.
  const textEls = [...root.querySelectorAll("h1,h2,h3,h4,p,li,a,button,label,span:not(.ph),small,strong,em,figcaption,td,th")]
    .filter((el) => visible(el) && [...el.childNodes].some((n) => (n.nodeType === 3 && n.textContent.trim()) || (n.nodeType === 1 && n.classList.contains("ph"))));
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r, g, b, a }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const background = (el) => {
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.backgroundImage && s.backgroundImage !== "none") return null; // over a picture or gradient: not judged
      const c = parse(s.backgroundColor);
      if (c && c.a > 0.9) return c;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  };
  const issues = [];
  const add = (kind, el, detail) => issues.push({ kind, id: el.closest("[data-page-id]")?.getAttribute("data-page-id") ?? null, text: (el.textContent || el.getAttribute("alt") || "").trim().slice(0, 30), detail });

  // 1. Text running out of its own box, or out of the page.
  for (const el of textEls) {
    if (intended(el, "bleed")) continue;
    const s = getComputedStyle(el);
    if (s.overflowX === "visible" && el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0) add("text-overflow", el, `${el.scrollWidth}>${el.clientWidth}`);
    const r = el.getBoundingClientRect();
    // Inside a container that scrolls sideways (a gallery strip), text past the edge is reached by
    // scrolling: not off the page (2026-12-01: strip captions were counted).
    const scroller = (n) => { for (let p = n.parentElement; p && p !== root; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === "auto" || o === "scroll") return true; } return false; };
    if ((r.right > rootBox.right + 2 || r.left < rootBox.left - 2) && !scroller(el)) add("text-off-page", el, `${Math.round(r.left)}..${Math.round(r.right)}`);
  }
  // 2. Text over other text (not nested, not declared).
  const boxes = textEls.filter((el) => !intended(el, "overlap")).map((el) => [el, el.getBoundingClientRect()]);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const [a, ra] = boxes[i], [b, rb] = boxes[j];
    if (a.contains(b) || b.contains(a)) continue;
    const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
    if (w > 4 && h > 4) add("text-overlap", a, `with "${(b.textContent || "").trim().slice(0, 20)}"`);
  }
  // 3. Contrast (WCAG AA: 4.5, large text 3).
  for (const el of textEls) {
    const s = getComputedStyle(el), fg = parse(s.color), bg = background(el);
    if (!fg || !bg) continue;
    const [l1, l2] = [lum(fg), lum(bg)].sort((x, y) => y - x), ratio = (l1 + 0.05) / (l2 + 0.05);
    const size = parseFloat(s.fontSize), large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5)) add("contrast", el, ratio.toFixed(2));
  }
  // 4. Touch targets on phones (inline links inside running text are exempt).
  if (innerWidth <= 480) for (const el of root.querySelectorAll("a,button,[role=button],input,select,summary")) {
    if (!visible(el) || el.closest("p,li") && el.tagName === "A") continue;
    const r = el.getBoundingClientRect();
    if (r.width < 44 || r.height < 44) add("touch-target", el, `${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  // 5. Pictures stretched out of their own shape (object-fit fill only; cover/contain never distort).
  for (const img of root.querySelectorAll("img")) {
    if (!visible(img) || !img.naturalWidth) continue;
    if (getComputedStyle(img).objectFit !== "fill") continue;
    const r = img.getBoundingClientRect(), k = (r.width / r.height) / (img.naturalWidth / img.naturalHeight);
    if (Math.abs(k - 1) > 0.03) add("image-distorted", img, k.toFixed(2));
  }
  // 6. Pictures without a description.
  for (const img of root.querySelectorAll("img")) if (visible(img) && !img.hasAttribute("alt")) add("image-no-alt", img, "");
  // 7. Sideways scrolling.
  if (root.scrollWidth > root.clientWidth + 2) issues.push({ kind: "horizontal-scroll", id: null, text: "", detail: `${root.scrollWidth}>${root.clientWidth}` });

  // Measurements of the design itself.
  const px = (v) => parseFloat(v) || 0;
  const body = [...root.querySelectorAll("p")].filter(visible).map((p) => px(getComputedStyle(p).fontSize));
  const h1 = [...root.querySelectorAll("h1")].filter(visible).map((h) => px(getComputedStyle(h).fontSize));
  const headings = [...root.querySelectorAll("h1,h2,h3")].filter(visible);
  const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const sections = [...root.querySelectorAll(".page-section")].filter(visible);
  const boxesAll = [...root.querySelectorAll(".page-card,.page-image,.page-button,button,.page-section")].filter(visible);
  const colours = new Set();
  for (const el of [root, ...root.querySelectorAll("*")].slice(0, 1500)) { const s = getComputedStyle(el); if (visible(el)) { colours.add(s.color); const b = parse(s.backgroundColor); if (b && b.a > 0.5) colours.add(s.backgroundColor); } }
  const area = rootBox.width * Math.max(1, root.scrollHeight);
  const imgArea = [...root.querySelectorAll("img,.page-image-placeholder")].filter(visible).reduce((t, el) => { const r = el.getBoundingClientRect(); return t + r.width * r.height; }, 0);
  const chars = textEls.reduce((t, el) => t + (el.textContent || "").trim().length, 0);
  const centred = textEls.filter((el) => getComputedStyle(el).textAlign === "center").length;
  const grids = [...root.querySelectorAll(".page-grid")].filter(visible).map((g) => getComputedStyle(g).gridTemplateColumns.split(" ").filter(Boolean).length);
  const measure = {
    bodySize: median(body),
    typeScale: median(h1) && median(body) ? +(median(h1) / median(body)).toFixed(2) : null,
    headingWeight: median(headings.map((h) => Number(getComputedStyle(h).fontWeight))),
    headingFont: headings[0] ? getComputedStyle(headings[0]).fontFamily.split(",")[0].replace(/"/g, "").trim() : null,
    sectionPadding: median(sections.map((s) => px(getComputedStyle(s).paddingTop))),
    radius: median(boxesAll.map((b) => px(getComputedStyle(b).borderTopLeftRadius))),
    border: median(boxesAll.map((b) => px(getComputedStyle(b).borderTopWidth))),
    shadowShare: boxesAll.length ? +(boxesAll.filter((b) => getComputedStyle(b).boxShadow !== "none").length / boxesAll.length).toFixed(2) : 0,
    colours: colours.size,
    textDensity: +(chars / (area / 10000)).toFixed(2),
    imageShare: +(imgArea / area).toFixed(3),
    centredShare: textEls.length ? +(centred / textEls.length).toFixed(2) : 0,
    columns: median(grids) ?? 1,
    pageHeight: Math.round(root.scrollHeight),
  };
  return { issues, measure };
}

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const report = [];
for (const file of files) {
  const text = readFileSync(file, "utf8");
  const isProject = /"format"\s*:\s*"sketch2site-project"/.test(text.slice(0, 200));
  const name = basename(file).replace(/\.(sketch2site\.)?json$/, "");
  for (const width of widths) {
    const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.on("dialog", (d) => d.accept());
    await page.route("**/api/**", (r) => r.abort());
    await page.goto(base + "/?draft");
    await page.getByRole("status").filter({ hasText: "草稿已就緒" }).first().waitFor({ timeout: 20000 }).catch(() => {});
    const openSite = async () => { await page.getByRole("button", { name: "Sketch2Site 首頁" }).click(); await page.getByRole("button", { name: "開啟網站工作區", exact: true }).click(); };
    await openSite();
    if (isProject) {
      const reloaded = page.waitForEvent("load");
      await page.getByLabel("開啟專案檔").setInputFiles({ name: name + ".sketch2site.json", mimeType: "application/json", buffer: Buffer.from(text) });
      await reloaded;
      if (/"page"\s*:\s*null/.test(text)) {
        // A draft without a site (held-out cases): build it locally, as the app does without AI.
        await page.goto(base + "/?draft");
        await page.getByRole("status").filter({ hasText: "草稿已就緒" }).first().waitFor({ timeout: 20000 });
        await page.getByRole("button", { name: "生成網站", exact: true }).click();
        const candidate = page.getByRole("main", { name: "生成候選預覽" });
        await candidate.getByRole("button", { name: "使用此版本", exact: true }).click({ timeout: 30000 });
        await candidate.waitFor({ state: "detached", timeout: 20000 });
      } else await openSite();
    } else {
      await page.getByLabel("載入頁面檔案").setInputFiles({ name: name + ".json", mimeType: "application/json", buffer: Buffer.from(text) });
    }
    // The status label is hidden on phones: wait on its text, not its visibility.
    await page.waitForFunction(() => document.querySelector('[data-testid="page-save-status"]')?.textContent === "已儲存", null, { timeout: 20000 });
    await page.getByRole("button", { name: "預覽", exact: true }).click();
    await page.waitForTimeout(1200);
    const result = await page.evaluate(inspect);
    const shot = `${out}/${name}-${width}.png`;
    await page.screenshot({ path: shot, fullPage: false });
    report.push({ file: name, width, ...result, screenshot: shot });
    console.log(`${name} @${width}: ${result.issues?.length ?? "?"} issues`, JSON.stringify(result.measure ?? result.error));
    await context.close();
  }
}
await browser.close();
writeFileSync(`${out}/measure.json`, JSON.stringify(report, null, 2));

// Design distance between files at desktop width: structure and form only (colour excluded),
// each feature scaled to a typical range so no single one dominates.
const ranges = { typeScale: 4, bodySize: 8, headingWeight: 600, sectionPadding: 160, radius: 32, border: 6, shadowShare: 1, textDensity: 20, imageShare: 0.6, centredShare: 1, columns: 3 };
const desk = report.filter((r) => r.width === 1440 && r.measure);
const lines = [];
for (let i = 0; i < desk.length; i++) for (let j = i + 1; j < desk.length; j++) {
  const a = desk[i].measure, b = desk[j].measure;
  const d = Math.sqrt(Object.entries(ranges).reduce((t, [k, s]) => t + (a[k] == null || b[k] == null ? 0 : ((a[k] - b[k]) / s) ** 2), 0));
  lines.push(`${desk[i].file} ↔ ${desk[j].file}: ${d.toFixed(2)}`);
}
writeFileSync(`${out}/distance.txt`, lines.join("\n") + "\n");
console.log(lines.join("\n"));
