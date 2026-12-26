// For machines without WebGL2: the same map and the same birds, drawn flat with canvas 2D.
import { C, THEMES } from "./theme.jsx";

export class FlatScene {
  constructor(canvas) { this.canvas = canvas; this.g = canvas.getContext("2d"); this.t = THEMES.day; this.movers = []; this.vans = []; this.route = []; this.wash = 0; this.edge = 0; this.grow = 1; this.flat = true; }
  load(world) { this.world = world; this.odds = null; }
  setTheme(name) { this.t = THEMES[name] || THEMES.day; }
  setSun() {}
  setRoute(paths) { this.route = paths; }
  resize(w, h, dpr) { this.dpr = dpr; this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr); }
  setOdds(nx, ny, surface, rim) {
    const c = document.createElement("canvas"); c.width = nx; c.height = ny;
    const g = c.getContext("2d"), d = g.createImageData(nx, ny);
    for (let i = 0; i < nx * ny; i++) { const o = ((ny - 1 - Math.floor(i / nx)) * nx + (i % nx)) * 4; const [r, gr, b] = this.t.wash; d.data[o] = r * 255; d.data[o + 1] = gr * 255; d.data[o + 2] = b * 255; d.data[o + 3] = Math.max(surface ? Math.floor(surface[i] * 7) * 26 * (this.wash > 0.1 ? 1 : 0) : 0, rim && rim[i] >= 0.5 ? 40 : 0); }
    g.putImageData(d, 0, 0); this.odds = c;
  }
  path(cam, pts, close) { const { g } = this; g.beginPath(); pts.forEach((p, i) => { const [x, y] = cam.project(p[0], p[1]); i ? g.lineTo(x, y) : g.moveTo(x, y); }); if (close) g.closePath(); }
  draw(cam, flock) {
    const { g, t, world } = this, k = cam.zoom;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = t.land; g.fillRect(0, 0, cam.w, cam.h); g.lineJoin = g.lineCap = "round";
    for (const f of world.fields) { this.path(cam, f.poly, true); g.fillStyle = f.kind === "paddy" ? t.plot : t.grass; g.fill(); }
    for (const w of world.water) { this.path(cam, w.poly, true); g.fillStyle = t.water; g.fill(); }
    for (const kind of ["lane", "rail", "main"]) for (const r of world.roads) if (r.kind === kind) { this.path(cam, r.pts); g.strokeStyle = kind === "rail" ? t.rail : t[kind]; g.lineWidth = Math.max(0.6, (kind === "rail" ? 3 : r.w) * k); g.stroke(); }
    if (this.odds) { const [a, b] = cam.project(-world.w / 2, world.h / 2), [c, d] = cam.project(world.w / 2, world.h / 2), [e, f] = cam.project(-world.w / 2, -world.h / 2), n = this.odds; g.save(); g.transform((c - a) / n.width, (d - b) / n.width, (e - a) / n.height, (f - b) / n.height, a, b); g.drawImage(n, 0, 0); g.restore(); }
    for (const b of world.buildings) { this.path(cam, b.poly, true); g.fillStyle = b.lm ? t.mark : b.tone < 0.5 ? t.roofA : t.roofB; g.fill(); }
    for (const r of this.route) { this.path(cam, r.pts); g.strokeStyle = r.k === C.ink ? t.ink : t.trim; g.lineWidth = 3.4 * k; g.setLineDash(r.dash ? [7 * k, 5 * k] : []); g.stroke(); g.setLineDash([]); }
    for (const v of this.vans) { const [x, y] = cam.project(v.x, v.y); g.fillStyle = t.trim; g.fillRect(x - 6, y - 4, 12, 8); }
    for (let i = 0; i < flock.n; i++) { const [x, y] = cam.project(flock.x[i], flock.y[i], flock.z[i]); g.fillStyle = flock.coat[i] === 1 ? t.mark : flock.coat[i] === 2 ? t.trim : t.ink; const s = flock.down[i] ? 2.2 : 2.8; g.fillRect(x - s / 2, y - s / 2, s, s * 0.7); }
  }
}
