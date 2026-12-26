// The flock. Each bird is one guess at where the person is, drawn from the posterior, so
// the share of birds over any patch of ground is the probability of that patch.
//
// When the odds change, birds that are still right stay put and only the surplus moves
// (the maximal coupling of the two distributions). Movers are paired with openings along a
// Hilbert curve, which keeps neighbours together and makes them fly as streams.

import { TAU, clamp, insidePolygon } from "./geometry.jsx";
import { rng } from "./rng.jsx";
import { CELL } from "./terrain.jsx";

function hilbert(x, y, bits = 8) {
  let d = 0;
  for (let s = 1 << (bits - 1); s > 0; s >>= 1) {
    const rx = x & s ? 1 : 0, ry = y & s ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    if (!ry) { if (rx) { x = s - 1 - (x & (s - 1)); y = s - 1 - (y & (s - 1)); } const t = x; x = y; y = t; }
  }
  return d;
}

export class Flock {
  constructor(terrain, count, seed = 5) {
    this.n = count;
    this.r = rng(seed);
    const A = () => new Float32Array(count);
    this.x = A(); this.y = A(); this.z = A();
    this.vx = A(); this.vy = A(); this.vz = A();
    this.tx = A(); this.ty = A(); this.tz = A();
    this.wait = A(); this.phase = A(); this.lot = A(); this.turn = A(); this.head = A(); this.fold = A();
    this.qx = A(); this.qy = A(); this.qz = A();
    this.cell = new Int32Array(count).fill(-1);
    this.down = new Uint8Array(count);
    this.coat = new Uint8Array(count);
    this.clock = 0; this.restless = 1; this.roam = 1; this.aloft = count; this.still = false;
    for (let i = 0; i < count; i++) {
      this.phase[i] = this.r() * TAU; this.lot[i] = this.r();
      this.turn[i] = this.r() < 0.86 ? 1 : -1;
      const c = this.r();
      this.coat[i] = c < 0.13 ? 1 : c < 0.22 ? 2 : 0;
      this.qx[i] = this.r.gauss(); this.qy[i] = this.r.gauss(); this.qz[i] = this.r.gauss();
    }
    this.settle(terrain);
  }

  settle(terrain) {
    this.t = terrain;
    this.key = new Int32Array(terrain.n);
    for (let i = 0; i < terrain.n; i++) this.key[i] = hilbert(i % terrain.nx, (i / terrain.nx) | 0);
    this.roofs = new Map();
    for (const b of terrain.world.buildings) {
      const [ax, ay, bx, by] = terrain.box(b.poly);
      for (let gx = Math.floor(ax / 32); gx <= Math.floor(bx / 32); gx++) for (let gy = Math.floor(ay / 32); gy <= Math.floor(by / 32); gy++) {
        const k = gx * 4096 + gy;
        if (!this.roofs.has(k)) this.roofs.set(k, []);
        this.roofs.get(k).push(b);
      }
    }
    this.cell.fill(-1);
    this.aim(terrain.prior, null, true);
    for (let i = 0; i < this.n; i++) {
      this.x[i] = this.tx[i] + this.r.gauss() * 60; this.y[i] = this.ty[i] + this.r.gauss() * 60;
      this.z[i] = 30 + this.r() * 60; this.down[i] = 0; this.wait[i] = 0;
      this.vx[i] = this.r.gauss() * 20; this.vy[i] = this.r.gauss() * 20;
    }
  }

  roof(x, y) {
    for (const b of this.roofs.get(Math.floor(x / 32) * 4096 + Math.floor(y / 32)) || []) if (insidePolygon(x, y, b.poly)) return b.h;
    return 0;
  }

  // Hand every bird a new target so that the flock as a whole is a sample of p.
  aim(p, origin = null, quiet = false) {
    const { n, t } = this, quota = new Int32Array(t.n);
    let sum = 0, k = 0;
    const u = this.r();
    for (let i = 0; i < t.n; i++) {
      sum += p[i] * n;
      while (k < n && k + u < sum) { quota[i]++; k++; }
    }
    for (let i = t.n - 1; k < n && i >= 0; i--) if (p[i] > 0) { quota[i] += n - k; k = n; }
    const loose = [];
    for (let i = 0; i < n; i++) {
      const c = this.cell[i];
      if (c >= 0 && quota[c] > 0) quota[c]--; else loose.push(i);
    }
    const open = [];
    for (let c = 0; c < t.n; c++) for (let q = 0; q < quota[c]; q++) open.push(c);
    const { key } = this;
    open.sort((a, b) => key[a] - key[b]);
    loose.sort((a, b) => (this.cell[a] < 0 ? 0 : key[this.cell[a]]) - (this.cell[b] < 0 ? 0 : key[this.cell[b]]));
    for (let j = 0; j < loose.length && j < open.length; j++) {
      const i = loose[j], c = open[j];
      this.cell[i] = c;
      this.tx[i] = t.x(c) + (this.r() - 0.5) * CELL; this.ty[i] = t.y(c) + (this.r() - 0.5) * CELL;
      this.tz[i] = this.roof(this.tx[i], this.ty[i]);
      if (this.still) { this.x[i] = this.tx[i]; this.y[i] = this.ty[i]; this.z[i] = this.tz[i]; this.down[i] = 1; continue; }
      if (this.down[i]) {
        const d = origin ? Math.hypot(this.x[i] - origin[0], this.y[i] - origin[1]) : 0;
        this.wait[i] = d / 620 + this.r() * 0.22;
      }
      this.down[i] = 0;
    }
    return quiet ? 0 : loose.length;
  }

