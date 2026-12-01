import { outlineOf } from "../../src/outline";
import { DesignTokensSchema } from "../../src/designTokens";
import { sectionTokenKeys } from "../../src/designStrategy";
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
    // 智慧補全 stand-in: fixed Mock copy for each blank the outline lists (not AI writing).
    const blanks = (outlineOf(intent.canvas) as { fill?: { blanks: string[] } }).fill?.blanks.map((line) => { const [ref, type] = line.split(" "); return { ref, type }; });
    const words: Record<string, string> = { heading: "Mock 標題：每天一杯", text: "Mock 內文：歡迎坐坐，營業時間［待確認：營業時間］。", button: "看菜單", card: "Mock 卡片\n一句說明" };
    const fill = blanks && {
      fill: blanks.filter((b) => b.type !== "image").map((b) => ({ ref: b.ref, text: words[b.type] ?? "Mock", pending: b.type === "text" ? ["hours" as const] : [] })),
      // The first picture may be a stand-in (a drink); the rest must be the author's own (the shop).
      imageBriefs: blanks.filter((b) => b.type === "image").map((b, i) => (i === 0
        ? { ref: b.ref, alt: "Mock：窗邊的咖啡", role: "hero" as const, subject: "窗邊木桌上的手沖咖啡", style: "photo" as const, ratio: "4:5" as const, look: "安靜自然、暖木色、側光", crop: "杯子在右三分之一", query: "pour over coffee warm wood", mustBeReal: false }
        : { ref: b.ref, alt: "Mock：店裡的座位", role: "space" as const, subject: "店裡的座位", style: "photo" as const, ratio: "3:2" as const, look: "安靜自然", crop: "座位置中", query: "cafe seating interior", mustBeReal: true })),
      // 自由創作 stand-in: one fixed Mock proposal (an FAQ) when the author chose create.
      proposals: intent.canvas.metadata.brief?.mode === "create" ? [{ template: "faq" as const, why: "Mock：先回答訪客最常問的事", texts: ["Mock 常見問題", "第一次來要準備什麼？\n什麼都不用帶。", "可以帶小孩嗎？\n可以，［待確認：兒童規定］。", "怎麼預約？\n［待確認：預約方式］"], pending: ["link" as const] }] : [],
      siteName: null,
    };
    return { layout: mockLayout(intent), ...(fill ? { fill } : {}), inputTokens: 250, outputTokens: 400 };
  },
  // 圈選生成 stand-in (Mock, not AI): fixed plans by area kind. "很多" asks for a bigger area.
  async planRegions(input) {
    const regions = input.regions.map((r) => {
      const base = { n: r.n, grow: null, add: [] as unknown[], change: [] as unknown[], pending: [] as string[] };
      if (r.instruction.includes("很多")) return { ...base, summary: "Mock：需要更大的範圍", grow: { w: Math.min(1440, r.box.w * 2), h: r.box.h * 2, why: "Mock：放不下這麼多卡片" } };
      if (r.kind === "existing") return { ...base, summary: "Mock：置中並加上動畫", change: r.elements.filter((e) => !e.locked).map((e) => ({ ref: e.ref, x: Math.max(0, Math.round((r.box.w - e.w) / 2)), y: e.y, w: e.w, h: e.h, align: "center", motion: "slide-up" })) };
      const half = Math.round(r.box.w * (r.box.w > 600 ? 0.55 : 1)) - 8;
      const add: unknown[] = [
        { type: "heading", x: 0, y: 0, w: half, h: 72, text: "Mock 區塊標題", size: "medium", image: null, motion: "fade-in" },
        { type: "text", x: 0, y: 88, w: half, h: 72, text: "Mock 說明：" + r.instruction.slice(0, 20), size: null, image: null, motion: null },
      ];
      if (r.box.h >= 240) add.push({ type: "button", x: 0, y: 176, w: 160, h: 56, text: "看更多", size: null, image: null, motion: null });
      if (r.box.w > 600) add.push({ type: "image", x: half + 16, y: 0, w: r.box.w - half - 16, h: Math.min(r.box.h, 320), text: "", size: null, image: { alt: "Mock：咖啡杯", role: "product", subject: "桌上的咖啡杯", style: "photo", ratio: "4:3", look: "暖色", crop: "置中", query: "coffee cup", mustBeReal: false }, motion: null });
      return { ...base, summary: r.kind === "mixed" ? "Mock：保留原本內容，補上標題與按鈕" : "Mock：新增標題、說明與圖片", add };
    });
    return { answer: { regions }, inputTokens: 600, outputTokens: 300 };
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
        { url: "https://cafe-one.example.com/", title: "Cafe One", why: "安靜的照片與窄欄", host: "cafe-one.example.com", evidence: "work-site" as const, angle: "same-industry" as const },
        { url: "https://roaster-two.example.net/work", title: "Roaster Two", why: "大字與單色", host: "roaster-two.example.net", evidence: "work-site" as const, angle: "cross-industry" as const },
        { url: "https://studio-three.example.org/", title: "Studio Three", why: "雜誌式排版", host: "studio-three.example.org", evidence: "studio-site" as const, angle: "same-industry" as const },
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
    const q = { composition: 4, focal: 4, typography: 3, imagery: 4, whitespace: 4, colorMaterial: 3, brand: 3, rhythm: 3, interaction: 2, mobile: 3 };
    const principles = [
      [{ text: "照片保留原色讓食物有質感", why: "原色保留材質與食欲感", when: "商品或食物照片", whenNot: "抽象或人像藝術照", dimension: "imageRatio" as const, param: { kind: "photo" as const, value: "natural" } }],
      [{ text: "超大黑體字壓住版面", why: "字本身就是視覺重心", when: "標語短、品牌個性強", whenNot: "文字很多的頁面", dimension: "type" as const, param: { kind: "scale" as const, value: "poster" } }],
      [{ text: "直書標籤配商品特寫", why: "日系質感", when: "日系品牌", whenNot: "英文為主的網站", dimension: "ornament" as const, param: null }],
    ];
    // One answer per case (a case may come as a desktop and a phone picture).
    const cases = [...new Set(images.map((im) => im.n))];
    return { cases: cases.map((n, i) => ({ n, relevance: 3 - (i % 2), ...looks[i % 3], interaction: [...looks[i % 3].interaction], quality: q, principles: principles[i % 3] })), inputTokens: 600, outputTokens: 300 };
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

/** Older answers (fixed looks), still read for compatibility (test fixture, not evidence of AI quality). */
export const mockLegacyDirections = [
  { name: "海洋整齊", why: "整齊清楚，一眼看懂", concept: "none", theme: "ocean", composition: "tidy" },
  { name: "雜誌大字", why: "大字當主角，黑白克制", concept: "none", theme: "mono", composition: "editorial" },
  { name: "研究檔案", why: "像一份研究檔案，編號清楚", concept: "archive", theme: "classic", composition: "tidy" },
] as const;
const noTokens = Object.fromEntries(Object.keys(DesignTokensSchema.shape).map((k) => [k, null]));
const noSectionTokens = Object.fromEntries(sectionTokenKeys.map((k) => [k, null]));
// Three token directions with strategies, as the model is now asked to answer (stage 3). Fixed
// test data written by hand: not evidence of what the AI would choose.
export const mockDirections = [
  {
    name: "夜市看板", why: "像夜裡的招牌，價目一眼看完",
    strategy: {
      feeling: "熱鬧、直接", firstGlance: "大字店名與今日招牌",
      decisions: [
        { aspect: "color", section: null, intent: "深底亮橘像夜市招牌" },
        { aspect: "density", section: "pricing", intent: "價目像菜單看板一樣密" },
        { aspect: "structure", section: null, intent: "大字壓在首屏最上方" },
      ],
      avoid: [{ what: "大量留白", why: "會像高級餐廳，不像街邊小店" }],
      gaps: ["霓虹燈管的發光邊框"],
    },
    tokens: { ...noTokens, paper: "#121212", ink: "#f5f1e8", accent: "#ff5a36", accent2: "#ffd23f", density: 0.8, headingFont: "display", headingWeight: 900, typeScale: 1.5, labels: "tag" },
    sections: [{ section: "pricing", tokens: { ...noSectionTokens, paper: "#ffd23f", ink: "#121212", density: 0.95 } }],
    compose: { hero: "headline", gallery: "grid", features: "cards" },
    motion: { picks: [{ slot: "hero-title", preset: null, custom: { name: "招牌翻開", trigger: "in-view", fromX: 0, fromY: 0, fromScale: 1, fromRotate: 0, fromRotateX: -70, fromRotateY: 0, fromOpacity: 0, fromBlur: 0, clip: "none", origin: "top", durationMs: 900, delayMs: 0, easing: "back", staggerMs: 0 }, why: "像店門口翻開的招牌", ref: "Locomotive" }, { slot: "cards", preset: "slide-up", custom: null, why: "價目一張張出現", ref: null }], nav: "top-autohide", galleryViews: false, scene: { kind: "light-dust", strength: 0.6, why: "像午後書店的光塵", ref: null }, refs: [{ name: "Locomotive", learned: "大字進場的節奏" }, { name: "made-up.example", learned: "不存在的參考" }] },
  },
  {
    name: "紙本手記", why: "慢慢讀的筆記本，適合講故事",
    strategy: {
      feeling: "安靜、手作", firstGlance: "一張大照片與一句話",
      decisions: [
        { aspect: "type", section: null, intent: "細襯線、行距寬，慢慢讀" },
        { aspect: "images", section: null, intent: "照片像貼在筆記本上" },
        { aspect: "mobile", section: null, intent: "手機上照片兩張並排" },
      ],
      avoid: [{ what: "粗黑框", why: "太吵，搶走照片" }],
      gaps: [],
    },
    tokens: { ...noTokens, paper: "#f7f3ea", ink: "#2b2a26", accent: "#3d6b4f", headingFont: "serif", headingWeight: 400, leading: 1.9, density: 0.2, imageFrame: 10, texture: "paper", rules: 1 },
    sections: [],
    compose: { hero: "column", gallery: "strip", features: "rows" },
    motion: { picks: [{ slot: "images", preset: "image-reveal", custom: null, why: "照片像拉開窗簾", ref: null }], nav: null, galleryViews: true, scene: { kind: "floating-gallery", strength: 0.8, why: "照片在空中漂浮", ref: null }, refs: [] },
  },
  {
    name: "清爽方格", why: "乾淨置中，第一次來也找得到",
    strategy: {
      feeling: "清楚、友善", firstGlance: "置中的標題與按鈕",
      decisions: [
        { aspect: "shape", section: null, intent: "圓角卡片與柔和陰影" },
        { aspect: "arrangement", section: null, intent: "全部置中" },
      ],
      avoid: [],
      gaps: [],
    },
    tokens: { ...noTokens, paper: "#ffffff", ink: "#111111", accent: "#2457d6", headingFont: "sans", radius: 16, shadow: "soft", shadowOffset: 6, density: 0.5, align: "center", texture: "grid" },
    sections: [],
    compose: { hero: "stack-center", gallery: "mosaic", features: "stagger" },
    motion: { picks: [], nav: null, galleryViews: false, scene: null, refs: [] },
  },
];
/** A valid outline refinement for the real-provider adapter tests (keeps the local plan's order). */
export function mockRefine(intent: { canvas: Parameters<typeof outlineOf>[0] }) {
  const outline = outlineOf(intent.canvas);
  return {
    directions: mockDirections,
    nav: outline.sections.length >= 3,
    sections: outline.sections.map((s) => ({ artPlan: null, i: s.i, role: s.role, layout: s.layout, columns: s.columns, tone: "soft" })),
  };
}
/** The same in the older form (theme, concept, fixed looks), still accepted. */
export function mockLegacyRefine(intent: { canvas: Parameters<typeof outlineOf>[0] }) {
  const outline = outlineOf(intent.canvas);
  return {
    theme: "ocean",
    concept: "none",
    directions: mockLegacyDirections,
    nav: outline.sections.length >= 3,
    order: outline.sections.map((s) => s.i),
    sections: outline.sections.map((s) => ({ i: s.i, role: s.role, layout: s.layout, columns: s.columns, tone: "soft" })),
  };
}
