#!/usr/bin/env python3
"""Packs the stand-alone deck site (../site/, from build-site.py) into ONE HTML file that plays offline
when opened from disk: scripts, fonts, pictures, clips and the character are all inlined.
  python3 build-single.py [out.html]      (default ../Sketch2Site-deck.html)"""
import base64, os, re, sys

here = os.path.dirname(os.path.abspath(__file__)); site = os.path.join(os.path.dirname(here), "site")
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(here), "Sketch2Site-deck.html")
MIME = {"jpg": "image/jpeg", "png": "image/png", "mp4": "video/mp4", "glb": "model/gltf-binary", "woff2": "font/woff2"}
uri = lambda p: f"data:{MIME[p.rsplit('.', 1)[1]]};base64," + base64.b64encode(open(p, "rb").read()).decode()
rd = lambda n: open(f"{site}/{n}", encoding="utf-8").read()

html = rd("index.html")
css = re.sub(r"url\((fonts/[^)]+)\)", lambda m: f"url({uri(site + '/' + m.group(1))})", rd("fonts.css"))
js = rd("deck.js")
js, n1 = re.subn(r"'a/'\+(\w+)", r"__A(\1)", js)
js, n2 = re.subn(r"'a/([\w.-]+)'", r"__A('\1')", js)
assert "'a/" not in js and n1 and n2, (n1, n2)
assets = ",".join(f'"{f}":"{uri(site + "/a/" + f)}"' for f in sorted(os.listdir(site + "/a")))
safe = lambda s: s.replace("</script", "<\\/script")
html = html.replace('<link rel="stylesheet" href="fonts.css">', f"<style>{css}</style>")
html = html.replace('<script src="three.min.js"></script>', f"<script>{safe(rd('three.min.js'))}</script>")
html = html.replace('<script src="GLTFLoader.js"></script>', f"<script>{safe(rd('GLTFLoader.js'))}</script>")
html = html.replace('<script src="deck.js"></script>', f"<script>const __ASSETS={{{assets}}},__A=n=>__ASSETS[n];\n{safe(js)}</script>")
assert 'src="' not in html.split("<body>")[0] and "fonts.css" not in html
open(out, "w", encoding="utf-8").write(html)
print("wrote", out, f"{os.path.getsize(out)/1e6:.1f} MB")
