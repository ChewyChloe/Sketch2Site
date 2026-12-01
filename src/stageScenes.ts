// The 3D signature scenes a direction may give a site (drawn by stageScene.ts; names only here,
// so the page format and the server never load three.js).
export const stageScenes = ["light-dust", "floating-gallery", "photo-wave"] as const;
export type StageSceneId = (typeof stageScenes)[number];
export const stageSceneLabels: Record<StageSceneId, string> = { "light-dust": "光塵漂浮", "floating-gallery": "漂浮照片牆", "photo-wave": "照片波紋" };
/** Which section each scene lives in. */
export const stageSceneSection: Record<StageSceneId, "hero" | "gallery"> = { "light-dust": "hero", "floating-gallery": "gallery", "photo-wave": "hero" };
