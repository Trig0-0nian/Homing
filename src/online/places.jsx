// Any place on Earth: search it, pull its streets and landmarks from OpenStreetMap, and hand
// back the same kind of world the invented towns use. Fetched places are kept on the device.

import { centroid, polygonArea, ribbon } from "../engine/geometry.jsx";
import { NominatimReply, OverpassReply, PhotonReply, PlaceHit, WindReply, KeptWorld, accept, check } from "../schema/index.jsx";
import { finishWorld, makeLandmark, words } from "../world/landmarks.jsx";
import { array } from "valibot";

const W = 1280, H = 860;
const MIRRORS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"];

async function get(url, options = {}, ms = 30000) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), ms);
  try {
    const r = await fetch(url, { ...options, signal: stop.signal });
    if (!r.ok) throw new Error(`The server said ${r.status}`);
    return await r.text();
  } finally { clearTimeout(timer); }
}
const json = async (schema, what, ...args) => check(schema, JSON.parse(await get(...args)), what);

export async function search(q) {
  try {
    const r = await json(NominatimReply, "The search reply", "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&q=" + encodeURIComponent(q), {}, 12000);
    return check(array(PlaceHit), r.map((p) => ({ name: p.name || p.display_name.split(",")[0], place: p.display_name.split(",").slice(1).map((s) => s.trim()).filter(Boolean).slice(-3).join(", "), lat: p.lat, lon: p.lon })), "The search reply");
  } catch {
    const r = await json(PhotonReply, "The search reply", "https://photon.komoot.io/api/?limit=6&q=" + encodeURIComponent(q), {}, 12000);
    return r.features.map((f) => ({ name: f.properties.name || q, place: [f.properties.city, f.properties.country].filter(Boolean).join(", "), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] }));
  }
}

const TAG = [
  ["amenity", { school: "school", college: "school", university: "school", kindergarten: "school", marketplace: "market", pharmacy: "pharmacy", hospital: "hospital", clinic: "hospital", doctors: "hospital", bank: "bank", atm: "bank", fuel: "petrol", bus_station: "busstand", police: "police", post_office: "postoffice", cinema: "cinema", theatre: "cinema", restaurant: "restaurant", fast_food: "restaurant", cafe: "teastall", fountain: "statue", grave_yard: "graveyard", drinking_water: "tubewell", water_point: "tubewell" }],
  ["shop", { bakery: "bakery", pastry: "bakery", confectionery: "bakery", hairdresser: "barber", beauty: "barber", car_repair: "garage", motorcycle_repair: "garage", bicycle: "garage", chemist: "pharmacy", tea: "teastall", mall: "market", supermarket: "shop", convenience: "shop", general: "shop", kiosk: "shop", greengrocer: "shop", clothes: "shop", hardware: "shop" }],
  ["railway", { station: "station", halt: "station", tram_stop: "station", level_crossing: "crossing" }], ["highway", { bus_stop: "busstand", traffic_signals: "crossing" }],
  ["leisure", { park: "park", garden: "park", pitch: "field", stadium: "field", playground: "field", sports_centre: "field" }], ["landuse", { cemetery: "graveyard", recreation_ground: "field" }],
  ["man_made", { water_tower: "watertower", storage_tank: "watertower", chimney: "chimney", mast: "mobiletower", tower: "mobiletower", communications_tower: "mobiletower", kiln: "chimney", works: "chimney", water_well: "tubewell" }],
  ["historic", { monument: "statue", memorial: "statue" }], ["tourism", { hotel: "hotel", guest_house: "hotel", hostel: "hotel" }], ["natural", { tree: "tree" }],
];
const WORSHIP = { muslim: "mosque", christian: "church", hindu: "temple", buddhist: "temple", sikh: "temple", jain: "temple", jewish: "temple", shinto: "temple", taoist: "temple" };
const LIMIT = { tree: 4, crossing: 8, busstand: 10, shop: 14, restaurant: 12, teastall: 10, bank: 8, field: 10, statue: 6, school: 12 };

