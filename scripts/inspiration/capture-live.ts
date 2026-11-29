// Free live check of stage 3: a desktop and phone screenshot of real original sites (robots.txt
// respected), with this machine's Chromium. Run: NODE_USE_ENV_PROXY=1 CHROMIUM_PATH=... npx tsx scripts/inspiration/capture-live.ts <url> <out-prefix>
import { writeFileSync } from "node:fs";
import { captureWithPlaywright } from "../../server/inspirationCapture";
void (async () => {
  const shot = await captureWithPlaywright(process.argv[2]);
  if ("skipped" in shot) { console.log(JSON.stringify(shot)); return; }
  for (const [k, v] of [["desktop", shot.jpeg], ["phone", shot.phone]] as const) if (v) writeFileSync(`${process.argv[3]}-${k}.jpg`, Buffer.from(v.split(",")[1], "base64"));
  console.log(JSON.stringify({ url: shot.url, capturedUrl: shot.capturedUrl, evidence: shot.evidence, desktopBytes: shot.jpeg.length, phone: !!shot.phone, motion: shot.motion }));
})();
