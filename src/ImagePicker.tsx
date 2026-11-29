import { useEffect, useRef, useState } from "react";
import { GenerationError } from "./generation";
import { generatePicture, imageSizeFor, logoCredit, logoExists, logoFor, openverseThumb, providers as readProviders, rankForFrame, searchBrands, searchUnsplash, useUnsplash, type Brand, type Providers, type UnsplashPhoto } from "./imageSources";
import { post, takePicture, token, type FoundPicture } from "./pictureSearch";
import { licenseNames, type AssetCredit } from "./smartFill";
import { useEscapeToClose } from "./useEscape";

// 找圖片: one place for every picture source, for one frame. Each source follows its own terms
// (server/imageProviders.ts). Results are ranked for the frame's shape; choosing one places it in
// the frame (its drawn shape stays; crop and focus as usual) with its credit, as one undo step.
// Only sources that are set up are shown.

type Tab = "openverse" | "unsplash" | "logo" | "ai" | "upload";
const ratios = ["21:9", "16:9", "3:2", "4:3", "1:1", "4:5", "3:4", "9:16"] as const;
const closestRatio = (w: number, h: number) => ratios.reduce((best, r) => { const [a, b] = r.split(":").map(Number); const [x, y] = best.split(":").map(Number); return Math.abs(Math.log(a / b / (w / h))) < Math.abs(Math.log(x / y / (w / h))) ? r : best; }, "3:2" as (typeof ratios)[number]);
const englishWords = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ,'-]/g, " ").replace(/\s+/g, " ").trim();
const failText = (e: unknown) => {
  const code = e instanceof GenerationError ? e.code : "UNAVAILABLE";
  return code === "LIMIT" ? "這個來源暫時限制查詢，請稍後再試" : code === "NOT_CONFIGURED" ? "這個來源還沒設定" : code === "REFUSED" ? "這個描述不能生成，請換個說法" : "現在連不上，請稍後再試";
};

