// @ts-check
// Copies of data that lives somewhere else. Each request is one small life cycle,
//   idle -> loading -> ready | failed -> (retry) loading
// shared by everyone who asks for the same key, retried with growing waits, and refreshed in
// the background once it is stale.
import { store } from "./store.jsx";

/**
 * @template T
 * @typedef {{ is: "idle" } | { is: "loading", since: number, note: string } | { is: "ready", data: T, at: number, stale: boolean } | { is: "failed", why: string, retry: () => void }} Remote
 */

/** @type {Map<string, { data: any, at: number }>} */
const cache = new Map();
const flights = new Map();

/**
 * @template T
 * @param {{ key: string, load: (note: (s: string) => void) => Promise<T>, fresh?: number, tries?: number, wait?: number, say?: (e: any) => string }} q
 */
export function remote({ key, load, fresh = 300000, tries = 1, wait = 900, say = (e) => String(e?.message || e) }) {
  const s = store(/** @type {Remote<T>} */ ({ is: "idle" }));
  const run = async () => {
    const had = cache.get(key), old = had && Date.now() - had.at > fresh;
    if (had) s.set({ is: "ready", data: had.data, at: had.at, stale: !!old });
    if (had && !old) return s.get();
    if (!had) s.set({ is: "loading", since: Date.now(), note: "" });
    try {
      let flight = flights.get(key);
      if (!flight) {
        const note = (/** @type {string} */ n) => { const now = s.get(); if (now.is === "loading") s.set({ ...now, note: n }); };
        flight = (async () => {
          for (let k = 1; ; k++) {
            try { return await load(note); } catch (e) { if (k >= tries || /** @type {any} */ (e)?.final) throw e; await new Promise((r) => setTimeout(r, wait * 2 ** (k - 1))); }
          }
        })().finally(() => flights.delete(key));
        flights.set(key, flight);
      }
      const data = await flight;
      cache.set(key, { data, at: Date.now() });
      s.set({ is: "ready", data, at: Date.now(), stale: false });
    } catch (e) {
      // A stale copy beats an error message.
      if (!had) s.set({ is: "failed", why: say(e), retry: run });
    }
    return s.get();
  };
  return { ...s, run };
}
export const forget = (/** @type {string} */ key) => cache.delete(key);
