// Where design inspiration comes from, and what each source is for. Not every platform is the same
// kind of evidence: a gallery entry points at a real site, a case study only describes one, a
// CodePen shows an interaction, a Dribbble shot is a picture. The pipeline keeps them apart.
// Access follows each site's own rules (robots.txt and terms, checked 2026-11-28): sources that
// bar AI agents or automated collection are used only through links the author pastes, fetched by
// the author's own app, never crawled.

export const evidenceTypes = ["work-site", "studio-site", "gallery-entry", "case-study", "interaction-demo", "graphic-work", "article"] as const;
export type EvidenceType = (typeof evidenceTypes)[number];
export const evidenceLabels: Record<EvidenceType, string> = {
  "work-site": "實際作品網站", "studio-site": "設計工作室網站", "gallery-entry": "設計收藏平台條目", "case-study": "案例介紹頁",
  "interaction-demo": "互動元件展示", "graphic-work": "平面／圖片作品", article: "文章",
};
/** How much an analysis of this evidence can be trusted for layout decisions (0 to 3). */
export const evidenceWeight: Record<EvidenceType, number> = {
  "work-site": 3, "studio-site": 3, "interaction-demo": 2, "gallery-entry": 2, "graphic-work": 1, "case-study": 1, article: 0,
};

export const sourcePurposes = ["art-direction", "composition", "typography", "imagery", "mobile", "interaction", "graphic"] as const;
export type SourcePurpose = (typeof sourcePurposes)[number];

export type DesignSource = {
  id: string; name: string; host: string; url: string;
  kind: "gallery" | "studio" | "article" | "interaction" | "visual";
  purposes: SourcePurpose[];
  /** crawl: robots.txt lets general agents in; link-only: use only links the author pastes. */
  access: "crawl" | "link-only";
  accessNote: string;
  lang: ("ja" | "en" | "zh")[];
  /** Base rank before the author's own preference moves it. */
  weight: number;
};

export const designSources: DesignSource[] = [
  { id: "muuuuu", name: "MUUUUU", host: "muuuuu.org", url: "https://muuuuu.org/", kind: "gallery", purposes: ["art-direction", "composition", "typography", "imagery"], access: "crawl", accessNote: "robots.txt 只擋 /wp-admin/；條目直接連到實際作品", lang: ["ja"], weight: 10 },
  { id: "awwwards", name: "Awwwards", host: "www.awwwards.com", url: "https://www.awwwards.com/", kind: "gallery", purposes: ["art-direction", "composition", "interaction"], access: "link-only", accessNote: "本環境連線失敗，先用作者貼上的條目連結", lang: ["en"], weight: 9 },
  { id: "locomotive", name: "Locomotive", host: "locomotive.ca", url: "https://locomotive.ca/en", kind: "studio", purposes: ["art-direction", "composition", "interaction"], access: "crawl", accessNote: "robots.txt 只擋 /admin、/glyphs", lang: ["en"], weight: 8 },
  { id: "s5", name: "S5-Style", host: "bm.s5-style.com", url: "https://bm.s5-style.com/", kind: "gallery", purposes: ["composition", "typography"], access: "crawl", accessNote: "robots.txt Allow /", lang: ["ja"], weight: 7 },
  { id: "io3000", name: "I/O 3000", host: "io3000.com", url: "https://io3000.com/", kind: "gallery", purposes: ["composition", "typography"], access: "crawl", accessNote: "robots.txt 只擋後台", lang: ["ja"], weight: 7 },
  { id: "responsive-jp", name: "Responsive Web Design JP", host: "responsive-jp.com", url: "https://responsive-jp.com/", kind: "gallery", purposes: ["mobile", "composition"], access: "crawl", accessNote: "robots.txt 只擋後台；有手機畫面", lang: ["ja"], weight: 8 },
  { id: "siteinspire", name: "SiteInspire", host: "www.siteinspire.com", url: "https://www.siteinspire.com/", kind: "gallery", purposes: ["art-direction", "composition"], access: "crawl", accessNote: "robots.txt 允許 Claude-User，擋 /collections；目前回 429，需瀏覽器並放慢", lang: ["en"], weight: 7 },
  { id: "land-book", name: "Land-book", host: "land-book.com", url: "https://land-book.com/", kind: "gallery", purposes: ["composition"], access: "crawl", accessNote: "robots.txt 允許，擋搜尋與排序參數；目前回 403", lang: ["en"], weight: 6 },
  { id: "hend", name: "Hend Design 參考網站整理", host: "hend.design", url: "https://hend.design/webdesign-02/", kind: "article", purposes: ["art-direction"], access: "crawl", accessNote: "文章推薦 Awwwards、S5-Style、I/O 3000、Responsive JP、One Page Love", lang: ["zh"], weight: 4 },
  { id: "tenten-stylebook", name: "Tenten 60 種視覺風格關鍵字指南", host: "tenten.co", url: "https://tenten.co/learning/60-ai-visual-stylebook/", kind: "article", purposes: ["art-direction", "graphic"], access: "crawl", accessNote: "robots.txt Allow /，Content-Signal：ai-input=yes、ai-train=no（2026-12-04 查）；只當風格名稱與搜尋關鍵字的索引，不複製內文與圖片", lang: ["zh"], weight: 3 },
  { id: "godly", name: "Godly", host: "godly.website", url: "https://godly.website/", kind: "gallery", purposes: ["art-direction", "interaction"], access: "link-only", accessNote: "robots.txt 明確擋 ClaudeBot、anthropic-ai、Claude-Web；ai-train=no", lang: ["en"], weight: 8 },
  { id: "codepen", name: "CodePen", host: "codepen.io", url: "https://codepen.io/", kind: "interaction", purposes: ["interaction"], access: "link-only", accessNote: "robots.txt 擋 ClaudeBot、anthropic-ai、Claude-Web；只用作者貼上的 Pen 連結", lang: ["en"], weight: 7 },
  { id: "codrops", name: "Codrops", host: "tympanus.net", url: "https://tympanus.net/codrops/", kind: "interaction", purposes: ["interaction", "typography"], access: "link-only", accessNote: "robots.txt 擋 ClaudeBot、anthropic-ai、Claude-Web；只用作者貼上的連結", lang: ["en"], weight: 7 },
  { id: "pinterest", name: "Pinterest", host: "www.pinterest.com", url: "https://www.pinterest.com/", kind: "visual", purposes: ["graphic", "imagery"], access: "link-only", accessNote: "服務條款禁止自動擷取", lang: ["en"], weight: 3 },
  { id: "behance", name: "Behance", host: "www.behance.net", url: "https://www.behance.net/", kind: "visual", purposes: ["graphic", "typography", "imagery"], access: "link-only", accessNote: "服務條款禁止自動擷取", lang: ["en"], weight: 4 },
  { id: "dribbble", name: "Dribbble", host: "dribbble.com", url: "https://dribbble.com/", kind: "visual", purposes: ["graphic"], access: "link-only", accessNote: "服務條款禁止自動擷取", lang: ["en"], weight: 3 },
];

