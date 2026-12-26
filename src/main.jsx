import { App } from "./ui/app.jsx";
import { callerPage } from "./ui/caller.jsx";
import { h } from "./ui/h.jsx";
import { openNotes } from "./ui/notes.jsx";
import { keepCopy } from "./online/offline.jsx";
import { parseLink } from "./state/link.jsx";

const root = document.getElementById("app");

// The last net. Panels and the map have their own; this is for what nobody foresaw.
let failed = false;
function fail(e) {
  console.error(e);
  if (failed) return;
  failed = true;
  document.body.append(h("div", { class: "broke on-surface", role: "alert" }, h("h2", null, "Something broke."), h("p", null, "Your kept cases are safe. Reloading usually sorts it out. If the map is the trouble, the flat version asks less of the graphics card."),
    h("div", { class: "row-actions" }, h("button", { class: "btn", onclick: () => location.reload() }, "Reload"), h("a", { class: "btn quiet", href: "?flat" }, "Open the flat version"))));
}
addEventListener("error", (e) => { if (e.error) fail(e.error); });
addEventListener("unhandledrejection", (e) => { console.warn(e.reason); e.preventDefault(); });

function start() {
  const link = parseLink(location.hash);
  if (link.line) { root.replaceChildren(); callerPage(root, link.line); return; }
  const app = (window.homing = new App(root, link));
  const route = () => { const l = parseLink(location.hash); if (l.page) openNotes(app, l.page === "licence"); else if (root.classList.contains("reading")) app.closeNotes?.(); };
  addEventListener("hashchange", () => {
    const l = parseLink(location.hash);
    if (l.line) { location.reload(); return; }
    if (l.at) import("./ui/panels/places.jsx").then((m) => m.openPlace(app, { ...l.at, place: "" }, l)); else if (l.say) app.enter(l.town || app.world?.id, l.mode || "say", l);
    route();
  });
  if (link.at) import("./ui/panels/places.jsx").then((m) => m.openPlace(app, { ...link.at, place: "" }, link));
  route();
}
// Let the page paint its outline before the heavy lifting starts.
requestAnimationFrame(() => setTimeout(() => { try { start(); } catch (e) { fail(e); } }, 0));
addEventListener("load", () => setTimeout(keepCopy, 1200));
