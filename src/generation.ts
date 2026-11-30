import { ArtPlanSchema } from "./artPlan";
import { inspirationArt } from "./inspirationArt";
import { referenceHints } from "./referenceStyle";
import { requestedSectionLayout, sectionSourceIds, sectionLayoutIssue, withSectionOrder, type SectionLayout } from "./sectionLayout";
import { columnsOf, freedomOf, pictureSide, responsiveLayout, splitRatio } from "./layoutIntent";
import { layoutIssues } from "./layoutCheck";
import { DirectionSchema } from "./directions";
import {structuredGroupMotions} from "./motion";
import { moodThemes, withFocusFirst } from "./brief";
import { z } from "zod";
import { applyFill, FillAnswerSchema } from "./smartFill";
import { CanvasSchema, type CanvasSpec, type CanvasNode } from "./spec";
import {
  PageSchema,
  EffectSchema,
  styleSchema,
  themeIds,
  conceptIds,
  sectionRoles,
  type PageNode,
  type PageSpec,
  navChrome,
} from "./pageSpec";
export const generationCodes = [
  "NOT_CONFIGURED",
  "INVALID_INPUT",
  "INVALID_OUTPUT",
  "REFUSED",
  "INCOMPLETE",
  "TIMEOUT",
  "BUSY",
  "LIMIT",
  "FORBIDDEN",
  "OWNER_REQUIRED",
  "ORIGIN_INVALID",
  "CSRF_INVALID",
  "DRAFT_HASH_MISMATCH",
  "DRAFT_APPROVAL_INVALID",
  "VERSION_MISMATCH",
  "DUPLICATE",
  "UNAVAILABLE",
  "STALE",
  // Too many requests in the last minute; nothing was sent to the AI and nothing was charged.
  "RATE",
] as const;
export type GenerationCode = (typeof generationCodes)[number];
export const generationMessages: Record<GenerationCode, string> = {
  RATE: "AI 一分鐘內收到太多要求，請稍等再試",
  NOT_CONFIGURED: "現在用不了 AI，可以先用智慧排版",
  INVALID_INPUT: "這份草稿還不能生成，請檢查按鈕連結和內容",
  INVALID_OUTPUT: "生成結果未通過內容、布局或動畫檢查，已保留原本的版本。請檢查草稿設定，也可以改用「智慧排版」。",
  REFUSED: "AI 未接受這次生成要求，已保留原本的版本。可以調整描述或改用「智慧排版」。",
  INCOMPLETE: "草稿太大了，請刪掉一些內容再試",
  TIMEOUT: "等太久了，請稍後再試",
  BUSY: "正在生成中，請等一下",
  LIMIT: "今天的生成次數用完了",
  OWNER_REQUIRED: "請先登入再使用 AI",
  ORIGIN_INVALID: "請從這個網站本身操作",
  CSRF_INVALID: "安全檢查沒有通過，請重新整理頁面",
  VERSION_MISMATCH: "網站剛更新，請重新整理頁面",
  DRAFT_APPROVAL_INVALID: "草稿剛剛變了，請再按一次生成",
  DRAFT_HASH_MISMATCH: "這份草稿現在不能用 AI 生成，可以先用智慧排版",
  FORBIDDEN: "請重新整理頁面再試",
  DUPLICATE: "請再按一次生成",
  UNAVAILABLE: "連不上 AI，可以先用智慧排版",
  STALE: "草稿或頁面已更新，請重新生成",
};
export class GenerationError extends Error {
  code: GenerationCode;
  constructor(code: GenerationCode, reason?: "BUTTON_LINK" | "GROUP_EFFECT" | "FORM_ENDPOINT" | "VIDEO_LINK" | "SECTION_LAYOUT") {
    super(
      reason === "BUTTON_LINK"
        ? "請先設定每個按鈕的有效連結"
        : reason === "FORM_ENDPOINT"
        ? "請先幫表單填收件網址（例如 Formspree 的 https 網址）"
        : reason === "VIDEO_LINK"
        ? "請先幫影片貼上 YouTube 或 Vimeo 網址"
        : reason === "SECTION_LAYOUT"
        ? "新生成的區塊和原布局或動畫不相容，原版本已保留"
        : reason === "GROUP_EFFECT"
          ? "依序顯示只能用在卡片上"
          : generationMessages[code],
    );
    this.code = code;
  }
}
export function prepareIntent(input: unknown) {
  const checked = CanvasSchema.safeParse(input);
  if (!checked.success) throw new GenerationError("INVALID_INPUT");
  const canvas = checked.data;
  if (
    !canvas.nodes.length ||
    canvas.nodes.length > 40 ||
    canvas.nodes.reduce((n, v) => n + v.content.length, 0) > 12000
  )
    throw new GenerationError("INVALID_INPUT");
  const supported = [
    "typography:sans",
    "typography:serif",
    "layout:stack",
    "layout:grid",
  ];
  if (
    canvas.constraints.some((c) => !supported.includes(c)) ||
    (canvas.constraints.includes("typography:sans") &&
      canvas.constraints.includes("typography:serif")) ||
    (canvas.constraints.includes("layout:stack") &&
      canvas.constraints.includes("layout:grid"))
  )
    throw new GenerationError("INVALID_INPUT");
  if (canvas.nodes.some((n) => n.type === "button" && !n.href))
    throw new GenerationError("INVALID_INPUT", "BUTTON_LINK");
  if (canvas.nodes.some((n) => n.type === "form" && (!n.href || n.href.startsWith("#"))))
    throw new GenerationError("INVALID_INPUT", "FORM_ENDPOINT");
  if (canvas.nodes.some((n) => n.media?.kind === "video" && !n.media.videoId))
    throw new GenerationError("INVALID_INPUT", "VIDEO_LINK");
  for (const n of canvas.nodes)
    if (
      (n.type === "button" &&
        (!n.href || !n.content || n.content.length > 120)) ||
      (["heading", "image"].includes(n.type) &&
        (!n.content || (n.type === "image" && n.content.length > 200)))
    )
      throw new GenerationError("INVALID_INPUT");
  if (
    canvas.nodes.some(
      (n) => n.effects.some(e=>e.presetId==="stagger-reveal") && n.type !== "card",
    )
  )
    throw new GenerationError("INVALID_INPUT", "GROUP_EFFECT");
  const nodes = [...canvas.nodes].sort(
    (a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id),
  );
  const distance = (a: CanvasNode, b: CanvasNode) =>
    Math.round(
      Math.hypot(
        a.x + a.width / 2 - b.x - b.width / 2,
        a.y + a.height / 2 - b.y - b.height / 2,
      ),
    );
  return {
    canvas,
    nodes: nodes.map((n) => ({
      ...n,
      normalized: {
        x: n.x / 1440,
        y: n.y / canvas.metadata.height,
        width: n.width / 1440,
        height: n.height / canvas.metadata.height,
      },
      nearest: nodes
        .filter((v) => v.id !== n.id)
        .map((v) => ({
          targetId: v.id,
          distance: distance(n, v),
          sameRow: Math.abs(n.y - v.y) < Math.max(n.height, v.height) / 2,
        }))
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 3),
    })),
    candidateGroups: nodes.reduce<string[][]>((groups, n) => {
      const group = groups.find(
        (g) => {const first=nodes.find(v=>v.id===g[0])!;return n.groupId?first.groupId===n.groupId:!first.groupId&&Math.abs(first.y-n.y)<=100;},
      );
      if (group) group.push(n.id);
      else groups.push([n.id]);
      return groups;
    }, []),
  };
}
const ItemSchema = z
  .object({
    sourceId: z.string().uuid(),
    presentation: z.enum(["heading", "paragraph", "button", "image", "card", "form", "media"]),
    headingLevel: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    width: z.enum(["full", "content", "narrow"]),
    align: z.enum(["start", "center", "end"]),
    tone: z.enum(["plain", "soft", "accent"]),
  })
  .strict();
