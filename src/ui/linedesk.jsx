// The desk end of an open line. One line at a time; it outlives the drawer that opened it.
import { Line, newKey } from "../online/line.jsx";

export class LineDesk {
  constructor(app, shell) { this.app = app; this.shell = shell; this.line = null; this.watch = new Set(); }

  open() {
    if (this.line) return this.line;
    const line = (this.line = new Line(newKey(), "desk", {
      relays: window.HOMING_RELAYS,
      onMessage: (m) => {
        const first = !line.live;
        line.live = true;
        if (m.lang) line.lang = m.lang;
        if (m.type === "text" || m.type === "reply") this.app.mode?.fromLine?.(m);
        if (m.type === "spot") this.app.spotted(m);
        if (first) { this.changed(); this.app.mode?.redraw?.(); }
      },
      onState: (s) => { if (s !== "talking" && line.live) { line.live = false; this.app.mode?.redraw?.(); } this.changed(); },
    }));
    line.open(); this.changed();
    return line;
  }
  hang() { this.line?.close(); this.line = null; this.changed(); this.app.mode?.redraw?.(); }
  changed() { this.shell.signalled(); for (const f of this.watch) f(this.line); }
  get url() { return `${location.href.split("#")[0]}#line=${this.line?.key || ""}`; }
}