export function category(t) {
  if (t.amenity === "place_of_worship") return WORSHIP[t.religion] || "temple";
  for (const [key, map] of TAG) if (t[key] && map[t[key]]) return map[t[key]];
  if (t.shop) return "shop";
  return null;
}

export function query(lat, lon) {
  const dy = (H / 2 + 60) / 111320, dx = (W / 2 + 60) / (111320 * Math.cos((lat * Math.PI) / 180));
  const b = [lat - dy, lon - dx, lat + dy, lon + dx].map((v) => v.toFixed(5)).join(",");
  const keep = "amenity|shop|leisure|man_made|historic|tourism";
  return `[out:json][timeout:25];(way["building"](${b});way["highway"](${b});way["railway"~"^(rail|light_rail|narrow_gauge|tram)$"](${b});way["waterway"~"^(river|canal|stream|drain)$"](${b});way["natural"="water"](${b});way["natural"="coastline"](around:2600,${lat.toFixed(5)},${lon.toFixed(5)});relation["natural"="water"](${b});way["landuse"~"^(cemetery|recreation_ground|farmland|grass|meadow)$"](${b});${keep.split("|").map((k) => `node["${k}"](${b});way["${k}"](${b});`).join("")}node["railway"~"^(station|halt|level_crossing|tram_stop)$"](${b});node["highway"~"^(bus_stop|traffic_signals)$"](${b});node["natural"="tree"]["name"](${b}););out geom;`;
}

