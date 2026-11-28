import { z } from "zod";
import { allSections, type PageNode, type PageSpec } from "./pageSpec";
import type { CriticFinding, CriticResult } from "./visualCritic";
import { InspirationHintsSchema } from "./inspiration";

// Visual Critic, AI pass. The free local critic (visualCritic.ts) measures proportions; this one
// lets a vision model look at a picture of the page as drawn and judge it like an art director.
// The model may only name problems from a fixed list and pick a target from the page's own
// parts; trusted code turns each choice into an ordinary set-style patch. Locked sections are
// never touched, nothing is rewritten, and the fixes are applied once, in one undo step.

// What an art director judges, not only technical problems (each scored 1 to 5 with a note).
export const criticDimensions = ["artDirection", "composition", "typography", "imagery", "rhythm", "genericAI", "referenceFidelity"] as const;
export const criticDimensionLabels: Record<(typeof criticDimensions)[number], string> = {
  artDirection: "藝術方向與品牌個性", composition: "構圖原創性與視覺重心", typography: "中文字體與排版",
  imagery: "圖片、配色與材質一致", rhythm: "留白與跨區節奏", genericAI: "避開制式 AI 網站感", referenceFidelity: "忠於選定的參考案例",
};
export const criticIssues = ["crowded", "too-sparse", "line-too-long", "flat-rhythm", "weak-contrast", "misaligned", "weak-focus", "action-hidden", "weak-brand", "generic-ai-look", "photo-texture-lost", "type-quality", "reference-drift"] as const;
export const criticFixes = ["more-gap", "less-gap", "more-padding", "less-padding", "narrow-text", "change-tone", "accent-tone", "align-start", "align-center", "none"] as const;
// Kinds of change the AI may recommend that no patch can express today (recorded, never faked).
export const adviceKinds = ["photo-treatment", "type-system", "composition", "color-palette", "brand-mark", "mobile-layout", "content", "other"] as const;

const score = z.object({ score: z.number().int().min(1).max(5), note: z.string().trim().min(2).max(80) }).strict();
export const CriticAnswerSchema = z.object({
  overall: z.string().trim().min(2).max(120),
  scores: z.object(Object.fromEntries(criticDimensions.map((d) => [d, score])) as Record<(typeof criticDimensions)[number], typeof score>).strict(),
  findings: z.array(z.object({
    issue: z.enum(criticIssues),
    targetId: z.string().max(80),
    fix: z.enum(criticFixes),
    why: z.string().trim().min(2).max(80),
  }).strict()).max(6),
  advice: z.array(z.object({
    kind: z.enum(adviceKinds),
    change: z.string().trim().min(2).max(100),
  }).strict()).max(6),
}).strict();
export type CriticAnswer = z.infer<typeof CriticAnswerSchema>;

const jpegUrl = z.string().regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/).max(1_200_000);
export const CriticRequestSchema = z.object({
  requestId: z.string().uuid(),
  // The page as drawn at the width on screen; a phone picture may be added.
  image: jpegUrl,
  mobile: jpegUrl.optional(),
  page: z.unknown(),
  // What the author chose from real websites (brief.inspiration), to judge fidelity.
  references: InspirationHintsSchema.optional(),
}).strict();

/** The AI pass also returns scores and advice; advice that no patch can express is kept as advice. */
export type AiCriticResult = CriticResult & {
  scores: CriticAnswer["scores"];
  advice: { kind: (typeof adviceKinds)[number]; change: string; applied: false; reason: string }[];
};
const adviceLimit: Record<(typeof adviceKinds)[number], string> = {
  "photo-treatment": "照片處理寫在美術方向（artDirection.detail），目前沒有修改它的 Patch",
  "type-system": "字體系統寫在美術方向與品牌設定，目前沒有修改它的 Patch",
  composition: "構圖寫在頁面層（compose），目前沒有修改它的 Patch",
  "color-palette": "配色來自主題與品牌色，Patch 只能換整個主題，不能細調",
  "brand-mark": "品牌字標由美術方向決定，目前沒有修改它的 Patch",
  "mobile-layout": "手機版型寫在美術方向，目前沒有修改它的 Patch",
  content: "內容文字要作者確認，AI 看畫面不改寫內容",
  other: "沒有對應的 Patch",
};

