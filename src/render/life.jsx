// The town going about its day. Nothing here means anything to the search; it is there so that
// "I can hear the train" has a train.
import { C } from "./theme.jsx";
import { Solid, rot } from "./mesh.jsx";
import { rng } from "../engine/rng.jsx";

export function lifeMeshes() {
  const rick = new Solid(), boat = new Solid(), coach = new Solid(), puff = new Solid();
  rick.prism(rot(-0.6, 0, 3, 2.2, 0), 0.6, 1.6, C.metal); rick.prism(rot(-1.1, 0, 2, 2.4, 0), 1.6, 3.6, C.trim); rick.prism(rot(1.7, 0, 1.4, 0.5, 0), 0.4, 2.2, C.ink);
  boat.prism([[-6, -1.3], [-3, -1.9], [3, -1.9], [7.4, 0], [3, 1.9], [-3, 1.9], [-6, 1.3]], 0, 1.2, C.metal, C.rail); boat.prism(rot(-1.6, 0, 4.4, 2.6, 0), 1.2, 3, C.mark);
  coach.prism(rot(0, 0, 21, 4.4, 0), 0.9, 6.2, C.mark, C.trim);
  puff.dome(0, 0, 0, 1, C.mark, 1, 9);
  return { rick: rick.data(), boat: boat.data(), coach: coach.data(), puff: puff.data() };
}

const measure = (pts) => { const sum = [0]; for (let i = 1; i < pts.length; i++) sum.push(sum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return { pts, sum, total: sum[sum.length - 1] }; };
function along(line, s) {
  let lo = 0, hi = line.sum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (line.sum[m] <= s) lo = m; else hi = m; }
  const a = line.pts[lo], b = line.pts[hi], k = (s - line.sum[lo]) / (line.sum[hi] - line.sum[lo] || 1);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, Math.atan2(b[1] - a[1], b[0] - a[0])];
}

export class Life {
  constructor(world, seed = 3) {
    const r = rng(seed), near = (p) => Math.abs(p[0]) < world.w * 0.75 && Math.abs(p[1]) < world.h * 0.75;
    const roads = world.roads.filter((x) => x.kind !== "rail" && x.w >= 4).map((x) => ({ w: x.w, ...measure(x.pts.filter(near)) })).filter((l) => l.pts.length > 1 && l.total > 90);
    this.movers = [];
    for (let i = 0; i < Math.min(22, roads.length * 2); i++) { const line = roads[Math.floor(r() * roads.length)], v = r.range(4.5, 9) * (r() < 0.5 ? 1 : -1); this.movers.push({ mesh: "rick", line, s: r() * line.total, v, side: Math.sign(v) * -line.w * 0.22 }); }
    const river = world.landmarks.find((L) => L.cat === "river" && L.line);
    if (river) { const line = measure(river.line.filter(near)); if (line.pts.length > 1) for (let i = 0; i < 5; i++) this.movers.push({ mesh: "boat", line, s: r() * line.total, v: r.range(2, 5) * (r() < 0.5 ? 1 : -1), side: r.range(-18, 18) }); }
    const rail = world.landmarks.find((L) => L.cat === "railway" && L.line);
    const track = rail && measure(rail.line.filter((p) => Math.abs(p[1]) < world.h * 1.6 && Math.abs(p[0]) < world.w * 1.6));
    this.train = track && track.pts.length > 1 ? { line: track, s: -400, wait: 14, dir: 1 } : null;
    this.wind = world.wind || { from: 200, speed: 2 };
    this.stacks = world.landmarks.filter((L) => L.cat === "chimney" && !L.gone).slice(0, 3);
    this.clock = 0; this.near = 0;
  }

  // -> [{ mesh, x, y, a, scale, z }]
  step(dt) {
    this.clock += dt;
    const out = [];
    for (const m of this.movers) {
      m.s += m.v * dt;
      if (m.s > m.line.total) { m.s = m.line.total; m.v = -m.v; m.side = -m.side; } else if (m.s < 0) { m.s = 0; m.v = -m.v; m.side = -m.side; }
      const [x, y, a] = along(m.line, m.s);
      out.push({ mesh: m.mesh, x: x - Math.sin(a) * m.side, y: y + Math.cos(a) * m.side, a: m.v > 0 ? a : a + Math.PI, scale: 1.25, z: 0 });
    }
    const t = this.train;
    this.near = 0;
    if (t) {
      if (t.wait > 0) { t.wait -= dt; if (t.wait <= 0) { t.dir = -t.dir; t.s = t.dir > 0 ? -60 : t.line.total + 60; } } else {
        t.s += t.dir * 62 * dt;
        for (let k = 0; k < 7; k++) { const s = t.s - t.dir * k * 23; if (s > 0 && s < t.line.total) { const [x, y, a] = along(t.line, s); out.push({ mesh: "coach", x, y, a, scale: 1, z: 0 }); if (!k) this.near = Math.max(0, 1 - Math.hypot(x, y) / 700); } }
        if (t.dir > 0 ? t.s > t.line.total + 220 : t.s < -220) t.wait = 26;
      }
    }
    const to = ((90 - (this.wind.from + 180)) * Math.PI) / 180;
    for (const L of this.stacks) for (let k = 0; k < 9; k++) {
      const age = (this.clock * 0.11 + k / 9) % 1, d = age * 95 * Math.min(2, 0.5 + this.wind.speed * 0.28), wob = Math.sin(this.clock * 0.5 + k * 2.1) * 6 * age;
      out.push({ mesh: "puff", x: L.x + Math.cos(to) * d - Math.sin(to) * wob, y: L.y + Math.sin(to) * d + Math.cos(to) * wob, a: k, scale: Math.max(0.01, 9 * Math.sin(Math.min(1, age * 1.25) * Math.PI) ** 0.7), z: L.h * 1.35 + 4 + age * 26 });
    }
    return out;
  }
}
