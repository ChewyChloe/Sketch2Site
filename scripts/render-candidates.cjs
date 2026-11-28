// Renders saved page JSON files (e.g. the three real AI candidates) with the dev server and takes
// full-page screenshots at desktop (1440) and phone (390) widths, after scrolling through once so
// lazy pictures and scroll reveals are shown as a visitor sees them. Free: no AI call.
// Usage: node scripts/render-candidates.cjs <dir> <file.json>...   (dev server on DEV_URL, default :5174)
const { chromium } = require("playwright");
const fs = require("fs");
const [dir, ...files] = process.argv.slice(2);
const base = process.env.DEV_URL || "http://127.0.0.1:5174";
(async () => {
  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  for (const [w, h, tag] of [[1440, 900, "d"], [390, 844, "m"]]) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    await p.goto(base + "/?draft");
    await p.getByRole("status").filter({ hasText: "草稿已就緒" }).waitFor();
    for (const f of files) {
      const page = JSON.parse(fs.readFileSync(dir + "/" + f, "utf8"));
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
      await p.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 400) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 150)); }
        await Promise.all([...document.images].map((i) => (i.complete ? null : i.decode().catch(() => null))));
        scrollTo(0, 0);
      });
      await p.waitForTimeout(1500);
      await p.screenshot({ path: `${dir}/${f.replace(".json", "")}-${tag}.png`, fullPage: true });
    }
    await p.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
