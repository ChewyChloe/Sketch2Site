import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { lookEffects, searchStyles, styleBook, styleById, styleGroups, styleStories, type StyleGroup, type StyleLook } from "./styleBook";
import { pickable, styleArt } from "./styleArt";

const ready = styleBook.filter(pickable).length;
/** The style's picture, or a quiet block of its own colours while it has none. */
function Art({ look }: { look: StyleLook }) {
  const src = styleArt(look);
  return src ? <img src={src} alt="" width={240} height={160} loading="lazy" decoding="async" />
    : <span className="stylebook-soon" aria-hidden="true">{look.colors.map((c, i) => <i key={i} style={{ background: c }} />)}<b>圖片準備中</b></span>;
}
import "./styleBook.css";

/**
 * 風格清單: every named style with its picture and one sentence about it (on hover, and when
 * picked). A style without a picture yet is read-only. Picking one shows what it changes on the
 * site (colours, type, shape, texture) before it is used; nothing is applied until confirmed.
 */
export function StyleBook({ value, onPick, onClose }: { value?: string; onPick(id: string | undefined): void; onClose(): void }) {
  const [group, setGroup] = useState<StyleGroup | "all">("all");
  const [text, setText] = useState("");
  const [picked, setPicked] = useState(value);
  const box = useRef<HTMLDivElement>(null);
  // Styles that can be picked come first; the read-only ones follow in their own order.
  const list = useMemo(() => { const all = searchStyles(text, group); return [...all.filter(pickable), ...all.filter((x) => !pickable(x))]; }, [text, group]);
  const look = styleById(picked);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    // Esc closes this list only, not the panel under it.
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); onClose(); } };
    window.addEventListener("keydown", key, true);
    return () => { window.removeEventListener("keydown", key, true); back?.focus?.(); };
  }, [onClose]);
  useEffect(() => { box.current?.querySelector(".stylebook-card[aria-pressed=true]")?.scrollIntoView({ block: "center" }); }, []);
  return createPortal(
    <div className="stylebook-veil" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} className="stylebook" role="dialog" aria-modal="true" aria-label="風格清單" tabIndex={-1}>
        <header className="stylebook-head">
          <div>
            <h2>風格清單</h2>
            <p>{styleBook.length} 種視覺風格，目前 {ready} 種可以選。選一種，網站就照它的配色、字體和形狀來畫。</p>
          </div>
          <label className="stylebook-search">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg>
            <input type="search" aria-label="搜尋風格" placeholder="搜尋，例如：印刷、Y2K" maxLength={30} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <button type="button" className="stylebook-close" aria-label="關閉風格清單" onClick={onClose}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
        </header>
        <div className="stylebook-tabs" role="tablist" aria-label="風格分類">
          {[{ id: "all" as const, name: "全部" }, ...styleGroups].map((g) => (
            <button key={g.id} type="button" role="tab" aria-selected={group === g.id} onClick={() => setGroup(g.id)}>
              {g.name}<small>{g.id === "all" ? styleBook.length : styleBook.filter((x) => x.group === g.id).length}</small>
            </button>
          ))}
        </div>
        <div className="stylebook-grid" role="group" aria-label="風格">
          {list.map((x) => {
            const can = pickable(x);
            return (
              <button key={x.id} type="button" className="stylebook-card" aria-pressed={can ? picked === x.id : undefined} aria-disabled={!can || undefined}
                aria-label={`${x.name}（${x.en}）${can ? "" : "，圖片準備中，還不能選"}`} aria-describedby={"story-" + x.id}
                onClick={() => can && setPicked(x.id)} onDoubleClick={() => can && onPick(x.id)}>
                <span className="stylebook-art">
                  <Art look={x} />
                  <span className="stylebook-story" id={"story-" + x.id}>{styleStories[x.id]}</span>
                </span>
                <strong>{x.name}</strong>
                <small>{x.en}</small>
              </button>
            );
          })}
          {!list.length && <p className="stylebook-empty">找不到「{text.trim()}」，換個字或切到「全部」試試。</p>}
        </div>
        <footer className="stylebook-foot">
          {look ? (
            <div className="stylebook-picked">
              <span className="stylebook-picked-art"><Art look={look} /></span>
              <div>
                <strong>{look.name}</strong>
                <p>{styleStories[look.id]}</p>
                <div className="stylebook-effects" aria-label="會套用到網站的設定">
                  <span className="stylebook-swatches" aria-hidden="true">{look.colors.map((c, i) => <i key={i} style={{ background: c }} />)}</span>
                  {lookEffects(look).map((w) => <span key={w}>{w}</span>)}
                </div>
              </div>
            </div>
          ) : (
            <p className="stylebook-hint">滑鼠移到圖上看說明，點一下看它會帶進網站的配色與字體。</p>
          )}
          <div className="stylebook-actions">
            {value && <button type="button" onClick={() => onPick(undefined)}>不指定風格</button>}
            <button type="button" className="primary" disabled={!look || !pickable(look)} onClick={() => look && pickable(look) && onPick(look.id)}>用這個風格</button>
          </div>
          <small className="stylebook-credit">示意圖只表現風格的感覺，圖裡的效果不會自動出現在網站上。風格名單參考 Tenten「視覺風格關鍵字指南」。</small>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

/** The row in 描述網站 that shows the picked style and opens the list. */
export function StylePickRow({ value, onChange }: { value?: string; onChange(id: string | undefined): void }) {
  const [open, setOpen] = useState(false);
  const look = styleById(value);
  return (
    <div className="brief-look">
      <button type="button" className="brief-look-open" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        {look && styleArt(look) ? <img src={styleArt(look)} alt="" width={60} height={40} /> : (
          <span className="brief-look-blank" aria-hidden="true"><i /><i /><i /><i /></span>
        )}
        <span className="brief-look-text">
          <strong>{look ? look.name : "視覺風格"}</strong>
          <small>{look ? look.about : `從風格清單裡選一種（選填，目前 ${ready} 種可選）`}</small>
        </span>
        <span className="brief-look-go">{look ? "更換" : "瀏覽"}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></span>
      </button>
      {look && <button type="button" className="brief-look-clear" aria-label="不指定視覺風格" onClick={() => onChange(undefined)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>}
      {open && <StyleBook value={value} onClose={() => setOpen(false)} onPick={(id) => { onChange(id); setOpen(false); }} />}
    </div>
  );
}