// Returns the reply as text. Reading megabytes of it is the worker's job.
export async function fetchPlace({ lat, lon }, note = () => {}, wait = 6000) {
  let last;
  // These are free public servers and often busy. Go round them twice before giving up.
  for (const [k, url] of [...MIRRORS, ...MIRRORS].entries()) {
    if (k === MIRRORS.length) { note("The free map servers are busy. Trying them once more"); await new Promise((r) => setTimeout(r, wait)); }
    try {
      note(k % MIRRORS.length ? "That server was busy. Trying the next" : "Asking OpenStreetMap for the streets");
      const text = await get(url, { method: "POST", body: "data=" + encodeURIComponent(query(lat, lon)), headers: { "Content-Type": "application/x-www-form-urlencoded" } });
      if (!text.trimStart().startsWith("{") || /"remark":\s*"runtime error/.test(text)) throw new Error("busy");
      return text;
    } catch (e) { last = e; }
  }
  throw last;
}

export class NothingThere extends Error { constructor() { super("empty"); this.name = "NothingThere"; } }
export const convertText = (text, place) => convert(check(OverpassReply, JSON.parse(text), "The map reply"), place);

export function convert(data, { name, place, lat, lon }) {
  const kx = 111320 * Math.cos((lat * Math.PI) / 180), ky = 111320;
  const P = (g) => g.filter(Boolean).map((p) => [(p.lon - lon) * kx, (p.lat - lat) * ky]);
  const world = { id: `osm:${lat.toFixed(4)},${lon.toFixed(4)}`, name, place, real: true, w: W, h: H, lat, lon, langs: ["en"], wind: { from: 200, speed: 2.4 }, roads: [], water: [], bridges: [], buildings: [], trees: [], fields: [], landmarks: [], starts: [] };
  const inside = (x, y, pad = 0) => Math.abs(x) < W / 2 + pad && Math.abs(y) < H / 2 + pad;
  const marks = [], lines = { river: [], railway: [], canal: [] };
  const coast = [];
  let bigRoads = [];

  for (const e of data.elements || []) {
    const t = e.tags || {};
    if (e.type === "relation") {
      for (const ring of stitch((e.members || []).filter((m) => m.role === "outer" && m.geometry).map((m) => P(m.geometry)))) if (ring.length > 3) world.water.push({ poly: ring, kind: "river" });
      continue;
    }
    const pts = e.type === "way" && e.geometry ? P(e.geometry) : null;
    if (e.type === "way" && (!pts || pts.length < 2)) continue;
    const closed = pts && pts.length > 3 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.5;
    const poly = closed ? pts.slice(0, -1) : null;
    if (t.natural === "water" && poly) {
      const [x, y] = centroid(poly), area = Math.abs(polygonArea(poly)), pond = area < 40000 && t.water !== "river";
      world.water.push({ poly, kind: pond ? "pond" : t.water === "river" ? "river" : "lake" });
      if (inside(x, y) && area > 120) marks.push({ cat: pond ? "pond" : t.water === "river" ? "river" : "lake", x, y, poly, area, t });
      continue;
    }
    if (t.natural === "coastline") { coast.push(pts); continue; }
    if (t.waterway) { lines[t.waterway === "river" ? "river" : "canal"].push(pts); if (t.waterway === "river" || t.waterway === "canal") world.water.push({ poly: ribbon(pts, t.waterway === "river" ? 26 : 9), kind: "river", thin: true }); continue; }
    if (t.railway && pts) { if (!t.tunnel) { world.roads.push({ pts, kind: "rail", w: 6, name: t.name || "" }); lines.railway.push(pts); } continue; }
    if (t.highway && pts && !t.tunnel) {
      const big = /^(motorway|trunk|primary|secondary)/.test(t.highway), foot = /^(footway|path|steps|cycleway|track|pedestrian|corridor)$/.test(t.highway);
      if (/^(proposed|construction|platform|elevator)$/.test(t.highway)) continue;
      const w = big ? 11 : t.highway === "tertiary" ? 8 : foot ? 2.6 : 5;
      world.roads.push({ pts, kind: big ? "main" : "lane", w, name: t.name || "" });
      if (big) bigRoads.push({ pts, t });
      if (t.bridge) for (let i = 1; i < pts.length; i++) world.bridges.push({ a: pts[i - 1], b: pts[i], w: w + 3 });
      continue;
    }
    const cat = category(t);
    if (t.building && poly) {
      const area = Math.abs(polygonArea(poly)), [x, y] = centroid(poly);
      if (area > 12 && inside(x, y, 40)) world.buildings.push({ poly, h: Math.min(60, parseFloat(t.height) || (parseFloat(t["building:levels"]) || (area > 900 ? 3 : 1.6)) * 3.1), tone: (Math.abs(x * 7.3 + y * 3.1) % 100) / 100, area });
    } else if (poly && /^(farmland|grass|meadow|recreation_ground|cemetery)$/.test(t.landuse || "")) world.fields.push({ poly, kind: "grass" });
    if (cat) {
      const [x, y] = poly ? centroid(poly) : pts ? pts[0] : P([e])[0];
      if (inside(x, y, -6)) marks.push({ cat, x, y, poly, t, area: poly ? Math.abs(polygonArea(poly)) : 0 });
    }
  }
  for (const poly of sea(coast, 4400, 4000)) {
    world.water.unshift({ poly, kind: "lake" });
    const shore = poly.shore.filter(([x, y]) => inside(x, y));
    if (shore.length > 1 && !world.landmarks.some((L) => L.id === "sea")) { const near = shore.reduce((a, p) => (Math.hypot(...p) < Math.hypot(...a) ? p : a)); world.landmarks.push({ id: "sea", cat: "lake", x: near[0], y: near[1], r: 10, h: 0, width: 6, front: 0, line: shore, name: "Sea", say: { en: "the sea", bn: "সমুদ্র", rb: "shomudro", es: "el mar" }, alias: ["sea", "beach", "ocean", "seaside", "সমুদ্র", "সমুদ্রের", "shomudro", "mar", "playa"] }); }
  }
  world.buildings.sort((a, b) => b.area - a.area);
  world.buildings.length = Math.min(world.buildings.length, 4200);

  const count = {};
  marks.sort((a, b) => (b.t.name ? 1 : 0) - (a.t.name ? 1 : 0) || b.area - a.area);
  for (const m of marks) {
    if (world.landmarks.some((L) => L.cat === m.cat && Math.hypot(L.x - m.x, L.y - m.y) < 28)) continue;
    count[m.cat] = (count[m.cat] || 0) + 1;
    if (count[m.cat] > (LIMIT[m.cat] || 9)) continue;
    world.landmarks.push(makeLandmark(world, { ...m, name: m.t.name, en: m.t["name:en"], bn: m.t["name:bn"], n: count[m.cat] }));
  }
  const longest = (l) => [...l].sort((a, b) => b.length - a.length)[0];
  for (const [cat, list] of Object.entries(lines)) {
    const line = joinNear(list), near = line && line.reduce((a, p) => (Math.hypot(...p) < Math.hypot(...a) ? p : a));
    if (line) world.landmarks.push({ id: cat + "-line", cat, x: near[0], y: near[1], r: 5, h: cat === "railway" ? 4 : 0, width: cat === "river" ? 26 : 6, front: 0, line, divide: cat === "railway" ? undefined : line, name: { river: "River", railway: "Railway line", canal: "Canal" }[cat], alias: [] });
  }
  if (!bigRoads.length) bigRoads = world.roads.filter((r) => r.kind === "lane" && r.w > 4).map((r) => ({ pts: r.pts, t: { name: r.name } }));
  const byName = {};
  for (const r of bigRoads) (byName[r.t.name || ""] ||= []).push(r.pts);
  const top = Object.entries(byName).sort((a, b) => b[1].flat().length - a[1].flat().length)[0];
  if (top) { const line = joinNear(top[1]) || longest(top[1]), near = line.reduce((a, p) => (Math.hypot(...p) < Math.hypot(...a) ? p : a)); world.landmarks.push({ id: "highway", cat: "road", x: near[0], y: near[1], r: 6, h: 0, width: 11, front: 0, line, name: top[0] || "Main road", alias: ["main", ...words(top[0])] }); }

  finishWorld(world);
  if (world.buildings.length < 12 && world.roads.length < 6) throw new NothingThere();
  return world;
}

function stitch(parts) {
  const rings = [], left = parts.map((p) => [...p]);
  while (left.length) {
    let ring = left.shift();
    for (let grew = true; grew; ) {
      grew = false;
      const [ex, ey] = ring[ring.length - 1];
      if (Math.hypot(ring[0][0] - ex, ring[0][1] - ey) < 0.5) break;
      for (let i = 0; i < left.length; i++) {
        const p = left[i], a = p[0], b = p[p.length - 1];
        if (Math.hypot(a[0] - ex, a[1] - ey) < 0.5) { ring = ring.concat(p.slice(1)); left.splice(i, 1); grew = true; break; }
        if (Math.hypot(b[0] - ex, b[1] - ey) < 0.5) { ring = ring.concat([...p].reverse().slice(1)); left.splice(i, 1); grew = true; break; }
      }
    }
    rings.push(ring);
  }
  return rings;
}

// Coastlines come as open lines with the land on their left. Cut them to a box, then close
// each one round the box clockwise, which keeps the water on the right.
function sea(parts, w, h) {
  if (!parts.length) return [];
  const x1 = w / 2, y1 = h / 2, chains = [], out = [], left = parts.map((p) => [...p]);
  while (left.length) {
    let c = left.shift();
    for (let grew = true; grew; ) {
      grew = false;
      for (let i = 0; i < left.length; i++) {
        const p = left[i], e = c[c.length - 1], q = p[p.length - 1];
        if (Math.hypot(p[0][0] - e[0], p[0][1] - e[1]) < 0.5) { c = c.concat(p.slice(1)); left.splice(i, 1); grew = true; break; }
        if (Math.hypot(q[0] - c[0][0], q[1] - c[0][1]) < 0.5) { c = p.concat(c.slice(1)); left.splice(i, 1); grew = true; break; }
      }
    }
    // A coast that stops short of the box is carried on in the direction it was heading.
    const loop = Math.hypot(c[0][0] - c[c.length - 1][0], c[0][1] - c[c.length - 1][1]) < 0.5;
    if (!loop) {
      const far = (end, from) => { const d = Math.hypot(end[0] - from[0], end[1] - from[1]) || 1; return [end[0] + ((end[0] - from[0]) / d) * 9000, end[1] + ((end[1] - from[1]) / d) * 9000]; };
      c = [far(c[0], c[c.length >> 1]), ...c, far(c[c.length - 1], c[c.length >> 1])];
    }
    chains.push(c);
  }
  const isIn = ([x, y]) => Math.abs(x) <= x1 && Math.abs(y) <= y1;
  // Distance round the box, clockwise from the top left corner.
  const at = ([x, y]) => (Math.abs(y - y1) < 0.01 ? x + x1 : Math.abs(x - x1) < 0.01 ? w + (y1 - y) : Math.abs(y + y1) < 0.01 ? w + h + (x1 - x) : 2 * w + h + (y + y1));
  const corner = [[0, [-x1, y1]], [w, [x1, y1]], [w + h, [x1, -y1]], [2 * w + h, [-x1, -y1]]], round = 2 * (w + h);
  const cut = (a, b) => { let lo = 0, hi = 1; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2, p = [a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m]; if (isIn(p) === isIn(a)) lo = m; else hi = m; } const p = [a[0] + (b[0] - a[0]) * lo, a[1] + (b[1] - a[1]) * lo], dx = x1 - Math.abs(p[0]), dy = y1 - Math.abs(p[1]); return Math.abs(dx) < Math.abs(dy) ? [Math.sign(p[0]) * x1, p[1]] : [p[0], Math.sign(p[1]) * y1]; };
  const runs = [];
  for (const c of chains) {
    let run = isIn(c[0]) ? [c[0]] : null;
    for (let i = 1; i < c.length; i++) {
      const a = c[i - 1], b = c[i];
      if (isIn(a) && isIn(b)) run.push(b);
      else if (isIn(a)) { run.push(cut(a, b)); runs.push(run); run = null; } else if (isIn(b)) run = [cut(a, b), b];
    }
    if (run && run.length > 1) {
      const loop = Math.hypot(c[0][0] - c[c.length - 1][0], c[0][1] - c[c.length - 1][1]) < 0.5;
      if (!loop) runs.push(run); // an island, being land, is left alone
    }
  }
  const edge = (p) => Math.abs(Math.abs(p[0]) - x1) < 0.02 || Math.abs(Math.abs(p[1]) - y1) < 0.02;
  const open = runs.filter((r) => edge(r[0]) && edge(r[r.length - 1]));
  while (open.length) {
    const first = open.shift(), ring = [...first], shore = [...first];
    for (let guard = 0; guard < 40; guard++) {
      const s = at(ring[ring.length - 1]), ahead = (p) => (at(p) - s + round) % round || round;
      let best = first, bd = ahead(first[0]);
      for (const r of open) if (ahead(r[0]) < bd) { bd = ahead(r[0]); best = r; }
      for (const [, p] of [...corner].map(([k, p]) => [(k - s + round) % round, p]).filter(([d]) => d > 0.01 && d < bd).sort((a, b) => a[0] - b[0])) ring.push(p);
      if (best === first) break;
      open.splice(open.indexOf(best), 1); ring.push(...best); shore.push(...best);
    }
    ring.shore = shore;
    out.push(ring);
  }
  return out;
}

// End-to-end pieces of the same river or road, joined into one line.
function joinNear(list) {
  if (!list.length) return null;
  const rings = stitch([...list].sort((a, b) => b.length - a.length));
  return rings.sort((a, b) => length(b) - length(a))[0];
}
const length = (p) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);

export async function wind(lat, lon) {
  const r = await json(WindReply, "The wind reply", `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&current=wind_speed_10m,wind_direction_10m&wind_speed_unit=ms`, {}, 9000);
  return { from: r.current.wind_direction_10m, speed: r.current.wind_speed_10m, live: true };
}

// ---------------------------------------------------------------- kept on the device
function db() {
  return new Promise((ok, no) => {
    const r = indexedDB.open("homing", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("places", { keyPath: "id" });
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
}
const run = async (mode, fn) => { const d = await db(); return new Promise((ok, no) => { const r = fn(d.transaction("places", mode).objectStore("places")); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
export const keep = (world) => run("readwrite", (s) => s.put(world));
export const kept = () => run("readonly", (s) => s.getAll()).then((l) => l.map((w) => accept(KeptWorld, w, null)).filter(Boolean)).catch(() => []);
export const unkeep = (id) => run("readwrite", (s) => s.delete(id));
