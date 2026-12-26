// What a place can see, hear, smell and walk to, seen from each landmark.
// Everything here is computed once per landmark and kept.

import { TAU, clamp, crossings, lineDistance, polygonDistance } from "./geometry.jsx";
import { CELL, blur, march } from "./terrain.jsx";

const LOUD = { railway: 330, mosque: 210, station: 200, church: 190, temple: 130, school: 110, market: 140, garage: 85, chimney: 90, road: 60, river: 70, lake: 60, cinema: 60, busstand: 130, petrol: 70, canal: 30, field: 90, hospital: 60 };
const STRONG = { chimney: 1, bakery: 0.32, market: 0.28, restaurant: 0.26, petrol: 0.22, canal: 0.18, garage: 0.16, river: 0.14, pond: 0.1, teastall: 0.12 };

export class Senses {
  constructor(terrain, wind = { from: 200, speed: 2.4 }) {
    this.t = terrain;
    this.wind = wind;
    this.cache = new Map();
  }

  keep(key, make) {
    let v = this.cache.get(key);
    if (!v) this.cache.set(key, (v = make()));
    return v;
  }

  setWind(wind) {
    this.wind = wind;
    for (const k of [...this.cache.keys()]) if (k.startsWith("smell")) this.cache.delete(k);
  }

  // Straight-line metres to the landmark's edge.
  gap(L) {
    return this.keep("gap" + L.id, () => {
      const { t } = this, out = new Float32Array(t.n);
      const f = L.line ? (x, y) => Math.max(0, lineDistance(x, y, L.line) - (L.width || 6) / 2)
        : L.poly ? (x, y) => polygonDistance(x, y, L.poly)
        : (x, y) => Math.max(0, Math.hypot(x - L.x, y - L.y) - (L.r || 5));
      for (let i = 0; i < t.n; i++) out[i] = f(t.x(i), t.y(i));
      return out;
    });
  }

  // Road metres to the landmark, plus the direction you leave it in to reach each cell.
  walk(L) {
    return this.keep("walk" + L.id, () => {
      const { t } = this;
      const seeds = [];
      if (L.line) { const gap = this.gap(L); for (let i = 0; i < t.n; i++) if (gap[i] <= CELL * 0.9 && Number.isFinite(t.cost[i])) seeds.push(i); }
      if (!seeds.length) seeds.push(this.at(L));
      const { T, order } = march(t, seeds);
      const leave = new Float32Array(t.n);
      const { nx } = t, ox = L.line ? L.x : t.x(this.at(L)), oy = L.line ? L.y : t.y(this.at(L));
      for (const i of order) {
        if (T[i] < 42) { leave[i] = Math.atan2(t.y(i) - oy, t.x(i) - ox); continue; }
        const x = i % nx;
        let best = i, bt = T[i];
        if (x > 0 && T[i - 1] < bt) { bt = T[i - 1]; best = i - 1; }
        if (x < nx - 1 && T[i + 1] < bt) { bt = T[i + 1]; best = i + 1; }
        if (i >= nx && T[i - nx] < bt) { bt = T[i - nx]; best = i - nx; }
        if (i + nx < t.n && T[i + nx] < bt) { bt = T[i + nx]; best = i + nx; }
        leave[i] = leave[best];
      }
      // Cut-off cells get a very long walk instead of infinity, so differences stay numbers.
      for (let i = 0; i < t.n; i++) if (!Number.isFinite(T[i])) T[i] = 1e5;
      return { T, leave };
    });
  }

