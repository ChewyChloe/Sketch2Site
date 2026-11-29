import { readAsset } from "./assets";
import { readStudy, storeStudy, studyPattern } from "./studyStore";
import type { ReferencePurpose, ReferenceStyle } from "./referenceStyle";
import type { CanvasSpec } from "./spec";

// Reference pictures kept with the project (2026-11-29): the picture is stored once in the study
// store (studyStore.ts: IndexedDB, never localStorage, never in the site), and the draft keeps what it is for and what was read
// from it, so closing the panel, switching pages or reloading never loses it.
export type SavedReference = NonNullable<CanvasSpec["metadata"]["references"]>[number];
export type OpenReference = { id: string; jpeg: string; preview: string; style: ReferenceStyle; purposes: ReferencePurpose[]; note?: string; enabled: boolean };

const now = () => new Date().toISOString();
/** Stores a prepared reference picture (small JPEG) in the study store and returns its record for the draft. */
export async function saveReference(prepared: { jpeg: string; style: ReferenceStyle }, purposes: ReferencePurpose[], keep: ReadonlySet<string> = new Set()): Promise<SavedReference> {
  const asset = await storeStudy(prepared.jpeg, keep);
  const at = now();
  return { id: crypto.randomUUID(), asset, purposes: purposes.length ? purposes : ["overall"], style: prepared.style, enabled: true, createdAt: at, updatedAt: at };
}
/** Opens saved references for the panel; a picture that can no longer be read is left out and counted. */
export async function openReferences(saved: SavedReference[]): Promise<{ open: OpenReference[]; broken: number }> {
  const open: OpenReference[] = [];
  let broken = 0;
  for (const s of saved) {
    try {
      let jpeg = studyPattern.test(s.asset) ? await readStudy(s.asset) : null;
      if (!jpeg && !studyPattern.test(s.asset)) {
        // Saved before the study store existed: a local asset.
        const asset = await readAsset(s.asset);
        if (asset) jpeg = await new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(r.error); r.readAsDataURL(asset.blob); });
      }
      if (!jpeg) { broken++; continue; }
      open.push({ id: s.id, jpeg, preview: jpeg, style: s.style, purposes: s.purposes as ReferencePurpose[], note: s.note, enabled: s.enabled });
    } catch { broken++; }
  }
  return { open, broken };
}
/** The draft records for the panel's current list (order kept; unchanged items keep their dates). */
export function toSaved(list: { id: string; asset: string; style: ReferenceStyle; purposes: ReferencePurpose[]; note?: string; enabled: boolean }[], before: SavedReference[] = []): SavedReference[] {
  return list.map((r) => {
    const old = before.find((b) => b.id === r.id);
    const next = { id: r.id, asset: r.asset, purposes: r.purposes.length ? r.purposes : (["overall"] as ReferencePurpose[]), style: r.style, enabled: r.enabled, ...(r.note ? { note: r.note } : {}), createdAt: old?.createdAt ?? now(), updatedAt: now() };
    const same = old && old.asset === next.asset && old.enabled === next.enabled && (old.note ?? "") === (r.note ?? "")
      && old.purposes.join() === next.purposes.join() && JSON.stringify(old.style) === JSON.stringify(next.style);
    return same ? old : { ...next, ...(old?.sourceUrl ? { sourceUrl: old.sourceUrl } : {}), ...(old?.caseName ? { caseName: old.caseName } : {}), ...(old?.pageId ? { pageId: old.pageId } : {}) };
  });
}
/** Cache key for the AI's reading of the enabled pictures: same pictures, same purposes → same key. */
export async function analysisKey(saved: SavedReference[]) {
  const text = saved.filter((s) => s.enabled).map((s) => s.asset + ":" + [...s.purposes].sort().join(",")).join("|") + "|v1";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}
