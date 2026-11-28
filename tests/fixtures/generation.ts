import { outlineOf } from "../../src/outline";
export { generationFixtures } from "../../src/demoFixtures";
import type { Layout, LayoutV1 } from "../../src/generation";
import type { Intent, LayoutProvider } from "../../server/provider";
// Test-only planner, never imported by the production API. It is not evidence of AI quality.
export function mockLayout(intent: Intent): LayoutV1 {
  return {
    version: 1,
    typography: intent.canvas.constraints.includes("typography:serif")
      ? "serif"
      : "sans",
    theme: "neutral",
    sections: intent.candidateGroups.map((group) => ({
      layout: group.length > 1 ? "grid" : "stack",
      columns: Math.min(group.length, 3) as 1 | 2 | 3,
      gap: "large",
      items: group.map((id) => {
        const node = intent.canvas.nodes.find((n) => n.id === id)!;
        return {
          sourceId: id,
          presentation: node.type === "text" ? "paragraph" : node.type,
          headingLevel: 1,
          width: node.type === "image" ? "narrow" : "full",
          align: "start",
          tone: node.type === "card" ? "soft" : "plain",
        };
      }),
    })),
  };
}
export const mockProvider: LayoutProvider = {
  async generate(intent) {
    return { layout: mockLayout(intent), inputTokens: 250, outputTokens: 400 };
  },
  // Deterministic stand-in for copy suggestions (test server only).
  async suggestCopy(input) {
    const base = input.text.replace(/\s+/g, " ").slice(0, input.kind === "button" ? 6 : 20);
    return { options: [`${base}（建議一）`, `${base}（建議二）`, `看看 https://evil.example`, base], inputTokens: 120, outputTokens: 60 };
  },
  // Web inspiration and the AI critic: deterministic stand-ins (test server only, not evidence of AI quality).
  async searchInspiration() {
    return {
      keywords: ["neighborhood cafe website", "coffee roaster web design"],
      cases: [
        { url: "https://cafe-one.example.com/", title: "Cafe One", why: "安靜的照片與窄欄", host: "cafe-one.example.com" },
        { url: "https://roaster-two.example.net/work", title: "Roaster Two", why: "大字與單色", host: "roaster-two.example.net" },
        { url: "https://studio-three.example.org/", title: "Studio Three", why: "雜誌式排版", host: "studio-three.example.org" },
      ],
      searchCalls: 1, inputTokens: 900, outputTokens: 200,
    };
  },
  async analyseInspiration(images) {
    const looks = [
      { composition: "editorial-column", focal: "photo", typeFamily: "serif", typeScale: "modest", space: "airy", colorMode: "duo", lightness: "light", imageRatio: "landscape", interaction: ["reveal-on-scroll"], pattern: "窄欄配大照片" },
      { composition: "type-led", focal: "headline", typeFamily: "sans", typeScale: "huge", space: "dense", colorMode: "mono", lightness: "dark", imageRatio: "portrait", interaction: ["marquee"], pattern: "超大字壓住版面" },
      { composition: "split-image-right", focal: "photo", typeFamily: "serif", typeScale: "large", space: "balanced", colorMode: "duo", lightness: "light", imageRatio: "landscape", interaction: ["none-visible"], pattern: "左文右圖穩定好讀" },
    ] as const;
    return { cases: images.map((im, i) => ({ n: im.n, relevance: 3 - (i % 2), ...looks[i % 3], interaction: [...looks[i % 3].interaction] })), inputTokens: 600, outputTokens: 300 };
  },
  async critique(_image, page) {
    const [hero, second] = page.sections;
    const sc = (score: number, note: string) => ({ score, note });
    return { answer: { overall: "照片有氣氛，但段落節奏太平", scores: { artDirection: sc(3, "方向清楚但個性弱"), composition: sc(3, "首屏重心在照片"), typography: sc(3, "標題字距可再收"), imagery: sc(4, "照片色調一致"), rhythm: sc(2, "段落同色"), genericAI: sc(3, "卡片略制式"), referenceFidelity: sc(3, "沒有參考") }, advice: [{ kind: "photo-treatment", change: "保留照片原色，只降低飽和度" }], findings: [
      { issue: "flat-rhythm", targetId: second?.id ?? hero.id, fix: "change-tone", why: "連續同色，換個底色分段" },
      { issue: "weak-focus", targetId: hero.id, fix: "none", why: "首屏第一眼不夠明確" },
    ] }, inputTokens: 700, outputTokens: 150 };
  },
};

/** A valid outline refinement for the real-provider adapter tests (keeps the local plan's order). */
// Three directions as the model returns them (test fixture, not evidence of AI quality).
export const mockDirections = [
  { name: "海洋整齊", why: "整齊清楚，一眼看懂", concept: "none", theme: "ocean", composition: "tidy" },
  { name: "雜誌大字", why: "大字當主角，黑白克制", concept: "none", theme: "mono", composition: "editorial" },
  { name: "研究檔案", why: "像一份研究檔案，編號清楚", concept: "archive", theme: "classic", composition: "tidy" },
] as const;
export function mockRefine(intent: { canvas: Parameters<typeof outlineOf>[0] }) {
  const outline = outlineOf(intent.canvas);
  return {
    theme: "ocean",
    concept: "none",
    directions: mockDirections,
    nav: outline.sections.length >= 3,
    order: outline.sections.map((s) => s.i),
    sections: outline.sections.map((s) => ({ i: s.i, role: s.role, layout: s.layout, columns: s.columns, tone: "soft" })),
  };
}
