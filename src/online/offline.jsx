// Opened from a web address, the page asks the browser to keep a copy of it.
import { store } from "../state/store.jsx";

// "file" when opened from disk, then "yes" or "no".
export const keptCopy = store("no");

export async function keepCopy() {
  if (!/^https?:$/.test(location.protocol)) { keptCopy.set("file"); return; }
  document.head.append(Object.assign(document.createElement("link"), { rel: "manifest", href: "homing.webmanifest" }), Object.assign(document.createElement("link"), { rel: "apple-touch-icon", href: "icons/180.png" }));
  if (!navigator.serviceWorker) return;
  for (const file of ["sw.ecma", "sw.js"]) {
    try { await navigator.serviceWorker.register(file); await navigator.serviceWorker.ready; keptCopy.set("yes"); return; } catch (e) { console.info(`${file}: ${e?.message}`); }
  }
}
