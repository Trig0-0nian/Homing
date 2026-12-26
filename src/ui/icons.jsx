// One hand, one weight: 20 by 20, 1.6 stroke, square-ish joins.
const P = {
  say: "M3 4.5h14v9H9.5L6 16.8V13.5H3z M6.5 8h7 M6.5 10.4h4.2", call: "M4.2 3.5h3.1l1.4 3.7-1.9 1.4a9.4 9.4 0 0 0 4.6 4.6l1.4-1.9 3.7 1.4v3.1c0 .5-.4.9-.9.9A12.3 12.3 0 0 1 3.3 4.4c0-.5.4-.9.9-.9z",
  lost: "M10 17.5s5.6-5 5.6-9.2A5.6 5.6 0 0 0 4.4 8.3c0 4.2 5.6 9.2 5.6 9.2z M10 10.4a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", door: "M5 17V3h8.4v14 M3 17h14 M10.8 10.3v.1", cases: "M3.5 6.5h13v10h-13z M7.2 6.5v-3h5.6v3 M3.5 10.6h13",
  town: "M3 17V9l4-3 4 3v8 M11 17V5.6L14 3l3 2.6V17 M2 17h16 M6.4 12h1.2 M13.4 9h1.2 M13.4 12.4h1.2", notes: "M4.5 3h8l3 3v11h-11z M7.4 8h5 M7.4 11h5 M7.4 14h3", search: "M9 14.4A5.4 5.4 0 1 0 9 3.6a5.4 5.4 0 0 0 0 10.8z M13 13l4 4",
  sun: "M10 13.6a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2z M10 2v1.8 M10 16.2V18 M2 10h1.8 M16.2 10H18 M4.3 4.3l1.3 1.3 M14.4 14.4l1.3 1.3 M4.3 15.7l1.3-1.3 M14.4 5.6l1.3-1.3", moon: "M16.6 12.2A7 7 0 0 1 7.8 3.4a7 7 0 1 0 8.8 8.8z",
  sound: "M3.5 7.7v4.6h2.8L10 15.6V4.4L6.3 7.7z M13 7.4a3.7 3.7 0 0 1 0 5.2 M15.2 5.2a6.8 6.8 0 0 1 0 9.6", mute: "M3.5 7.7v4.6h2.8L10 15.6V4.4L6.3 7.7z M13.2 8l4 4 M17.2 8l-4 4", undo: "M7.5 4.5 4 8l3.5 3.5 M4 8h7.4a4.6 4.6 0 0 1 0 9.2H8", redo: "M12.5 4.5 16 8l-3.5 3.5 M16 8H8.6a4.6 4.6 0 0 0 0 9.2H12",
  close: "M5 5l10 10 M15 5 5 15", more: "M4.5 10h.1 M10 10h.1 M15.5 10h.1", plus: "M10 4v12 M4 10h12", minus: "M4 10h12", turn: "M15.8 10a5.8 5.8 0 1 1-1.9-4.3 M16 3v3.4h-3.4", centre: "M10 13.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z M10 2.5v3 M10 14.5v3 M2.5 10h3 M14.5 10h3",
  wide: "M3 4h14v12H3z M8 4v12 M11.3 8.2 13 10l-1.7 1.8", slim: "M3 4h14v12H3z M8 4v12 M13 8.2 11.3 10l1.7 1.8", mic: "M10 12a2.4 2.4 0 0 0 2.4-2.4V5.4a2.4 2.4 0 1 0-4.8 0v4.2A2.4 2.4 0 0 0 10 12z M5.2 9.4a4.8 4.8 0 0 0 9.6 0 M10 14.2V17", line: "M8.4 11.6a3 3 0 0 0 4.2 0l3-3a3 3 0 0 0-4.2-4.2l-1 1 M11.6 8.4a3 3 0 0 0-4.2 0l-3 3a3 3 0 0 0 4.2 4.2l1-1",
  go: "M8 5l5 5-5 5", keep: "M5 3.5h10V17l-5-3.6L5 17z", keys: "M2.5 5.5h15v9h-15z M5.4 8.4h.1 M8.4 8.4h.1 M11.5 8.4h.1 M14.5 8.4h.1 M6.8 11.6h6.4", gear: "M4 6h7 M15 6h1 M4 14h1 M9 14h7 M13 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M7 16a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", check: "M4 10.5l4 4L16 6", bin: "M4 6h12 M8 6V4h4v2 M5.6 6l.8 11h7.2l.8-11", warn: "M10 3.2 18 17H2z M10 8.2v4 M10 14.6v.1",
};
const NS = "http://www.w3.org/2000/svg";
export function icon(name, size = 20) {
  const s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
  for (const [k, v] of Object.entries({ viewBox: "0 0 20 20", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", class: "icon" })) s.setAttribute(k, v);
  p.setAttribute("d", P[name] || P.more); s.append(p);
  return s;
}
// The mark: one bird, banking.
export function bird(size = 28) {
  const s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
  for (const [k, v] of Object.entries({ viewBox: "0 0 32 32", width: size, height: size, fill: "currentColor", "aria-hidden": "true" })) s.setAttribute(k, v);
  p.setAttribute("d", "M2 13 14 15 24 5 20 17 30 20 19 21 12 29 13 20Z"); s.append(p);
  return s;
}
