// @ts-check
// The case log. Changes show at once and are written behind them; if the write fails, the
// list goes back to how it was and says so.
import { Case, accept, check } from "../schema/index.jsx";
import { store } from "./store.jsx";

/** @typedef {import("../schema/index.jsx").CaseT} CaseT */
/** @typedef {{ is: "loading" } | { is: "failed", why: string } | { is: "ready", list: CaseT[], damaged: number }} CaseState */

/** Where records are kept. Swap this object for a server and nothing else changes. */
export const deviceDisk = () => {
  /** @returns {Promise<IDBDatabase>} */
  const open = () => new Promise((ok, no) => {
    const r = indexedDB.open("homing-cases", 1);
    r.onupgradeneeded = () => { const s = r.result.createObjectStore("cases", { keyPath: "id" }); s.createIndex("updatedAt", "updatedAt"); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error("Another tab is holding the case log"));
  });
  /** @template T @param {IDBTransactionMode} mode @param {(s: IDBObjectStore) => IDBRequest<T>} fn @returns {Promise<T>} */
  const run = async (mode, fn) => {
    const d = await open();
    return new Promise((ok, no) => { const t = d.transaction("cases", mode), r = fn(t.objectStore("cases")); t.oncomplete = () => { d.close(); ok(r.result); }; t.onerror = t.onabort = () => { d.close(); no(t.error || new Error("The browser refused to save")); }; });
  };
  return { all: () => run("readonly", (s) => s.getAll()), put: (/** @type {CaseT} */ c) => run("readwrite", (s) => s.put(c)), drop: (/** @type {string} */ id) => run("readwrite", (s) => s.delete(id)) };
};

/** @param {{ all: () => Promise<unknown[]>, put: (c: CaseT) => Promise<unknown>, drop: (id: string) => Promise<unknown> }} disk @param {(message: string, undo?: () => void) => void} tell */
export function caseLog(disk, tell) {
  const s = store(/** @type {CaseState} */ ({ is: "loading" }));
  const order = (/** @type {CaseT[]} */ l) => [...l].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const list = () => { const v = s.get(); return v.is === "ready" ? v.list : []; };
  const show = (/** @type {CaseT[]} */ l) => s.set((v) => ({ is: "ready", list: order(l), damaged: v.is === "ready" ? v.damaged : 0 }));

  async function load() {
    s.set({ is: "loading" });
    try {
      const raw = await disk.all(), good = /** @type {CaseT[]} */ ([]);
      let damaged = 0;
      for (const r of raw) { const c = accept(Case, r, /** @type {any} */ (null)); if (c) good.push(c); else damaged++; }
      s.set({ is: "ready", list: order(good), damaged });
    } catch (e) { s.set({ is: "failed", why: String(/** @type {any} */ (e)?.message || "The browser wouldn’t open its storage") }); }
  }

  // Only the record that failed goes back, so a slow failure can't undo a later success.
  /** @param {string} id @param {CaseT | null} next @param {() => Promise<unknown>} write @param {string} failed */
  async function optimistic(id, next, write, failed) {
    const was = list().find((c) => c.id === id);
    const put = (/** @type {CaseT | null | undefined} */ c) => show([...(c ? [c] : []), ...list().filter((x) => x.id !== id)]);
    put(next);
    try { await write(); return true; } catch { put(was); tell(failed); return false; }
  }

  return {
    ...s, load,
    /** @param {string} town */
    nextId(town) { const code = (town.normalize("NFD").replace(/[^A-Za-z]/g, "").toUpperCase() + "XXX").slice(0, 3); const n = Math.max(0, ...list().filter((c) => c.id.startsWith(code)).map((c) => +c.id.slice(4))); return `${code}-${String((n % 9999) + 1).padStart(4, "0")}`; },
    /** @param {CaseT} c */
    save(c) { const ok = check(Case, c, "The case"); return optimistic(ok.id, ok, () => disk.put(ok), "Couldn’t save that. It’s back as it was."); },
    /** @param {string} id @param {Partial<CaseT>} change */
    edit(id, change) { const c = list().find((x) => x.id === id); return c ? this.save({ ...c, ...change, updatedAt: new Date().toISOString() }) : Promise.resolve(false); },
    /** @param {string} id */
    async remove(id) {
      const c = list().find((x) => x.id === id);
      if (!c) return false;
      const ok = await optimistic(id, null, () => disk.drop(id), "Couldn’t delete that. It’s back in the list.");
      if (ok) tell(`${id} deleted`, () => { optimistic(id, c, () => disk.put(c), "Couldn’t bring it back."); });
      return ok;
    },
  };
}
