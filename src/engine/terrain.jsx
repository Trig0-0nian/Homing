// The ground as a grid: what is where, how slow it is to walk, how tall it is.
// Distances are "road metres": a metre of road costs 1, a metre of paddy field costs 2.4,
// and water cannot be walked at all unless there is a bridge.

import { insidePolygon, lineDistance, polygonDistance } from "./geometry.jsx";

export const CELL = 8;
export const KIND = { yard: 0, road: 1, lane: 2, building: 3, paddy: 4, grass: 5, water: 6, bridge: 7, rail: 8 };
const COST = [1.45, 1, 1.05, 2.6, 2.4, 1.35, Infinity, 1, 1.7];
const PRIOR = [0.75, 0.8, 1, 1.15, 0.1, 0.4, 0, 0.25, 0.12];

export class Terrain {
  constructor(world) {
    this.world = world;
    this.nx = Math.ceil(world.w / CELL);
    this.ny = Math.ceil(world.h / CELL);
    this.n = this.nx * this.ny;
    this.x0 = -world.w / 2 + CELL / 2;
    this.y0 = -world.h / 2 + CELL / 2;
    this.kind = new Uint8Array(this.n);
    this.tall = new Float32Array(this.n);
    this.cost = new Float32Array(this.n);
    this.prior = new Float32Array(this.n);
    this.paint();
    this.fields = new Map();
  }

  x(i) { return this.x0 + (i % this.nx) * CELL; }
  y(i) { return this.y0 + Math.floor(i / this.nx) * CELL; }

  cell(x, y) {
    const cx = Math.round((x - this.x0) / CELL), cy = Math.round((y - this.y0) / CELL);
    if (cx < 0 || cy < 0 || cx >= this.nx || cy >= this.ny) return -1;
    return cy * this.nx + cx;
  }

  nearestCell(x, y) {
    const cx = Math.min(this.nx - 1, Math.max(0, Math.round((x - this.x0) / CELL)));
    const cy = Math.min(this.ny - 1, Math.max(0, Math.round((y - this.y0) / CELL)));
    return cy * this.nx + cx;
  }

