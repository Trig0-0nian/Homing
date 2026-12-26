// The page. It draws, listens and asks; every bit of thinking happens in the worker.

import { BrainClient } from "../brain/client.jsx";
import { clamp } from "../engine/geometry.jsx";
import { Flock } from "../engine/flock.jsx";
import { hashText } from "../engine/rng.jsx";
import { Terrain } from "../engine/terrain.jsx";
import { Camera } from "../render/camera.jsx";
import { FlatScene } from "../render/flat.jsx";
import { Life } from "../render/life.jsx";
import { Scene, sunAt } from "../render/scene.jsx";
import { OwnLandmark, accept } from "../schema/index.jsx";
import { caseLog, deviceDisk } from "../state/cases.jsx";
import { personal, settings } from "../state/settings.jsx";
import { readKey, store, writeKey } from "../state/store.jsx";
import { drawer } from "../state/ui.jsx";
import { Sound } from "./audio.jsx";
import { Describe } from "./describe.jsx";
import { Door } from "./door.jsx";
import { h, swap } from "./h.jsx";
import { Labels } from "./labels.jsx";
import { Lost } from "./lost.jsx";
import { Shell } from "./shell.jsx";
import { Broken } from "./states.jsx";
import { Switchboard } from "./switchboard.jsx";
import { TOWNS } from "./towns.jsx";

const MODES = { say: Describe, call: Switchboard, lost: Lost, door: Door };
export const narrow = () => innerWidth < 900;

// The worker already worked the ground out; this puts the same methods back on it.
function revive(world, ground) {
  const t = Object.create(Terrain.prototype);
  t.world = world; t.nx = Math.ceil(world.w / 8); t.ny = Math.ceil(world.h / 8); t.n = t.nx * t.ny;
  t.x0 = -world.w / 2 + 4; t.y0 = -world.h / 2 + 4; t.fields = new Map();
  return Object.assign(t, ground);
}

const ownOf = (id) => { const raw = readKey("own:" + id); return (Array.isArray(raw) ? raw : []).map((d) => accept(OwnLandmark, d, null)).filter(Boolean); };

export class App {
  constructor(root, link) {
    this.root = root; this.link = link;
    this.brain = new BrainClient(document.getElementById("brain").textContent);
    this.sound = new Sound();
    this.quiet = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.place = store({ is: "loading", note: "Opening the town" });
    this.canvas = h("canvas", { id: "town", tabindex: "0", role: "application", "aria-label": "Map. Arrow keys move, plus and minus zoom, Enter chooses the centre." });
    this.panel = h("section", { class: "panel", "aria-label": "Workspace" });
    this.strip = h("section", { class: "tray on-surface", "aria-label": "What to ask next", hidden: true });
    this.live = h("p", { class: "sr", "aria-live": "polite" });
    this.veil = h("div", { class: "veil", hidden: true });
    this.stage = h("main", { class: "stage", id: "main" }, this.canvas, h("div", { class: "scrim" }));
    this.camera = new Camera();
    this.labels = new Labels(this);
    this.stage.append(this.labels.el, this.panel, this.strip, this.veil, this.live);
    this.cases = caseLog(deviceDisk(), (text, undo) => this.shell.toast(text, undo));
    this.shell = new Shell(this);
    root.replaceChildren(this.shell.rail, this.stage, this.shell.foot, this.shell.layer);
    this.paint(); this.pointer(); this.dress();
    addEventListener("resize", () => this.resize());
    settings.watch((s, was) => { if (s.theme !== was.theme) this.dress(); if (s.rail !== was.rail) this.railWidth(); });
    drawer.watch(() => { this.resize(true); });
    this.brain.state.watch((s) => { if (s.is === "failed") this.place.set({ is: "failed", title: "The reader stopped", why: "Nothing is lost. Start it again and it picks up where you were.", retry: () => this.revive() }); });
    this.place.watch((s) => this.showPlace(s), true);
    this.railWidth();
    this.cases.load();
    setInterval(() => { if (settings.get().theme === "sun") this.dress(); }, 60000);
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
    this.enter(TOWNS.some((t) => t.id === link.town) ? link.town : TOWNS[0].id, link.mode || "say", link);
  }