export function ImagePicker({ frame, query, alt, kind, onPlace, onUpload, onClose }: {
  frame: { w: number; h: number };
  /** English search words from the picture's brief, when there is one. */
  query?: string;
  alt: string;
  /** A logo or icon frame starts on the logo tab and asks for a transparent picture. */
  kind?: "photo" | "logo";
  onPlace: (ref: string, credit: AssetCredit, note: string) => void;
  onUpload: () => void;
  onClose: () => void;
}) {
  useEscapeToClose(onClose);
  const [ready, setReady] = useState<Providers | null>(null);
  const [tab, setTab] = useState<Tab>(kind === "logo" ? "logo" : "openverse");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [words, setWords] = useState(englishWords(query ?? ""));
  const [open, setOpen] = useState<{ list: FoundPicture[]; skip: number } | null>(null);
  const [photos, setPhotos] = useState<UnsplashPhoto[] | null>(null);
  const [brandWords, setBrandWords] = useState("");
  const [brands, setBrands] = useState<(Brand & { real: boolean | null })[] | null>(null);
  const [prompt, setPrompt] = useState(alt);
  const [quality, setQuality] = useState<"low" | "medium">("low");
  const [transparent, setTransparent] = useState(kind === "logo");
  const [confirming, setConfirming] = useState(false);
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let live = true;
    readProviders().then((p) => { if (live) setReady(p); }).catch(() => { if (live) setReady({ openverse: { access: "anonymous" }, unsplash: false, logos: { show: false, search: false }, images: null }); });
    first.current?.focus();
    return () => { live = false; };
  }, []);
  const tabs: [Tab, string][] = [
    ["openverse", "免費圖庫"],
    ...(ready?.unsplash ? [["unsplash", "Unsplash"] as [Tab, string]] : []),
    ...(ready?.logos.show ? [["logo", "品牌標誌"] as [Tab, string]] : []),
    ...(ready?.images ? [["ai", "AI 生成"] as [Tab, string]] : []),
    ["upload", "上傳"],
  ];
  const shown = tabs.some(([t]) => t === tab) ? tab : "openverse";
  const run = async (what: string, job: () => Promise<void>) => { setBusy(what); setNote(""); try { await job(); } catch (e) { setNote(failText(e)); } finally { setBusy(""); } };

  const searchOpen = (skip = 0) => run("search", async () => {
    if (englishWords(words).length < 2) { setNote("請用英文關鍵字搜尋，例如 coffee cup"); return; }
    const answer = await post<{ pictures?: FoundPicture[] }>("/api/generation/assets/search", { query: englishWords(words).slice(0, 80), ratio: closestRatio(frame.w, frame.h), style: kind === "logo" ? "graphic" : "photo", look: [], skip }, await token());
    const list = answer.pictures ?? [];
    setOpen({ list: skip ? [...(open?.list ?? []), ...list] : list, skip });
    if (!list.length) setNote(skip ? "沒有更多夠合適的圖片" : "沒找到夠合適的圖片，換個關鍵字試試");
  });
  const placeOpen = (p: FoundPicture) => run("place", async () => {
    const got = await takePicture(p.id);
    onPlace(got.ref, got.credit, `已放入 ${licenseNames[p.license]} 圖片（Openverse）`);
  });
  const searchPhotos = () => run("search", async () => {
    if (englishWords(words).length < 2) { setNote("請用英文關鍵字搜尋，例如 coffee cup"); return; }
    const r = frame.w / frame.h;
    const list = await searchUnsplash(englishWords(words).slice(0, 80), r > 1.2 ? "landscape" : r < 0.83 ? "portrait" : "squarish");
    setPhotos(rankForFrame(list, frame));
    if (!list.length) setNote("沒找到，換個關鍵字試試");
  });
  const placePhoto = (p: UnsplashPhoto) => run("place", async () => {
    const got = await useUnsplash(p.id);
    onPlace(got.ref, got.credit, `已放入 ${p.photographer} 在 Unsplash 的照片；網站會標示攝影者`);
  });
  const findBrands = () => run("search", async () => {
    const w = brandWords.trim().toLowerCase();
    if (!w) return;
    // A domain is looked up directly; a name needs brand search (when set up).
    const list: Brand[] = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(w) ? [{ name: w, ...(await logoFor(w)) }] : ready?.logos.search ? await searchBrands(w) : [];
    if (!list.length) { setNote(ready?.logos.search ? "沒找到這個品牌" : "請輸入品牌的網域，例如 example.com"); setBrands([]); return; }
    setBrands(list.map((b) => ({ ...b, real: null })));
    const checked = await Promise.all(list.map(async (b) => ({ ...b, real: await logoExists(b.imageUrl) })));
    setBrands(checked);
    if (!checked.some((b) => b.real)) setNote("Logo.dev 沒有這個品牌的真正標誌，不會用自動產生的字母圖代替");
  });
  const estimate = ready?.images?.estimates[`${imageSizeFor(frame.w, frame.h)}:${quality}`] ?? 0;
  const generate = () => run("generate", async () => {
    const got = await generatePicture({ prompt: prompt.trim(), size: imageSizeFor(frame.w, frame.h), quality, background: transparent ? "transparent" : "opaque", confirmedUsd: estimate });
    setConfirming(false);
    onPlace(got.ref, got.credit, `已放入 AI 生成的圖片（約 US$${got.costUsd.toFixed(3)}）`);
  });

  return (
    <div className="image-picker" role="dialog" aria-label="找圖片">
      <div className="image-picker-head">
        <h2>找圖片</h2>
        <small>相框 {frame.w}×{frame.h}，放入後保留這個比例，可再調整裁切與焦點</small>
        <button type="button" className="icon-close" aria-label="關閉" onClick={onClose}><svg className="x-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
      </div>
      <div className="picker-tabs" role="tablist" aria-label="圖片來源">
        {tabs.map(([t, label], i) => (
          <button key={t} ref={i === 0 ? first : undefined} type="button" role="tab" aria-selected={shown === t} tabIndex={shown === t ? 0 : -1}
            onClick={() => { setTab(t); setNote(""); }}
            onKeyDown={(e) => { if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return; const n = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length][0]; setTab(n); (e.currentTarget.parentElement!.children[tabs.findIndex(([x]) => x === n)] as HTMLElement).focus(); }}>
            {label}
          </button>
        ))}
      </div>
      <div className="image-picker-body" role="tabpanel">
        {shown === "openverse" && <>
          <form className="picker-search" onSubmit={(e) => { e.preventDefault(); void searchOpen(); }}>
            <input aria-label="英文關鍵字" placeholder="英文關鍵字，例如 pour over coffee" value={words} onChange={(e) => setWords(e.target.value)} />
            <button type="submit" disabled={!!busy}>{busy === "search" ? "搜尋中…" : "搜尋"}</button>
          </form>
          <p className="picker-source">CC0 與公有領域圖片，可自由使用與修改；依相框比例與解析度排序。</p>
          {open && open.list.length > 0 && <ul className="picker-grid" aria-label="圖庫結果">
            {open.list.map((p) => (
              <li key={p.id}>
                <button type="button" disabled={!!busy} onClick={() => void placeOpen(p)} aria-label={`使用 ${p.title}`}>
                  <img src={openverseThumb(p)} alt="" loading="lazy" referrerPolicy="no-referrer" />
                </button>
                <small>{p.creator ?? p.title}・{licenseNames[p.license]}・{p.width}×{p.height}</small>
              </li>
            ))}
          </ul>}
          {open && open.list.length > 0 && open.list.length < 18 && <button type="button" className="picker-more" disabled={!!busy} onClick={() => void searchOpen(open.list.length)}>更多</button>}
        </>}
        {shown === "unsplash" && <>
          <form className="picker-search" onSubmit={(e) => { e.preventDefault(); void searchPhotos(); }}>
            <input aria-label="英文關鍵字" placeholder="英文關鍵字，例如 morning cafe" value={words} onChange={(e) => setWords(e.target.value)} />
            <button type="submit" disabled={!!busy}>{busy === "search" ? "搜尋中…" : "搜尋"}</button>
          </form>
          <p className="picker-source">Unsplash 授權：可免費用於網站。照片從 Unsplash 載入，網站底部會標示攝影者。</p>
          {photos && photos.length > 0 && <ul className="picker-grid" aria-label="Unsplash 結果">
            {photos.map((p) => (
              <li key={p.id}>
                <button type="button" disabled={!!busy} onClick={() => void placePhoto(p)} aria-label={`使用 ${p.photographer} 的照片`} style={{ background: p.color ?? undefined }}>
                  <img src={p.thumbUrl} alt={p.alt} loading="lazy" referrerPolicy="no-referrer" />
                </button>
                <small><a href={p.photographerUrl} target="_blank" rel="noopener noreferrer">{p.photographer}</a>・{p.width}×{p.height}</small>
              </li>
            ))}
          </ul>}
        </>}
        {shown === "logo" && <>
          <form className="picker-search" onSubmit={(e) => { e.preventDefault(); void findBrands(); }}>
            <input aria-label={ready?.logos.search ? "品牌名稱或網域" : "品牌網域"} placeholder={ready?.logos.search ? "品牌名稱或網域" : "品牌網域，例如 example.com"} value={brandWords} onChange={(e) => setBrandWords(e.target.value)} />
            <button type="submit" disabled={!!busy}>{busy === "search" ? "查詢中…" : "查詢"}</button>
          </form>
          <p className="picker-source">品牌自己的標誌，用來辨識品牌（不代表合作或背書）。網站底部會註明 Logos provided by Logo.dev。</p>
          {brands && brands.length > 0 && <ul className="picker-grid picker-logos" aria-label="品牌標誌">
            {brands.map((b) => (
              <li key={b.domain}>
                <button type="button" disabled={!!busy || b.real !== true} onClick={() => { const got = logoCredit(b); onPlace(got.ref, got.credit, `已放入 ${b.name} 的標誌`); }} aria-label={`使用 ${b.name} 的標誌`}>
                  {b.real === false ? <span>沒有真正的標誌</span> : <img src={b.imageUrl} alt="" referrerPolicy="no-referrer" />}
                </button>
                <small>{b.name}・{b.domain}</small>
              </li>
            ))}
          </ul>}
        </>}
        {shown === "ai" && ready?.images && <>
          <label className="field">想要的畫面<textarea aria-label="想要的畫面" rows={3} maxLength={600} value={prompt} onChange={(e) => { setPrompt(e.target.value); setConfirming(false); }} /></label>
          <div className="picker-options">
            <label><input type="radio" name="picker-quality" checked={quality === "low"} onChange={() => { setQuality("low"); setConfirming(false); }} />快速草圖</label>
            <label><input type="radio" name="picker-quality" checked={quality === "medium"} onChange={() => { setQuality("medium"); setConfirming(false); }} />一般品質</label>
            <label><input type="checkbox" checked={transparent} onChange={(e) => { setTransparent(e.target.checked); setConfirming(false); }} />透明背景</label>
          </div>
          <p className="picker-source">{imageSizeFor(frame.w, frame.h)}・{ready.images.model}・每張最多約 US$ {estimate.toFixed(3)}，失敗也會計入，不會自動重試。不使用真人肖像或他人商標。</p>
          {!confirming
            ? <button type="button" className="primary" disabled={!!busy || prompt.trim().length < 8} onClick={() => setConfirming(true)}>生成一張</button>
            : <div className="picker-confirm" role="group" aria-label="確認費用">
                <span>會用掉 1 次 AI，最多約 US$ {estimate.toFixed(3)}</span>
                <button type="button" onClick={() => setConfirming(false)}>取消</button>
                <button type="button" className="primary" disabled={!!busy} onClick={() => void generate()}>{busy === "generate" ? "生成中…" : "確認生成"}</button>
              </div>}
        </>}
        {shown === "upload" && <>
          <p className="picker-source">你自己的照片或標誌：PNG 或 JPEG，最多 5 MB。PNG 會保留透明背景。</p>
          <button type="button" className="primary" onClick={onUpload}>選擇檔案</button>
        </>}
        {busy === "place" && <p role="status">正在放入…</p>}
        {note && <p className="picker-note" role="status">{note}</p>}
      </div>
    </div>
  );
}
