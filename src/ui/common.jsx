// Small shared things the modes and the drawer both need.
import { Case, check } from "../schema/index.jsx";
import { gloss, question } from "./phrases.jsx";
import { area } from "./app.jsx";

// The worker talks in ids. Here they become landmarks again.
export const expand = (app, p) => ({ ...p, matches: p.matches.map((m) => ({ L: app.byId.get(m.l), other: m.m ? app.byId.get(m.m) : undefined, w: m.w })).filter((m) => m.L) });
export const tell = (app, p) => gloss(expand(app, p));
export const asked = (app, q, lang = "en") => question({ ...q, L: app.byId.get(q.l), M: q.m ? app.byId.get(q.m) : undefined }, lang);

// A question's id carries its landmarks, so an answer can be put back into words from a saved case.
export function askedById(app, id) {
  const [kind, a, b] = id.split(":"), many = kind === "any" || kind === "see-any";
  const L = many ? app.world.landmarks.find((x) => x.cat === a && !x.gone && (kind === "any" || !x.say)) : app.byId.get(a);
  const M = b ? app.byId.get(b) : kind === "far" ? app.byId.get(app.world.starts[0]?.id) : undefined;
  return L ? question({ kind: { "see-any": "see", far: "across" }[kind] || kind, L, M }, "en") : id;
}

export function where(app, { x, y }) {
  const w = app.world;
  return { lat: w.lat + y / 111320, lon: w.lon + x / (111320 * Math.cos((w.lat * Math.PI) / 180)) };
}
export const coords = (app, p) => { const c = where(app, p); return `${c.lat.toFixed(5)}, ${c.lon.toFixed(5)}`; };

export function makeCase(app, session, extra = {}) {
  const b = session.belief.get(), now = new Date().toISOString(), w = app.world;
  return check(Case, {
    id: app.cases.nextId(w.name), version: 1, createdAt: now, updatedAt: now, town: { id: w.id, name: w.name, real: !!w.real, lat: w.lat, lon: w.lon },
    input: session.now, result: { houses: b.houses, hectares: b.hectares, bits: b.bits, x: b.pin.x, y: b.pin.y }, status: "open", note: "", ...extra,
  }, "The case");
}

// What you would read out to a driver.
export function brief(app, session) {
  const b = session.belief.get(), d = session.detail.get(), w = app.world;
  const lines = [`${w.name}: “${session.now.text}”`, `90% sure, within ${area(b.hectares)}${app.bare ? "" : ` (${b.houses} houses)`}.`];
  if (d.is === "ready") d.data.patches.slice(0, 3).forEach((p, i) => lines.push(`${i + 1}. ${Math.round(p.share * 100)}% by ${p.near || "the marked spot"}${w.real ? `, ${coords(app, p)}` : ""}`));
  for (const a of session.now.answers) lines.push(`${askedById(app, a.id)} ${a.yes ? "Yes" : "No"}`);
  if (w.real) lines.push(`Best single pin: ${coords(app, b.pin)}`);
  return lines.join("\n");
}

// The 90% area as one square per 8 m cell row, merged along rows to stay small.
export function geojson(app, session) {
  const b = session.belief.get(), t = app.terrain, polys = [];
  for (let y = 0; y < t.ny; y++) for (let x = 0; x < t.nx; x++) {
    if (!b.inside[y * t.nx + x]) continue;
    const from = x;
    while (x + 1 < t.nx && b.inside[y * t.nx + x + 1]) x++;
    const a = [t.x0 + from * 8 - 4, t.y0 + y * 8 - 4], c = [t.x0 + x * 8 + 4, t.y0 + y * 8 + 4];
    polys.push([[a, [c[0], a[1]], c, [a[0], c[1]], a].map(([u, v]) => { const g = where(app, { x: u, y: v }); return [+g.lon.toFixed(6), +g.lat.toFixed(6)]; })]);
  }
  const pin = where(app, b.pin);
  return JSON.stringify({ type: "FeatureCollection", features: [
    { type: "Feature", properties: { kind: "area", sure: 0.9, hectares: +b.hectares.toFixed(3), houses: b.houses, words: session.now.text }, geometry: { type: "MultiPolygon", coordinates: polys } },
    { type: "Feature", properties: { kind: "pin" }, geometry: { type: "Point", coordinates: [+pin.lon.toFixed(6), +pin.lat.toFixed(6)] } },
  ] });
}

export function ago(iso, now = Date.now()) {
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (s < 50) return "just now";
  if (s < 3300) return `${Math.round(s / 60)} min ago`;
  if (s < 82800) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
