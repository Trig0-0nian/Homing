// World -> triangles. Flat things carry x, y, colour. Solid things carry x, y, z, normal, colour.

import earcut from "earcut";
import { TAU, polygonArea } from "../engine/geometry.jsx";
import { C } from "./theme.jsx";

const RISE = 1.35; // heights are drawn a little tall, as on a tourist map

export class Flat {
  constructor() { this.d = []; }
  tri(a, b, c, k) { this.d.push(a[0], a[1], k, b[0], b[1], k, c[0], c[1], k); }
  poly(pts, k) {
    const idx = earcut(pts.flat());
    for (let i = 0; i < idx.length; i += 3) this.tri(pts[idx[i]], pts[idx[i + 1]], pts[idx[i + 2]], k);
  }
  line(pts, w, k, joints = true) {
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const len = Math.hypot(bx - ax, by - ay) || 1, nx = (-(by - ay) / len) * (w / 2), ny = ((bx - ax) / len) * (w / 2);
      const a = [ax + nx, ay + ny], b = [ax - nx, ay - ny], c = [bx - nx, by - ny], d = [bx + nx, by + ny];
      this.tri(a, b, c, k); this.tri(a, c, d, k);
      if (joints) this.disc(bx, by, w / 2, k, 10);
    }
    if (joints && pts.length) this.disc(pts[0][0], pts[0][1], w / 2, k, 10);
  }
  disc(x, y, r, k, n = 18) {
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU, b = ((i + 1) / n) * TAU; this.tri([x, y], [x + r * Math.cos(a), y + r * Math.sin(a)], [x + r * Math.cos(b), y + r * Math.sin(b)], k); }
  }
  dashes(pts, w, on, off, k) {
    let left = on, drawing = true;
    for (let i = 1; i < pts.length; i++) {
      let [ax, ay] = pts[i - 1]; const [bx, by] = pts[i];
      let len = Math.hypot(bx - ax, by - ay);
      while (len > 1e-6) {
        const s = Math.min(left, len), cx = ax + ((bx - ax) * s) / len, cy = ay + ((by - ay) * s) / len;
        if (drawing) this.line([[ax, ay], [cx, cy]], w, k, false);
        ax = cx; ay = cy; len -= s; left -= s;
        if (left <= 1e-6) { drawing = !drawing; left = drawing ? on : off; }
      }
    }
  }
  data() { return new Float32Array(this.d); }
}

export class Solid {
  constructor() { this.d = []; }
  v(p, n, k) { this.d.push(p[0], p[1], p[2], n[0], n[1], n[2], k); }
  quad(a, b, c, d, n, k) { for (const p of [a, b, c, a, c, d]) this.v(p, n, k); }
  prism(poly, z0, z1, roof, wall = roof) {
    const pts = polygonArea(poly) < 0 ? [...poly].reverse() : poly;
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length], len = Math.hypot(bx - ax, by - ay) || 1;
      this.quad([ax, ay, z0], [bx, by, z0], [bx, by, z1], [ax, ay, z1], [(by - ay) / len, -(bx - ax) / len, 0], wall);
    }
    const idx = earcut(pts.flat());
    for (const i of idx) this.v([pts[i][0], pts[i][1], z1], [0, 0, 1], roof);
  }
  ring(x, y, r, n = 14, turn = 0) { return Array.from({ length: n }, (_, i) => [x + r * Math.cos(turn + (i / n) * TAU), y + r * Math.sin(turn + (i / n) * TAU)]); }
  drum(x, y, z0, z1, r0, r1, k, n = 14, cap = true) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, b = ((i + 1) / n) * TAU, m = (a + b) / 2, up = (r0 - r1) / (z1 - z0 || 1), q = 1 / Math.hypot(1, up);
      this.quad([x + r0 * Math.cos(a), y + r0 * Math.sin(a), z0], [x + r0 * Math.cos(b), y + r0 * Math.sin(b), z0], [x + r1 * Math.cos(b), y + r1 * Math.sin(b), z1], [x + r1 * Math.cos(a), y + r1 * Math.sin(a), z1], [Math.cos(m) * q, Math.sin(m) * q, up * q], k);
      if (cap && r1 > 0.05) { this.v([x, y, z1], [0, 0, 1], k); this.v([x + r1 * Math.cos(a), y + r1 * Math.sin(a), z1], [0, 0, 1], k); this.v([x + r1 * Math.cos(b), y + r1 * Math.sin(b), z1], [0, 0, 1], k); }
    }
  }
  dome(x, y, z, r, k, squash = 1, n = 14) {
    const rows = 4;
    for (let j = 0; j < rows; j++) {
      const a = (j / rows) * (TAU / 4), b = ((j + 1) / rows) * (TAU / 4);
      this.drum(x, y, z + r * squash * Math.sin(a), z + r * squash * Math.sin(b), r * Math.cos(a), r * Math.cos(b), k, n, false);
    }
  }
  gable(poly, z0, z1, roof, wall) {
    this.prism(poly, 0, z0, wall, wall);
    const [a, b, c, d] = poly, m = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const e = m(a, d), f = m(b, c), up = (p, q) => { const l = Math.hypot(q[0], q[1]) || 1; return [q[0] / l * 0.7, q[1] / l * 0.7, 0.7]; };
    const n1 = up(0, [a[0] - d[0], a[1] - d[1]]), n2 = up(0, [d[0] - a[0], d[1] - a[1]]);
    this.quad([...a, z0], [...b, z0], [...f, z1], [...e, z1], n1, roof);
    this.quad([...c, z0], [...d, z0], [...e, z1], [...f, z1], n2, roof);
    const side = [b[0] - a[0], b[1] - a[1]], sl = Math.hypot(...side) || 1;
    for (const [p, q, t, s] of [[d, a, e, -1], [b, c, f, 1]]) { const n = [(side[0] / sl) * s, (side[1] / sl) * s, 0]; this.v([...p, z0], n, wall); this.v([...q, z0], n, wall); this.v([...t, z1], n, wall); }
  }
  data() { return new Float32Array(this.d); }
}

