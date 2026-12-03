#!/usr/bin/env python3
"""Builds the stand-alone site for the web deck (../site/), deployed as its own Cloudflare Pages project
by .github/workflows/deploy-deck.yml. Everything is served from the site itself (see its _headers), so this build:
  - wraps the artifact source (../index.html) in a full HTML page and moves its inline script to deck.js
  - ships three.js r128 and its GLTFLoader as local files
  - ships Noto Sans TC / Noto Serif TC cut down to the characters the deck uses
  - loads the character as a .glb (the artifact copy uses JSON with an inlined buffer)
Inputs outside the repo (pass as arguments):
  python3 build-site.py <three r128 package dir> <dir with @fontsource/noto-sans-tc and noto-serif-tc> <girl-walk.glb>"""
import glob, os, re, shutil, sys
from fontTools import subset
from fontTools.ttLib import TTFont

three, fsrc, glb = sys.argv[1:4]
here = os.path.dirname(os.path.abspath(__file__)); src = os.path.dirname(here)
out = os.path.join(src, "site")
shutil.rmtree(out, ignore_errors=True); os.makedirs(out + "/a"); os.makedirs(out + "/fonts")

s = open(src + "/index.html", encoding="utf-8").read()
title = re.search(r"<title>(.*?)</title>", s).group(1)
style = re.search(r"<style>.*?</style>", s, re.S).group(0)
m = re.search(r'<script src="[^"]*three\.min\.js"></script>\s*<script src="[^"]*GLTFLoader\.js"></script>\s*<script>(.*)</script>\s*$', s, re.S)
js = m.group(1).replace("a/girl-rig.json", "a/girl-rig.glb")
body = s[s.index("</style>") + 8:m.start()]
assert "<script" not in body and "a/girl-rig.glb" in js

# fonts: keep only the characters that appear in the deck
chars = {ord(c) for c in s} | set(range(0x20, 0x7F))
css = []
for fam, pkg, weights in (("Noto Sans TC", "noto-sans-tc", (400, 500, 700)), ("Noto Serif TC", "noto-serif-tc", (600, 900))):
    for w in weights:
        # one whole-language file per weight covers almost everything; a few small slices fill in the rest (full-width punctuation)
        base = f"{fsrc}/@fontsource/{pkg}/files/{pkg}"; left = set(chars)
        for f in [f"{base}-chinese-traditional-{w}-normal.woff2"] + sorted(glob.glob(f"{base}-[0-9]*-{w}-normal.woff2")):
            font = TTFont(f); have = sorted(set(font.getBestCmap()) & left)
            if not have: continue
            left -= set(have)
            opt = subset.Options(); opt.flavor = "woff2"; opt.layout_features = ["*"]
            sub = subset.Subsetter(opt); sub.populate(unicodes=have); sub.subset(font)
            name = f"{pkg}-{w}-{len(css)}.woff2"; font.flavor = "woff2"; font.save(f"{out}/fonts/{name}")
            rng = ",".join(f"U+{c:X}" for c in have)
            css.append(f"@font-face{{font-family:'{fam}';font-style:normal;font-weight:{w};font-display:swap;src:url(fonts/{name}) format('woff2');unicode-range:{rng}}}")
        if w == weights[0]: print(fam, "no glyph for:", "".join(chr(c) for c in sorted(left) if c > 0x7F))
open(out + "/fonts.css", "w", encoding="utf-8").write("\n".join(css) + "\n")

shutil.copy(three + "/build/three.min.js", out + "/three.min.js")
shutil.copy(three + "/examples/js/loaders/GLTFLoader.js", out + "/GLTFLoader.js")
open(out + "/deck.js", "w", encoding="utf-8").write(js)
for f in sorted(os.listdir(src + "/a")):
    if not f.startswith("girl-"): shutil.copy(f"{src}/a/{f}", f"{out}/a/{f}")
shutil.copy(glb, out + "/a/girl-rig.glb")
open(out + "/index.html", "w", encoding="utf-8").write(
    '<!doctype html>\n<html lang="zh-Hant">\n<head>\n<meta charset="utf-8">\n'
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
    f"<title>{title}</title>\n<link rel=\"stylesheet\" href=\"fonts.css\">\n"
    "<style>html,body{margin:0;height:100%}body{font:14px system-ui}[hidden]{display:none!important}</style>\n"
    f"{style}\n</head>\n<body>{body}"
    '<script src="three.min.js"></script>\n<script src="GLTFLoader.js"></script>\n<script src="deck.js"></script>\n</body>\n</html>\n')
open(out + "/_headers", "w").write("/*\n  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
    "media-src 'self' blob:; connect-src 'self' blob: data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n")
size = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(out) for f in fs)
print("wrote", out, f"{size/1e6:.1f} MB,", len(css), "font files")
