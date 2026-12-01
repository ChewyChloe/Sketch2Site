#!/usr/bin/env python3
"""Adds slide transitions to a deck built by build-deck-v2.cjs (pptxgenjs cannot write them).
Every slide fades; the slides listed in MORPH use PowerPoint's Morph (objects whose names start
with "!!" travel between the two slides), with a fade as the fallback for older versions.
  python3 deck-transitions.py deck.pptx [--no-transitions]"""
import re, shutil, sys, zipfile

MORPH = {8}  # 「同一張草稿」→「三種做法」
FADE = '<p:transition spd="med"><p:fade/></p:transition>'
MORPH_XML = ('<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">'
             '<mc:Choice xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main" Requires="p159">'
             '<p:transition spd="slow"><p159:morph option="byObject"/></p:transition></mc:Choice>'
             '<mc:Fallback><p:transition spd="slow"><p:fade/></p:transition></mc:Fallback></mc:AlternateContent>')
path = sys.argv[1]
PLAIN = "--no-transitions" in sys.argv
tmp = path + ".tmp"
with zipfile.ZipFile(path) as zin, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
    for item in zin.infolist():
        data = zin.read(item.filename)
        m = re.fullmatch(r"ppt/slides/slide(\d+)\.xml", item.filename)
        if m and not PLAIN:
            xml = data.decode("utf-8")
            if "<p:transition" not in xml:
                add = MORPH_XML if int(m.group(1)) in MORPH else FADE
                assert "</p:clrMapOvr>" in xml, item.filename
                xml = xml.replace("</p:clrMapOvr>", "</p:clrMapOvr>" + add, 1)
            data = xml.encode("utf-8")
        zout.writestr(item, data)
shutil.move(tmp, path)
print("transitions added:" if not PLAIN else "no transitions:", path)