export const issueTitle: Record<(typeof criticIssues)[number], string> = {
  crowded: "太擠", "too-sparse": "太空", "line-too-long": "一行太長", "flat-rhythm": "段落節奏太平",
  "weak-contrast": "對比不夠", misaligned: "沒有對齊", "weak-focus": "第一眼沒有重點", "action-hidden": "行動按鈕不明顯",
  "weak-brand": "品牌個性不足", "generic-ai-look": "像制式 AI 網站", "photo-texture-lost": "照片質感被破壞", "type-quality": "中文排版不夠精緻", "reference-drift": "偏離選定的參考",
};

const fixPayload: Record<Exclude<(typeof criticFixes)[number], "none">, (n: PageNode) => Record<string, string> | null> = {
  "more-gap": () => ({ gap: "large" }),
  "less-gap": () => ({ gap: "small" }),
  "more-padding": () => ({ padding: "large" }),
  "less-padding": () => ({ padding: "small" }),
  "narrow-text": (n) => (n.type === "paragraph" || n.type === "stack" ? { width: "narrow" } : null),
  "change-tone": (n) => ({ tone: n.style.tone === "soft" ? "plain" : "soft" }),
  "accent-tone": (n) => (n.type === "button" || n.type === "section" ? { tone: "accent" } : null),
  "align-start": () => ({ align: "start" }),
  "align-center": () => ({ align: "center" }),
};

/** The parts the model may point at: sections and their direct content, by id, with a few words. */
export function criticOutline(page: PageSpec) {
  const out: { id: string; kind: string; text?: string }[] = [];
  const walk = (n: PageNode, depth: number) => {
    if (out.length >= 80) return;
    out.push({ id: n.id, kind: n.role ? `${n.type}:${n.role}` : n.type, ...(n.content ? { text: n.content.slice(0, 24) } : {}) });
    if (depth < 3) n.children?.forEach((c) => walk(c, depth + 1));
  };
  page.sections.forEach((s) => walk(s, 0));
  return out;
}

/** Turns the model's choices into findings and set-style patches the page can take. */
export function criticResultFrom(page: PageSpec, answer: CriticAnswer): AiCriticResult {
  const nodes = new Map<string, PageNode>(), sectionOf = new Map<string, PageNode>();
  allSections(page).forEach((s) => { const mark = (n: PageNode) => { nodes.set(n.id, n); sectionOf.set(n.id, s); n.children?.forEach(mark); }; mark(s); });
  const findings: CriticFinding[] = [];
  const patches: CriticResult["patches"] = [];
  const seen = new Set<string>();
  for (const f of answer.findings) {
    const n = nodes.get(f.targetId);
    if (!n || seen.has(f.issue + n.id)) continue;
    seen.add(f.issue + n.id);
    const locked = !!sectionOf.get(n.id)?.lock;
    const payload = f.fix === "none" || locked ? null : fixPayload[f.fix](n);
    const changes = payload && Object.entries(payload).some(([k, v]) => (n.style as Record<string, string>)[k] !== v) ? payload : null;
    if (changes) {
      const existing = patches.find((p) => p.targetId === n.id);
      if (existing) Object.assign(existing.payload, changes);
      else patches.push({ operation: "set-style", targetId: n.id, payload: { ...changes } });
    }
    findings.push({ id: "ai:" + f.issue + ":" + n.id, title: issueTitle[f.issue], why: f.why, targetId: n.id, fixed: !!changes });
  }
  return {
    findings, patches, scores: answer.scores,
    advice: answer.advice.map((a) => ({ ...a, applied: false as const, reason: adviceLimit[a.kind] })),
  };
}
