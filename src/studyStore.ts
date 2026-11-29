import { inspectRaster } from "./assets";
import { studyPattern } from "./assetRef";

// Pictures kept only to study from (2026-11-29): aesthetic reference pictures and inspiration-board
// screenshots. They live in their own IndexedDB database so they never use up the site's photo
// slots, and never go into the site or its export. Each is a re-encoded JPEG (no metadata), named
// by its SHA-256, checked again when read. At most 40 pictures / 24 MB; the oldest ones no project
// still names are dropped first, a named one never.

export { studyPattern };
export const studyLimits = { bytes: 900 * 1024, edge: 1600, count: 40, totalBytes: 24 * 1024 * 1024 };
type StudyRecord = { ref: string; blob: Blob; width: number; height: number; at: number };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("sketch2site-study", 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains("images")) r.result.createObjectStore("images", { keyPath: "ref" }); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const dataBytes = (dataUrl: string) => {
  const [head, body] = dataUrl.split(",", 2);
  if (!/^data:image\/jpeg;base64$/.test(head) || !body) throw new Error("not a jpeg");
  const bin = atob(body), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
};

/** Shrinks a picture to the study size in the browser (re-encoding drops any metadata). */
export async function shrinkJpeg(dataUrl: string, edge = 1280, quality = 0.78): Promise<string> {
  const img = new Image();
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("unreadable")); img.src = dataUrl; });
  const scale = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.naturalWidth * scale)); c.height = Math.max(1, Math.round(img.naturalHeight * scale));
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", quality);
}

/** Stores one JPEG data URL; returns its reference. `keep` names refs that must not be dropped. */
export async function storeStudy(dataUrl: string, keep: ReadonlySet<string> = new Set()): Promise<string> {
  const bytes = dataBytes(dataUrl);
  if (bytes.length > studyLimits.bytes) throw new Error("too large");
  const { width, height } = inspectRaster(bytes, "image/jpeg");
  if (Math.max(width, height) > studyLimits.edge) throw new Error("too large");
  const ref = `/study/${hex(await crypto.subtle.digest("SHA-256", bytes))}.jpg`;
  const blob = new Blob([bytes], { type: "image/jpeg" });
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const t = db.transaction("images", "readwrite"), store = t.objectStore("images"), all = store.getAll();
      all.onsuccess = () => {
        const records = (all.result as StudyRecord[]).filter((r) => r.ref !== ref).sort((a, b) => a.at - b.at);
        let count = records.length + 1, total = records.reduce((n, r) => n + r.blob.size, 0) + blob.size;
        for (const r of records) {
          if (count <= studyLimits.count && total <= studyLimits.totalBytes) break;
          if (keep.has(r.ref)) continue;
          store.delete(r.ref); count--; total -= r.blob.size;
        }
        if (count > studyLimits.count || total > studyLimits.totalBytes) { t.abort(); return; }
        store.put({ ref, blob, width, height, at: Date.now() } satisfies StudyRecord);
      };
      t.oncomplete = () => resolve();
      t.onabort = () => reject(new Error("full"));
      t.onerror = () => reject(t.error);
    });
  } finally { db.close(); }
  return ref;
}

/** Reads a stored picture back as a JPEG data URL, checking its bytes match its name. */
export async function readStudy(ref: string): Promise<string | null> {
  if (!studyPattern.test(ref)) return null;
  const db = await open();
  let rec: StudyRecord | undefined;
  try {
    rec = await new Promise((resolve, reject) => { const r = db.transaction("images").objectStore("images").get(ref); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
  } finally { db.close(); }
  if (!rec || !(rec.blob instanceof Blob) || rec.blob.type !== "image/jpeg" || rec.blob.size > studyLimits.bytes) return null;
  const bytes = new Uint8Array(await rec.blob.arrayBuffer());
  if (`/study/${hex(await crypto.subtle.digest("SHA-256", bytes))}.jpg` !== ref) return null;
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return "data:image/jpeg;base64," + btoa(bin);
}