export const LayoutV1Schema = z
  .object({
    version: z.literal(1),
    typography: z.enum(["sans", "serif"]),
    theme: z.enum(["neutral", "warm"]),
    sections: z
      .array(
        z
          .object({
            layout: z.enum(["stack", "grid"]),
            columns: z.union([z.literal(1), z.literal(2), z.literal(3)]),
            gap: z.enum(["small", "medium", "large"]),
            items: z.array(ItemSchema).min(1).max(40),
          })
          .strict(),
      )
      .min(1)
      .max(20),
  })
  .strict();
// v2 adds semantic section roles, a reviewed visual theme and page chrome.
// intro/outro stack above/below the main group; aside becomes a side column.
export const LayoutV2Schema = z
  .object({
    version: z.literal(2),
    typography: z.enum(["sans", "serif"]),
    theme: z.enum(themeIds),
    concept: z.enum(conceptIds).optional(),
    directions: z.array(DirectionSchema).length(3).optional(),
    nav: z.boolean(),
    footer: z.boolean(),
    sections: z
      .array(
        z
          .object({
            role: z.enum(sectionRoles),
            tone: z.enum(["plain", "soft"]),
            layout: z.enum(["stack", "grid"]),
            columns: z.union([z.literal(1), z.literal(2), z.literal(3)]),
            gap: z.enum(["small", "medium", "large"]),
            artPlan: ArtPlanSchema.optional(),
            intro: z.array(ItemSchema).max(12),
            items: z.array(ItemSchema).max(40),
            outro: z.array(ItemSchema).max(12),
            aside: z.array(ItemSchema).max(4),
          })
          .strict()
          .refine((s) => s.intro.length + s.items.length + s.outro.length + s.aside.length > 0),
      )
      .min(1)
      .max(20),
  })
  .strict();