export function buildGround(world) {
  const g = new Flat();
  for (const f of world.fields) {
    if (f.kind !== "paddy") { g.poly(f.poly, f.kind === "sand" ? C.sand : C.grass); continue; }
    g.poly(f.poly, C.plot);
    const [a, b, c, d] = f.poly, flip = Math.abs(f.a) > 1, rows = 9;
    for (let i = 1; i < rows; i++) {
      const t = i / rows, mix = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      g.line(flip ? [mix(a, b), mix(d, c)] : [mix(a, d), mix(b, c)], 1.1, C.furrow, false);
    }
  }
  for (const L of world.landmarks) {
    if (L.gone) continue;
    if (L.cat === "field" || L.cat === "park") {
      g.poly(L.poly, C.grass);
      if (L.cat === "field") { const [a, b, c, d] = L.poly, q = (p) => [L.x + (p[0] - L.x) * 0.84, L.y + (p[1] - L.y) * 0.84]; g.line([q(a), q(b), q(c), q(d), q(a)], 1, C.lane, false); g.line([[(q(a)[0] + q(b)[0]) / 2, (q(a)[1] + q(b)[1]) / 2], [(q(c)[0] + q(d)[0]) / 2, (q(c)[1] + q(d)[1]) / 2]], 1, C.lane, false); }
    }
    if (L.cat === "graveyard") g.poly(L.poly, C.grass);
    if (L.cat === "market" || L.cat === "busstand") g.poly(L.poly, C.lane);
  }
  for (const w of world.water) {
    g.poly(w.poly, C.water);
    if (w.kind === "pond") { const cx = w.poly.reduce((s, p) => s + p[0], 0) / w.poly.length, cy = w.poly.reduce((s, p) => s + p[1], 0) / w.poly.length; for (const k of [0.72, 0.42]) { const ring = w.poly.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]); g.line([...ring, ring[0]], 0.8, C.ripple, false); } }
  }
  for (const L of world.landmarks) if (L.cat === "river" && L.line) for (const o of [-24, -8, 9, 25]) g.dashes(offset(L.line, o), 1.1, 26 + Math.abs(o), 34, C.ripple);
  for (const L of world.landmarks) if (L.cat === "lake" && L.line && !world.real) for (const o of [14, 34, 62, 98, 146]) g.dashes(offset(L.line, o), 1.3, 60, 30 + o * 0.4, C.ripple);
  for (const r of world.roads) if (r.kind === "lane") g.line(r.pts, r.w, C.lane);
  for (const r of world.roads) if (r.kind === "rail") { g.line(r.pts, 5, C.ghost, false); g.dashes(r.pts, 6.4, 1.4, 3.2, C.rail); g.line(offset(r.pts, 1.5), 0.7, C.mark, false); g.line(offset(r.pts, -1.5), 0.7, C.mark, false); }
  for (const r of world.roads) if (r.kind === "main") g.line(r.pts, r.w, C.main);
  for (const b of world.bridges) { g.line([b.a, b.b], b.w + 3, C.trim, false); g.line([b.a, b.b], b.w - 1, C.main, false); }
  for (const L of world.landmarks) if (L.gone) { const p = L.poly || Array.from({ length: 20 }, (_, i) => [L.x + (L.r || 8) * Math.cos((i / 20) * TAU), L.y + (L.r || 8) * Math.sin((i / 20) * TAU)]); g.dashes([...p, p[0]], 1.7, 4, 3, C.trim); }
  return g.data();
}