  // Nearest cell a person can stand on.
  standable(x, y) {
    const start = this.nearestCell(x, y);
    if (Number.isFinite(this.cost[start])) return start;
    let best = start, bd = Infinity;
    for (let i = 0; i < this.n; i++) {
      if (!Number.isFinite(this.cost[i])) continue;
      const d = (this.x(i) - x) ** 2 + (this.y(i) - y) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  each(minX, minY, maxX, maxY, fn) {
    const ax = Math.max(0, Math.floor((minX - this.x0) / CELL)), bx = Math.min(this.nx - 1, Math.ceil((maxX - this.x0) / CELL));
    const ay = Math.max(0, Math.floor((minY - this.y0) / CELL)), by = Math.min(this.ny - 1, Math.ceil((maxY - this.y0) / CELL));
    for (let cy = ay; cy <= by; cy++) for (let cx = ax; cx <= bx; cx++) fn(cy * this.nx + cx, this.x0 + cx * CELL, this.y0 + cy * CELL);
  }

  box(pts, pad = 0) {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const [x, y] of pts) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
    return [a - pad, b - pad, c + pad, d + pad];
  }

  fill(poly, kind) {
    this.each(...this.box(poly), (i, x, y) => { if (insidePolygon(x, y, poly)) this.kind[i] = kind; });
  }

  stroke(pts, width, kind) {
    for (let s = 1; s < pts.length; s++) {
      const seg = [pts[s - 1], pts[s]];
      this.each(...this.box(seg, width), (i, x, y) => { if (lineDistance(x, y, seg) <= Math.max(width / 2, CELL * 0.55)) this.kind[i] = kind; });
    }
  }

  paint() {
    const { world } = this;
    for (const f of world.fields) this.fill(f.poly, f.kind === "paddy" ? KIND.paddy : KIND.grass);
    for (const b of world.buildings) {
      this.each(...this.box(b.poly, 1), (i, x, y) => {
        if (polygonDistance(x, y, b.poly) < 2.5) {
          this.kind[i] = KIND.building;
          this.tall[i] = Math.max(this.tall[i], b.h);
        }
      });
    }
    for (const t of world.trees) if (t.r > 3) { const i = this.cell(t.x, t.y); if (i >= 0) this.tall[i] = Math.max(this.tall[i], t.h * 0.7); }
    for (const w of world.water) this.fill(w.poly, KIND.water);
    for (const r of world.roads) if (r.kind === "rail") this.stroke(r.pts, 6, KIND.rail);
    for (const r of world.roads) if (r.kind === "lane") this.stroke(r.pts, r.w, KIND.lane);
    for (const r of world.roads) if (r.kind === "main") this.stroke(r.pts, r.w, KIND.road);
    // Roads were painted straight over water. Only the ones on a bridge get to stay.
    for (const w of world.water) {
      this.each(...this.box(w.poly), (i, x, y) => {
        if (!insidePolygon(x, y, w.poly)) return;
        const crossing = world.bridges.some((b) => lineDistance(x, y, [b.a, b.b]) <= Math.max(b.w / 2, CELL * 0.75));
        this.kind[i] = crossing ? KIND.bridge : KIND.water;
        this.tall[i] = 0;
      });
    }
    let sum = 0;
    for (let i = 0; i < this.n; i++) {
      this.cost[i] = COST[this.kind[i]];
      this.prior[i] = PRIOR[this.kind[i]];
      if (this.kind[i] === KIND.road || this.kind[i] === KIND.lane) this.tall[i] = 0;
    }
    // People are where the houses are. Thin out ground far from any building.
    // Where hardly any houses have been mapped, lanes are the next best sign of life.
    const bare = world.buildings.length < 150;
    const lived = blur(this.kind.map((k) => (k === KIND.building || (bare && (k === KIND.lane || k === KIND.road)) ? 1 : 0)), this.nx, this.ny, 5);
    for (let i = 0; i < this.n; i++) { this.prior[i] *= 0.12 + Math.min(1, lived[i] * 5); sum += this.prior[i]; }
    for (let i = 0; i < this.n; i++) this.prior[i] /= sum || 1;
  }
}

export function blur(src, nx, ny, r) {
  let a = Float32Array.from(src), b = new Float32Array(src.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < ny; y++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += a[y * nx + Math.min(nx - 1, Math.max(0, k))];
      for (let x = 0; x < nx; x++) {
        b[y * nx + x] = s / (2 * r + 1);
        s += a[y * nx + Math.min(nx - 1, x + r + 1)] - a[y * nx + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < nx; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += b[Math.min(ny - 1, Math.max(0, k)) * nx + x];
      for (let y = 0; y < ny; y++) {
        a[y * nx + x] = s / (2 * r + 1);
        s += b[Math.min(ny - 1, y + r + 1) * nx + x] - b[Math.max(0, y - r) * nx + x];
      }
    }
  }
  return a;
}

// Fast marching: solves |grad T| = cost(x) outward from the seeds, one front, in order.
// Returns T in road metres and the order cells were settled in.
export function march(terrain, seeds) {
  const { nx, ny, n, cost } = terrain;
  const T = new Float32Array(n).fill(Infinity);
  const done = new Uint8Array(n);
  const order = new Int32Array(n);
  let settled = 0;
  let heap = new Int32Array(1024), size = 0;
  const where = new Int32Array(n).fill(-1);

  const up = (k) => {
    const v = heap[k];
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (T[heap[p]] <= T[v]) break;
      heap[k] = heap[p]; where[heap[k]] = k; k = p;
    }
    heap[k] = v; where[v] = k;
  };
  const down = (k) => {
    const v = heap[k];
    for (;;) {
      let c = 2 * k + 1;
      if (c >= size) break;
      if (c + 1 < size && T[heap[c + 1]] < T[heap[c]]) c++;
      if (T[heap[c]] >= T[v]) break;
      heap[k] = heap[c]; where[heap[k]] = k; k = c;
    }
    heap[k] = v; where[v] = k;
  };
  const push = (v) => {
    if (where[v] >= 0) { up(where[v]); return; }
    if (size === heap.length) { const g = new Int32Array(size * 2); g.set(heap); heap = g; }
    heap[size] = v; where[v] = size; size++;
    up(size - 1);
  };

  for (const s of seeds) if (s >= 0) { T[s] = 0; push(s); }

  const relax = (i, x, y) => {
    const c = cost[i] * CELL;
    if (!Number.isFinite(c)) return;
    const a = Math.min(x > 0 && done[i - 1] ? T[i - 1] : Infinity, x < nx - 1 && done[i + 1] ? T[i + 1] : Infinity);
    const b = Math.min(y > 0 && done[i - nx] ? T[i - nx] : Infinity, y < ny - 1 && done[i + nx] ? T[i + nx] : Infinity);
    const lo = Math.min(a, b), hi = Math.max(a, b);
    // The quadratic has a real root only while the two neighbours are within one step.
    const t = hi - lo < c ? (lo + hi + Math.sqrt(2 * c * c - (hi - lo) ** 2)) / 2 : lo + c;
    if (t < T[i]) { T[i] = t; push(i); }
  };

  while (size) {
    const v = heap[0];
    size--;
    where[v] = -1;
    if (size) { heap[0] = heap[size]; where[heap[0]] = 0; down(0); }
    if (done[v]) continue;
    done[v] = 1;
    order[settled++] = v;
    const x = v % nx, y = (v / nx) | 0;
    if (x > 0 && !done[v - 1]) relax(v - 1, x - 1, y);
    if (x < nx - 1 && !done[v + 1]) relax(v + 1, x + 1, y);
    if (y > 0 && !done[v - nx]) relax(v - nx, x, y - 1);
    if (y < ny - 1 && !done[v + nx]) relax(v + nx, x, y + 1);
  }
  return { T, order: order.subarray(0, settled) };
}

// Walk downhill on T back to the source. This is the route the van drives.
export function descend(terrain, T, from) {
  const { nx, ny } = terrain;
  const path = [[terrain.x(from), terrain.y(from)]];
  let i = from;
  for (let guard = 0; guard < 4000 && T[i] > 0; guard++) {
    const x = i % nx, y = (i / nx) | 0;
    let best = i, slope = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const u = x + dx, v = y + dy;
      if (u < 0 || v < 0 || u >= nx || v >= ny) continue;
      const j = v * nx + u;
      if (dx && dy && (!Number.isFinite(T[y * nx + u]) || !Number.isFinite(T[v * nx + x]))) continue;
      const s = (T[i] - T[j]) / Math.hypot(dx, dy);
      if (s > slope) { slope = s; best = j; }
    }
    if (best === i) break;
    i = best;
    path.push([terrain.x(i), terrain.y(i)]);
  }
  return path;
}