  // Direction of travel on arriving at L from S.
  arrival(S, L) {
    const { t } = this;
    const { T } = this.walk(S);
    const i = this.at(L);
    let gx = 0, gy = 0;
    const cx = i % t.nx, cy = (i / t.nx) | 0;
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const u = cx + dx, v = cy + dy;
      if (u < 0 || v < 0 || u >= t.nx || v >= t.ny) continue;
      const j = v * t.nx + u;
      if (T[j] >= 1e5) continue;
      gx += (T[j] - T[i]) * dx; gy += (T[j] - T[i]) * dy;
    }
    return Math.atan2(gy, gx);
  }

  // A landmark's door: the first open ground out of its front. Walks are measured door to
  // door, so T is a true metric between points and the detour can't dip below zero.
  at(L) {
    return this.keep("door" + L.id, () => {
      let x = L.x, y = L.y;
      if (!L.line) for (let s = 0; s < 90; s += 2) {
        x = L.x + Math.cos(L.front) * s; y = L.y + Math.sin(L.front) * s;
        if ((L.poly ? polygonDistance(x, y, L.poly) : s - (L.r || 4)) > 3) break;
      }
      return this.t.standable(x, y) + 1; // kept off zero so the cache can hold it
    }) - 1;
  }

  // Probability of seeing the top of L from eye height, with buildings in the way.
  sight(L) {
    return this.keep("sight" + L.id, () => {
      const { t } = this, { nx, ny, tall } = t;
      const raw = new Float32Array(t.n);
      const flat = !L.h || L.h < 4;
      const top = flat ? 1.2 : L.h;
      const far = flat ? 170 : clamp(L.h * 34, 220, 1100);
      const near = flat || L.line || L.poly ? this.nearestPoint(L) : null;
      for (let i = 0; i < t.n; i++) {
        const ax = i % nx, ay = (i / nx) | 0;
        const target = near ? near[i] : t.nearestCell(L.x, L.y);
        const bx = target % nx, by = (target / nx) | 0;
        const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
        const d = Math.hypot(bx - ax, by - ay) * CELL;
        let clear = 1;
        for (let s = 1; s < steps - 1; s++) {
          const k = s / steps;
          const j = Math.round(ay + (by - ay) * k) * nx + Math.round(ax + (bx - ax) * k);
          if (tall[j] > 1.6 + (top - 1.6) * k) { clear = 0; break; }
        }
        raw[i] = clear * Math.exp(-((d / far) ** 2));
      }
      const soft = blur(raw, nx, ny, 1);
      for (let i = 0; i < t.n; i++) soft[i] = 0.04 + 0.92 * soft[i];
      return soft;
    });
  }

  nearestPoint(L) {
    const { t } = this, gap = this.gap(L);
    const pts = [];
    for (let i = 0; i < t.n; i++) if (gap[i] < CELL) pts.push(i);
    if (!pts.length) pts.push(t.nearestCell(L.x, L.y));
    const step = Math.max(1, Math.floor(pts.length / 90));
    const few = pts.filter((_, k) => k % step === 0);
    const out = new Int32Array(t.n);
    for (let i = 0; i < t.n; i++) {
      const x = i % t.nx, y = (i / t.nx) | 0;
      let bd = Infinity;
      for (const p of few) {
        const d = ((p % t.nx) - x) ** 2 + (((p / t.nx) | 0) - y) ** 2;
        if (d < bd) { bd = d; out[i] = p; }
      }
    }
    return out;
  }

  sound(L) {
    return this.keep("sound" + L.id, () => {
      const reach = LOUD[L.cat] || 45, gap = this.gap(L);
      return Float32Array.from(gap, (d) => 0.03 + 0.93 / (1 + Math.exp((d - reach) / (reach * 0.2))));
    });
  }

  // A Gaussian plume leaning downwind.
  smell(L) {
    return this.keep("smell" + L.id, () => {
      const { t } = this, out = new Float32Array(t.n);
      const q = STRONG[L.cat] || 0.06;
      const dir = ((90 - (this.wind.from + 180)) * Math.PI) / 180;
      const cx = Math.cos(dir), cy = Math.sin(dir);
      const u = Math.max(0.6, this.wind.speed);
      for (let i = 0; i < t.n; i++) {
        const dx = t.x(i) - L.x, dy = t.y(i) - L.y;
        const along = dx * cx + dy * cy, across = -dx * cy + dy * cx;
        const calm = Math.exp(-(dx * dx + dy * dy) / (2 * 30 * 30));
        let c = calm;
        if (along > 0) {
          const sy = 10 + 0.2 * along, sz = 6 + 0.07 * along;
          c = Math.max(c, (q * 900 / (u * sy * sz)) * Math.exp(-(across * across) / (2 * sy * sy)));
        }
        out[i] = 0.03 + 0.92 * (c / (c + 0.16));
      }
      return out;
    });
  }

  // 1 where the straight walk from S crosses the line an odd number of times.
  farSide(S, L) {
    return this.keep("far" + S.id + "/" + L.id, () => {
      const { t } = this, out = new Float32Array(t.n);
      const line = L.divide || L.line;
      if (line) {
        for (let i = 0; i < t.n; i++) out[i] = crossings(S.x, S.y, t.x(i), t.y(i), line) % 2;
        return out;
      }
      const a = Math.atan2(S.y - L.y, S.x - L.x);
      for (let i = 0; i < t.n; i++) {
        const b = Math.atan2(t.y(i) - L.y, t.x(i) - L.x);
        out[i] = Math.exp(1.8 * (Math.cos(b - a + Math.PI) - 1));
      }
      return out;
    });
  }
}

export const bearing = (deg) => ((90 - deg) / 360) * TAU;
