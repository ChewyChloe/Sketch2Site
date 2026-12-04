import type { DesignTokens } from "./designTokens";
import type { Direction } from "./directions";

// 風格清單: named visual styles the author can pick before generating. Each one is a set of design
// tokens (designTokens.ts), so picking it really redraws the site: colour, type, shape, texture.
// What tokens cannot draw (liquid metal, glitch slices, engraving lines) lives only in the
// thumbnail (styleArt.ts) and is stated as such in the panel.
//
// The list of style names follows Tenten's "60 種視覺風格關鍵字指南" (tenten.co, link kept in
// designSources.ts). The descriptions, token sets and thumbnails here are written and drawn for
// this app; nothing from that page's text or pictures is copied.

export const styleGroups = [
  { id: "era", name: "時代與文化" },
  { id: "digital", name: "數位與 3D" },
  { id: "print", name: "印刷與類比" },
  { id: "type", name: "字體與編排" },
  { id: "pattern", name: "圖案與插畫" },
  { id: "photo", name: "攝影與科學" },
  { id: "more", name: "延伸" },
] as const;
export type StyleGroup = (typeof styleGroups)[number]["id"];

export type StyleLook = {
  id: string;
  group: StyleGroup;
  name: string;
  en: string;
  /** One line in plain words, shown under the name. */
  about: string;
  /** Short English cues for the AI (outline.ts sends "en: cue"). */
  cue: string;
  /** paper, ink, accent, accent2, surface. */
  colors: [string, string, string, string, string];
  tokens: DesignTokens;
};

type Extra = Omit<DesignTokens, "paper" | "ink" | "accent" | "accent2" | "surface">;
const s = (group: StyleGroup, id: string, name: string, en: string, about: string, cue: string, colors: StyleLook["colors"], extra: Extra): StyleLook =>
  ({ id, group, name, en, about, cue, colors, tokens: { paper: colors[0], ink: colors[1], accent: colors[2], accent2: colors[3], surface: colors[4], ...extra } });

