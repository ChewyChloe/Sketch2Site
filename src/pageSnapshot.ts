// A picture of the page as drawn, for the AI Visual Critic. Built from the rendered page's own
// boxes (backgrounds, pictures, text lines at their measured places), not a screen capture, so
// nothing else on screen can leak in and no capture library is needed. Pictures from other
// sites that the browser will not let us draw become grey blocks.

const blends = new Set(["multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"]);
const blend = (mode: string): GlobalCompositeOperation => (blends.has(mode) ? (mode as GlobalCompositeOperation) : "source-over");
const visible = (e: Element) => { const s = getComputedStyle(e); return s.display !== "none" && s.visibility !== "hidden" && Number(s.opacity) > 0.05; };

export async function pageSnapshot(root: HTMLElement, width = 720, maxHeight = 2400): Promise<string | null> {
  try {
    const box = root.getBoundingClientRect();
    if (!box.width || !box.height) return null;
    const scale = width / box.width, height = Math.min(maxHeight, Math.round(box.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const at = (r: DOMRect) => [(r.left - box.left) * scale, (r.top - box.top) * scale, r.width * scale, r.height * scale] as const;
    ctx.fillStyle = getComputedStyle(root).backgroundColor || "#fff";
    if (ctx.fillStyle === "rgba(0, 0, 0, 0)") ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    // A part moved or resized by a transform is drawn at the size it shows at, and nothing is
    // drawn outside a section that cuts off what leaves it.
    const grown = new Map<Element, number>();
    const grow = (e: Element | null): number => {
      if (!e || e === root.parentElement) return 1;
      const had = grown.get(e); if (had !== undefined) return had;
      const m = getComputedStyle(e).transform.match(/^matrix\(([-\d.e]+),\s*([-\d.e]+)/);
      const k = (m ? Math.hypot(Number(m[1]), Number(m[2])) || 1 : 1) * grow(e.parentElement);
      grown.set(e, k); return k;
    };
    const cut = (e: Element) => {
      const sec = e.closest(".page-section");
      if (!sec || sec === e || !/clip|hidden/.test(getComputedStyle(sec).overflowY)) return false;
      const [x, y, w, h] = at(sec.getBoundingClientRect());
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); return true;
    };
    const all = [root, ...root.querySelectorAll<HTMLElement>("*")];
    // 1. Backgrounds and borders of boxes.
    for (const e of all) {
      if (!visible(e)) continue;
      const s = getComputedStyle(e), [x, y, w, h] = at(e.getBoundingClientRect());
      if (y > height || w < 1 || h < 1) continue;
      const r = Math.min((parseFloat(s.borderTopLeftRadius) || 0) * scale, h / 2, w / 2);
      const box = () => { ctx.beginPath(); if (r > 0.5) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); };
      const held = cut(e);
      if (s.backgroundColor && s.backgroundColor !== "rgba(0, 0, 0, 0)") { ctx.fillStyle = s.backgroundColor; box(); ctx.fill(); }
      const sides = ["Top", "Right", "Bottom", "Left"].map((k) => parseFloat(s.getPropertyValue(`border-${k.toLowerCase()}-width`)) > 0 && s.getPropertyValue(`border-${k.toLowerCase()}-style`) !== "none");
      if (sides.every(Boolean)) { ctx.strokeStyle = s.borderTopColor; ctx.lineWidth = Math.max(1, parseFloat(s.borderTopWidth) * scale); box(); ctx.stroke(); }
      else {
        const bw = (k: string) => Math.max(1, parseFloat(s.getPropertyValue(`border-${k}-width`)) * scale);
        if (sides[0]) { ctx.fillStyle = s.borderTopColor; ctx.fillRect(x, y, w, bw("top")); }
        if (sides[2]) { ctx.fillStyle = s.borderBottomColor; ctx.fillRect(x, y + h - bw("bottom"), w, bw("bottom")); }
      }
      if (held) ctx.restore();
    }
    // 2. Pictures, cropped the way the page crops them (cover by default). A lazy picture that
    //    has not scrolled into view yet is loaded here from the same address, so it is drawn
    //    as the visitor will see it rather than as an empty frame.
    const loaded = async (img: HTMLImageElement): Promise<CanvasImageSource & { naturalWidth: number; naturalHeight: number }> => {
      if (img.complete && img.naturalWidth) return img;
      const copy = new Image();
      copy.src = img.currentSrc || img.src;
      await copy.decode();
      return copy;
    };
    for (const img of root.querySelectorAll("img")) {
      if (!visible(img)) continue;
      const [x, y, w, h] = at(img.getBoundingClientRect());
      if (y > height || w < 2 || h < 2) continue;
      const held = cut(img);
      try {
        const pic = await loaded(img);
        if (!pic.naturalWidth) throw new Error("not loaded");
        const fit = getComputedStyle(img).objectFit;
        const s = fit === "contain" ? Math.min(w / pic.naturalWidth, h / pic.naturalHeight) : Math.max(w / pic.naturalWidth, h / pic.naturalHeight);
        const dw = pic.naturalWidth * s, dh = pic.naturalHeight * s;
        // The page's own photo treatment (filters, blend mode, tint layer) is drawn too, so the
        // critic sees the pictures as the visitor does, not the untreated files.
        const st = getComputedStyle(img);
        ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
        if (st.filter && st.filter !== "none") ctx.filter = st.filter;
        ctx.globalCompositeOperation = blend(st.mixBlendMode);
        ctx.drawImage(pic, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
        ctx.filter = "none";
        const frame = img.closest(".page-image");
        const tint = frame && getComputedStyle(frame, "::before");
        if (tint && tint.content !== "none" && tint.backgroundColor && tint.backgroundColor !== "rgba(0, 0, 0, 0)") {
          ctx.globalCompositeOperation = blend(tint.mixBlendMode);
          ctx.globalAlpha = Number(tint.opacity) || 1;
          ctx.fillStyle = tint.backgroundColor;
          ctx.fillRect(x, y, w, h);
        }
        ctx.restore();
      } catch { ctx.fillStyle = "#c8c8c8"; ctx.fillRect(x, y, w, h); }
      if (held) ctx.restore();
    }
    // 3. Generated labels (::before) such as section numbers: text, quoted strings and the page's
    //    own counters (numbered by position among siblings of the same kind).
    for (const e of all) {
      const ps = getComputedStyle(e, "::before");
      const c = ps.content;
      if (!c || c === "none" || c === "normal" || !visible(e)) continue;
      let text = "";
      for (const m of c.matchAll(/"((?:[^"\\]|\\.)*)"|counter\([^,)]+(?:,\s*([\w-]+))?\)/g)) {
        if (m[1] !== undefined) text += m[1];
        else {
          const kin = e.parentElement ? [...e.parentElement.children].filter((k) => k.tagName === e.tagName && k.className === e.className) : [e];
          const n = kin.indexOf(e) + 1;
          text += m[2] === "decimal-leading-zero" ? String(n).padStart(2, "0") : String(n);
        }
      }
      if (!text.trim()) continue;
      const [x, y] = at(e.getBoundingClientRect());
      if (y > height) continue;
      ctx.fillStyle = ps.color; ctx.textBaseline = "top";
      ctx.font = `${ps.fontWeight} ${parseFloat(ps.fontSize) * scale}px ${ps.fontFamily}`;
      ctx.fillText(text, x + parseFloat(getComputedStyle(e).paddingLeft) * scale, y + parseFloat(getComputedStyle(e).paddingTop) * scale);
    }
    // 4. Text, line by line where the browser put it.
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const el = t.parentElement;
      const text = t.textContent ?? "";
      // (Words kept for screen readers only take no room and are not drawn.)
      if (!el || !text.trim() || !visible(el) || (el.offsetWidth <= 2 && el.offsetHeight <= 2)) continue;
      const s = getComputedStyle(el), k = grow(el), apart = k !== 1 || (s.letterSpacing !== "normal" && s.letterSpacing !== "0px");
      const held = cut(el);
      ctx.fillStyle = s.color; ctx.textBaseline = "top";
      ctx.font = `${s.fontWeight} ${parseFloat(s.fontSize) * scale * k}px ${s.fontFamily}`;
      // Draw each character at its own measured place (CJK lines wrap anywhere).
      let line = "", lx = 0, ly = -1;
      const flush = () => { if (line) ctx.fillText(line, lx, ly); line = ""; };
      for (let i = 0; i < text.length && i < 4000; i++) {
        range.setStart(t, i); range.setEnd(t, i + 1);
        const r = range.getClientRects()[0];
        if (!r) continue;
        const [x, y] = at(r);
        if (y > height) break;
        // Resized or spaced-out words are drawn letter by letter at their own places.
        if (apart) { ctx.fillText(text[i], x, y); continue; }
        if (Math.abs(y - ly) > 2) { flush(); lx = x; ly = y; }
        line += text[i];
      }
      flush();
      if (held) ctx.restore();
    }
    return canvas.toDataURL("image/jpeg", 0.7);
  } catch {
    return null;
  }
}
