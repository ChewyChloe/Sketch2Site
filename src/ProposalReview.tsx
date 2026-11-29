import type { SavedProposal } from "./proposals";
import { factLabels } from "./smartFill";

/**
 * 自由創作: each AI-proposed section with why, its text, and add / skip. Nothing is added unasked.
 * Kept with the project: waiting ones first, ones that no longer fit say why, skipped ones can be
 * brought back. One that was added does not show (undo it and it comes back here).
 */
export function ProposalReview({ proposals, onAccept, onReject, onRestore, onClose }: { proposals: SavedProposal[]; onAccept: (p: SavedProposal) => void; onReject: (p: SavedProposal) => void; onRestore: (p: SavedProposal) => void; onClose: () => void }) {
  const waiting = proposals.filter((p) => p.status === "pending" || p.status === "stale");
  const skipped = proposals.filter((p) => p.status === "rejected");
  return (
    <aside className="proposal-review" role="dialog" aria-label="AI 提議新增的區塊">
      <div className="proposal-head">
        <h2>AI 提議新增的區塊</h2>
        <button type="button" aria-label="稍後再看" onClick={onClose}><svg className="x-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
      </div>
      {waiting.length ? <p>還沒加入草稿。加入後會放在頁面最後，可以拖到想要的位置，也能用復原拿掉。</p> : <p>目前沒有等你決定的提議。</p>}
      <ol>
        {waiting.map((p) => (
          <li key={p.id} aria-label={"提議：" + p.label} data-status={p.status}>
            <b>{p.label}</b>
            <span className="proposal-why">{p.why}</span>
            <ul className="proposal-texts" aria-label="內容預覽">
              {p.nodes.filter((n) => n.type !== "image").map((n) => <li key={n.id} className={"proposal-" + n.type}>{n.content}</li>)}
              {p.nodes.some((n) => n.type === "image") && <li className="proposal-image">{p.nodes.filter((n) => n.type === "image").length} 個空相框（放你自己的照片）</li>}
            </ul>
            {p.pending.length > 0 && <span className="proposal-note">待確認：{p.pending.map((k) => factLabels[k]).join("、")}</span>}
            {p.refused > 0 && <span className="proposal-note">{p.refused} 段文字太長或寫了沒提供的資訊，保留範本文字</span>}
            {p.status === "stale" && <span className="proposal-note" role="status">不再適用：{p.staleReason}</span>}
            <div className="proposal-actions">
              <button type="button" onClick={() => onReject(p)}>不要</button>
              {p.status === "pending" && <button type="button" className="primary" onClick={() => onAccept(p)}>加入草稿</button>}
            </div>
          </li>
        ))}
      </ol>
      {skipped.length > 0 && (
        <details className="proposal-skipped">
          <summary>略過的提議（{skipped.length}）</summary>
          <ul>
            {skipped.map((p) => <li key={p.id}><span>{p.label}</span><button type="button" onClick={() => onRestore(p)}>放回</button></li>)}
          </ul>
        </details>
      )}
    </aside>
  );
}
