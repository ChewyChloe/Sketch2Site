import { useState } from "react";
import { assetProviders, recommendBuiltIn } from "./assetProviders";
import type { AssetBrief } from "./smartFill";

const roleWords: Record<AssetBrief["role"], string> = { hero: "首屏主圖", brand: "品牌", product: "商品", space: "空間", illustration: "插畫", texture: "質感", decoration: "裝飾", "portfolio-cover": "作品封面", gallery: "相簿", people: "人物", icon: "圖示" };

/**
 * 智慧補全 for one picture frame: the picture first, then a few actions. The brief the AI wrote
 * (direction, light, crop…) stays in 進階設定; the author does not have to read it. Only real
 * sources are offered: the author's upload and the built-in library. Licensed search and AI
 * pictures are shown as not set up, never faked.
 */
export function ImageBriefCard({ brief, alt, src, source, onUpload, onUse }: {
  brief: AssetBrief; alt: string;
  /** What the frame shows now (a URL), or null for an empty frame. */
  src: string | null;
  source: "own" | "built-in" | "empty";
  onUpload: () => void;
  onUse: (asset: string) => void;
}) {
  // A real shop, product, person or work: no stand-in picture is suggested.
  const picks = brief.mustBeReal ? [] : recommendBuiltIn([brief.subject, alt, brief.direction, roleWords[brief.role]].join(" "));
  const [n, setN] = useState(0);
  const pick = picks.length ? picks[n % picks.length] : null;
  const showing = src ?? (pick ? import.meta.env.BASE_URL + pick.src.slice(1) : null);
  const offSources = assetProviders.filter((p) => !p.ready);
  const sourceText = source === "own" ? "你的照片" : source === "built-in" ? "內建圖庫示意圖，上線前可換成自己的照片" : pick ? "推薦：" + pick.label + "（內建圖庫，還沒放入）" : "還沒有圖片";
  return (
    <section className="image-fill" aria-label="圖片補全">
      <figure className={"image-fill-preview" + (src ? "" : " suggested")}>
        {showing ? <img src={showing} alt={src ? alt : "推薦的圖片：" + (pick?.label ?? "")} /> : <span className="image-fill-empty">{alt}</span>}
        <figcaption>{sourceText}</figcaption>
      </figure>
      {brief.mustBeReal && source !== "own" && <p className="image-fill-real">這裡請放你自己的照片。</p>}
      <div className="image-fill-actions">
        {!src && pick && <button type="button" className="primary" onClick={() => onUse(pick.src)}>使用這張</button>}
        <button type="button" onClick={onUpload}>{src ? "更換圖片" : "上傳圖片"}</button>
        {picks.length > 1 && <button type="button" onClick={() => setN((v) => v + 1)}>重新推薦</button>}
      </div>
      <div className="image-fill-off">圖庫搜尋、AI 生圖：尚未開通。
        <details><summary>需要什麼</summary>
          <ul>{offSources.map((p) => <li key={p.id}><b>{p.name}</b>：{p.service}；{p.cost}。替代做法：{p.alternative}</li>)}</ul>
        </details>
      </div>
      <details className="image-fill-advanced">
        <summary>進階設定</summary>
        <dl>
          {([["用途", roleWords[brief.role]], ["畫面", brief.subject], ["比例", brief.ratio], ["感覺", brief.direction], ["裁切", brief.crop]] as const).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </details>
    </section>
  );
}
