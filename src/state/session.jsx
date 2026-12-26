// @ts-check
// One description being worked on: the words, the answers so far, and what the worker makes of
// them. The words go to the worker at once; the slower detail follows when typing pauses.
import { accept, CaseInput } from "../schema/index.jsx";
import { Stale } from "../brain/client.jsx";
import { history } from "./history.jsx";
import { store } from "./store.jsx";

/** @typedef {import("../schema/index.jsx").CaseInputT} CaseInputT */
/** @typedef {import("../brain/protocol.jsx").Belief} Belief */
/** @typedef {import("../brain/protocol.jsx").Detail} Detail */
/** @typedef {{ is: "loading" } | { is: "ready", data: Detail } | { is: "failed", why: string }} DetailState */

/** @returns {CaseInputT} */
export const blank = () => ({ text: "", answers: [], overrides: { pinned: {}, left: [] } });

export class Session {
  /** @param {import("../brain/client.jsx").BrainClient} brain @param {CaseInputT} [first] */
  constructor(brain, first = blank()) {
    this.brain = brain;
    this.input = history(accept(CaseInput, first, blank()));
    this.belief = store(/** @type {Belief | null} */ (null));
    this.detail = store(/** @type {DetailState} */ ({ is: "loading" }));
    this.trouble = store(/** @type {string | null} */ (null));
    this.asked = new Set(); // questions sent down a line and still waiting for a reply
    this.n = 0; this.dead = false; this.typed = 0;
    this.stop = this.input.watch(() => this.run());
  }

  get now() { return this.input.get(); }

  /** A burst of typing is one step to undo, however many letters it had. @param {string} text @param {boolean} [byHand] */
  type(text, byHand = true) {
    if (text === this.now.text) return;
    const t = Date.now(), going = t - this.typed < 1400;
    this.typed = byHand ? t : 0;
    if (byHand && !going) this.input.push({ ...this.now, text }); else this.input.amend({ ...this.now, text });
  }
  /** @param {Partial<CaseInputT>} change */
  step(change) { this.typed = 0; this.input.push({ ...this.now, ...change }); }
  /** @param {string} id @param {boolean} yes */
  answer(id, yes) { this.asked.delete(id); this.step({ answers: [...this.now.answers.filter((a) => a.id !== id), { id, yes }] }); }
  /** @param {string} id */
  retract(id) { this.step({ answers: this.now.answers.filter((a) => a.id !== id) }); }
  /** What a phone says about itself. Null takes it away. @param {{ x: number, y: number, miss: number } | null} spot */
  locate(spot) { const { spot: was, ...rest } = this.now; if (JSON.stringify(was) === JSON.stringify(spot || undefined)) return; this.typed = 0; this.input.push(spot ? { ...rest, spot } : rest); }
  /** @param {string} key @param {string | null} landmark */
  pin(key, landmark) { const pinned = { ...this.now.overrides.pinned }; if (landmark) pinned[key] = landmark; else delete pinned[key]; this.step({ overrides: { ...this.now.overrides, pinned } }); }
  /** @param {string} key @param {boolean} out */
  leave(key, out) { const left = this.now.overrides.left.filter((k) => k !== key); this.step({ overrides: { ...this.now.overrides, left: out ? [...left, key] : left } }); }

  async run() {
    const n = ++this.n, input = this.now;
    clearTimeout(this.wait);
    try {
      const b = await this.brain.ask("read", input, "read");
      if (this.dead || n !== this.n) return;
      this.trouble.set(null);
      this.belief.set(b);
      this.wait = setTimeout(() => this.more(n, input), 110);
    } catch (e) { if (!(e instanceof Stale) && !this.dead) this.trouble.set(String(/** @type {any} */ (e)?.message || e)); }
  }

  /** @param {number} n @param {CaseInputT} input */
  async more(n, input) {
    this.detail.set({ is: "loading" });
    try {
      const data = await this.brain.ask("detail", { input, asked: [...this.asked] }, "detail");
      if (!this.dead && n === this.n) this.detail.set({ is: "ready", data });
    } catch (e) { if (!(e instanceof Stale) && !this.dead && n === this.n) this.detail.set({ is: "failed", why: String(/** @type {any} */ (e)?.message || e) }); }
  }

  undo() { this.typed = 0; return this.input.undo(); }
  redo() { this.typed = 0; return this.input.redo(); }
  again() { return this.run(); }
  end() { this.dead = true; clearTimeout(this.wait); this.stop(); }
}