  paint() {
    try {
      if (new URLSearchParams(location.search).has("flat")) throw new Error("asked for flat");
      this.scene = new Scene(this.canvas);
      this.canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.lostGl = true; });
      this.canvas.addEventListener("webglcontextrestored", () => { this.lostGl = false; this.scene = new Scene(this.canvas); this.scene.load(this.world); this.dress(); this.show(this.belief); });
    } catch {
      const fresh = this.canvas.cloneNode(); this.canvas.replaceWith(fresh); this.canvas = fresh;
      this.scene = new FlatScene(this.canvas);
    }
  }

  // Day, night, or whatever the sky is doing over the town.
  dress() {
    const want = settings.get().theme, s = this.world ? sunAt(new Date(), this.world.lat, this.world.lon) : { elevation: 1, azimuth: 2 };
    const night = want === "night" || (want === "sun" && s.elevation < -0.03);
    document.documentElement.dataset.theme = night ? "night" : "day";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", night ? "#1f2c31" : "#f0b434");
    this.scene.setTheme(night ? "night" : "day");
    if (night) this.scene.setSun(2.4, 0.72); else if (s.elevation > 0.2) this.scene.setSun(s.azimuth, s.elevation); else this.scene.setSun(-2.2, 0.5);
    this.shell?.themed(night);
  }

  railWidth() { document.documentElement.dataset.rail = settings.get().rail; this.resize(); }

  // ------------------------------------------------------------ places
  async enter(which, mode = this.modeName || "say", link = {}) {
    const turn = (this.turn = (this.turn || 0) + 1), args = typeof which === "string" ? { town: which } : { world: which };
    const id = typeof which === "string" ? which : which.id;
    this.place.set({ is: "loading", note: `Opening ${typeof which === "string" ? TOWNS.find((t) => t.id === which)?.name || "the town" : which.name}` });
    try {
      const got = await this.brain.ask("load", { ...args, own: ownOf(id), personal: personal.get(), solid: !this.scene.flat });
      if (turn !== this.turn) return;
      this.mode?.leave(); this.mode = null;
      const { world } = got, terrain = revive(world, got.ground);
      this.world = world; this.terrain = terrain; this.full = got.full;
      this.byId = new Map(world.landmarks.map((L) => [L.id, L]));
      if (this.flock) this.flock.settle(terrain);
      else this.flock = new Flock(terrain, narrow() || (navigator.hardwareConcurrency || 4) < 4 ? 3000 : 5200);
      this.flock.still = this.quiet;
      if (this.quiet) this.flock.aim(terrain.prior);
      this.scene.load(world, got.meshes); this.scene.grow = this.quiet ? 1 : 0.02;
      this.life = new Life(world);
      this.camera.bounds = [world.w / 2, world.h / 2];
      this.labels.load(world);
      this.belief = null; this.touched = -1e9;
      this.dress(); this.resize(); this.overview(true);
      this.place.set({ is: "ready" });
      this.go(mode, link);
    } catch (e) {
      if (e?.name === "Stale" || turn !== this.turn) return;
      if (this.brain.state.get().is !== "failed") this.place.set({ is: "failed", title: "That town wouldn’t open", why: String(e?.message || e), retry: () => this.enter(which, mode, link) });
    }
  }

  async revive() {
    const keep = this.mode?.session?.now, mode = this.modeName;
    this.place.set({ is: "loading", note: "Starting the reader again" });
    try { await this.brain.restart(); this.place.set({ is: "ready" }); if (this.mode?.session) this.mode.session.run(); else this.enter(this.world?.real ? this.world : this.world?.id || TOWNS[0].id, mode, keep ? { say: keep.text } : {}); }
    catch (e) { this.place.set({ is: "failed", title: "It still won’t start", why: "Reloading the page usually helps.", retry: () => location.reload(), label: "Reload" }); void e; }
  }

  // Back to a kept case: the town it was in, then its words and answers.
  async openCase(c) {
    const link = { input: c.input };
    if (this.world?.id === c.town.id) { this.go("say", link); this.mode.kept = c.id; return; }
    if (!c.town.real) await this.enter(c.town.id, "say", link);
    else { const { openPlace } = await import("./panels/places.jsx"); const { kept } = await import("../online/places.jsx"); const w = (await kept()).find((x) => x.id === c.town.id); if (w) await this.enter(w, "say", link); else await openPlace(this, { name: c.town.name, place: "", lat: c.town.lat, lon: c.town.lon }, link); }
    if (this.mode) this.mode.kept = c.id;
  }

  // Someone on the line pressed "share my location".
  spotted({ lat, lon, miss }) {
    const w = this.world, x = (lon - w.lon) * 111320 * Math.cos((w.lat * Math.PI) / 180), y = (lat - w.lat) * 111320;
    if (w.real && Math.abs(x) < w.w / 2 - 30 && Math.abs(y) < w.h / 2 - 30) {
      if (this.modeName !== "say") this.go("say");
      this.mode.session.locate({ x, y, miss });
      return;
    }
    this.shell.banner("They shared their location. Open their streets?", null, { name: "Open", run: async () => {
      const { openPlace } = await import("./panels/places.jsx"), now = this.modeName === "say" ? this.mode.session.now.text : "";
      openPlace(this, { name: "Where they are", place: "Shared from a phone", lat, lon }, { mode: "say", input: { text: now, answers: [], overrides: { pinned: {}, left: [] }, spot: { x: 0, y: 0, miss } } });
    } });
  }

  showPlace(s) {
    this.veil.hidden = s.is === "ready";
    this.stage.classList.toggle("waiting", s.is === "loading");
    if (s.is === "loading") swap(this.veil, h("div", { class: "opening", role: "status" }, h("i"), h("span", null, s.note)));
    if (s.is === "failed") swap(this.veil, h("div", { class: "veil-card on-surface" }, Broken({ title: s.title, text: s.why, retry: s.retry, label: s.label, children: [this.world && h("button", { class: "btn quiet", onclick: () => this.place.set({ is: "ready" }) }, "Back to the map")] })));
  }

  go(name, link = {}) {
    if (!this.world) return;
    if (!MODES[name]) name = "say";
    this.mode?.leave();
    this.modeName = name;
    this.labels.clear(); this.scene.setRoute([]); this.scene.vans = [];
    swap(this.panel); swap(this.strip); this.strip.hidden = true;
    this.root.dataset.mode = name;
    this.mode = new MODES[name](this, link);
    this.shell.update();
    if (drawer.get() && ["phrase", "landmark", "area"].includes(drawer.get().name)) drawer.set(null);
  }

  // ------------------------------------------------------------ belief -> flock, camera, outline
  believe(b, { origin = null, look = true, preview = false } = {}) {
    const before = this.shown;
    this.shown = b;
    if (!preview) this.belief = b;
    const wide = b.hectares;
    this.flock.restless = b.empty ? 1 : Math.min(0.9, Math.max(0, (wide - 5) / 45));
    this.flock.roam = b.empty ? 1 : 0;
    const moved = this.flock.aim(b.p, origin);
    if (!b.empty && moved > this.flock.n * 0.2) this.sound.burst(1100, 0.5, 0.25, 0.8);
    this.landing = !b.empty && wide < 6 && (!before || before.empty || before.hectares > wide * 1.4);
    this.show(b);
    if (look && performance.now() - this.touched > 5000) this.lookAt(b);
    const tight = b.empty ? 0 : clamp(1 - Math.log10(Math.max(1, this.bare ? wide * 12 : b.houses)) / 3, 0, 1);
    this.root.style.setProperty("--tight", tight.toFixed(3));
    if (!preview) this.say(b.empty ? "" : `90 percent sure${this.bare ? "" : ` it is one of ${b.houses} houses`}, within ${area(wide)}.`);
  }

  // Too few houses mapped here for counting them to mean anything.
  get bare() { return this.world.houses < 80; }

  show(b) {
    if (!this.scene.setOdds || !this.terrain) return;
    this.rimMap = b && !b.empty ? b.rim : null;
    this.scene.setOdds(this.terrain.nx, this.terrain.ny, this.washMap || null, this.rimMap);
    this.edgeTo = this.rimMap ? 1 : 0;
  }

  // Lay one phrase's own surface on the ground. Null lifts it off.
  wash(surface) {
    this.washMap = surface || this.washMap;
    this.washTo = surface ? 0.85 : 0;
    if (surface) this.scene.setOdds?.(this.terrain.nx, this.terrain.ny, surface, this.rimMap);
  }

  overview(snap = false) {
    const { w, h: hh } = this.world;
    this.camera.to.yaw = this.world.real ? 0 : -0.32;
    if (narrow()) this.camera.frame(-w * 0.27, -hh * 0.3, w * 0.27, hh * 0.3, 1.05, 2);
    else this.camera.frame(-w * 0.42, -hh * 0.42, w * 0.42, hh * 0.42, 1.12, 2);
    if (snap) this.camera.snap();
  }

  lookAt(b) {
    if (b.empty || b.hectares > 24) return this.overview();
    // Frame the bulk of it. A sliver by some far pond shouldn't drag the view away.
    const t = this.terrain, xs = new Float64Array(t.nx), ys = new Float64Array(t.ny);
    let sum = 0;
    for (let i = 0; i < t.n; i++) if (b.inside[i]) { xs[i % t.nx] += b.p[i]; ys[(i / t.nx) | 0] += b.p[i]; sum += b.p[i]; }
    const cut = (a, q) => { let c = 0, k = 0; while (k < a.length - 1 && (c += a[k]) < q * sum) k++; return k; };
    const x0 = t.x(cut(xs, 0.05)), x1 = t.x(cut(xs, 0.95)), y0 = t.y(cut(ys, 0.05) * t.nx), y1 = t.y(cut(ys, 0.95) * t.nx);
    this.camera.frame(x0 - 80, y0 - 80, x1 + 80, y1 + 80, 0.86, 2.6);
  }

  look(x, y, reach = 150) { this.camera.frame(x - reach, y - reach, x + reach, y + reach, 0.86, 3); }
  visit(x, y, reach = 150) { this.touched = performance.now() + 4000; this.look(x, y, reach); }
  say(text) { this.live.textContent = text; }

  // ------------------------------------------------------------ hands
  pointer() {
    const c = this.canvas, pts = new Map();
    let moved = 0, pinch = 0, last = 0;
    const at = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    c.addEventListener("pointerdown", (e) => {
      if (!this.world) return;
      try { c.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer */ }
      pts.set(e.pointerId, at(e)); moved = 0; last = performance.now();
      this.camera.held = true; this.camera.glide = [0, 0]; this.camera.to = { ...this.camera.at };
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); }
      c.focus({ preventScroll: true });
    });
    c.addEventListener("pointermove", (e) => {
      const p = at(e);
      if (!pts.has(e.pointerId)) { if (this.world) c.style.cursor = !this.placing && !this.mode?.aims && this.hit(p) ? "pointer" : ""; return; }
      const q = pts.get(e.pointerId);
      pts.set(e.pointerId, p);
      moved += Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (pts.size === 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) this.zoomAt(Math.log(d / pinch), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        pinch = d; this.touched = performance.now(); return;
      }
      if (moved < 4) return;
      const cam = this.camera;
      if (e.shiftKey || e.buttons === 2) { cam.to.yaw += (p[0] - q[0]) * 0.006; return; }
      const A = cam.unproject(...q), B = cam.unproject(...p), dt = Math.max(0.008, (performance.now() - last) / 1000);
      last = performance.now();
      cam.to.x += A[0] - B[0]; cam.to.y += A[1] - B[1];
      cam.glide = [0.7 * cam.glide[0] + 0.3 * ((A[0] - B[0]) / dt), 0.7 * cam.glide[1] + 0.3 * ((A[1] - B[1]) / dt)];
      this.touched = performance.now();
    });
    const up = (e) => {
      if (!pts.has(e.pointerId)) return;
      const p = at(e);
      pts.delete(e.pointerId); pinch = 0;
      if (!pts.size) { this.camera.held = false; if (performance.now() - last > 90) this.camera.glide = [0, 0]; }
      if (moved < 6 && e.type === "pointerup" && e.button === 0) this.tap(...this.camera.unproject(...p), p);
    };
    c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up);
    c.addEventListener("contextmenu", (e) => e.preventDefault());
    c.addEventListener("wheel", (e) => { e.preventDefault(); if (!this.world) return; this.zoomAt(-e.deltaY * (e.deltaMode ? 0.05 : 0.0016), ...at(e)); this.touched = performance.now(); }, { passive: false });
    c.addEventListener("keydown", (e) => {
      if (!this.world || e.ctrlKey || e.metaKey) return;
      const step = 60 / this.camera.zoom, k = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
      if (k) { this.camera.to.x += k[0]; this.camera.to.y += k[1]; this.touched = performance.now(); e.preventDefault(); }
      if (e.key === "+" || e.key === "=") this.zoom(0.3);
      if (e.key === "-") this.zoom(-0.3);
      if (e.key === "Enter") this.tap(this.camera.to.x, this.camera.to.y, null);
    });
  }

  zoom(dz) { this.camera.to.zoom += dz; this.touched = performance.now(); }
  zoomAt(dz, px, py) {
    const cam = this.camera, before = cam.unproject(px, py), z = cam.at.zoom;
    cam.at.zoom = z + dz; const after = cam.unproject(px, py); cam.at.zoom = z;
    cam.to.zoom += dz; cam.to.x += before[0] - after[0]; cam.to.y += before[1] - after[1];
  }

  // The landmark under the pointer, judged on screen, where people aim.
  hit([px, py]) {
    let best = null, bd = 20;
    for (const L of this.world.landmarks) {
      if (L.line) continue;
      const [x, y] = this.camera.project(L.x, L.y, (L.h || 0) * 0.6), size = Math.min(26, 8 + (L.r || 4) * this.camera.zoom * 0.7), d = Math.hypot(px - x, py - y) - size + 8;
      if (d < bd && d < 12) { bd = d; best = L; }
    }
    return best;
  }

  tap(x, y, screen) {
    if (this.placing) { const f = this.placing; this.endAim(); f(x, y); return; }
    if (this.mode?.tap?.(x, y)) return;
    const L = screen && this.hit(screen);
    if (L) { drawer.set({ name: "landmark", with: { id: L.id } }); return; }
    this.sound.clap(); navigator.vibrate?.(6);
    this.flock.startle(x, y, 70 + 70 / this.camera.zoom);
  }

  // The next tap on the map goes to fn instead.
  aim(text, fn) { this.placing = fn; this.stage.classList.add("aiming"); this.shell.banner(text, () => this.endAim()); this.say(text); }
  endAim() { this.placing = null; this.stage.classList.remove("aiming"); this.shell.banner(null); }

  addLandmark(d) {
    const own = accept(OwnLandmark, { ...d, n: hashText(d.name + d.x) % 9973, own: true }, null);
    if (!own) { this.shell.toast("That landmark couldn’t be added"); return; }
    const key = "own:" + this.world.id, was = ownOf(this.world.id);
    writeKey(key, [...was, own]);
    this.reopen();
    this.shell.toast(`${own.name || "Landmark"} added`, () => { writeKey(key, was); this.reopen(); });
  }
  removeLandmark(L) {
    const key = "own:" + this.world.id, was = ownOf(this.world.id);
    writeKey(key, was.filter((d) => !(Math.abs(d.x - L.x) < 0.5 && Math.abs(d.y - L.y) < 0.5)));
    this.reopen();
    this.shell.toast(`${L.name} removed`, () => { writeKey(key, was); this.reopen(); });
  }
  // Same place, fresh landmarks, same words.
  reopen() {
    const now = this.mode?.session?.now;
    const world = this.world.real ? { ...this.world, landmarks: this.world.landmarks.filter((L) => !L.own) } : this.world.id;
    this.enter(world, this.modeName, now ? { input: now } : {});
  }

  // ------------------------------------------------------------ the loop
  resize(gentle) {
    this.w = this.canvas.clientWidth || innerWidth; this.h = this.canvas.clientHeight || innerHeight;
    this.dpr = Math.min(devicePixelRatio || 1, this.slow ? 1 : 1.75);
    this.clear = { left: 0, right: this.w };
    if (narrow()) this.camera.size(this.w, this.h, 0, 24);
    else {
      const css = getComputedStyle(document.documentElement), px = (n) => parseFloat(css.getPropertyValue(n)) || 0;
      const left = px("--panel") + px("--pad"), right = drawer.get() ? px("--drawer") + 12 : 0;
      this.clear = { left: left + 50, right: this.w - right };
      this.camera.size(this.w, this.h, (left - right) / 2, -18);
    }
    this.scene.resize(this.w, this.h, this.dpr);
    if (gentle && this.shown && performance.now() - (this.touched || 0) > 5000) this.lookAt(this.shown);
  }

  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    if (document.hidden || !this.world || this.root.classList.contains("reading")) { this.last = now; return; }
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    // Slow machine: first give up sharpness, then some birds.
    this.pace = 0.95 * (this.pace || 16) + 0.05 * Math.min(120, dt * 1000);
    if (this.pace > 30 && now > 6000) {
      if (!this.slow) { this.slow = true; this.resize(); } else if (this.flock.n > 2200) { this.flock = new Flock(this.terrain, 2200); this.flock.still = this.quiet; if (this.shown) this.believe(this.shown, { look: false }); }
      this.pace = 16;
    }
    this.tick(dt);
  }

  tick(dt) {
    if (this.lostGl || !this.flock) return;
    const { scene, flock } = this;
    this.mode?.tick?.(dt);
    flock.step(dt);
    this.camera.step(dt, this.quiet ? 900 : 13);
    if (scene.grow < 1) scene.grow = Math.min(1, scene.grow + (1.04 - scene.grow) * dt * 3.2);
    scene.wash += ((this.washTo || 0) - scene.wash) * Math.min(1, dt * 9);
    scene.edge += ((this.edgeTo || 0) - scene.edge) * Math.min(1, dt * 3);
    scene.movers = settings.get().life && !this.quiet ? this.life.step(dt) : [];
    const share = flock.aloft / flock.n;
    this.sound.flight(share, Math.min(1, share * 1.4)); this.sound.train(this.life.near);
    if (this.landing && share < 0.12) { this.landing = false; this.sound.land(); navigator.vibrate?.([10, 40, 14]); }
    this.labels.place(this.camera);
    scene.draw(this.camera, flock);
  }
}

export function area(ha) {
  if (ha >= 10) return `${Math.round(ha)} ha`;
  if (ha >= 1) return `${ha.toFixed(1)} ha`;
  return `${(Math.round(ha * 100) * 100).toLocaleString("en-US")} m²`;
}
export function metres(m) {
  if (settings.get().units === "feet") { const ft = m * 3.281; return ft > 2640 ? `${(ft / 5280).toFixed(1)} mi` : `${Math.round(ft / 5) * 5} ft`; }
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;
}
