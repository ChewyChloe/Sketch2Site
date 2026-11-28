// Renders the replay's before/after pages at desktop and phone width, takes full-page screenshots
// (after scrolling once so lazy pictures load) and runs each finding's probe on the drawn page.
// Usage: node scripts/critic-replay-render.cjs  (dev server on DEV_URL, default :5174)
const { chromium } = require("playwright");
const fs = require("fs");
const dir = "outputs/critic-replay";
const base = process.env.DEV_URL || "http://127.0.0.1:5174";
const items = JSON.parse(fs.readFileSync(`${dir}/items.json`, "utf8"));
(async () => {
  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const report = {};
  for (const [w, tag] of [[1440, "d"], [390, "m"]]) {
    const p = await b.newPage({ viewport: { width: w, height: 900 } });
    await p.goto(base + "/?draft");
    await p.getByRole("status").filter({ hasText: "草稿已就緒" }).waitFor();
    const looks = {};
    for (const name of ["before", "after"]) {
      const page = JSON.parse(fs.readFileSync(`${dir}/${name}.json`, "utf8"));
      await p.evaluate(async (pg) => {
        const RD = await import("/node_modules/.vite/deps/react-dom_client.js"); const createRoot = RD.createRoot ?? RD.default.createRoot;
        const R = await import("/node_modules/.vite/deps/react.js"); const React = R.createElement ? R : R.default;
        const { PageRenderer } = await import("/src/PageRenderer.tsx");
        window.__root?.unmount?.();
        document.body.innerHTML = "<div id=solo></div>"; document.body.style.margin = "0";
        window.__root = createRoot(document.getElementById("solo"));
        window.__root.render(React.createElement(PageRenderer, { input: pg }));
      }, page);
      await p.waitForTimeout(1200);
      await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 400) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); });
      await p.waitForTimeout(1200);
      const ids = [...new Set(items.findings.map((f) => f.targetId).filter(Boolean))];
      looks[name] = await p.evaluate(async (ids) => (await import("/src/visualCritic.ts")).drawnLook(document.querySelector(".rendered-page"), ids), ids);
      // Probes on each version: "before" shows the problem, "after" should show it addressed.
      report[`${name}-${tag}`] = await p.evaluate(async ([findings, before, after]) => {
        const { verifyProbe } = await import("/src/criticVerify.ts");
        const root = document.querySelector(".rendered-page");
        return Object.fromEntries(findings.filter((f) => f.fixed).map((f) => [f.id, verifyProbe(root, f.probe ?? { kind: "drawn", targetId: f.targetId }, before, after)]));
      }, [items.findings, looks.before ?? {}, looks[name]]);
      await p.screenshot({ path: `${dir}/${name}-${tag}.png`, fullPage: true });
    }
    await p.close();
  }
  fs.writeFileSync(`${dir}/probes.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
