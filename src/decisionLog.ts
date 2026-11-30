import { database } from "./storage";

// Generation decision log (stage 0, 2026-12-01). For each generation: what the model chose for
// each candidate direction, what the owner was actually shown, and every field the program
// changed with the reason. It answers "who decided this look: the AI, or the program?" with data
// instead of a guess. Kept per project in the drafts store ("decisions:<project id>"), newest
// last, at most 20 generations; nothing leaves the browser.
//
// Known gap: rewrites made on the server before the answer reaches the browser (theme
// precedence, cleanDirections) are not visible here; the model's raw answer is not returned.

export type Rewrite = { direction: number; field: string; model: unknown; shown: unknown; reason: string };
export type DecisionEntry = {
  at: string;
  source: "ai" | "local";
  layoutFreedom: string | null;
  model: Record<string, unknown>[];
  shown: Record<string, unknown>[];
  rewrites: Rewrite[];
};

const flatten = (value: unknown, prefix = "", out: Record<string, unknown> = {}) => {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
  } else out[prefix] = value ?? null;
  return out;
};

/** Field-by-field differences between the model's directions and the ones shown. */
export function diffDirections(model: unknown[] | null | undefined, shown: unknown[], why: (field: string) => string): Rewrite[] {
  if (!model) return [];
  const rewrites: Rewrite[] = [];
  shown.forEach((s, i) => {
    const a = flatten(model[i] ?? {}), b = flatten(s);
    for (const field of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (JSON.stringify(a[field] ?? null) !== JSON.stringify(b[field] ?? null)) rewrites.push({ direction: i, field, model: a[field] ?? null, shown: b[field] ?? null, reason: why(field) });
    }
  });
  return rewrites;
}

async function activeKey(store: IDBObjectStore) {
  const active = await new Promise<unknown>((resolve) => { const r = store.get("projects:active"); r.onsuccess = () => resolve(r.result); r.onerror = () => resolve(null); });
  return "decisions:" + (typeof active === "string" ? active : "default");
}

export async function recordDecisions(entry: DecisionEntry) {
  try {
    const db = await database();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("drafts", "readwrite"), store = tx.objectStore("drafts");
        void activeKey(store).then((key) => {
          const r = store.get(key);
          r.onsuccess = () => { const list = Array.isArray(r.result) ? r.result : []; store.put([...list, entry].slice(-20), key); };
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally { db.close(); }
  } catch { /* a log must never break generation */ }
}

export async function readDecisions(): Promise<DecisionEntry[]> {
  const db = await database();
  try {
    return await new Promise((resolve) => {
      const tx = db.transaction("drafts"), store = tx.objectStore("drafts");
      void activeKey(store).then((key) => { const r = store.get(key); r.onsuccess = () => resolve(Array.isArray(r.result) ? r.result : []); r.onerror = () => resolve([]); });
    });
  } finally { db.close(); }
}
