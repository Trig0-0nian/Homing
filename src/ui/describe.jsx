// Say where: type, speak or be told, and watch the flock make up its mind.
import { writeLink } from "../state/link.jsx";
import { C } from "../render/theme.jsx";
import { Session, blank } from "../state/session.jsx";
import { drawer, online } from "../state/ui.jsx";
import { canListen } from "../online/voice.jsx";
import { NOUN, noun } from "../listener/words.jsx";
import { OPENING, TRIES } from "./calls.jsx";
import { asked, askedById, makeCase, tell } from "./common.jsx";
import { h, swap } from "./h.jsx";
import { icon } from "./icons.jsx";
import { Narrowing } from "./narrowing.jsx";
import { copy } from "./shell.jsx";
import { Speech, typeOut } from "./speech.jsx";
import { Broken } from "./states.jsx";
import { Tally } from "./tally.jsx";
import { Tray } from "./tray.jsx";

let opened = false;

export class Describe {
  constructor(app, link) {
    this.app = app;
    this.session = new Session(app.brain, link.input);
    this.speech = new Speech({ label: "Describe where you are", placeholder: "Where are you? Say what’s around you.", onInput: (t) => { this.stopDemo(); this.session.type(t); }, onClause: (c) => this.point(c) });
    this.tally = new Tally(app, () => drawer.set({ name: "area" }));
    this.narrow = new Narrowing(app, this.session, (b) => this.tally.set(b));
    this.heard = h("ul", { class: "heard", "aria-label": "What it heard" }); this.tries = h("div", { class: "tries" }); this.row = h("div", { class: "tools" }); this.trouble = h("div", { hidden: true });
    this.tray = new Tray(app);
    app.panel.append(this.speech.el, this.row, this.trouble, this.tally.el, this.narrow.el, this.heard, this.tries);
    this.examples(); this.tools();
    this.speech.area.addEventListener("pointerdown", () => this.stopDemo(true));
    const s = this.session;
    this.off = [s.belief.watch((b) => b && this.draw(b)), s.detail.watch(() => this.more()), s.trouble.watch((t) => this.broke(t)), s.input.size.watch((n) => app.shell.steps(n)), s.input.watch((i) => { if (this.speech.value !== i.text && !this.halt) this.speech.value = i.text; this.ring(i); this.address(); })];
    this.ring(s.now);
    if (link.input) this.speech.value = link.input.text;
    if (link.say != null) this.play(link.say, history.state?.own ? 0 : 700, { answers: link.answers || [], at_once: history.state?.own });
    else { s.run(); if (!link.input && !opened && app.world.id === "kolmipur") this.play(OPENING, app.quiet ? 0 : 1500); }
    opened = true;
  }

  // ------------------------------------------------------------ the row under the sentence
  tools() {
    const { app } = this, on = online.get(), { line } = app.shell.desk, b = (ico, name, run, active, title) => h("button", { class: "chip-btn" + (active ? " on" : ""), onclick: run, title }, icon(ico, 17), h("span", null, name));
    swap(this.row,
      on && canListen() && b("mic", app.listening ? "Stop" : "Speak", () => (app.listening ? app.listening() : drawer.set({ name: "voice" })), !!app.listening),
      on && b("line", line ? "Line open" : "Open a line", () => drawer.set({ name: "line" }), !!line, "Let someone else describe, from their phone"),
      b("keep", "Keep", () => this.keep(), false, "Keep as a case (K)"));
  }
  examples() {
    swap(this.tries, h("span", null, "Try"), (TRIES[this.app.world.id] || TRIES.real).map(([name, text]) => h("button", { class: "link", onclick: () => this.play(text, 0) }, name)), h("button", { class: "link", onclick: () => this.wipe() }, "Clear"));
  }

  // ------------------------------------------------------------ typing itself out
  play(text, wait, { answers = [], at_once } = {}) {
    this.stopDemo(); this.app.touched = -1e9;
    const s = this.session;
    if (s.now.text || s.now.answers.length) s.step(blank()); else s.run();
    this.speech.value = "";
    this.starter = setTimeout(() => {
      this.halt = typeOut(this.speech, text, { quick: this.app.quiet || at_once, onStep: (t, pause) => { if (pause) s.type(t, false); this.app.sound.tick(); }, onDone: () => { this.halt = null; if (answers.length) s.input.amend({ ...s.now, text, answers }); } });
      if (this.app.quiet || at_once) this.halt = null;
    }, wait);
  }
  stopDemo(finish) { clearTimeout(this.starter); if (this.halt) { this.halt(); this.halt = null; if (finish) this.session.type(this.speech.value); } }
  wipe() { this.stopDemo(); this.session.step(blank()); this.speech.value = ""; this.speech.area.focus(); }
  undo() { this.stopDemo(); return this.session.undo(); }
  redo() { return this.session.redo(); }
  hear(t) { this.stopDemo(); this.speech.value = t; this.session.type(t); }
  addWords(L) { this.stopDemo(); const now = this.session.now.text.replace(/[\s.,।]+$/, ""), t = `${now}${now ? ", " : ""}near ${noun(L, "en")}`; this.session.step({ text: t }); this.speech.value = t; drawer.set(null); this.speech.area.focus(); }