export const styleBook: StyleLook[] = [
  // ---- 時代與文化
  s("era", "soft-club", "X 世代柔和俱樂部", "Gen X Soft Club", "霧面冷色、柔光與圓弧，九〇年代末的清爽科技感", "misty teal and aqua, soft glows, rounded shapes, airy light sans", ["#e9f1f0", "#1f3a44", "#1f8f8a", "#e9824a", "#d6e6e4"], { headingFont: "sans", headingWeight: 300, headingTracking: 0.02, radius: 28, shadow: "soft", shadowOffset: 8, density: 0.25, imageRadius: 28 }),
  s("era", "frasurbane", "Frasurbane", "Frasurbane", "九〇年代都會雅痞：墨綠、酒紅、襯線字與金線", "90s urbane sophistication: deep green, burgundy, cream, serif type, gold hairlines", ["#f1e9da", "#2a2420", "#6b1f2a", "#9a7a2e", "#e4d8c2"], { headingFont: "serif", bodyFont: "serif", headingWeight: 500, radius: 0, rules: 1, texture: "paper", imageFilter: "warm", density: 0.3 }),
  s("era", "global-village", "地球村咖啡館", "Global Village Coffeehouse", "手繪太陽、螺旋與大地色，像老咖啡館的招牌", "hand-cut earthy shapes: suns, spirals, terracotta, mustard, olive, rough woodcut feel", ["#f0e2c4", "#3b2a1c", "#b54a26", "#55702f", "#e6d3a8"], { headingFont: "hand", bodyFont: "rounded", headingWeight: 700, radius: 10, border: 2, texture: "paper", imageFilter: "warm" }),
  s("era", "whimsigoth", "奇幻哥德", "Whimsigothic", "深紫夜空、星月與金色，神祕又帶點童趣", "deep plum and midnight, moons and stars, gold accents, velvet mood, ornate serif", ["#1d1430", "#f2e7d0", "#d9b25a", "#a583d6", "#2a1d45"], { headingFont: "serif", headingWeight: 600, radius: 18, texture: "grain", rules: 1 }),
  s("era", "frutiger-aero", "Frutiger Aero", "Frutiger Aero", "藍天、綠地、水珠與玻璃光澤，樂觀的科技感", "glossy sky blue and fresh green, glassy highlights, bubbles, clean humanist sans", ["#e8f6ff", "#0f3554", "#1379c4", "#3f9a1f", "#ffffff"], { headingFont: "sans", headingWeight: 600, radius: 22, shadow: "soft", shadowOffset: 8, imageRadius: 22 }),
  s("era", "y2k", "Y2K 未來主義", "Y2K Futurism", "銀色金屬、冰藍與膠囊圓角，千禧年的未來想像", "millennium tech: silver, icy blue, pill shapes, chrome rings, tight futuristic sans", ["#e6ebf2", "#1b2340", "#2f5bea", "#d93aa6", "#f6f8fb"], { headingFont: "display", headingWeight: 800, headingCase: "upper", headingTracking: 0.04, radius: 40, border: 1.5, shadow: "soft", shadowOffset: 6, imageRadius: 40 }),
  s("era", "corporate-grunge", "企業頹廢風", "Corporate Grunge", "冷灰藍、磨損紋理與細小的技術字", "late-90s tech grunge: steel blue and grey, scratched texture, tiny technical type, grids", ["#c9d0d3", "#1d2327", "#34505f", "#a33a26", "#b5bec2"], { headingFont: "sans", headingWeight: 800, headingTracking: -0.03, radius: 2, border: 1, texture: "grain", labels: "mono", density: 0.7, imageFilter: "mono" }),
  s("era", "pacific-punk", "太平洋龐克浪潮", "Pacific Punk Wave", "桃紅配青綠，衝浪與滑板的塗鴉能量", "surf-skate energy: hot pink, teal, yellow, wavy shapes, bold hand-drawn marks", ["#fff3d6", "#14213d", "#e62a6c", "#008c86", "#ffe08a"], { headingFont: "hand", headingWeight: 700, radius: 14, border: 3, shadow: "hard", shadowOffset: 5, imageTilt: 2, labels: "sticker" }),
  s("era", "angelcore", "天使核", "Angelcore", "雲朵、柔光與粉白，輕盈夢幻", "soft heavenly pastels: cloud white, blush, pale blue, glow, delicate serif", ["#fbf6f4", "#5a4a55", "#b56a85", "#5f93c4", "#f3e9ee"], { headingFont: "serif", headingWeight: 400, radius: 30, shadow: "soft", shadowOffset: 10, density: 0.15, imageRadius: 30 }),
  s("era", "vaporwave", "蒸汽波", "Vaporwave", "粉紫漸層、格線地平線與復古夕陽", "pink-to-cyan dusk, perspective grid, retro striped sun, wide-tracked type", ["#241a4a", "#f7e9ff", "#ff71ce", "#01cdfe", "#33246b"], { headingFont: "display", headingWeight: 700, headingCase: "upper", headingTracking: 0.12, radius: 0, border: 1, texture: "grid" }),
  // ---- 數位與 3D
  s("digital", "post-internet", "後網路藝術", "Post-Internet Art", "介面視窗、預設漸層與素材圖混在一起的拼貼", "desktop windows, default gradients, stock-like objects collaged, deliberate awkwardness", ["#eef0f5", "#111111", "#2f5bff", "#0f9960", "#ffffff"], { headingFont: "sans", headingWeight: 500, radius: 6, border: 1, shadow: "soft", shadowOffset: 6, labels: "mono" }),
  s("digital", "acid", "酸性設計", "Acid Graphics", "螢光綠配黑、金屬感與扭曲的尖刺圖形", "black with acid green, chrome, warped shapes, spiky stars, aggressive heavy type", ["#0b0b0c", "#f2f2f2", "#c6ff00", "#b08cff", "#18181a"], { headingFont: "display", headingWeight: 900, headingCase: "upper", headingTracking: -0.04, radius: 0, border: 1 }),
  s("digital", "cybersigil", "賽博符印", "Cybersigilism", "尖銳對稱的細線紋樣，像金屬刺青", "thin sharp symmetric thorn-like linework, black and silver, dark ground", ["#0d0f12", "#dfe5ea", "#a9b8c6", "#ff5a5a", "#171a1f"], { headingFont: "serif", headingWeight: 400, headingTracking: 0.08, headingCase: "upper", radius: 0, rules: 1, density: 0.2 }),
  s("digital", "hyperpop", "Hyperpop 視覺設計", "Hyperpop Graphics", "高飽和糖果色、貼紙與滿出來的可愛", "max-saturation candy colours, stickers, sparkles, bubbly type, joyful overload", ["#fff0fb", "#2b0a3d", "#e010b8", "#0a8fb0", "#e9ffb8"], { headingFont: "rounded", bodyFont: "rounded", headingWeight: 900, radius: 26, border: 3, shadow: "hard", shadowOffset: 6, labels: "sticker", imageTilt: -2 }),
  s("digital", "webcore", "復古網頁", "Retro Web / Webcore", "早期網頁：藍色連結、斜面按鈕與灰底", "early web: system serif, blue underlined links, bevel buttons, grey panels, tables", ["#c0c0c0", "#000000", "#0000ee", "#8b008b", "#ffffff"], { headingFont: "serif", bodyFont: "serif", headingWeight: 700, radius: 0, border: 2, shadow: "hard", shadowOffset: 2, density: 0.75 }),
  s("digital", "glitch", "故障藝術", "Glitch Art", "畫面橫向撕裂、紅藍錯位與雜訊", "horizontal slice displacement, RGB channel split, scanlines, digital noise on dark", ["#101014", "#f4f4f6", "#ff2a6d", "#05d9e8", "#1b1b22"], { headingFont: "mono", headingWeight: 700, headingCase: "upper", radius: 0, border: 1, labels: "mono", imageFilter: "contrast" }),
  s("digital", "datamosh", "資料崩壞特效", "Datamoshing", "影像像被拖拉融化，留下色塊殘影", "smeared pixel blocks, melted motion trails, compression artefacts, bleeding colour", ["#15131c", "#f1eefc", "#9a86ff", "#ff9a3c", "#221e2e"], { headingFont: "sans", headingWeight: 800, radius: 0, imageFilter: "contrast", texture: "grain" }),
  s("digital", "low-poly", "低多邊形 CGI", "Low-Poly CGI", "少量三角面拼成的立體造型，早期 3D 遊戲感", "faceted triangles, flat-shaded early 3D, simple geometry, limited palette", ["#dfe9f2", "#1c2b3a", "#1f6fd6", "#d9532f", "#f3f7fb"], { headingFont: "display", headingWeight: 800, radius: 4, border: 2, shadow: "hard", shadowOffset: 4 }),
  s("digital", "liquid-chrome", "液態金屬", "Liquid Chrome", "流動的鏡面金屬與冷光反射", "flowing mirror-metal blobs, cool reflections, silver on black, sleek sans", ["#0c0d10", "#eef1f5", "#b9c4d1", "#6aa8ff", "#1a1d22"], { headingFont: "display", headingWeight: 600, headingTracking: -0.03, radius: 40, shadow: "soft", shadowOffset: 10, imageRadius: 40 }),
  s("digital", "holographic", "全像雷射質感", "Holographic Graphics", "彩虹折射的雷射膜光澤", "iridescent foil: pastel rainbow shifts, light ground, shimmering gradients", ["#f5f3fb", "#23203a", "#6d4de0", "#12867f", "#ffffff"], { headingFont: "sans", headingWeight: 600, radius: 20, shadow: "soft", shadowOffset: 8, imageRadius: 20 }),
  s("digital", "digital-impressionism", "數位印象派", "Digital Impressionism", "色點筆觸堆出的光影，柔和不銳利", "soft dabs of colour building light, painterly, blurred edges, gentle serif", ["#f3efe6", "#2f3a3a", "#3f725a", "#b97a1f", "#e7e2d4"], { headingFont: "serif", headingWeight: 500, radius: 12, texture: "paper", imageFilter: "warm", density: 0.25 }),
  s("digital", "morphing", "物件變形動畫", "Morphing Objects", "形狀在兩種樣子之間滑順變化", "smooth blobs caught between two shapes, soft 3D gradients, playful", ["#f4f1ff", "#201a3a", "#6a48f0", "#d94f7d", "#ffffff"], { headingFont: "rounded", headingWeight: 800, radius: 32, shadow: "soft", shadowOffset: 10, imageRadius: 48 }),
  s("digital", "dirty-gradient", "髒漸層", "Dirty Gradients", "帶顆粒、有點混濁的漸層色", "muddy grainy gradients, film noise, muted orange-violet blends, modern sans", ["#1b1a18", "#f3efe8", "#e87a4a", "#8b99e8", "#2a2825"], { headingFont: "sans", headingWeight: 500, headingTracking: -0.02, radius: 16, texture: "grain", density: 0.2 }),
  // ---- 印刷與類比
  s("print", "riso", "孔版印刷", "Risograph", "兩三個專色疊印，帶顆粒與套色錯位", "2-3 flat spot inks overprinted, grain, slight misregistration, off-white paper", ["#f4efe4", "#1d2a6b", "#e8443a", "#d9a013", "#ebe4d3"], { headingFont: "display", headingWeight: 800, radius: 0, texture: "grain", imageFilter: "duotone", border: 2 }),
  s("print", "photocopy", "影印質感", "Photocopy / Xerox", "高反差黑白、碳粉顆粒與複印痕跡", "high-contrast black and white, toner grain, copied edges, raw cut-and-paste", ["#efefec", "#111111", "#111111", "#c9261f", "#dcdcd8"], { headingFont: "display", headingWeight: 900, headingCase: "upper", radius: 0, border: 2, texture: "grain", imageFilter: "contrast", density: 0.7 }),
  s("print", "halftone", "半色調網點", "Halftone", "大小不一的圓點排出明暗", "dots of varying size building tone, comic-print feel, bold primaries", ["#fff7e0", "#1a1a1a", "#d62839", "#1d5fa8", "#fde9b0"], { headingFont: "display", headingWeight: 900, radius: 0, border: 3, shadow: "hard", shadowOffset: 5, texture: "dots" }),
  s("print", "scanography", "掃描攝影", "Scanography", "物件貼在掃描器上：黑底、淺景深與拖影", "objects pressed on a scanner: black ground, shallow depth, light streaks", ["#0e0e10", "#f0ede6", "#d8c9a3", "#8fb7a5", "#1a1a1d"], { headingFont: "serif", headingWeight: 400, radius: 0, imageFilter: "contrast", density: 0.15 }),
  s("print", "cyanotype", "藍曬", "Cyanotype", "普魯士藍底上的白色植物剪影", "Prussian blue ground with white botanical silhouettes, brushed edges", ["#123a6b", "#eef4fb", "#b9d6f5", "#ffffff", "#0e2f58"], { headingFont: "serif", headingWeight: 500, radius: 2, texture: "paper", imageFilter: "duotone", rules: 1 }),
  s("print", "mezzotint", "美柔汀", "Mezzotint", "從深黑裡慢慢亮起來的柔和明暗", "velvety blacks with soft forms emerging, fine grain, quiet classical type", ["#121110", "#e9e3d8", "#c9a970", "#9b8468", "#1d1b19"], { headingFont: "serif", headingWeight: 400, headingTracking: 0.04, radius: 0, texture: "grain", density: 0.15 }),
  s("print", "marbling", "紙上大理石紋", "Paper Marbling", "顏料在水面拖出的流動紋路", "floated pigment combed into flowing veins, book-endpaper colours", ["#f4ecdf", "#2b2a33", "#27556f", "#b84a32", "#e8dcc6"], { headingFont: "serif", headingWeight: 600, radius: 8, texture: "paper", imageFrame: 8 }),
  s("print", "punk-zine", "龐克誌", "Punk Zine", "剪貼字、膠帶與粗黑筆跡", "ransom-note letters, tape, marker scrawl, photocopied black with one loud colour", ["#f2efe6", "#0d0d0d", "#e0146e", "#f6e11e", "#e2ded2"], { headingFont: "display", bodyFont: "mono", headingWeight: 900, headingCase: "upper", radius: 0, border: 3, imageTilt: 3, labels: "tag", texture: "grain", imageFilter: "contrast", density: 0.75 }),
  s("print", "rubber-stamp", "橡皮章圖像", "Rubber Stamp", "單色蓋印，墨色不勻的圓章與邊框", "single-colour stamped marks, uneven ink, round seals and frames", ["#f5efe2", "#2a2a2a", "#b3261e", "#1f4e79", "#eadfca"], { headingFont: "serif", headingWeight: 700, headingCase: "upper", headingTracking: 0.08, radius: 4, border: 2, borderStyle: "double", labels: "tag", texture: "paper" }),
  s("print", "engraving", "古董版畫插圖", "Antique Engraving", "細密的平行線刻出明暗", "fine parallel hatching building tone, old book plates, sepia ink", ["#f3ecdc", "#2a2118", "#7a4b2a", "#4a5d3a", "#e7dcc3"], { headingFont: "serif", bodyFont: "serif", headingWeight: 500, radius: 0, rules: 1, texture: "paper", imageFilter: "warm", numerals: true }),
  // ---- 字體與編排
  s("type", "swiss", "瑞士風格", "Swiss Style", "嚴謹網格、無襯線大字與紅黑白", "strict grid, large grotesque type, flush left, red black white, no ornament", ["#f6f5f1", "#111111", "#d81f17", "#111111", "#eceae4"], { headingFont: "display", headingWeight: 800, headingTracking: -0.03, radius: 0, rules: 2, numerals: true, align: "start" }),
  s("type", "anti-design", "反設計", "Anti-Design", "故意打破規則：撞色、歪斜與擁擠", "rules broken on purpose: clashing colour, tilt, crowding, mixed type", ["#f9ff3d", "#1100ff", "#e01515", "#007a33", "#ffffff"], { headingFont: "display", bodyFont: "serif", headingWeight: 900, radius: 0, border: 4, imageTilt: -4, shadow: "hard", shadowOffset: 8, density: 0.85 }),
  s("type", "blackletter", "黑字體", "Blackletter", "中世紀手抄本的粗黑折筆字與紅色首字", "medieval manuscript: heavy broken strokes, red initials, parchment", ["#efe6d2", "#16120f", "#9b1c1c", "#8a6a1f", "#e2d6ba"], { headingFont: "serif", bodyFont: "serif", headingWeight: 900, radius: 0, rules: 2, texture: "paper" }),
  s("type", "distorted-type", "變形字體", "Distorted Typography", "被拉長、扭曲、液化的大字", "stretched, warped, liquified headline type as the picture itself", ["#111111", "#fafafa", "#ff5b2e", "#e5ff00", "#1c1c1c"], { headingFont: "display", headingWeight: 900, headingCase: "upper", headingTracking: -0.05, radius: 0 }),
  s("type", "ascii", "ASCII 藝術", "ASCII Art", "用字元排出圖像，終端機的綠字", "pictures built from characters, terminal green on black, monospace", ["#0b100c", "#b7f5c0", "#39ff7a", "#f5d76e", "#131a15"], { headingFont: "mono", bodyFont: "mono", headingWeight: 700, radius: 0, border: 1, borderStyle: "dashed", labels: "mono" }),
  s("type", "thermal-receipt", "感熱紙收據", "Thermal Receipt", "窄長白紙、等寬字、虛線與條碼", "narrow white paper, monospace, dashed rules, barcodes, totals", ["#f7f6f1", "#26262a", "#26262a", "#c22f2f", "#ffffff"], { headingFont: "mono", bodyFont: "mono", headingWeight: 700, headingCase: "upper", radius: 0, border: 1, borderStyle: "dashed", rules: 1, labels: "mono", measure: 32, align: "center" }),
  s("type", "apothecary", "古藥房標籤", "Apothecary Labels", "雙線邊框、襯線小字與藥瓶標籤的秩序", "old pharmacy labels: double frames, small caps serif, tidy centred hierarchy", ["#efe7d3", "#2b241b", "#2f5d50", "#8a3b2a", "#e3d8bd"], { headingFont: "serif", bodyFont: "serif", headingWeight: 600, headingCase: "upper", headingTracking: 0.1, radius: 2, border: 1, borderStyle: "double", labels: "tag", texture: "paper", align: "center" }),
  // ---- 圖案與插畫
  s("pattern", "gzhel", "格熱利陶瓷", "Gzhel", "白瓷上的鈷藍花卉筆觸", "cobalt blue brushed florals on white porcelain", ["#fbfcff", "#14306e", "#1f4fbf", "#4f7fd6", "#eaf0fb"], { headingFont: "serif", headingWeight: 600, radius: 24, border: 1, imageRadius: 24 }),
  s("pattern", "toile", "茹伊印花布", "Toile de Jouy", "單色細線的田園圖案，重複鋪滿", "single-colour fine-line pastoral scenes repeated on cream", ["#f6efe2", "#7a2b3a", "#7a2b3a", "#3b5b7a", "#efe4d0"], { headingFont: "serif", bodyFont: "serif", headingWeight: 500, radius: 0, rules: 1, texture: "paper" }),
  s("pattern", "op-art", "歐普藝術", "Op Art", "黑白線條造成的視覺錯動", "black and white lines and checks that seem to move and bulge", ["#ffffff", "#000000", "#000000", "#e01515", "#f0f0f0"], { headingFont: "display", headingWeight: 900, radius: 0, border: 2, density: 0.5 }),
  s("pattern", "cross-stitch", "十字繡圖案", "Cross Stitch", "小十字一格一格繡出的圖樣", "small x stitches on woven cloth forming folk motifs", ["#f5efe3", "#5b2333", "#b82a42", "#2f6f5e", "#ebe2d0"], { headingFont: "mono", headingWeight: 700, radius: 0, border: 2, borderStyle: "dashed", texture: "grid" }),
  s("pattern", "cn-label", "復古中國商品標籤", "Vintage Chinese Commercial Labels", "紅黃配色、對稱邊框與醒目大字", "red and yellow, symmetric frames, sunbursts, bold centred lettering", ["#f3dfb0", "#5a1210", "#c8281e", "#1f6b4f", "#ecd08d"], { headingFont: "serif", headingWeight: 900, radius: 0, border: 3, borderStyle: "double", labels: "tag", align: "center" }),
  s("pattern", "jp-matchbox", "復古日本火柴盒標籤", "Vintage Japanese Matchbox Labels", "方寸之間的大膽圖案與少數幾個套色", "tiny labels with bold simple pictures in two or three flat inks", ["#efe2c6", "#1f2a44", "#c93d27", "#2f7d6b", "#e4d3ae"], { headingFont: "display", headingWeight: 800, radius: 2, border: 3, texture: "paper", mobileColumns: 2 }),
  s("pattern", "rubber-hose", "橡皮管動畫", "Rubber Hose Animation", "三〇年代卡通：彎彎的手腳與黑白墨線", "1930s cartoons: noodle limbs, pie eyes, thick ink outlines, cream paper", ["#f4ecd8", "#141414", "#141414", "#c93324", "#e8dcc0"], { headingFont: "hand", bodyFont: "rounded", headingWeight: 700, radius: 30, border: 3, shadow: "hard", shadowOffset: 5, texture: "grain" }),
  s("pattern", "pulp-scifi", "通俗科幻插畫", "Pulp Sci-Fi", "火箭、星球與飽和的橘藍對比", "rockets and ringed planets, saturated orange against deep blue, loud titles", ["#14213d", "#fdf0d5", "#f77f00", "#ff5d5d", "#1d2f55"], { headingFont: "display", headingWeight: 900, headingCase: "upper", radius: 0, border: 2, texture: "grain" }),
  // ---- 攝影與科學
  s("photo", "soft-focus", "柔焦靜物攝影", "Soft-Focus Still Life", "霧霧的光暈裡的靜物", "hazy glow around quiet still lifes, muted warm tones, light serif", ["#efe9e1", "#4a4038", "#9a6a52", "#6f8169", "#e4dccf"], { headingFont: "serif", headingWeight: 400, radius: 4, shadow: "soft", shadowOffset: 10, imageFilter: "warm", density: 0.15 }),
  s("photo", "infrared", "紅外線攝影", "Infrared Photography", "樹葉變粉白、天空變深的超現實風景", "foliage turned pink-white under dark skies, dreamlike false colour", ["#1b2233", "#fbeff2", "#ff6fa3", "#f4c6d7", "#263049"], { headingFont: "sans", headingWeight: 300, headingTracking: 0.04, radius: 6, imageFilter: "duotone" }),
  s("photo", "thermal", "熱成像效果", "Thermal Imaging", "從紫藍到紅黃的溫度色階", "heat-map false colour from violet through red to yellow, readout labels", ["#120a2a", "#fff6d6", "#ff6a2b", "#ffd400", "#2a1160"], { headingFont: "mono", headingWeight: 700, radius: 8, labels: "mono", imageFilter: "contrast" }),
  s("photo", "sci-diagram", "科學圖解", "Scientific Diagrams", "編號標註、細引線與剖面圖", "numbered callouts, thin leader lines, cross-sections, textbook plates", ["#f7f4ea", "#1f2933", "#b83c0b", "#1d4fd0", "#ece7d6"], { headingFont: "serif", headingWeight: 600, radius: 0, rules: 1, numerals: true, labels: "mono", texture: "grid" }),
  s("photo", "microscopy", "顯微影像", "Microscopy Imagery", "圓形視野裡的細胞與螢光染色", "cells in a round field of view, fluorescent stains on black", ["#07090d", "#e8f6f1", "#3dffb0", "#ff6fb5", "#111820"], { headingFont: "sans", headingWeight: 300, headingTracking: 0.06, radius: 48, imageRadius: 999, labels: "mono" }),
  s("photo", "topographic", "等高線圖形", "Topographic Graphics", "一圈圈的等高線與測量標記", "contour lines, survey marks and coordinates, map greens and ochre", ["#eef0e6", "#26382c", "#a84e1c", "#3f6f55", "#e2e6d6"], { headingFont: "sans", headingWeight: 700, radius: 0, rules: 1, labels: "mono", texture: "grid" }),
  s("photo", "photomontage", "照片蒙太奇", "Photomontage", "剪下的影像碎片重組成新畫面", "cut photo fragments reassembled, scale jumps, one bold red shape", ["#ece7dd", "#151515", "#d7261e", "#1e3f8a", "#ddd6c8"], { headingFont: "display", headingWeight: 900, radius: 0, border: 2, imageTilt: 4, imageFrame: 6, imageFilter: "mono" }),
  s("photo", "liminal", "閾限空間攝影", "Liminal Space", "空無一人的走廊與日光燈下的安靜", "empty corridors under fluorescent light, yellowed walls, uneasy calm", ["#d9d6c3", "#3c3b33", "#5f6435", "#8a7421", "#cfcbb5"], { headingFont: "sans", headingWeight: 300, radius: 0, density: 0.1, imageFilter: "warm" }),
  // ---- 延伸
  s("more", "memphis", "孟菲斯設計", "Memphis Design", "幾何色塊、波浪線與黑白條紋的撞色", "clashing geometric shapes, squiggles, black-and-white stripes, 80s play", ["#fff6e9", "#151515", "#e63b72", "#0f9488", "#ffe45e"], { headingFont: "display", headingWeight: 900, radius: 0, border: 3, shadow: "hard", shadowOffset: 6, labels: "sticker" }),
  s("more", "pixel", "像素藝術", "Pixel Art", "一格一格拼出的低解析圖像", "low-resolution pictures built from square pixels, limited game palette", ["#1a1c2c", "#f4f4f4", "#41a6f6", "#ffcd75", "#29366f"], { headingFont: "mono", bodyFont: "mono", headingWeight: 700, radius: 0, border: 4, shadow: "hard", shadowOffset: 4, texture: "grid" }),
  s("more", "linocut", "油氈版畫", "Linocut", "刀刻的粗線條與滿版單色油墨", "bold carved lines, gouge marks, solid single-colour ink on paper", ["#f1e8d5", "#1c1c1c", "#1f5c4d", "#b83d26", "#e5d9bf"], { headingFont: "display", headingWeight: 900, radius: 0, border: 3, texture: "paper", imageFilter: "contrast" }),
  s("more", "art-nouveau", "新藝術風格", "Art Nouveau", "像植物一樣流動的曲線與裝飾邊框", "flowing plant-like curves, ornamental frames, muted golds and greens", ["#f2e9d0", "#33402d", "#8f6524", "#4f7340", "#e6dab8"], { headingFont: "serif", headingWeight: 500, headingTracking: 0.03, radius: 40, border: 1, rules: 1, texture: "paper", imageRadius: 999 }),
  s("more", "claymorphism", "黏土風", "Claymorphism", "圓胖柔軟的立體感，像捏出來的黏土", "puffy rounded 3D shapes, soft inner light, pastel clay colours", ["#eef0ff", "#2d2a55", "#6455e8", "#d9537a", "#ffffff"], { headingFont: "rounded", bodyFont: "rounded", headingWeight: 800, radius: 36, shadow: "soft", shadowOffset: 12, imageRadius: 36 }),
];

