// Names that ride on the map. Mentioned landmarks get a flag; the rest appear as you zoom in.
import { h, swap } from "./h.jsx";

export class Labels {
  constructor(app) {
    this.app = app;
    this.el = h("div", { class: "labels", "aria-hidden": "true" });
    this.flags = new Set(); this.pins = [];
  }

  load(world) {
    swap(this.el);
    this.items = world.landmarks.map((L) => {
      const el = h("span", { class: "tag" + (L.gone ? " gone" : "") + (["pond", "river", "lake", "canal"].includes(L.cat) && L.id !== "ghat" ? " wet" : "") }, L.name.split(",")[0] + (L.gone ? " (gone)" : ""));
      this.el.append(el);
      return { L, el, on: false, w: 0, rank: (L.unique ? 2 : 0) + (L.say ? 1 : 0) + (L.gone ? 1 : 0) };
    });
    this.items.sort((a, b) => b.rank - a.rank);
    this.clear();
  }

  clear() { this.flags.clear(); for (const p of this.pins) p.el.remove(); this.pins = []; this.pointed = null; this.dirty = true; }
  flag(ids) { this.flags = new Set(ids); this.dirty = true; }

  pin(x, y, text, kind = "") {
    const el = h("span", { class: "pin " + kind }, h("b", null, text));
    this.el.append(el);
    const p = { x, y, el };
    this.pins.push(p);
    return p;
  }

  unpin(p) { p.el.remove(); this.pins = this.pins.filter((x) => x !== p); }

  // One spot under the pointer in a list, shown on the map.
  point(L) {
    if (this.pointed) { this.pointed.el.remove(); this.pins = this.pins.filter((p) => p !== this.pointed); this.pointed = null; }
    if (L) this.pointed = this.pin(L.x, L.y, L.name.split(",")[0], "true");
  }

  place(cam) {
    const taken = [], zoom = cam.zoom, { h: hh } = cam, { left, right: w } = this.app.clear;
    const reach = zoom > 2.1 ? 9 : zoom > 1.45 ? 2.5 : zoom > 0.95 ? 2 : 9;
    const put = (it, forced) => {
      const { L } = it;
      const [px, py] = cam.project(L.x, L.y, (L.h || 0) * 1.35 + (L.gone ? 0 : 3));
      const inside = px > 10 && px < w - 10 && py > (innerWidth < 900 ? 22 : 66) && py < hh - 14 && px > left - (forced ? 60 : 0);
      if (inside) {
        const bw = (it.w ||= it.el.offsetWidth || 60) / 2 + 5, box = [px - bw, py - 25, px + bw, py - 1];
        if (forced || !taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) {
          taken.push(box);
          it.el.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px) translate(-50%,-100%)`;
          if (!it.on) { it.on = true; it.el.classList.add("on"); }
          return;
        }
      }
      if (it.on) { it.on = false; it.el.classList.remove("on"); }
    };
    for (const it of this.items || []) { const f = this.flags.has(it.L.id); if (this.dirty) { it.el.classList.toggle("flag", f); it.w = 0; } if (f) put(it, true); }
    for (const it of this.items || []) if (!this.flags.has(it.L.id)) { if (it.rank >= reach && reach < 9 || zoom > 2.1) put(it, false); else if (it.on) { it.on = false; it.el.classList.remove("on"); } }
    for (const p of this.pins) { const [x, y] = cam.project(p.x, p.y, 0); p.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; }
    this.dirty = false;
  }
}