  // ------------------------------------------------------------ drawing
  draw(b) {
    const { app } = this;
    this.speech.marks(b.tokens, b.phrases);
    this.tally.set(b);
    const live = b.phrases.filter((p) => !p.left && p.matches.length), spot = live.length && app.byId.get(live[live.length - 1].matches[0].l);
    app.labels.flag(live.flatMap((p) => p.matches.filter((m) => m.w > 0.3 && (!p.pinned || m.l === p.pinned)).flatMap((m) => [m.l, m.m])).filter(Boolean));
    app.believe(b, { origin: spot && [spot.x, spot.y] });
    this.rows(b);
    if (b.empty) this.tray.clear();
    this.examplesShown(b);
  }
  // The phone's guess on the ground: its spot, and a ring as wide as it admits to being off.
  ring({ spot }) {
    const { app } = this, key = JSON.stringify(spot || null);
    if (key === this.ringed) return;
    this.ringed = key;
    if (this.phone) { app.labels.unpin(this.phone); this.phone = null; }
    if (spot) this.phone = app.labels.pin(spot.x, spot.y, "Their phone", "phone");
    app.scene.setRoute(spot && spot.miss < 900 ? [{ pts: Array.from({ length: 65 }, (_, i) => [spot.x + Math.cos((i * Math.PI) / 32) * Math.max(8, spot.miss), spot.y + Math.sin((i * Math.PI) / 32) * Math.max(8, spot.miss)]), dash: true, k: C.ink, w: 3 }] : []);
  }
  examplesShown(b) { this.tries.classList.toggle("lead", b.empty); }

  more() { const b = this.session.belief.get(), d = this.session.detail.get(); if (!b) return; this.rows(b); if (d.is === "ready") this.narrow.set(d.data.steps); this.ask(); }
  redraw() { this.ask(); this.tools(); }

  rows(b) {
    const { app } = this, d = this.session.detail.get(), worth = d.is === "ready" ? d.data.worth : null, best = 7;
    const phrases = b.phrases.map((p, i) => {
      if (!p.matches.length) {
        const m = p.mentions[0], kind = (NOUN[m.cat] || ["place"])[0];
        return h("li", { class: "absent" }, h("span", null, `No ${kind} on this map`), h("button", { class: "link", onclick: () => this.placeIt(m) }, "Add it"));
      }
      const bits = worth?.[p.key];
      return h("li", { class: p.left ? "left" : "" }, h("button", { class: "heard-row", onpointerenter: () => this.point(i), onpointerleave: () => this.point(null), onclick: () => drawer.set({ name: "phrase", with: { key: p.key } }) },
        h("span", null, tell(app, p), p.pinned && h("small", null, " settled")), p.left ? h("em", null, "left out") : [h("i", { class: "bar-line", style: `--v:${bits == null ? 0 : Math.min(1, bits / best).toFixed(3)}` }), h("em", { class: "num" }, bits == null ? "" : `${bits.toFixed(1)} bits`)], icon("go", 14)));
    });
    const said = b.answers.map((a) => h("li", null, h("span", { class: "heard-row answer" }, h("span", null, `${askedById(app, a.id)} `, h("b", null, a.yes ? "Yes" : "No")), h("button", { class: "link", "aria-label": `Take back: ${askedById(app, a.id)}`, onclick: () => this.session.retract(a.id) }, "Take back"))));
    const { spot } = this.session.now, bits = worth?.["@spot"];
    const phone = spot && h("li", null, h("span", { class: "heard-row phone" }, h("span", null, "Their phone says here"), h("i", { class: "bar-line", style: `--v:${bits == null ? 0 : Math.min(1, bits / best).toFixed(3)}` }), h("em", { class: "num" }, bits == null ? "" : `${bits.toFixed(1)} bits`), h("button", { class: "ico", "aria-label": "Leave the phone’s location out", title: "Leave it out", onclick: () => this.session.locate(null) }, icon("close", 14))));
    swap(this.heard, phrases, said, phone);
  }

