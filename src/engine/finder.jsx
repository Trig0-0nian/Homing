// Everything between a sentence and a shape on the ground.

import { ground, listen, namesOf } from "../listener/parse.jsx";
import { Terrain } from "./terrain.jsx";
import { Senses } from "./sense.jsx";
import { Vocabulary } from "./vocabulary.jsx";
import { bestPin, clauseSurface, entropy, normalise, posterior, region } from "./posterior.jsx";
import { buildQuestions, rank, worthAsking } from "./questions.jsx";

export class Finder {
  constructor(world, net, personal) {
    this.world = world; this.net = net;
    this.terrain = new Terrain(world);
    this.senses = new Senses(this.terrain, world.wind);
    this.vocab = new Vocabulary(this.senses, personal);
    this.homeStarts = world.starts.map((s) => ({ L: world.landmarks.find((l) => l.id === s.id), w: s.w })).filter((s) => s.L);
    this.questions = buildQuestions(this.senses, world.landmarks, this.homeStarts);
    this.full = entropy(this.terrain.prior);
    this.names = namesOf(world.landmarks);
    this.houseCells = world.buildings.filter((b) => !b.lm).map((b) => this.terrain.nearestCell(b.poly.reduce((s, p) => s + p[0], 0) / b.poly.length, b.poly.reduce((s, p) => s + p[1], 0) / b.poly.length));
  }

  refresh() { this.questions = buildQuestions(this.senses, this.world.landmarks, this.homeStarts); }

  // text plus any yes/no answers -> beliefs
  find(text, answers = []) {
    const heard = listen(this.net, text, this.world.block, this.names);
    const g = ground(heard.clauses, this.world);
    const usable = g.clauses.filter((c) => c.matches.length);
    let p = posterior(this.vocab, usable, g.starts);
    p = this.apply(p, answers);
    return { ...this.measure(p), tokens: heard.tokens, clauses: g.clauses, usable, starts: g.starts, missing: g.missing, empty: !usable.length && !answers.length };
  }

  apply(p, answers) {
    if (!answers.length) return p;
    const out = Float32Array.from(p);
    for (const { q, yes } of answers) { const y = q.yes; for (let i = 0; i < out.length; i++) out[i] *= yes ? y[i] : 1 - y[i]; }
    return normalise(out, p);
  }

  measure(p) {
    const r = region(p);
    let houses = 0;
    for (const c of this.houseCells) houses += r.inside[c];
    return { p, region: r, houses, bits: entropy(p), pin: bestPin(this.terrain, p) };
  }

  // Bits this clause would take off on its own.
  worth(clause, starts) {
    if (!clause.matches.length) return 0;
    return Math.max(0, this.full - entropy(posterior(this.vocab, [clause], starts)));
  }

  surface(clause, starts) {
    const S = starts[0]?.L || null;
    const f = clauseSurface(this.vocab, clause, S);
    if (!f) return null;
    let top = 0;
    for (const v of f) top = Math.max(top, v);
    return f.map((v) => v / (top || 1));
  }

  // 0.5 exactly on the edge of the smallest patch holding 90%.
  rim(p) {
    const order = [];
    for (let i = 0; i < p.length; i++) if (p[i] > 1e-7) order.push(i);
    order.sort((a, b) => p[b] - p[a]);
    const out = new Float32Array(p.length);
    let sum = 0;
    for (const i of order) { sum += p[i]; out[i] = sum < 0.9 ? 1 - (0.5 * sum) / 0.9 : 0.5 * (1 - (sum - 0.9) / 0.1); }
    return out;
  }

  next(p, asked) { return rank(p, this.questions, asked).map((s) => ({ ...s, ...worthAsking(this.terrain, p, s.q.yes) })); }

  truth(q, x, y) { return q.yes[this.terrain.nearestCell(x, y)] > 0.5; }

  distance(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
}
