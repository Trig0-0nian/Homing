// Get found: you know where you are, the flock doesn't. Fewest words wins.
// Each round also teaches it what you, in particular, mean by "near".
import { learn, metresFor } from "../engine/personal.jsx";
import { rng } from "../engine/rng.jsx";
import { Session } from "../state/session.jsx";
import { personal, tally as saved } from "../state/settings.jsx";
import { writeKey } from "../state/store.jsx";
import { noun } from "../listener/words.jsx";
import { drawer } from "../state/ui.jsx";
import { metres } from "./app.jsx";
import { h, swap } from "./h.jsx";
import { Speech } from "./speech.jsx";

const CLOSE = 25;

export class Lost {
  constructor(app) { this.app = app; this.n = saved("lost", 0); this.off = []; this.drop(); }

  drop() {
    const { app } = this, t = app.terrain, r = rng(400 + this.n * 13);
    let c = 0;
    for (let k = 0; k < 60; k++) {
      let u = r(); c = 0;
      while (c < t.n - 1 && (u -= t.prior[c]) > 0) c++;
      if (Math.abs(t.x(c)) < app.world.w * 0.42 && Math.abs(t.y(c)) < app.world.h * 0.4 && t.kind[c] !== 3) break;
    }
    this.off.forEach((f) => f()); this.session?.end();
    this.x = t.x(c); this.y = t.y(c); this.found = false;
    app.labels.clear(); app.labels.pin(this.x, this.y, "You", "you");
    const s = (this.session = new Session(app.brain));
    this.speech = new Speech({ label: "Describe where you are", placeholder: "You’re at the red pin. Talk the flock down to it.", onInput: (v) => s.type(v), onClause: () => {} });
    this.gap = h("b", null, "–"); this.unit = h("span", { class: "unit" }, "off"); this.note = h("span", { class: "note" }); this.mine = h("p", { class: "fine num" }); this.end = h("div");
    swap(app.panel, h("p", { class: "caller" }, "You’re lost", h("span", { class: "num" }, `Round ${this.n + 1}`)), this.speech.el, h("div", { class: "tally" }, (this.line = h("span", { class: "figure" }, this.gap, " ", this.unit)), this.note), this.end);
    this.finish();
    this.off = [s.belief.watch((b) => b && this.draw(b)), s.input.size.watch((n) => app.shell.steps(n)), s.input.watch((i) => { if (this.speech.value !== i.text) this.speech.value = i.text; })];
    app.touched = -1e9; app.look(this.x, this.y, 170);
    s.run();
    if (innerWidth > 900) this.speech.area.focus({ preventScroll: true });
  }

  finish(words) {
    const p = personal.get(), n = p.seen.near.length + p.seen.walk.length;
    this.mine.textContent = n ? `Your “near” is ${metres(metresFor(p, "near"))}. Your minute on foot is ${metres(metresFor(p, "walk"))}.` : "Use “near” or “five minutes” in a round you win, and it learns what you mean by them.";
    swap(this.end, words != null ? h("div", { class: "result" }, h("h2", null, `Found, in ${words} word${words === 1 ? "" : "s"}.`), h("div", { class: "act" }, h("button", { class: "btn big", onclick: () => this.skip() }, "Get lost again"), h("span", { class: "fine num" }, `Your fewest: ${saved("fewest", words)}`)), this.mine) : h("div", { class: "act" }, h("button", { class: "link", onclick: () => this.skip() }, "Drop me somewhere else"), this.mine));
  }

  draw(b) {
    const { app } = this;
    this.speech.marks(b.tokens, b.phrases);
    app.labels.flag(b.phrases.flatMap((p) => p.matches.filter((m) => m.w > 0.3).map((m) => m.l)));
    app.believe(b, { look: false });
    this.line.hidden = b.empty;
    if (b.empty) { this.note.textContent = `Get it within ${metres(CLOSE)}, in as few words as you can.`; return; }
    const d = Math.round(Math.hypot(b.pin.x - this.x, b.pin.y - this.y)), words = b.tokens.filter((t) => !t.punct).length;
    const [n, ...u] = metres(d).split(" ");
    this.gap.textContent = n; this.unit.textContent = `${u.join(" ")} off`;
    this.note.textContent = `${words} word${words === 1 ? "" : "s"}. ${app.bare ? "" : `It thinks you’re in one of ${b.houses} houses.`}`;
    if (performance.now() - app.touched > 5000) app.look((b.pin.x + this.x) / 2, (b.pin.y + this.y) / 2, Math.max(130, d * 0.75 + 70));
    if (d <= CLOSE && b.hectares < 9 && !this.found) this.win(words);
  }

  async win(words) {
    this.found = true;
    const { app } = this, best = Math.min(saved("fewest", 99), words);
    writeKey("fewest", best);
    app.sound.land(); navigator.vibrate?.([12, 40, 12]);
    app.say(`Found in ${words} words.`);
    this.finish(words);
    try {
      const r = await app.brain.ask("readings", { input: this.session.now, x: this.x, y: this.y });
      let p = personal.get();
      for (const word of ["near", "walk"]) for (const v of r[word]) p = learn(p, word, v);
      if (p !== personal.get()) { personal.set(p); this.finish(words); await app.brain.ask("tune", { personal: p }); }
    } catch (e) { console.warn(e); }
  }

  skip() { this.n++; writeKey("lost", this.n); this.drop(); }
  addWords(L) { const now = this.session.now.text.replace(/[\s.,।]+$/, ""), t = `${now}${now ? ", " : ""}near ${noun(L, "en")}`; this.session.step({ text: t }); this.speech.value = t; drawer.set(null); this.speech.area.focus(); }
  undo() { return this.session.undo(); }
  redo() { return this.session.redo(); }
  leave() { this.off.forEach((f) => f()); this.session?.end(); this.app.wash(null); }
}
