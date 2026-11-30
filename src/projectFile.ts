import { z } from "zod";
import { isOwnUpload, markOwnUploads, readAsset, storeAsset } from "./assets";
import { isLocalAsset } from "./assetRef";
import { PageSchema } from "./pageSpec";
import { PageRecordSchema, projectId as activePageKey } from "./pageStorage";
import { createProject } from "./projects";
import { CanvasSchema } from "./spec";
import { database } from "./storage";
import { currentDraft, listVersions, VersionListSchema } from "./versions";

// One project as a single file, to open it in another browser (2026-12-01: the three demo projects
// lived only in the browser that made them, so they could not be tried on the Preview site). The
// file holds the draft, the site, the site's versions (each with its draft) and the pictures both
// use. Opening it makes a new project; nothing already in the browser is replaced. Reference
// pictures kept only for study and sign-in state are not included.

const ProjectFileSchema = z.object({
  format: z.literal("sketch2site-project"),
  version: z.literal(1),
  savedAt: z.iso.datetime(),
  draft: z.unknown(),
  page: z.unknown().nullable(),
  versions: z.array(z.unknown()).max(40),
  pictures: z.array(z.object({ ref: z.string().max(120), type: z.enum(["image/jpeg", "image/png"]), data: z.string().max(3_000_000), own: z.boolean() }).strict()).max(10),
}).strict();
export type ProjectFile = z.infer<typeof ProjectFileSchema>;

const refsIn = (value: unknown, out = new Set<string>()) => {
  JSON.stringify(value ?? null, (_k, v) => { if (typeof v === "string" && isLocalAsset(v)) out.add(v); return v; });
  return out;
};
const toBase64 = async (blob: Blob) => { const bytes = new Uint8Array(await blob.arrayBuffer()); let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };

async function readStores(): Promise<{ draft: unknown; page: unknown }> {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(["drafts", "pages"]);
      const drafts = tx.objectStore("drafts"), pages = tx.objectStore("pages");
      const out: { draft: unknown; page: unknown } = { draft: null, page: null };
      drafts.get("current").onsuccess = (e) => { out.draft = (e.target as IDBRequest).result; };
      pages.get(activePageKey).onsuccess = (e) => { const r = PageRecordSchema.safeParse((e.target as IDBRequest).result); out.page = r.success ? r.data.pageSpec : null; };
      tx.oncomplete = () => resolve(out);
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

/** The open project as a file (JSON). */
export async function exportProjectFile(): Promise<{ name: string; file: ProjectFile }> {
  const { draft, page } = await readStores();
  // Oldest first, as stored; the same lookup the version panel uses.
  const versions = [...(await listVersions())].reverse();
  // The draft open in the app wins: it may not have been saved yet.
  const live = CanvasSchema.safeParse(currentDraft()), stored = CanvasSchema.safeParse(draft);
  if (!live.success && !stored.success) throw new ProjectFileError("草稿讀不到，請先儲存草稿");
  const d = live.success ? live.data : stored.data!;
  const list = Array.isArray(versions) ? versions.slice(-40) : [];
  const pictures: ProjectFile["pictures"] = [];
  for (const ref of refsIn([d, page, list])) {
    const asset = await readAsset(ref).catch(() => null);
    if (asset && pictures.length < 10) pictures.push({ ref, type: asset.blob.type as "image/jpeg" | "image/png", data: await toBase64(asset.blob), own: isOwnUpload(ref) });
  }
  return { name: d.metadata.name, file: { format: "sketch2site-project", version: 1, savedAt: new Date().toISOString(), draft: d, page: page ?? null, versions: list, pictures } };
}

export class ProjectFileError extends Error {}

/** Opens a project file as a new project (the caller reloads the app). */
export async function importProjectFile(text: string): Promise<string> {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new ProjectFileError("這不是 Sketch2Site 的專案檔"); }
  const parsed = ProjectFileSchema.safeParse(raw);
  if (!parsed.success) throw new ProjectFileError("這不是 Sketch2Site 的專案檔，或檔案已損壞");
  const f = parsed.data;
  const draft = CanvasSchema.safeParse(f.draft);
  if (!draft.success) throw new ProjectFileError("專案檔裡的草稿格式不對");
  const page = f.page == null ? null : PageSchema.safeParse(f.page);
  if (page && !page.success) throw new ProjectFileError("專案檔裡的網站格式不對");
  const listed = VersionListSchema.safeParse(f.versions);
  if (!listed.success) throw new ProjectFileError("專案檔裡的版本紀錄格式不對");
  const versions = listed.data.filter((v) => PageSchema.safeParse(v.page).success && (v.draft === undefined || CanvasSchema.safeParse(v.draft).success));
  // Pictures first: each is stored under the address its own bytes give (the stored address is
  // checked against them), so a file cannot point a project at a different picture.
  const own: string[] = [];
  for (const p of f.pictures) {
    const bytes = Uint8Array.from(atob(p.data), (c) => c.charCodeAt(0));
    const blob = new Blob([bytes], { type: p.type });
    const bitmap = await createImageBitmap(blob).catch(() => null);
    if (!bitmap) throw new ProjectFileError("專案檔裡有讀不到的圖片");
    const stored = await storeAsset(blob, bitmap.width, bitmap.height);
    if (stored.ref !== p.ref) throw new ProjectFileError("專案檔裡的圖片和記錄不符");
    if (p.own) own.push(p.ref);
  }
  markOwnUploads(own);
  const id = await createProject(draft.data.metadata.name, draft.data);
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["drafts", "pages"], "readwrite");
      if (page?.success) tx.objectStore("pages").put(PageRecordSchema.parse({ projectId: activePageKey, schemaVersion: 1, pageSpec: page.data, revision: 0, writerSessionId: crypto.randomUUID(), updatedAt: new Date().toISOString() }), activePageKey);
      tx.objectStore("drafts").put(versions, "versions:" + id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
  return id;
}
