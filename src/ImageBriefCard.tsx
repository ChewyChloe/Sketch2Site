import { useState } from "react";
import { assetProviders } from "./assetProviders";
import { searchPictures, takePicture, pictureQuery, type FoundPicture } from "./pictureSearch";
import { GenerationError } from "./generation";
import { licenseNames, type AssetBrief, type AssetCredit } from "./smartFill";

const roleWords: Record<AssetBrief["role"], string> = { hero: "首屏主圖", brand: "品牌", product: "商品", space: "空間", illustration: "插畫", texture: "質感", decoration: "裝飾", "portfolio-cover": "作品封面", gallery: "相簿", people: "人物", icon: "圖示" };

/**
 * 智慧補全 for one picture frame: the picture first, then 重新推薦 / 上傳 and one line of source.
 * Licensed pictures come from Openverse (CC0 or public domain); the brief's details stay folded.
 * A frame that must show the author's real shop, product, person or work gets no stand-in.
 */
export function ImageBriefCard({ brief, alt, src, credit, own, onUpload, onPlace }: {
  brief: AssetBrief; alt: string;
  /** What the frame shows now (a URL), or null for an empty frame. */
  src: string | null;
  credit?: AssetCredit;
  /** The picture is the author's own upload. */
  own: boolean;
  onUpload: () => void;
  onPlace: (ref: string, credit: AssetCredit) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [seen, setSeen] = useState<{ list: FoundPicture[]; next: number; skip: number }>({ list: [], next: 0, skip: 0 });
  const canSearch = !brief.mustBeReal && !!pictureQuery(brief);
  const recommend = async () => {
    setBusy(true); setNote("");
    try {
      let { list, next, skip } = seen;
      // Skip the picture in the frame now; ask for more when the three in hand are used.
      while (list[next]?.id === credit?.id) next++;
      if (next >= list.length) { skip = list.length ? skip + 3 : 0; list = await searchPictures(brief, skip); next = 0; while (list[next]?.id === credit?.id) next++; }
      const pick = list[next];
      if (!pick) { setNote("沒找到其他夠合適的圖片"); setSeen({ list: [], next: 0, skip: 0 }); return; }
      const got = await takePicture(pick.id);
      setSeen({ list, next: next + 1, skip });
      onPlace(got.ref, got.credit);
    } catch (e) {
      setNote(e instanceof GenerationError && e.code === "LIMIT" ? "圖庫暫時限制查詢，請稍後再試" : "現在找不到圖片，可以先上傳自己的");
    } finally { setBusy(false); }
  };
  const later = assetProviders.filter((p) => !p.ready);
  const sourceLine = own ? "你的照片" : credit ? null : src ? "內建示意圖" : "還沒有圖片";
  return (
    <section className="image-fill" aria-label="圖片補全">
      <figure className="image-fill-preview">
        {src ? <img src={src} alt={alt} /> : <span className="image-fill-empty">{alt}</span>}
        <figcaption>
          {sourceLine ?? <>
            <a href={credit!.landingUrl} target="_blank" rel="noopener noreferrer">{credit!.creator ?? credit!.title}</a>
            ・{licenseNames[credit!.license]}・Openverse
          </>}
        </figcaption>
      </figure>
      {brief.mustBeReal && !own && <p className="image-fill-real">這裡請放你自己的照片。</p>}
      <div className="image-fill-actions">
        {canSearch && <button type="button" className={src ? "" : "primary"} disabled={busy} onClick={() => void recommend()}>{busy ? "正在找…" : src ? "重新推薦" : "找一張圖"}</button>}
        <button type="button" onClick={onUpload}>{src ? "更換圖片" : "上傳圖片"}</button>
      </div>
      {note && <p className="image-fill-note" role="status">{note}</p>}
      <details className="image-fill-advanced">
        <summary>進階設定</summary>
        <dl>
          {([["用途", roleWords[brief.role]], ["畫面", brief.subject], ["比例", brief.ratio], ["感覺", brief.direction], ["裁切", brief.crop], ["搜尋字", brief.query ?? ""]] as const).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
        <p className="image-fill-off">其他圖庫與 AI 生圖尚未開通：{later.map((p) => p.name).join("、")}。</p>
      </details>
    </section>
  );
}