  // A clap: birds go up as the ring passes them, then come back to where they were.
  startle(x, y, reach = 130, force = 1) {
    let hit = 0;
    for (let i = 0; i < this.n; i++) {
      const dx = this.x[i] - x, dy = this.y[i] - y, d = Math.hypot(dx, dy) || 1;
      if (d > reach) continue;
      const k = force * (1 - d / reach);
      this.vx[i] += (dx / d) * 120 * k + this.r.gauss() * 14; this.vy[i] += (dy / d) * 120 * k + this.r.gauss() * 14;
      this.vz[i] += 60 + 80 * k * this.r();
      if (this.down[i]) { this.down[i] = 0; this.wait[i] = d / 520; }
      hit++;
    }
    return hit;
  }

  step(dt) {
    if (this.still) return;
    dt = Math.min(dt, 0.034);
    this.clock += dt;
    const { n, clock } = this;
    let up = 0;
    const gust = clock * 0.35;
    for (let i = 0; i < n; i++) {
      if (this.down[i]) {
        if (this.lot[i] < this.restless * 0.8) { this.down[i] = 0; this.wait[i] = this.r() * 1.6; } else continue;
      }
      if (this.wait[i] > 0) { this.wait[i] -= dt; if (this.z[i] <= this.tz[i] + 1) continue; }
      up++;
      const lot = this.lot[i], loiter = lot < this.restless * 0.86;
      let gx = this.tx[i], gy = this.ty[i], gz = this.tz[i], land = !loiter;
      if (loiter) {
        const roaming = lot < this.roam * 0.74;
        if (roaming) {
          // One body: a slow path, sheared and folded, each bird a little behind the next.
          const s = clock * 0.3 - (this.qx[i] * 0.55 + this.qy[i] * 0.2);
          const cx = 330 * Math.sin(s * 0.83) + 70 * Math.sin(s * 2.1), cy = 190 * Math.sin(s * 1.21 + 0.8);
          const a = s * 1.4 + 0.8 * Math.sin(s * 0.7), stretch = 1.35 + 0.75 * Math.sin(s * 1.7);
          const u = this.qx[i] * 62 * stretch, v = (this.qy[i] * 52) / stretch, w = this.qz[i];
          gx = cx + u * Math.cos(a) - v * Math.sin(a) + w * 14; gy = cy + u * Math.sin(a) + v * Math.cos(a);
          gz = 85 + 34 * Math.sin(s * 1.9) + w * 15 + u * 0.12;
        } else {
          const rad = 16 + 46 * ((lot * 97) % 1), w = this.turn[i] * (0.75 + ((lot * 53) % 1) * 0.6);
          const a = this.phase[i] + clock * w;
          gx += rad * Math.cos(a); gy += rad * Math.sin(a); gz += 22 + 38 * ((lot * 31) % 1);
        }
      }
      const dx = gx - this.x[i], dy = gy - this.y[i], d = Math.hypot(dx, dy) || 1e-3;
      const cruise = land ? clamp(d * 1.9, 9, 330) : clamp(d * 1.5, 34, 260);
      const inv = 1 / d;
      // Bank into the approach so streams curl instead of running straight.
      const curl = this.turn[i] * clamp(d / 260, 0, 1) * 0.55;
      const wx = (dx * inv - dy * inv * curl) * cruise, wy = (dy * inv + dx * inv * curl) * cruise;
      const grip = land ? 3.1 + 5 * Math.exp(-d / 26) : 2.3;
      const nx = Math.sin(this.y[i] * 0.021 + gust * 3 + lot * 9) * 26, ny = Math.sin(this.x[i] * 0.019 - gust * 2.6 + lot * 7) * 26;
      const calm = land ? clamp(d / 60, 0, 1) : 1;
      this.vx[i] += ((wx - this.vx[i]) * grip + nx * calm) * dt;
      this.vy[i] += ((wy - this.vy[i]) * grip + ny * calm) * dt;
      const high = land ? gz + clamp(d * 0.3, 0, 78) : gz;
      this.vz[i] += ((high - this.z[i]) * 9 - this.vz[i] * 5.2) * dt;
      this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt; this.z[i] += this.vz[i] * dt;
      if (this.z[i] < this.tz[i]) { this.z[i] = this.tz[i]; this.vz[i] = Math.max(0, this.vz[i]); }
      const sp = Math.hypot(this.vx[i], this.vy[i]);
      if (sp > 6) this.head[i] = Math.atan2(this.vy[i], this.vx[i]);
      this.phase[i] += dt * (this.vz[i] > 4 || sp < 60 ? 17 : 9 + 4 * lot);
      this.fold[i] = land ? clamp(1 - d / 10 - (this.z[i] - gz) / 7, 0, 1) : 0;
      if (land && d < 2.4 && this.z[i] - gz < 1.4) {
        this.down[i] = 1; this.x[i] = gx; this.y[i] = gy; this.z[i] = gz; this.vx[i] = this.vy[i] = this.vz[i] = 0; this.fold[i] = 1;
      }
    }
    this.aloft = up;
  }
}
