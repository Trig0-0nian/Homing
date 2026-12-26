// Name a door: point at a house, get an address a person can say out loud.
import { insidePolygon } from "../engine/geometry.jsx";
import { Stale } from "../brain/client.jsx";
import { Session } from "../state/session.jsx";
import { drawer } from "../state/ui.jsx";
import { coords, makeCase } from "./common.jsx";
import { metres } from "./app.jsx";
import { h, swap } from "./h.jsx";
import { copy, save } from "./shell.jsx";
import { Speech } from "./speech.jsx";
import { Bones, Broken, Empty, soon } from "./states.jsx";
import { Tally } from "./tally.jsx";

const NAMES = { en: "English", bn: "বাংলা", rb: "Banglish", es: "Español" };

export class Door {
  constructor(app) {
    this.app = app; this.aims = true;
    this.lang = app.world.langs[0]; this.langs = app.world.real ? ["en", "bn", "es"] : app.world.langs;
    const s = (this.session = new Session(app.brain));
    this.speech = new Speech({ label: "Spoken address", placeholder: "Click any house.", readOnly: true, onClause: (i) => this.point(i) });
    this.tally = new Tally(app, () => drawer.set({ name: "area" }));
    this.tabs = h("div", { class: "tabs", role: "group", "aria-label": "Language" }); this.tools_ = h("div", { class: "act" }); this.state = h("div");
    swap(app.panel, this.speech.el, this.state, this.tabs, this.tally.el, this.tools_);
    this.off = [s.belief.watch((b) => b && this.draw(b))];
    s.run();
  }

  tap(x, y) {
    const house = this.app.world.buildings.find((b) => insidePolygon(x, y, b.poly));
    if (house) { x = house.poly.reduce((s, p) => s + p[0], 0) / house.poly.length; y = house.poly.reduce((s, p) => s + p[1], 0) / house.poly.length; }
    this.spot = { x, y };
    this.app.sound.clap();
    this.app.labels.clear(); this.app.labels.pin(x, y, "This door", "true");
    this.app.touched = -1e9;
    this.write();
    return true;
  }

  async write() {
    const { app, spot } = this, stop = soon(() => swap(this.state, Bones({ rows: 2, label: "Finding the words" })));
    this.speech.el.classList.add("waiting");
    try {
      const a = await app.brain.ask("address", { ...spot, lang: this.lang }, "address");
      if (this.gone || spot !== this.spot) return;
      swap(this.state);
      if (!a) { this.said = null; this.session.type("", false); this.speech.value = ""; swap(this.state, Empty({ title: "Nothing out here to go by", text: "Try a house nearer the town, or add a landmark first.", children: [h("button", { class: "btn quiet", onclick: () => drawer.set({ name: "places", with: { adding: true } }) }, "Add a landmark")] })); return; }
      this.said = a; this.speech.value = a.text; this.session.type(a.text, false);
      if (this.session.belief.get()?.tokens.length && this.session.now.text === a.text) this.draw(this.session.belief.get());
    } catch (e) { if (!(e instanceof Stale) && !this.gone) swap(this.state, Broken({ title: "Couldn’t name that door", text: e.message, retry: () => this.write() })); } finally { stop(); this.speech.el.classList.remove("waiting"); }
  }

  draw(b) {
    const { app, said } = this;
    this.speech.marks(b.tokens, b.phrases);
    if (!said || b.empty) { app.believe(b); this.tally.set(b, "None of them has a number on it."); swap(this.tabs); swap(this.tools_); return; }
    app.labels.flag(b.phrases.flatMap((p) => p.matches.filter((m) => m.w > 0.3).flatMap((m) => [m.l, m.m])).filter(Boolean));
    app.believe(b, { origin: [this.spot.x, this.spot.y] });
    this.tally.set(b, said.miss > 60 ? `Read back, it lands ${metres(said.miss)} off. This corner needs a landmark of its own.` : `Read back, it lands ${metres(said.miss)} from the door`);
    swap(this.tabs, this.langs.map((l) => h("button", { "aria-pressed": String(l === this.lang), lang: l === "rb" ? "bn-Latn" : l, onclick: () => { this.lang = l; this.write(); } }, NAMES[l])));
    swap(this.tools_, h("button", { class: "btn big", onclick: () => this.card() }, "Print a door card"), h("button", { class: "btn quiet", onclick: () => copy(said.text, app.shell) }, "Copy the words"), said.miss > 60 && h("button", { class: "link", onclick: () => drawer.set({ name: "places", with: { adding: true } }) }, "Add a landmark"));
  }

  async keep() {
    if (!this.said) { this.app.shell.toast("Click a house first"); return; }
    const c = makeCase(this.app, this.session, { status: "found", note: "Address for a door" });
    if (await this.app.cases.save(c)) this.app.shell.toast(`Kept as ${c.id}`, () => this.app.cases.remove(c.id));
  }

  point(i) {
    if (this.pointed === i) return;
    this.pointed = i; this.speech.light(i);
    const p = i == null ? null : this.session.belief.get()?.phrases[i];
    if (!p?.matches.length) { this.app.wash(null); return; }
    this.app.brain.ask("surface", { input: this.session.now, key: p.key }, "surface").then((f) => { if (this.pointed === i && !this.gone) this.app.wash(f); }).catch(() => {});
  }

  // A card to pin by the door, drawn at print size.
  card() {
    const W = 1748, H = 1240, c = h("canvas", { width: W, height: H }), g = c.getContext("2d"), { app } = this, text = this.said.text;
    g.fillStyle = "#f0b434"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#1f5b55"; g.fillRect(0, H - 210, W, 210);
    const face = "Anek, 'Anek Bengali', sans-serif";
    let size = 150, lines;
    const wrap = () => { g.font = `700 ${size}px ${face}`; lines = []; let l = ""; for (const w of text.split(" ")) { if (g.measureText(l + " " + w).width > W - 200 && l) { lines.push(l); l = w; } else l = l ? l + " " + w : w; } lines.push(l); };
    for (wrap(); lines.length * size * 1.08 > H - 480 && size > 50; ) { size -= 6; wrap(); }
    g.fillStyle = "#1d1a16"; g.textBaseline = "alphabetic";
    lines.forEach((l, i) => g.fillText(l, 100, 130 + size * 0.85 + i * size * 1.08));
    g.fillStyle = "#fffaf0"; g.font = `600 54px ${face}`; g.fillText(app.world.name, 100, H - 88);
    g.font = `500 44px ${face}`; g.textAlign = "right"; g.fillText(app.world.real ? coords(app, this.spot) : "Say this and someone will find you", W - 100, H - 88);
    c.toBlob((b) => { if (!b) { app.shell.toast("Couldn’t draw the card"); return; } save("door-card.png", b); app.shell.toast("Door card saved"); });
  }

  tick(dt) { this.tally.tick(dt); }
  leave() { this.gone = true; this.off.forEach((f) => f()); this.session.end(); this.app.wash(null); }
}