const byHost = new Map(designSources.map((s) => [s.host, s]));
export const sourceOf = (url: string) => { try { return byHost.get(new URL(url).hostname) ?? byHost.get(new URL(url).hostname.replace(/^www\./, "")); } catch { return undefined; } };

/** What kind of evidence an address is, before anything is fetched. */
export function classifyEvidence(url: string): EvidenceType {
  let u: URL;
  try { u = new URL(url); } catch { return "article"; }
  const src = sourceOf(url), p = u.pathname.toLowerCase();
  if (src?.id === "codepen" || src?.id === "codrops") return "interaction-demo";
  if (src?.kind === "visual") return "graphic-work";
  if (src?.kind === "gallery") return "gallery-entry";
  if (src?.kind === "studio") return p === "/" || p === "/en" || p === "/en/" ? "studio-site" : "case-study";
  if (src?.kind === "article" || /\/(blog|news|article|articles|posts?)\//.test(p)) return "article";
  // A studio's page about someone else's site.
  if (/\/(case-stud(y|ies)|our-work|work|works|projects?|portfolio)\/[^/]+/.test(p) || /case-study/.test(p)) return "case-study";
  return "work-site";
}

/**
 * The real site a gallery entry or case study points at: the first outbound link labelled as
 * "visit / view site" (in several languages) whose host is neither the page's own host nor a
 * known source. Returns undefined when the page does not name one.
 */
export function resolveWorkUrl(pageUrl: string, links: readonly { href: string; text: string }[]): string | undefined {
  let own: string;
  try { own = new URL(pageUrl).hostname; } catch { return undefined; }
  const label = /visit|view (the )?(site|website|live)|launch|live site|サイトを見る|サイトへ|公式サイト|網站|網址|官網/i;
  const external = links.filter((l) => {
    try { const h = new URL(l.href, pageUrl).hostname; return h !== own && !byHost.has(h) && !/(twitter|x|facebook|instagram|linkedin|youtube|threads|pinterest|behance|dribbble)\.(com|net)$/.test(h); } catch { return false; }
  });
  return (external.find((l) => label.test(l.text)) ?? undefined)?.href;
}
