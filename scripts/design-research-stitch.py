# Stitches the viewport segments from design-research-capture.cjs into one full page per width
# (segments are placed at the scroll position each was taken at, so overlaps are exact), then makes
# a review sheet per case: desktop full page (scaled) next to the phone full page.
# Usage: python3 scripts/design-research-stitch.py <out-dir>
import json, os, sys
from PIL import Image, ImageDraw

out = sys.argv[1]
report = json.load(open(os.path.join(out, "capture-report.json")))
for c in report:
    d = os.path.join(out, c["slug"])
    for tag in ("d", "m"):
        cap = c.get("captures", {}).get(tag) or {}
        segs = cap.get("segments") or []
        if not segs:
            continue
        w, h = cap["viewport"]
        bottom = max(s["y"] for s in segs) + h
        full = Image.new("RGB", (w, bottom), "white")
        for s in segs:  # later segments (with fixed bars hidden) overwrite the overlap
            full.paste(Image.open(os.path.join(d, s["file"])).convert("RGB"), (0, s["y"]))
        full.save(os.path.join(d, f"full-{tag}.jpg"), quality=80)
        cap["fullHeight"] = bottom
    # Review sheet: desktop at 1/3 width next to phone at 2/3, same top.
    fd, fm = os.path.join(d, "full-d.jpg"), os.path.join(d, "full-m.jpg")
    if os.path.exists(fd) and os.path.exists(fm):
        a = Image.open(fd); b = Image.open(fm)
        a = a.resize((480, int(a.height * 480 / a.width)))
        b = b.resize((260, int(b.height * 260 / b.width)))
        H = min(max(a.height, b.height), 3600)
        sheet = Image.new("RGB", (480 + 260 + 30, H + 36), "#f2f2ef")
        sheet.paste(a.crop((0, 0, 480, min(a.height, H))), (0, 36)); sheet.paste(b.crop((0, 0, 260, min(b.height, H))), (510, 36))
        ImageDraw.Draw(sheet).text((6, 10), f'{c["title"]}  |  {c["url"]}  |  evidence: {c.get("evidence")}', fill="#222")
        sheet.save(os.path.join(d, "sheet.jpg"), quality=78)
json.dump(report, open(os.path.join(out, "capture-report.json"), "w"), ensure_ascii=False, indent=1)
print("stitched", sum(1 for c in report if c.get("captures", {}).get("d", {}).get("segments")))
