// Keyboard. Single letters only count when nobody is typing.
import { drawer, palette } from "../state/ui.jsx";

export const KEYS = [
  ["Find or do anything", "Ctrl K"], ["Start typing a description", "/"], ["Say, Call, Lost, Door", "1 2 3 4"], ["Cases, Places", "5 6"], ["Answer the first question", "Y N"], ["Undo, redo", "Ctrl Z, Ctrl Shift Z"],
  ["Keep this as a case", "K"], ["Where to look first", "A"], ["Back to the flock", "R"], ["Night or day", "T"], ["Sound", "M"], ["Move the map", "Arrows"], ["Zoom", "+ −"], ["Turn", "[ ]"], ["This list", "?"], ["Close whatever is open", "Esc"],
];

export function mountKeys(app) {
  addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey, at = e.target;
    if (mod && k === "k") { e.preventDefault(); palette.set((v) => !v); return; }
    if (app.root.classList.contains("reading")) { if (e.key === "Escape") location.hash = ""; return; }
    if (e.key === "Escape") { if (palette.get()) palette.set(false); else if (app.placing) app.endAim(); else if (drawer.get()) drawer.set(null); else if (at.matches?.("textarea,input")) at.blur(); return; }
    if (palette.get() || at.matches?.("textarea:not([readonly]),input,select")) return;
    if (mod && k === "z") { e.preventDefault(); if (e.shiftKey) app.mode?.redo?.(); else app.mode?.undo?.(); return; }
    if (mod && k === "y") { e.preventDefault(); app.mode?.redo?.(); return; }
    if (mod || e.altKey) return;
    const run = {
      1: () => app.go("say"), 2: () => app.go("call"), 3: () => app.go("lost"), 4: () => app.go("door"), 5: () => drawer.set({ name: "cases" }), 6: () => drawer.set({ name: "places" }),
      "/": () => app.mode?.speech?.area.focus(), y: () => app.mode?.quick?.(true), n: () => app.mode?.quick?.(false), k: () => app.mode?.keep?.(), a: () => app.shown && !app.shown.empty && drawer.set({ name: "area" }),
      r: () => app.shell.recentre(), t: () => app.shell.flipTheme(), m: () => app.shell.flipSound(), "[": () => { app.camera.to.yaw -= 0.2; }, "]": () => { app.camera.to.yaw += 0.2; }, "?": () => drawer.set({ name: "keys" }),
    }[k];
    if (run && app.world) { e.preventDefault(); run(); }
  });
}
