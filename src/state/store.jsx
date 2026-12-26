// @ts-check
// A value you can watch. Four kinds of state use it and stay apart on purpose:
//   settings.jsx   how this person likes the app        kept on the device
//   link.jsx       what a link can carry                kept in the address bar
//   remote.jsx     copies of other people's data        cached, can go stale, can be retried
//   cases.jsx      this person's own records            saved, undoable
// What is open or hovered right now lives in ui.jsx and is never saved anywhere.

/**
 * @template T
 * @param {T} initial
 */
export function store(initial) {
  let value = initial;
  /** @type {Set<(v: T, before: T) => void>} */
  const watchers = new Set();
  return {
    get: () => value,
    /** @param {T | ((v: T) => T)} next */
    set(next) {
      const before = value;
      value = typeof next === "function" ? /** @type {(v: T) => T} */ (next)(before) : next;
      if (value !== before) for (const w of [...watchers]) w(value, before);
      return value;
    },
    /** @param {(v: T, before: T) => void} fn @param {boolean} [now] */
    watch(fn, now = false) { watchers.add(fn); if (now) fn(value, value); return () => { watchers.delete(fn); }; },
  };
}

/** @param {string} key @returns {unknown} */
export function readKey(key) { try { const raw = localStorage.getItem("homing." + key); return raw == null ? null : JSON.parse(raw); } catch { return null; } }
/** @param {string} key @param {unknown} value */
export function writeKey(key, value) { try { localStorage.setItem("homing." + key, JSON.stringify(value)); return true; } catch { return false; } }
