import { assetProviders } from "./assetProviders";
import type { AssetBrief } from "./smartFill";

const roleWords: Record<AssetBrief["role"], string> = { hero: "首屏主圖", brand: "品牌", product: "商品", space: "空間", illustration: "插畫", texture: "質感", decoration: "裝飾", "portfolio-cover": "作品封面", gallery: "相簿", people: "人物", icon: "圖示" };
const styleWords: Record<AssetBrief["style"], string> = { photo: "照片", illustration: "插畫", graphic: "圖形" };

/** The picture the AI said this frame needs (智慧補全), and where such a picture can come from. */
export function ImageBriefCard({ brief, onPickPhoto }: { brief: AssetBrief; onPickPhoto: () => void }) {
  const rows: [string, string][] = [
    ["用途", `${roleWords[brief.role]}・${styleWords[brief.style]}`],
    ["畫面", brief.subject], ["方向", brief.direction], ["色調", brief.color], ["光線", brief.light], ["材質", brief.material],
    ["比例", brief.ratio], ["電腦裁切", brief.crop], ["手機裁切", brief.mobileCrop], ["一致性", brief.consistency], ["避免", brief.avoid],
  ];
  return (
    <section className="image-brief" aria-label="AI 的圖片需求">
      <h3>AI 的圖片需求</h3>
      {brief.mustBeReal && <p className="image-brief-real">這是真實的商品、店面、人或作品，請放你自己的照片，不能用 AI 圖代替。</p>}
      <dl>{rows.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <ul className="asset-providers" aria-label="圖片來源">
        {assetProviders.map((p) => (
          <li key={p.id} className={p.ready ? "ready" : "off"}>
            <b>{p.name}</b>{p.ready ? "" : "（尚未設定）"}
            <span>{p.purpose}</span>
            {p.ready ? <button type="button" onClick={onPickPhoto}>上傳照片</button> : <details><summary>需要什麼</summary><p>{p.service}；{p.cost}；{p.permissions}。替代做法：{p.alternative}</p></details>}
          </li>
        ))}
      </ul>
    </section>
  );
}
