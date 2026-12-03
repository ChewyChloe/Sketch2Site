#!/usr/bin/env python3
"""Adds motion to a finished deck (also one saved again from PowerPoint): Morph between every pair
of slides (titles and page numbers travel; fade fallback for older PowerPoint) and entrance
animations that play on their own when a slide opens: the title rises in, pictures grow in, text
follows in order. The animation-library slide pops its tiles in one after another.
  python3 deck-fx.py in.pptx out.pptx"""
import re, sys, zipfile

src, dst = sys.argv[1], sys.argv[2]
MORPH = ('<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">'
         '<mc:Choice xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main" Requires="p159">'
         '<p:transition spd="slow"><p159:morph option="byObject"/></p:transition></mc:Choice>'
         '<mc:Fallback><p:transition spd="slow"><p:fade/></p:transition></mc:Fallback></mc:AlternateContent>')
FADE = '<p:transition spd="med"><p:fade/></p:transition>'

class Ids:
    def __init__(self): self.n = 2
    def __call__(self): self.n += 1; return self.n

def bhvr(i, spid, dur, attr=None, extra=""):
    names = f"<p:attrNameLst><p:attrName>{attr}</p:attrName></p:attrNameLst>" if attr else ""
    return f'<p:cBhvr{extra}><p:cTn id="{i()}" dur="{dur}" fill="hold"{" decel=\"100000\"" if attr and attr != "style.visibility" else ""}/><p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl>{names}</p:cBhvr>'

def anim(i, spid, attr, frm, dur):
    return (f'<p:anim calcmode="lin" valueType="num">{bhvr(i, spid, dur, attr, " additive=\"base\"")}'
            f'<p:tavLst><p:tav tm="0"><p:val><p:strVal val="{frm}"/></p:val></p:tav>'
            f'<p:tav tm="100000"><p:val><p:strVal val="#{attr}"/></p:val></p:tav></p:tavLst></p:anim>')

def effect(i, spid, kind, delay, dur, is_text):
    show = (f'<p:set><p:cBhvr><p:cTn id="{i()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>'
            f'<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst>'
            f'</p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>')
    fade = f'<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="{i()}" dur="{dur}"/><p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cBhvr></p:animEffect>'
    if kind == "rise":
        body, preset = show + fade + anim(i, spid, "ppt_y", "#ppt_y+0.035", dur), 42
    else:  # grow
        body, preset = show + fade + anim(i, spid, "ppt_w", "#ppt_w*0.86", dur) + anim(i, spid, "ppt_h", "#ppt_h*0.86", dur), 53
    grp = ' grpId="0"' if is_text else ""
    return (f'<p:par><p:cTn id="{i()}" presetID="{preset}" presetClass="entr" presetSubtype="0" fill="hold"{grp} nodeType="withEffect">'
            f'<p:stCondLst><p:cond delay="{delay}"/></p:stCondLst><p:childTnLst>{body}</p:childTnLst></p:cTn></p:par>')

def timing(effects):
    i = Ids()
    inner = "".join(effect(i, *e) for e in effects)
    bld = "".join(f'<p:bldP spid="{e[0]}" grpId="0" animBg="1"/>' for e in effects if e[4])
    return ('<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>'
            '<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>'
            f'<p:par><p:cTn id="{i()}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond></p:stCondLst><p:childTnLst>'
            f'<p:par><p:cTn id="{i()}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>{inner}</p:childTnLst></p:cTn></p:par>'
            '</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn>'
            '<p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>'
            '<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>'
            f'</p:childTnLst></p:cTn></p:par></p:tnLst>{"<p:bldLst>" + bld + "</p:bldLst>" if bld else ""}</p:timing>')

def shapes(xml):
    return [(m.group(1), m.group(2), m.group(3)) for m in re.finditer(r'<p:(sp|pic)>.*?<p:cNvPr id="(\d+)" name="([^"]*)"', xml, re.S)]

def plan(n, xml):
    sh = [s for s in shapes(xml) if s[2] != "頁碼"]
    tiles = sum(1 for s in sh if s[0] == "pic") >= 8
    out, k = [], 0
    if n == 1:  # cover: text first, then the picture grows in
        texts = [s for s in sh if s[0] == "sp"]; pics = [s for s in sh if s[0] == "pic"]
        for j, s in enumerate(texts): out.append((s[1], "rise", 150 + j * 220, 700, True))
        for s in pics: out.append((s[1], "grow", 450, 1300, False))
        return out
    for j, s in enumerate(sh):
        if j == 0 and s[0] == "sp":
            out.append((s[1], "rise", 0, 600, True)); continue
        step = 70 if tiles else 170
        out.append((s[1], "grow" if s[0] == "pic" else "rise", 300 + k * step, 450 if tiles else 600, s[0] == "sp")); k += 1
    return out

with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as zout:
    for item in zin.infolist():
        data = zin.read(item.filename)
        m = re.fullmatch(r"ppt/slides/slide(\d+)\.xml", item.filename)
        if m:
            n = int(m.group(1)); xml = data.decode("utf-8")
            xml = re.sub(r"<p:transition\b.*?</p:transition>|<p:transition\b[^>]*/>", "", xml, flags=re.S)
            xml = re.sub(r'<mc:AlternateContent[^>]*>(?:(?!</mc:AlternateContent>).)*?<p:transition.*?</mc:AlternateContent>', "", xml, flags=re.S)
            xml = re.sub(r"<p:timing>.*?</p:timing>", "", xml, flags=re.S)
            # shared names let Morph carry the title and page number from slide to slide
            xml = xml.replace('name="頁碼"', 'name="!!頁碼"', 1)
            if n > 1: xml = re.sub(r'name="Text 0"', 'name="!!標題"', xml, count=1)
            eff = plan(n, xml.replace('name="!!頁碼"', 'name="頁碼"'))
            add = (FADE if n == 1 else MORPH) + timing(eff)
            assert "</p:clrMapOvr>" in xml, item.filename
            xml = xml.replace("</p:clrMapOvr>", "</p:clrMapOvr>" + add, 1)
            data = xml.encode("utf-8")
            print(f"slide {n}: {len(eff)} animations")
        zout.writestr(item, data)
print("wrote", dst)
