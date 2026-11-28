import type { BuiltProposal } from "./proposals";
import { factLabels } from "./smartFill";

/** 自由創作: each AI-proposed section, with why, its text, and add / skip. Nothing is added unasked. */
export function ProposalReview({ proposals, onAccept, onReject, onClose }: { proposals: BuiltProposal[]; onAccept: (p: BuiltProposal) => void; onReject: (p: BuiltProposal) => void; onClose: () => void }) {
  return (
    <aside className="proposal-review" role="dialog" aria-label="AI 提議新增的區塊">
      <div className="proposal-head">
        <h2>AI 提議新增的區塊</h2>
        <button type="button" aria-label="稍後再看" onClick={onClose}><svg className="x-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
      </div>
      <p>還沒加入草稿。加入後會放在頁面最後，可以拖到想要的位置，也能用復原拿掉。</p>
      <ol>
        {proposals.map((p) => (
          <li key={p.key} aria-label={"提議：" + p.label}>
            <b>{p.label}</b>
            <span className="proposal-why">{p.why}</span>
            <ul className="proposal-texts" aria-label="內容預覽">
              {p.nodes.filter((n) => n.type !== "image").map((n) => <li key={n.id} className={"proposal-" + n.type}>{n.content}</li>)}
              {p.nodes.some((n) => n.type === "image") && <li className="proposal-image">{p.nodes.filter((n) => n.type === "image").length} 個空相框（放你自己的照片）</li>}
            </ul>
            {p.pending.length > 0 && <span className="proposal-note">待確認：{p.pending.map((k) => factLabels[k]).join("、")}</span>}
            {p.refused > 0 && <span className="proposal-note">{p.refused} 段文字太長或寫了沒提供的資訊，保留範本文字</span>}
            <div className="proposal-actions">
              <button type="button" onClick={() => onReject(p)}>不要</button>
              <button type="button" className="primary" onClick={() => onAccept(p)}>加入草稿</button>
            </div>
          </li>
        ))}
      </ol>
    </aside>
  );
}
