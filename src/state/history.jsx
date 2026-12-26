// @ts-check
// Undo and redo for a case: the sentence, the answers, and the choices about it.
import { store } from "./store.jsx";

/** @template T @param {T} first @param {number} [most] */
export function history(first, most = 80) {
  /** @type {T[]} */ let past = [];
  /** @type {T[]} */ let future = [];
  const now = store(first), size = store({ past: 0, future: 0 });
  const count = () => size.set({ past: past.length, future: future.length });
  return {
    get: now.get, watch: now.watch, size,
    /** Record a step you could want to come back to. @param {T} next */
    push(next) { past = [...past, now.get()].slice(-most); future = []; now.set(next); count(); },
    /** Change in place, as when typing one more letter. @param {T} next */
    amend(next) { now.set(next); },
    undo() { if (!past.length) return false; future = [now.get(), ...future]; const p = past[past.length - 1]; past = past.slice(0, -1); now.set(p); count(); return true; },
    redo() { if (!future.length) return false; past = [...past, now.get()]; const f = future[0]; future = future.slice(1); now.set(f); count(); return true; },
    reset(/** @type {T} */ value) { past = []; future = []; now.set(value); count(); },
  };
}