  ask() {
    const { app, session: s } = this, b = s.belief.get(), d = s.detail.get(), { line } = app.shell.desk;
    const on = b && !b.empty && (app.bare ? b.hectares >= 0.4 : b.houses > 3), talk = line?.live;
    this.tray.set(d, { on, title: talk ? "Ask them down the line" : "Ask next", lang: talk ? line.lang || "en" : "en", retry: () => s.again(), make: (q, i) => [
      talk ? h("button", { class: "btn", onclick: () => { s.asked.add(q.id); line.send({ type: "ask", id: q.id, text: asked(app, q, line.lang || "en"), lang: line.lang || "en" }); app.shell.toast("Sent down the line"); s.more(s.n, s.now); } }, "Ask")
        : [["Yes", true, "Y"], ["No", false, "N"]].map(([t, yes, k]) => h("button", { class: "btn quiet", onclick: () => this.answer(q.id, yes) }, t, i === 0 && h("kbd", null, k))),
      h("small", { class: "num", title: "How much the answer would tell you" }, `${q.bits.toFixed(2)} bits`)] });
  }

  answer(id, yes) { this.app.sound.tick(); this.session.answer(id, yes); }
  quick(yes) { const d = this.session.detail.get(); if (!this.app.strip.hidden && d.is === "ready" && d.data.questions[0] && !this.app.shell.desk.line?.live) this.answer(d.data.questions[0].id, yes); }

  broke(why) { this.trouble.hidden = !why; swap(this.trouble, why && Broken({ title: "Couldn’t read that", text: why, retry: () => this.session.again() })); }

  placeIt(m) {
    const name = m.words.filter((w) => !/^(the|a|an|el|la|un|una)$/i.test(w)).join(" ");
    this.app.aim(`Click the map where ${name || "it"} stands`, (x, y) => this.app.addLandmark({ cat: m.cat, x, y, name: name.slice(0, 40) }));
  }

  // Lay the phrase under the pointer on the ground.
  point(i) {
    if (i === this.pointed || drawer.get()?.name === "phrase") return;
    this.pointed = i;
    const s = this.session, p = i == null ? null : s.belief.get()?.phrases[i];
    this.speech.light(i);
    clearTimeout(this.lift);
    if (!p || p.left || !p.matches.length) { this.lift = setTimeout(() => this.app.wash(null), 60); return; }
    this.app.brain.ask("surface", { input: s.now, key: p.key }, "surface").then((f) => { if (this.pointed === i && !this.gone) this.app.wash(f); }).catch(() => {});
  }

  // ------------------------------------------------------------ keeping and sharing
  async keep() {
    const { app, session: s } = this, b = s.belief.get();
    if (!b || b.empty) { app.shell.toast("Say something first, then keep it"); return; }
    if (this.kept && app.cases.get().is === "ready" && app.cases.get().list.some((c) => c.id === this.kept)) {
      if (await app.cases.edit(this.kept, { input: s.now, result: { houses: b.houses, hectares: b.hectares, bits: b.bits, x: b.pin.x, y: b.pin.y } })) app.shell.toast(`${this.kept} updated`);
      return;
    }
    const c = makeCase(app, s);
    if (await app.cases.save(c)) { this.kept = c.id; app.shell.toast(`Kept as ${c.id}`, () => app.cases.remove(c.id)); }
  }
  share() { copy(location.href.split("#")[0] + this.hash(), this.app.shell, "Link copied. It types itself out when opened."); }
  hash() { const w = this.app.world; return writeLink({ town: { id: w.id, name: w.name, real: w.real, lat: w.lat, lon: w.lon }, mode: "say", say: this.session.now.text, answers: this.session.now.answers }); }
  address() { clearTimeout(this.urled); this.urled = setTimeout(() => { try { history.replaceState({ own: true }, "", this.session.now.text ? this.hash() : location.pathname + location.search); } catch { /* some previews forbid it */ } }, 500); }

  fromLine(m) { if (m.type === "text") this.hear(m.text); if (m.type === "reply") this.session.answer(m.id, m.yes); }

  tick(dt) { this.tally.tick(dt); }
  leave() { this.gone = true; this.stopDemo(); clearTimeout(this.urled); this.off.forEach((f) => f()); this.session.end(); this.tray.clear(); this.app.wash(null); this.app.listening?.(); }
}