const byId = new Map(styleBook.map((x) => [x.id, x]));
/** The style with this id; undefined for an unknown or missing id (an older or newer list). */
export const styleById = (id: string | undefined | null) => (id ? byId.get(id) : undefined);

/** What the AI reads for a picked style: its English name and cues, never the id alone. */
export const lookCue = (id: string | undefined) => { const x = styleById(id); return x ? `${x.en}: ${x.cue}`.slice(0, 140) : undefined; };

/** The picked style as a design direction: the site is drawn from its tokens; nothing moves. */
export function styleDirection(look: StyleLook): Direction {
  return { name: look.name.slice(0, 12), why: look.about.slice(0, 60), concept: "none", theme: "classic", composition: "tidy", plan: null, compose: null, art: null, tokens: look.tokens };
}

const fontWords: Record<string, string> = { sans: "黑體", serif: "襯線字", rounded: "圓體", mono: "等寬字", display: "粗黑體", hand: "手寫感" };
/** What picking this style changes on the site, in a few plain words. */
export function lookEffects(look: StyleLook): string[] {
  const t = look.tokens;
  return [
    fontWords[t.headingFont ?? "sans"] + "標題",
    (t.radius ?? 12) >= 20 ? "大圓角" : (t.radius ?? 12) <= 4 ? "直角" : "小圓角",
    t.shadow === "hard" ? "硬陰影" : t.shadow === "soft" ? "柔陰影" : "",
    (t.border ?? 0) >= 2 ? "粗框線" : "",
    t.texture && t.texture !== "none" ? ({ paper: "紙紋", grain: "顆粒", dots: "網點", grid: "格線" } as const)[t.texture] : "",
  ].filter(Boolean);
}

/** Styles matching a search (name, English name or description), within a group when given. */
export function searchStyles(text: string, group?: StyleGroup | "all") {
  const q = text.trim().toLowerCase();
  return styleBook.filter((x) => (!group || group === "all" || x.group === group) && (!q || (x.name + x.en + x.about).toLowerCase().includes(q)));
}