export const LayoutSchema = z.union([LayoutV1Schema, LayoutV2Schema]);
export type Layout = z.infer<typeof LayoutSchema>;
export type LayoutV1 = z.infer<typeof LayoutV1Schema>;
export type LayoutV2 = z.infer<typeof LayoutV2Schema>;
export type LayoutItem = z.infer<typeof ItemSchema>;
// The model only receives the v2 contract; v1 stays readable for old fixtures.
export const layoutJSONSchema = z.toJSONSchema(LayoutV2Schema, {
  target: "draft-7",
  reused: "ref",
});
export function materialize(canvasInput: unknown, output: unknown): PageSpec {
  const { canvas } = prepareIntent(canvasInput);
  let serialized: string | undefined;
  try {
    serialized = JSON.stringify(output);
  } catch {
    throw new GenerationError("INVALID_OUTPUT");
  }
  if (typeof serialized !== "string" || serialized.length > 60000)
    throw new GenerationError("INVALID_OUTPUT");
  const result = LayoutSchema.safeParse(output);
  if (!result.success) throw new GenerationError("INVALID_OUTPUT");
  const layout = result.data,
    seen = new Set<string>(),
    byId = new Map(canvas.nodes.map((n) => [n.id, n]));
  const defaultStyle = styleSchema.parse({});
  const make = (
    type: PageNode["type"],
    props: Partial<PageNode> = {},
  ): PageNode => ({
    id: crypto.randomUUID(),
    type,
    style: { ...defaultStyle, padding: "none" },
    effects: [],
    ...props,
  });
  const build = (item: LayoutItem): PageNode => {
      const node = byId.get(item.sourceId);
      if (!node || seen.has(item.sourceId))
        throw new GenerationError("INVALID_OUTPUT");
      seen.add(item.sourceId);
      const allowed = {
        text: ["heading", "paragraph"],
        heading: ["heading"],
        button: ["button"],
        image: ["image"],
        card: ["card"],
        form: ["form"],
        media: ["media"],
      };
      if (!(allowed[node.type] as string[]).includes(item.presentation))
        throw new GenerationError("INVALID_OUTPUT");
      const common = {
        id: node.id,
        style: {
          ...defaultStyle,
          padding:
            item.presentation === "card"
              ? ("medium" as const)
              : ("none" as const),
          align: item.align,
          tone: item.tone,
          width: item.width,
        },
        effects: node.effects,
      };
      const presentation=!responsiveLayout(canvas)&&node.type==="text"?"paragraph":item.presentation;
      // The user's own text styling travels with the element (never chosen by the model).
      const text = node.textStyle ? { text: node.textStyle } : {};
      switch (presentation) {
        case "heading":
          return make("heading", {
            ...common,
            ...text,
            content: node.content,
            level: item.headingLevel,
          });
        case "paragraph":
          return make("paragraph", { ...common, ...text, content: node.content });
        case "button":
          return make("button", {
            ...common,
            ...text,
            style: { ...common.style, padding: "small" },
            content: node.content,
            href: node.href!,
          });
        case "form":
          return make("form", { ...common, content: node.content, href: node.href! });
        case "media":
          return make("media", { ...common, content: node.content, media: node.media! });
        case "image":
          return make("image", {
            ...common,
            src: node.assetId!,
            alt: node.content,
            ...(node.look ? { look: node.look } : {}),
            frame: { w: Math.max(8, Math.round(node.width)), h: Math.max(8, Math.round(node.height)) },
          });
        case "card":
          return make("card", {
            ...common,
            ...text,
            children: (node.effects.some(e=>structuredGroupMotions.includes(e.presetId as typeof structuredGroupMotions[number])) ? node.content.split("\n").map(content=>make("card",{children:[make("paragraph",{content})]})) : (node.effects.some(e=>["stagger-reveal","focus-transfer","disclosure-panel","card-deck-fan","layered-parallax","grid-diagonal-turn"].includes(e.presetId)&&e.presetVersion===1)||(layout.version===2&&responsiveLayout(canvas)) ? node.content.split("\n") : [node.content]).map(content=>make("paragraph", { content }))),
          });
      }
      throw new GenerationError("INVALID_OUTPUT");
  };
  const stackStyle = (gap: "small" | "medium" | "large") => ({ ...defaultStyle, padding: "none" as const, gap });
  // Adjacent buttons share a row; this wrapper carries no content of its own.
  const withActions = (nodes: PageNode[]) =>
    nodes.reduce<PageNode[]>((out, n) => {
      const last = out.at(-1);
      if (n.type === "button" && last?.type === "stack" && last.children?.every((c) => c.type === "button")) last.children.push(n);
      else if (n.type === "button") out.push(make("stack", { style: stackStyle("small"), children: [n] }));
      else out.push(n);
      return out;
    }, []);
  const sections = layout.version === 1
    ? layout.sections.map((section) => {
        const group = make(section.layout, {
          style: { ...defaultStyle, padding: "none", gap: section.gap },
          children: section.items.map(build),
          ...(section.layout === "grid" ? { columns: section.columns } : {}),
        });
        return make("section", {
          style: { ...defaultStyle, padding: "large", gap: section.gap },
          children: [make("container", { children: [group] })],
        });
      })
    : (freedomOf(canvas) === "recompose" ? withFocusFirst(layout.sections, canvas.metadata.brief?.focus) : layout.sections).map((section) => {
        // One text alignment per section: headings, paragraphs and buttons follow the heading.
        const textual = (i: LayoutItem) => ["heading", "paragraph", "button"].includes(i.presentation);
        const all = [...section.intro, ...section.items, ...section.outro];
        const lead = all.find((i) => i.presentation === "heading") ?? all.find(textual);
        const align = (list: LayoutItem[]) => (lead ? list.map((i) => (textual(i) ? { ...i, align: lead.align } : i)) : list);
        section = { ...section, intro: align(section.intro), items: align(section.items), outro: align(section.outro) };
        const intro = section.intro.map(build), items = section.items.map(build), outro = section.outro.map(build), aside = section.aside.map(build);
        const group = items.length
          ? make(section.layout, {
              style: stackStyle(section.gap),
              children: items,
              ...(section.layout === "grid" ? { columns: section.columns } : {}),
            })
          : null;
        const main = [
          ...(intro.length ? [make("stack", { style: stackStyle("medium"), children: withActions(intro) })] : []),
          ...(group ? [group] : []),
          ...(outro.length ? [make("stack", { style: stackStyle("medium"), children: withActions(outro) })] : []),
        ];
        const body = aside.length
          ? [make("grid", { columns: 2, style: stackStyle("large"), children: [make("stack", { style: stackStyle("large"), children: main }), make("stack", { style: stackStyle("medium"), children: aside })] })]
          : main;
        const ids = [...all, ...section.aside].map(item => item.sourceId);
        const specified = requestedSectionLayout(canvas.metadata.siteOverrides?.items, ids);
        // 保留構圖: the draft's own arrangement, made explicit so no theme or concept rearranges it.
        if (freedomOf(canvas) === "keep" && !specified) {
          const boxOf = (list: LayoutItem[]) => list.map((i) => byId.get(i.sourceId)!).filter(Boolean);
          const text = boxOf([...section.intro, ...section.outro]);
          const pictures = boxOf(section.aside);
          const side = pictures.length && text.length ? pictureSide(pictures[0], text) : "end";
          // A picture above or below the text that sits with other pictures is one group in the
          // draft (three photos under a title): it joins them, in the draft's reading order.
          if ((side === "above" || side === "below") && group && section.layout === "grid" && aside.length && section.items.length && [...section.aside, ...section.items].every((i) => byId.get(i.sourceId)?.type === "image")) {
            const all = [...section.aside, ...section.items].sort((a, b) => { const x = byId.get(a.sourceId)!, y = byId.get(b.sourceId)!; return x.y - y.y || x.x - y.x; });
            const built = new Map([...aside, ...items].map((n) => [n.id, n]));
            group.children = all.map((i) => built.get(i.sourceId)!);
            section = { ...section, items: all, aside: [] };
            aside.length = 0;
          }
          // Items keep the draft's row width (2×2 stays two across, three in a row stay three).
          const cols = columnsOf(boxOf(section.items));
          if (group && section.layout === "grid") group.columns = cols;
          let children: PageNode[], layout: SectionLayout | undefined;
          if (aside.length && (side === "start" || side === "end")) {
            const pics = make("stack", { style: stackStyle("medium"), children: aside }), words = make("stack", { style: stackStyle("large"), children: main });
            children = [make("grid", { columns: 2, style: stackStyle("large"), children: side === "start" ? [pics, words] : [words, pics] })];
            layout = { arrangement: { mode: "split", ratio: splitRatio(pictures[0], text, side), gap: "large" }, fullBleed: false, source: "draft" };
          } else {
            // A picture above or below the text stays there, in the same column.
            children = aside.length ? (side === "above" ? [...aside, ...main] : [...main, ...aside]) : main;
            if (group && section.layout === "grid" && items.length >= 2 && cols >= 2)
              layout = { arrangement: { mode: "grid", columns: cols as 2 | 3, gap: section.gap, mobile: "stack" }, fullBleed: false, source: "draft" };
          }
          // The AI's section art stays (measure, focus, rhythm, headline); the picture's position is the draft's.
          const keptArt = section.artPlan && aside.length <= 1 ? { ...section.artPlan, imagePosition: side === "start" || side === "end" ? "beside" as const : "below" as const } : undefined;
          const built = make("section", { role: section.role, style: { ...defaultStyle, padding: "large", gap: section.gap, tone: section.tone }, children: [make("container", { style: stackStyle("large"), children, ...(keptArt ? { artPlan: keptArt } : {}) })] });
          return layout && !sectionLayoutIssue(built, layout) ? { ...built, sectionLayout: layout } : built;
        }
        const art = canvas.metadata.layoutMode === "reflow"
          && !specified && !ids.some(id => byId.get(id)?.locked)
          && !canvas.constraints.some(value => value.startsWith("layout:"))
          && aside.length <= 1 && aside.every(node => node.type === "image") && intro.length && intro.every(node => ["heading", "paragraph", "button"].includes(node.type))
          && (!items.length || items.every(node => node.type === "image"))
          ? section.artPlan : undefined;
        const artPlan = art && {
          ...art,
          imagePosition: items.length + aside.length === 1 ? art.imagePosition : "below" as const,
        };
        return make("section", {
          role: section.role,
          style: { ...defaultStyle, padding: "large", gap: section.gap, tone: section.tone },
          children: [make("container", { style: stackStyle("large"), children: artPlan && aside.length ? [main[0], aside[0], ...main.slice(1)] : body, ...(artPlan ? { artPlan } : {}) })],
        });
      });
  if (seen.size !== canvas.nodes.length)
    throw new GenerationError("INVALID_OUTPUT");
  if (
    canvas.constraints.some(
      (c) =>
        (c.startsWith("typography:") &&
          c.split(":")[1] !== layout.typography) ||
        (c.startsWith("layout:") &&
          layout.sections.some((s) => s.layout !== c.split(":")[1])),
    )
  )
    throw new GenerationError("INVALID_OUTPUT");
  const layoutOverrides = canvas.metadata.siteOverrides?.items;
  const finalSections = responsiveLayout(canvas) && layoutOverrides ? sections.map(section => {
    const anchors = [...sectionSourceIds(section, seen)].filter(id => layoutOverrides["layout:" + id]?.sectionLayout);
    if (anchors.length > 1) throw new GenerationError("INVALID_OUTPUT", "SECTION_LAYOUT");
    const requested = requestedSectionLayout(layoutOverrides, anchors);
    if (!requested) return section;
    if (sectionLayoutIssue(section, requested)) throw new GenerationError("INVALID_OUTPUT", "SECTION_LAYOUT");
    return { ...section, sectionLayout: requested };
  }) : sections;
  const brief = canvas.metadata.brief;
  const reference = referenceHints(brief?.style, brief?.referencePurposes);
  const scoped = brief?.referencePurposes && !brief.referencePurposes.includes("overall");
  const brand = canvas.metadata.brand;
  const typography = scoped && reference?.typeFamily && !canvas.constraints.some(value => value.startsWith("typography:"))
    ? reference.typeFamily : layout.typography;
  const explicitTheme = canvas.metadata.siteOverrides?.theme ?? moodThemes[brief?.mood ?? ""];
  // The inspiration board (real sites studied) adds its principles and, after the owner's choices
  // and a reference picture, its theme: so it takes effect without AI as well.
  const board = inspirationArt(brief?.inspiration);
  const principles = [...new Set([...(reference?.principles ?? []), ...board.principles])].slice(0, 5).filter(principle =>
    !scoped || !(explicitTheme || brand?.primary) || !["color-field", "soft-gradient", "high-contrast"].includes(principle),
  ).filter(principle =>
    !(brand?.headingFont || brand?.headingFontLatin) || principle !== "serif-display",
  ).filter(principle => !brand?.type?.h1Size || principle !== "big-type");
  // Credits of licensed pictures the site uses (from the draft, never from the model).
  const usedCredits = Object.entries(canvas.metadata.assetCredits ?? {}).filter(([ref]) => canvas.nodes.some((n) => n.assetId === ref));
  const checked = PageSchema.safeParse({
    schemaVersion: 2,
    metadata: { title: canvas.metadata.name, language: "zh-Hant" },
    ...(usedCredits.length ? { credits: Object.fromEntries(usedCredits) } : {}),
    layoutFreedom: freedomOf(canvas),
    ...(!responsiveLayout(canvas)?{draftLayout:{width:1440,height:canvas.metadata.height,items:canvas.nodes.map(({id,x,y,width,height,zIndex})=>({id,x,y,width,height,zIndex}))}}:{}),
    sections: responsiveLayout(canvas)
      ? withSectionOrder(finalSections, canvas.metadata.sectionOrder, section => sectionSourceIds(section, seen))
      : finalSections,
    typography,
    ...(layout.version === 1
      ? { styles: layout.theme }
      : {
          styles: "neutral",
          // An explicit mood choice decides the theme; then a reference picture's direction; then the plan.
          theme: explicitTheme ?? reference?.direction ?? board.direction ?? layout.theme,
          ...(layout.concept ? { concept: layout.concept } : {}),
          ...(principles.length ? { art: { principles } } : {}),
          // The brand kit comes from the draft only, never from the model.
          ...(canvas.metadata.brand ? { brand: canvas.metadata.brand } : {}),
          // Navigation settings come from the draft only, like the brand kit.
          chrome: { ...navChrome(canvas.metadata.nav, layout.nav), footer: layout.footer },
        }),
    responsive: { mobileColumns: 1, desktopColumns: 3 },
  });
  if (!checked.success) throw new GenerationError("INVALID_OUTPUT");
  verifyPreservation(canvas, checked.data);
  return checked.data;
}
export function verifyPreservation(canvas: CanvasSpec, page: PageSpec) {
  if (
    !PageSchema.safeParse(page).success ||
    page.metadata.title !== canvas.metadata.name
  )
    throw new GenerationError("INVALID_OUTPUT");
  const sources = new Map(canvas.nodes.map((n) => [n.id, n]));
  const nodes = new Map<string, PageNode>();
  const content: string[] = [];

  const trustedGroupDescendants=new Set<string>();
  const groupScan=(node:PageNode)=>{const source=sources.get(node.id);if(source?.type==='card'&&source.effects.some(e=>structuredGroupMotions.includes(e.presetId as typeof structuredGroupMotions[number]))){
    const lines=source.content.split('\n');if(node.children?.length!==lines.length)throw new GenerationError('INVALID_OUTPUT');
    node.children.forEach((child,i)=>{if(child.type!=='card'||child.effects.length||child.children?.length!==1||child.children[0].type!=='paragraph'||child.children[0].effects.length||child.children[0].content!==lines[i])throw new GenerationError('INVALID_OUTPUT');trustedGroupDescendants.add(child.id);trustedGroupDescendants.add(child.children[0].id);});
  }node.children?.forEach(groupScan);};page.sections.forEach(groupScan);
  const walk = (n: PageNode, parent?: PageNode) => {
    if (!sources.has(n.id)&&!trustedGroupDescendants.has(n.id)) {
      if (
        !["section", "container", "stack", "grid", "paragraph"].includes(
          n.type,
        ) ||
        n.effects.length ||
        // Card text may be split into one paragraph per line; the joined text is checked below.
        (n.type === "paragraph" &&
          (!parent || sources.get(parent.id)?.type !== "card"))
      )
        throw new GenerationError("INVALID_OUTPUT");
    }
    nodes.set(n.id, n);
    if (n.content !== undefined) content.push(n.content);
    n.children?.forEach((child) => walk(child, n));
  };
  page.sections.forEach((n) => walk(n));
  const expectedContent: string[] = [];
  for (const source of canvas.nodes) {
    const n = nodes.get(source.id);
    const types = {
      text: ["heading", "paragraph"],
      heading: ["heading"],
      button: ["button"],
      image: ["image"],
      card: ["card"],
      form: ["form"],
      media: ["media"],
    };
    if (n && !(types[source.type] as string[]).includes(n.type))
      throw new GenerationError("INVALID_OUTPUT");
    if (!n) throw new GenerationError("INVALID_OUTPUT");
    // Text styling must come from the draft unchanged.
    if (JSON.stringify(n.text ?? null) !== JSON.stringify(source.textStyle ?? null))
      throw new GenerationError("INVALID_OUTPUT");
    if (source.type === "media") {
      // Media settings and caption must come from the draft unchanged.
      if (n.type !== "media" || n.content !== source.content || JSON.stringify(n.media) !== JSON.stringify(source.media))
        throw new GenerationError("INVALID_OUTPUT");
      expectedContent.push(source.content);
    } else if (source.type === "image") {
      if (
        n.type !== "image" ||
        n.src !== source.assetId ||
        n.alt !== source.content ||
        JSON.stringify(n.look ?? null) !== JSON.stringify(source.look ?? null)
      )
        throw new GenerationError("INVALID_OUTPUT");
    } else {
      const structured=source.type==="card"&&source.effects.some(e=>structuredGroupMotions.includes(e.presetId as typeof structuredGroupMotions[number]));
      const splitCard=structured||source.type==="card"&&source.effects.some(e=>["stagger-reveal","focus-transfer","disclosure-panel","card-deck-fan","layered-parallax","grid-diagonal-turn"].includes(e.presetId)&&e.presetVersion===1);
      const lineSplit=splitCard||(source.type==="card"&&(n.children?.length??0)>1);
      expectedContent.push(...(lineSplit?source.content.split("\n"):[source.content]));
      const actual = n.type === "card" ? n.children?.map(c=>structured?c.children?.[0].content:c.content).join("\n") : n.content;
      if (actual !== source.content)
        throw new GenerationError("INVALID_OUTPUT");
      if (
        (source.type === "button" || source.type === "form") &&
        (n.type !== source.type || n.href !== source.href)
      )
        throw new GenerationError("INVALID_OUTPUT");
    }
    if (
      JSON.stringify([...n.effects].sort((a,b)=>a.presetId.localeCompare(b.presetId))) !==
      JSON.stringify([...source.effects].sort((a,b)=>a.presetId.localeCompare(b.presetId)))
    )
      throw new GenerationError("INVALID_OUTPUT");
  }
  // The model never supplies prose. No extra visible strings can be introduced by layout generation.
  if (JSON.stringify(content.sort()) !== JSON.stringify(expectedContent.sort()))
    throw new GenerationError("INVALID_OUTPUT");
  // Keeping the author's layout: every element once and sections in the draft's order.
  if (layoutIssues(canvas, page).length) throw new GenerationError("INVALID_OUTPUT", "SECTION_LAYOUT");
}
export const UsageSchema = z
  .object({
    inputTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
    cachedInputTokens: z.number().int().nonnegative().nullable().optional(),
    reasoningTokens: z.number().int().nonnegative().nullable().optional(),
    latencyMs: z.number().nonnegative(),
    estimatedCostUsd: z.number().nonnegative(),
  })
  .strict();
