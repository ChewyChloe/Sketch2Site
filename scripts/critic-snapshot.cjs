// Renders one page JSON with the dev server and saves, at desktop (1440) and phone (390) widths,
// the picture the app itself sends to the AI critic (src/pageSnapshot.ts) next to a real browser
// screenshot, so the two can be compared before any paid call. Free: no AI call.
// Usage: node scripts/critic-snapshot.cjs <page.json> <out-prefix>
const { chromium } = require("playwright");
const fs = require("fs");
const [file, out] = process.argv.slice(2);
const base = process.env.DEV_URL || "http://127.0.0.1:5174";
(async () => {
  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const page = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const [w, tag, snapWidth] of [[1440, "desktop", 720], [390, "phone", 390]]) {
    const p = await b.newPage({ viewport: { width: w, height: 900 } });
    await p.goto(base + "/?draft");
    await p.getByRole("status").filter({ hasText: "草稿已就緒" }).waitFor();
    await p.evaluate(async (pg) => {
      const RD = await import("/node_modules/.vite/deps/react-dom_client.js"); const createRoot = RD.createRoot ?? RD.default.createRoot;
      const R = await import("/node_modules/.vite/deps/react.js"); const React = R.createElement ? R : R.default;
      const { PageRenderer } = await import("/src/PageRenderer.tsx");
      document.body.innerHTML = "<div id=solo></div>"; document.body.style.margin = "0";
      createRoot(document.getElementById("solo")).render(React.createElement(PageRenderer, { input: pg }));
    }, page);
    await p.waitForTimeout(1500);
    // Scroll once so every reveal has played, as a visitor sees the page.
    await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 400) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 150)); } scrollTo(0, 0); });
    await p.waitForTimeout(1500);
    const jpeg = await p.evaluate(async (sw) => (await import("/src/pageSnapshot.ts")).pageSnapshot(document.querySelector(".rendered-page"), sw, sw === 390 ? 4000 : 2400), snapWidth);
    if (!jpeg) throw new Error("snapshot failed");
    fs.writeFileSync(`${out}-${tag}-snapshot.jpg`, Buffer.from(jpeg.split(",")[1], "base64"));
    await p.screenshot({ path: `${out}-${tag}-screen.png`, fullPage: true });
    await p.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
