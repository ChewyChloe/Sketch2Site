import type { PageSpec } from "./pageSpec";
import artPlanCss from "./artPlan.css?raw";
import compositionPlanCss from "./compositionPlan.css?raw";
import compositionPlanSource from "./compositionPlan.ts?raw";
import artDirectionCss from "./artDirection.css?raw";
import artDetailCss from "./artDetail.css?raw";
import artMasterCss from "./artMaster.css?raw";
import siteQualityCss from "./siteQuality.css?raw";
import contrastGuardSource from "./contrastGuard.ts?raw";
import designTokensSource from "./designTokens.ts?raw";
import designTokensCss from "./designTokens.css?raw";
import designStrategySource from "./designStrategy.ts?raw";
import sectionRolesSource from "./sectionRoles.ts?raw";
import artDirectionSchemaSource from "./artDirectionSchema.ts?raw";
import designPatchSource from "./designPatch.ts?raw";
import smartFillSchemaSource from "./smartFillSchema.ts?raw";
import referenceHundredSource from "./ReferenceHundred.ts?raw";
import cinematicMotionSource from "./CinematicMotion.tsx?raw";
import mediaRuntimeSource from "./MediaRuntime.tsx?raw";
import depthSource from "./Depth3D.tsx?raw";
import depthSceneSource from "./depthScene.ts?raw";
import stageSource from "./Stage3D.tsx?raw";
import stageSceneSource from "./stageScene.ts?raw";
import stageScenesSource from "./stageScenes.ts?raw";
import worldSource from "./World3D.tsx?raw";
import interactSource from "./Interact.tsx?raw";
import worldSceneSource from "./worldScene.ts?raw";
import worldsSource from "./worlds.ts?raw";
import ixStagingSource from "./ixStaging.ts?raw";
import cinematicTextSource from "./CinematicText.tsx?raw";
import storyMotionSource from "./StoryMotion.tsx?raw";
import advancedMotionSource from "./AdvancedMotion.tsx?raw";
import signatureMotionSource from "./SignatureMotion.tsx?raw";
import referenceTypographySource from "./ReferenceTypography.ts?raw";
import referenceMotionSource from "./ReferenceMotion.tsx?raw";
import referenceMetaSource from "./referenceMotions.ts?raw";
import artPlanSource from "./artPlan.ts?raw";
import sectionLayoutSource from "./sectionLayout.ts?raw";
import sectionLockSource from "./sectionLock.ts?raw";
import assetSchema from "./assetRef.ts?raw";
import { builtInAssets, motionAssetRefs, isLocalAsset } from "./assetRef";
import { readAsset } from "./assets";
import type { PageNode } from "./pageSpec";
import { PageSchema, allSections, mediaAssetRefs } from "./pageSpec";
import { zipProject, type ProjectFile } from "./archive";
import { exportDisplayFonts, exportFontFiles, huninn, notoSansTC, notoSerifTC, usesSerif } from "./exportFonts";
import notices from "../THIRD_PARTY_NOTICES.md?raw";
import foldGeometrySource from "./foldGeometry.ts?raw";
import physicsSource from "./physics.ts?raw";
import physicsTagsSource from "./PhysicsTags.tsx?raw";
import foldSource from "./FoldReveal.tsx?raw";
import extendedMotionSource from "./ExtendedMotion.tsx?raw";
import motionRuntimeSource from "./MotionRuntime.tsx?raw";
import motionSource from "./motion.ts?raw";
import motionCatalogSource from "./motionCatalog.ts?raw";
import runtime from "./PageRuntime.tsx?raw";
import schema from "./pageSpec.ts?raw";
import styles from "./pageRuntime.css?raw";
import tokens from "./exportTokens.css?raw";
import manifest from "./export-template/package.json?raw";
import lock from "./export-template/package-lock.json?raw";
/** Licensed pictures: creator, source page and licence (CC0 / public domain need no credit, but it is kept). */
function creditsFile(credits: NonNullable<PageSpec["credits"]>) {
  const one = (t: string) => t.replace(/[\r\n`]/g, " ");
  const lines = Object.entries(credits).map(([ref, c]) => {
    if (c.source === "openverse") return `- \`public${ref}\`: "${one(c.title)}"${c.creator ? ` by ${one(c.creator)}` : ""}. ${c.license === "cc0" ? "CC0 " + (c.licenseVersion ?? "1.0") : "Public Domain Mark " + (c.licenseVersion ?? "1.0")}${c.licenseUrl ? ` (${c.licenseUrl})` : ""}. Source: ${c.landingUrl} via Openverse (${c.provider}).`;
    if (c.source === "unsplash") return `- ${ref}: Photo by ${one(c.creator)} (${c.creatorUrl}) on Unsplash (${c.landingUrl}). Unsplash License (https://unsplash.com/license). Shown from ${c.imageUrl.split("?")[0]} as Unsplash requires; not copied into this project.`;
    if (c.source === "logodev") return `- ${ref}: ${one(c.title)} logo (${c.domain}), Logos provided by Logo.dev (https://logo.dev). A trademark of its owner, used only to identify the brand. Loaded from img.logo.dev in the visitor's browser.`;
    return `- \`public${ref}\`: made with OpenAI Images (${one(c.model)}) on ${c.createdAt.slice(0, 10)} for this site: "${one(c.title)}".`;
  });
  return ["# Picture credits", "", "Openverse pictures are CC0 or marked public domain (credit kept as a courtesy). Unsplash photos and Logo.dev logos are shown from their services with the credit their terms ask for; the site shows that credit too.", "", ...lines, ""].join("\n");
}
export async function exportProjectFiles(
  input: unknown,
): Promise<ProjectFile[]> {
  const page = PageSchema.parse(input);
  const refs = new Set<string>();
  const walk = (node: PageNode) => {
    if (node.src) refs.add(node.src);
    motionAssetRefs(node.effects).forEach(ref=>refs.add(ref));
    mediaAssetRefs(node.media).forEach((ref) => refs.add(ref));
    node.children?.forEach(walk);
  };
  allSections(page).forEach(walk);
  if (page.brand?.logo) refs.add(page.brand.logo);
  if (page.brand?.logoAlt) refs.add(page.brand.logoAlt);
  if (page.brand?.icon) refs.add(page.brand.icon);
  const files: ProjectFile[] = [
    { path: "package.json", content: manifest },
    { path: "THIRD_PARTY_NOTICES.md", content: notices },
    ...(page.credits && Object.keys(page.credits).length ? [{ path: "CREDITS.md", content: creditsFile(page.credits) }] : []),
    { path: "package-lock.json", content: lock },
    {
      path: "index.html",
      content:
        '<!doctype html><html lang="zh-Hant"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>匯出網站</title>' + (page.brand?.icon ? '<link rel="icon" href=".' + page.brand.icon + '"/>' : '') + '</head><body><div id="root"></div><script type="module" src="./src/main.tsx"></script></body></html>',
    },
    {
      path: "tsconfig.json",
      content: JSON.stringify(
        {
          compilerOptions: {
            target: "ES2022",
            lib: ["ES2022", "DOM", "DOM.Iterable"],
            module: "ESNext",
            moduleResolution: "Bundler",
            jsx: "react-jsx",
            strict: true,
            skipLibCheck: true,
            noEmit: true,
            resolveJsonModule: true,
            allowImportingTsExtensions: true,
            types: ["vite/client"],
          },
          include: ["src", "vite.config.ts"],
        },
        null,
        2,
      ),
    },
    {
      path: "vite.config.ts",
      content:
        'import { defineConfig } from "vite";\nexport default defineConfig({base:"./"});\n',
    },
    {
      path: "src/main.tsx",
      content:
        'import { createRoot } from "react-dom/client";\nimport { PageRuntime } from "./PageRuntime";\nimport page from "./page.json";\nimport "./fonts.css";\nimport "./tokens.css";\ndocument.title=page.metadata.title;\ncreateRoot(document.getElementById("root")!).render(<PageRuntime input={page}/>);\n',
    },
    { path: "src/PageRuntime.tsx", content: runtime },
    { path: "src/pageSpec.ts", content: schema },
    { path: "src/artPlan.css", content: artPlanCss },
    { path: "src/compositionPlan.css", content: compositionPlanCss },
    { path: "src/compositionPlan.ts", content: compositionPlanSource },
    { path: "src/artDirection.css", content: artDirectionCss },
    { path: "src/artDetail.css", content: artDetailCss },
    { path: "src/artMaster.css", content: artMasterCss },
    { path: "src/siteQuality.css", content: siteQualityCss },
    { path: "src/contrastGuard.ts", content: contrastGuardSource },
    { path: "src/designTokens.ts", content: designTokensSource },
    { path: "src/designTokens.css", content: designTokensCss },
    { path: "src/designStrategy.ts", content: designStrategySource },
    { path: "src/sectionRoles.ts", content: sectionRolesSource },
    { path: "src/artDirectionSchema.ts", content: artDirectionSchemaSource },
    { path: "src/designPatch.ts", content: designPatchSource },
    { path: "src/smartFillSchema.ts", content: smartFillSchemaSource },
    { path: "src/artPlan.ts", content: artPlanSource },
    { path: "src/sectionLayout.ts", content: sectionLayoutSource },
    { path: "src/sectionLock.ts", content: sectionLockSource },
    { path: "src/motion.ts", content: motionSource },
    { path: "src/ExtendedMotion.tsx", content: extendedMotionSource },
    { path: "src/AdvancedMotion.tsx", content: advancedMotionSource },
    { path: "src/SignatureMotion.tsx", content: signatureMotionSource },
    { path: "src/ReferenceHundred.ts", content: referenceHundredSource },
    { path: "src/ReferenceMotion.tsx", content: referenceMotionSource },
    { path: "src/ReferenceTypography.ts", content: referenceTypographySource },
    { path: "src/referenceMotions.ts", content: referenceMetaSource },
    { path: "src/CinematicMotion.tsx", content: cinematicMotionSource },
    { path: "src/CinematicText.tsx", content: cinematicTextSource },
    { path: "src/StoryMotion.tsx", content: storyMotionSource },
    { path: "src/MotionRuntime.tsx", content: motionRuntimeSource },
    { path: "src/MediaRuntime.tsx", content: mediaRuntimeSource },
    { path: "src/Depth3D.tsx", content: depthSource },
    { path: "src/depthScene.ts", content: depthSceneSource },
    { path: "src/Stage3D.tsx", content: stageSource },
    { path: "src/stageScene.ts", content: stageSceneSource },
    { path: "src/stageScenes.ts", content: stageScenesSource },
    { path: "src/Interact.tsx", content: interactSource },
    { path: "src/World3D.tsx", content: worldSource },
    { path: "src/worldScene.ts", content: worldSceneSource },
    { path: "src/worlds.ts", content: worldsSource },
    { path: "src/ixStaging.ts", content: ixStagingSource },
    { path: "src/physics.ts", content: physicsSource },
    { path: "src/PhysicsTags.tsx", content: physicsTagsSource },
    { path: "src/FoldReveal.tsx", content: foldSource },
    { path: "src/foldGeometry.ts", content: foldGeometrySource },
    { path: "src/motionCatalog.ts", content: motionCatalogSource },
    { path: "src/pageRuntime.css", content: styles },
    { path: "src/tokens.css", content: tokens },
    { path: "src/page.json", content: JSON.stringify(page, null, 2) },
    {
      path: "README.md",
      content:
        "# 匯出網站\n\n使用 Node.js 24 LTS，執行 `npm ci`、`npm run dev`；正式建置為 `npm run build`，預覽產物為 `npm run preview`，首次安裝需連線 npm，網站執行不需 Sketch2Site 後端，\n\n內容來自經驗證的頁面，文字、素材與已套用的受控動畫隨專案提供，修改後可自行建置；動畫遵守 prefers-reduced-motion，只包含目前頁面，不包含草稿、註記、編輯歷史、使用者秘密或 AI 呼叫功能，\n",
    },
  ];
  files.push({ path: "src/assetRef.ts", content: assetSchema });
  // Chinese fonts: only the pieces this page's text needs. Noto Sans TC always; 粉圓 only when the page uses it.
  const pageText = JSON.stringify(page);
  const usesRounded = /"rounded"/.test(pageText) || (page as { concept?: string }).concept === "poster";
  // 明體 (brand serif, serif themes and art directions): Noto Serif TC, only when the page uses it.
  files.push(...(await exportFontFiles(pageText, undefined, [notoSansTC, ...(usesRounded ? [huninn] : []), ...(usesSerif(page as never) ? [notoSerifTC] : [])])));
  // A design concept uses the Latin display fonts; they ride along in the same fonts.css.
  // A site drawn from design tokens names them too (EB Garamond, Hanken Grotesk, Space Mono).
  if ((page as { concept?: string }).concept || (page as { design?: unknown }).design) {
    const display = await exportDisplayFonts();
    const css = files.find((f) => f.path === "src/fonts.css");
    if (css) css.content = String(css.content) + "\n" + display.css;
    files.push(...display.files);
  }
  for (const ref of refs)
    if (isLocalAsset(ref)) {
      const image = await readAsset(ref);
      if (!image) throw new Error("找不到這張圖片，請重新匯入");
      files.push({
        path: "public" + ref,
        content: new Uint8Array(await image.blob.arrayBuffer()),
      });
    }
  for(const builtin of builtInAssets)if (refs.has(builtin)) {
    const response = await fetch(
      import.meta.env.BASE_URL + builtin.slice(1),
    );
    if (!response.ok) throw new Error("內建素材無法讀取");
    if (builtin.endsWith(".jpg")) {
      // Sample photos ship as JPEG; verify the magic bytes and a sane size.
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length > 400000 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error("內建素材格式無效");
      files.push({ path: "public" + builtin, content: bytes });
      continue;
    }
    const asset = await response.text();
    if (asset.length > 100000 || !asset.includes("<svg"))
      throw new Error("內建素材格式無效");
    files.push({ path: "public"+builtin, content: asset });
  }
  return files;
}
export async function exportProject(input: unknown) {
  return zipProject(await exportProjectFiles(input));
}
export async function downloadProject(input: unknown) {
  const zip = await exportProject(input),
    url = URL.createObjectURL(new Blob([zip], { type: "application/zip" })),
    link = document.createElement("a");
  link.href = url;
  link.download = "sketch2site-website.zip";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