export const GenerationResponseSchema = z
  .object({
    requestId: z.string().uuid(),
    page: PageSchema,
    // Three directions to compare; without them the browser works out three itself.
    directions: z.array(DirectionSchema).length(3).optional(),
    // 智慧補全: the checked answer (the browser re-applies it to verify the site), what was applied
    // and what was refused, with a site name suggestion.
    fill: z.object({
      answer: FillAnswerSchema,
      applied: z.array(z.string().uuid()).max(60),
      rejected: z.array(z.object({ ref: z.string().max(8), reason: z.string().max(80) }).strict()).max(60),
      siteName: z.string().max(30).optional(),
    }).strict().optional(),
    usage: UsageSchema,
    mode: z.enum(["mock", "live"]),
  })
  .strict();
export type GenerationResponse = z.infer<typeof GenerationResponseSchema>;

/**
 * 智慧補全 on the trusted side: applies the model's fill to blank elements of the draft (in the
 * draft's mode; 忠實還原 changes nothing), then lays out that filled draft. Returns the site with
 * page.aiContent and the fill summary the response carries.
 */
export function materializeWithFill(canvasInput: unknown, layout: unknown, fill: unknown) {
  const { canvas } = prepareIntent(canvasInput);
  const mode = canvas.metadata.brief?.mode ?? "faithful";
  const answer = fill === undefined || fill === null ? undefined : FillAnswerSchema.safeParse(fill);
  if (answer && !answer.success) throw new GenerationError("INVALID_OUTPUT");
  // Proposals are only for 自由創作; otherwise they are dropped before anything else sees them.
  const checked = answer?.data && mode !== "create" ? { ...answer.data, proposals: [] } : answer?.data;
  const filled = applyFill(canvas, checked, mode);
  let page = materialize(filled.canvas, layout);
  // An untitled draft takes the suggested site name for the site's own title (2026-12-01: the
  // generated header read 未命名草稿). The project's name is left to the owner.
  if (filled.siteName && /^未命名/.test(canvas.metadata.name)) page = { ...page, metadata: { ...page.metadata, title: filled.siteName } };
  const ai = filled.canvas.metadata.aiContent;
  if (ai && filled.applied.length) page = { ...page, aiContent: Object.fromEntries(Object.entries(ai).filter(([id]) => filled.applied.includes(id))) };
  return {
    page, canvas: filled.canvas,
    ...(checked && filled.applied.length + filled.rejected.length + checked.proposals.length ? { fill: { answer: checked, applied: filled.applied, rejected: filled.rejected.map((r) => ({ ref: r.ref, reason: r.reason.slice(0, 80) })), ...(filled.siteName ? { siteName: filled.siteName } : {}) } } : {}),
  };
}