function offset(pts, d) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] - ((b[1] - a[1]) / len) * d, p[1] + ((b[0] - a[0]) / len) * d];
  });
}

export function buildSolids(world) {
  const s = new Solid(), H = (h) => h * RISE;
  for (const b of world.buildings) {
    if (b.lm) continue;
    const k = b.tone < 0.46 ? C.roofA : b.tone < 0.8 ? C.roofB : C.roofC;
    s.prism(b.poly, 0, H(b.h), k);
  }
  for (const t of world.trees) { s.drum(t.x, t.y, 0, H(t.h * 0.45), 0.5, 0.4, C.rail, 5, false); s.dome(t.x, t.y, H(t.h * 0.36), t.r, C.leafLow, 0.7, 8); s.dome(t.x + t.r * 0.18, t.y + t.r * 0.18, H(t.h * 0.58), t.r * 0.7, C.leaf, 0.9, 8); }
  for (const L of world.landmarks) if (!L.gone) landmark(s, L, H);
  return s.data();
}

function landmark(s, L, H) {
  const f = L.front, c = Math.cos(f), n = Math.sin(f);
  const at = (out, along) => [L.x + c * out - n * along, L.y + n * out + c * along];
  const inset = (k) => L.poly.map(([x, y]) => [L.x + (x - L.x) * k, L.y + (y - L.y) * k]);
  const [w, d] = L.size || [10, 10];
  switch (L.cat) {
    case "mosque": {
      const body = Math.min(9, L.h * 0.36);
      s.prism(L.poly, 0, H(body), C.mark);
      const r = Math.min(w, d) * 0.27, [x, y] = at(-d * 0.1, 0);
      s.drum(x, y, H(body), H(body + 1.4), r * 0.92, r * 0.92, C.mark); s.dome(x, y, H(body + 1.4), r, C.trim, 1.15); s.drum(x, y, H(body + 1.4) + r * 1.1, H(body + 1.4) + r * 1.6, 0.5, 0.05, C.mark, 6);
      const tops = L.h > 24 ? [[d / 2 - 2, w / 2 - 2], [d / 2 - 2, -w / 2 + 2]] : [[d / 2 - 1.6, w / 2 - 1.6]];
      for (const [o, a] of tops) { const [mx, my] = at(o, a); s.drum(mx, my, 0, H(L.h * 0.82), 1.5, 1.2, C.mark, 8); s.drum(mx, my, H(L.h * 0.72), H(L.h * 0.75), 2.2, 2.2, C.trim, 8); s.drum(mx, my, H(L.h * 0.82), H(L.h), 1.5, 0.05, C.trim, 8, false); }
      break;
    }
    case "church": {
      s.gable(L.poly.length === 4 ? [L.poly[1], L.poly[2], L.poly[3], L.poly[0]] : L.poly, H(L.h * 0.34), H(L.h * 0.52), C.trim, C.mark);
      const [x, y] = at(d / 2 - 1.5, 0), t = s.ring(x, y, w * 0.3, 4, f + TAU / 8);
      s.prism(t, 0, H(L.h * 0.72), C.mark); s.drum(x, y, H(L.h * 0.72), H(L.h), w * 0.29, 0.05, C.trim, 4, false);
      break;
    }
    case "temple": { s.prism(L.poly, 0, H(3), C.mark); for (let i = 0; i < 4; i++) s.prism(inset(0.78 - i * 0.17), H(3 + i * 2.8), H(5.8 + i * 2.8), i % 2 ? C.mark : C.trim); break; }
    case "chimney": { s.prism(inset(1), 0, H(3.5), C.trim); s.drum(L.x, L.y, 0, H(L.h), 3, 1.7, C.trim, 12); s.drum(L.x, L.y, H(L.h * 0.86), H(L.h * 0.92), 2.2, 2.1, C.mark, 12, false); break; }
    case "watertower": { for (const [u, v] of [[2.6, 2.6], [-2.6, 2.6], [2.6, -2.6], [-2.6, -2.6]]) s.drum(L.x + u, L.y + v, 0, H(L.h * 0.66), 0.55, 0.55, C.metal, 5, false); s.drum(L.x, L.y, H(L.h * 0.62), H(L.h * 0.9), 5.6, 5.6, C.mark, 16); s.drum(L.x, L.y, H(L.h * 0.9), H(L.h), 5.8, 0.1, C.trim, 16, false); break; }
    case "mobiletower": { const z = [0, 0.3, 0.58, 0.82, 1]; for (let i = 0; i < 4; i++) s.drum(L.x, L.y, H(L.h * z[i]), H(L.h * z[i + 1]), 2.2 - i * 0.5, 1.7 - i * 0.5, i % 2 ? C.mark : C.trim, 4, false); s.drum(L.x, L.y, H(L.h * 0.86), H(L.h * 0.9), 2, 2, C.metal, 8); break; }
    case "tree": { const r = (L.r || 8) * 1.05; s.drum(L.x, L.y, 0, H(L.h * 0.45), 1.6, 1.1, C.rail, 7, false); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; s.dome(L.x + Math.cos(a) * r * 0.55, L.y + Math.sin(a) * r * 0.55, H(L.h * 0.34), r * 0.62, i % 2 ? C.leafLow : C.leaf, 0.85, 9); } s.dome(L.x, L.y, H(L.h * 0.5), r * 0.78, C.leaf, 0.9, 10); break; }
    case "market": { const r = Math.floor(w / 9), q = Math.floor(d / 9); for (let i = 0; i < r; i++) for (let j = 0; j < q; j++) { const [x, y] = at(-d / 2 + 5 + j * 9, -w / 2 + 5 + i * 9.2), p = s.ring(x, y, 4.6, 4, f + TAU / 8); s.prism(p, H(2.6), H(3), (i + j) % 3 === 0 ? C.trim : (i + j) % 3 === 1 ? C.mark : C.roofB); } break; }
    case "busstand": { s.prism(L.poly.map(([x, y], i) => [L.x + (x - L.x) * 0.9 - c * d * 0.2, L.y + (y - L.y) * (i ? 0.9 : 0.9) - n * d * 0.2]), H(3.4), H(4.2), C.trim); for (let i = -1; i <= 1; i++) { const [x, y] = at(d * 0.16, i * w * 0.27); s.prism(rot(x, y, 7.6, 2.8, f), 0.4, H(2.6), i ? C.mark : C.roofC); } break; }
    case "petrol": { const [x, y] = at(d * 0.1, 0); s.prism(rot(x, y, w * 0.7, d * 0.7, f - TAU / 4), H(4.4), H(5.4), C.trim); s.prism(rot(...at(-d * 0.38, 0), w * 0.5, d * 0.24, f - TAU / 4), 0, H(3.4), C.mark); break; }
    case "statue": { s.drum(L.x, L.y, 0, H(1.4), 5, 4.6, C.mark, 12); if (L.poly) for (let i = -2; i <= 2; i++) { const [x, y] = at(-1, i * 2.3); s.prism(rot(x, y, 1.2, 0.8, f - TAU / 4), 0, H(L.h * (i ? 0.72 : 1)), C.mark); } else s.drum(L.x, L.y, H(1.4), H(L.h), 1.1, 0.7, C.trim, 8); break; }
    case "graveyard": { const r = 6, q = 5; for (let i = 0; i < r; i++) for (let j = 0; j < q; j++) { const [x, y] = at(-d * 0.38 + (j * d * 0.76) / (q - 1), -w * 0.4 + (i * w * 0.8) / (r - 1)); s.prism(rot(x, y, 1.6, 2.8, f), 0, H(1), C.mark); } break; }
    case "tubewell": s.drum(L.x, L.y, 0, 0.5, 2.6, 2.6, C.mark, 10); s.drum(L.x, L.y, 0.5, H(2), 0.6, 0.6, C.trim, 6); break;
    case "teastall": s.prism(inset(0.7), 0, H(2.2), C.mark); s.prism(inset(1.15), H(2.2), H(2.7), C.trim); break;
    case "field": case "park": case "pond": case "river": case "lake": case "canal": case "railway": case "road": case "bridge": case "crossing": break;
    default: s.prism(L.poly, 0, H(L.h || 4), C.mark); if (L.poly) s.prism(inset(0.34), H(L.h || 4), H((L.h || 4) + 0.9), C.trim);
  }
}

export function rot(x, y, w, d, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]);
}

export function buildVan() {
  const s = new Solid();
  s.prism(rot(-0.8, 0, 7.4, 3.6, 0), 0.5, 5, C.mark); s.prism(rot(3.8, 0, 2.2, 3.4, 0), 0.5, 3.4, C.trim); s.prism(rot(-1, 0, 3.4, 1, 0), 5, 5.5, C.trim); s.prism(rot(-1, 0, 1, 3.4, 0), 5, 5.5, C.trim);
  return s.data();
}
