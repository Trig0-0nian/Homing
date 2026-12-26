// The engine behind one plain interface. Every number comes from src/engine and src/listener,
// called the way they were always called. The one thing added here is a phone's own location,
// which joins in as one more likelihood and changes nothing when nobody shares it.

import { Finder } from "../engine/finder.jsx";
import { clauseSurface, entropy, posterior } from "../engine/posterior.jsx";
import { SECONDS_PER_QUESTION, answer as bayes, rank, secondsLost, worthAsking } from "../engine/questions.jsx";
import { rng } from "../engine/rng.jsx";
import { factsAt, sentenceFor, spokenAddress } from "../engine/speak.jsx";
import { CELL, descend, march } from "../engine/terrain.jsx";
import { Net } from "../listener/net.jsx";
import { finishWorld, joinWorld, makeLandmark } from "../world/landmarks.jsx";
import { NothingThere, convertText } from "../online/places.jsx";
import { town as builtTown } from "../world/index.jsx";
import { buildGround, buildSolids } from "../render/mesh.jsx";

const groundOf = (t) => ({ kind: t.kind.slice(), tall: t.tall.slice(), cost: t.cost.slice(), prior: t.prior.slice() });
const TRUST = 0.94; // the engine's figure for any one thing said
const NOTHING = { text: "", answers: [], overrides: { pinned: {}, left: [] } };

export class Brain {
  constructor(weights) { this.net = new Net(weights); this.memo = new Map(); this.jobs = []; }

  // Builds or adopts a town, adds the person's own landmarks, and hands back everything the
  // page needs to draw it, so the page never does this work itself.
  load({ town, world, own = [], personal, solid = true }) {
    const base = world || structuredClone(builtTown(town));
    for (const d of own) { const L = makeLandmark(base, d); if (base.landmarks.some((x) => x.id === L.id)) continue; if (world) base.landmarks.push(L); else joinWorld(base, L); }
    if (world) finishWorld(base);
    this.finder = new Finder(base, this.net, personal);
    this.byId = new Map(base.landmarks.map((L) => [L.id, L]));
    this.memo.clear();
    const f = this.finder;
    this.jobs = [...f.questions.map((q) => () => q.yes), ...base.landmarks.map((L) => () => f.senses.walk(L))];
    return { world: base, ground: groundOf(f.terrain), meshes: solid ? { flat: buildGround(base), solid: buildSolids(base) } : null, full: f.full };
  }

  convert({ text, place }) { try { return { world: convertText(text, place) }; } catch (e) { if (e instanceof NothingThere) return { world: null }; throw e; } }

  // The town plan in the notes: distances from a few landmarks, whatever town is open.
  plan({ ids }) {
    const world = builtTown("kolmipur"), f = (this.planner ||= new Finder(world, this.net)), walks = {}, doors = {};
    for (const id of ids) { const L = world.landmarks.find((x) => x.id === id); walks[id] = f.senses.walk(L).T.slice(); doors[id] = f.senses.at(L); }
    return { world, ground: groundOf(f.terrain), walks, doors };
  }

  // The person's own "near" has moved.
  tune({ personal }) { this.finder.vocab.personal = personal; this.memo.clear(); return true; }

  // One slice of getting ready. The worker runs these between messages.
  warm() { const job = this.jobs.pop(); job?.(); return this.jobs.length > 0; }

  // ------------------------------------------------------------ reading a case
  think(input = NOTHING) {
    const key = JSON.stringify(input), had = this.memo.get(key);
    if (had) return had;
    const f = this.finder, { pinned, left } = input.overrides;
    const answers = input.answers.map((a) => ({ a, q: f.questions.find((q) => q.id === a.id) })).filter((x) => x.q).map(({ a, q }) => ({ q, yes: a.yes, a }));
    const found = f.find(input.text, answers);
    const seen = {};
    const phrases = found.clauses.map((c) => {
      const base = c.rel + ":" + c.mentions.map((m) => m.words.join(" ").toLowerCase()).join("+");
      seen[base] = (seen[base] || 0) + 1;
      const k = base + (seen[base] > 1 ? "#" + seen[base] : "");
      const pin = pinned[k] && c.matches.some((m) => m.L.id === pinned[k]) ? pinned[k] : null;
      return { c, key: k, pinned: pin, left: left.includes(k) };
    });
    let out = { ...found, phrases, answers };
    if (phrases.some((p) => p.pinned || p.left)) {
      // The person has settled something the words left open. Same posterior, fewer unknowns.
      const kept = phrases.filter((p) => !p.left).map((p) => {
        if (!p.pinned) return p.c;
        const m = p.c.matches.filter((x) => x.L.id === p.pinned), sum = m.reduce((s, x) => s + x.w, 0);
        return { ...p.c, matches: m.map((x) => ({ ...x, w: x.w / sum })) };
      });
      const from = kept.find((c) => c.rel === "from" && c.matches.length);
      const starts = from ? from.matches.map(({ L, w }) => ({ L, w })) : f.homeStarts;
      const usable = kept.filter((c) => c.matches.length);
      out = { ...out, ...f.measure(f.apply(posterior(f.vocab, usable, starts), answers)), usable, starts, empty: !usable.length && !answers.length };
    }
    if (input.spot) {
      // A phone's own guess is one more thing said: a bell around the spot, as wide as the phone
      // admits to, with the same small doubt every phrase gets.
      const { terrain: t } = f, { x, y, miss } = input.spot, s = Math.max(CELL, miss / 1.5), g = new Float32Array(t.n);
      let mean = 0;
      for (let i = 0; i < t.n; i++) { g[i] = Math.exp(-((t.x(i) - x) ** 2 + (t.y(i) - y) ** 2) / (2 * s * s)); mean += t.prior[i] * g[i]; }
      for (let i = 0; i < t.n; i++) g[i] = TRUST * g[i] + (1 - TRUST) * mean;
      const said = out.p, near = [{ q: { yes: g }, yes: true }];
      out = { ...out, ...f.measure(f.apply(said, near)), said, near, empty: false };
    }
    if (this.memo.size > 24) this.memo.delete(this.memo.keys().next().value);
    this.memo.set(key, out);
    return out;
  }

  read(input) {
    const b = this.think(input), f = this.finder;
    return {
      p: b.p.slice(), rim: b.empty ? null : f.rim(b.p), inside: b.region.inside.slice(), hectares: b.region.hectares, houses: b.houses, bits: b.bits, full: f.full,
      pin: { x: b.pin.x, y: b.pin.y, miss: b.pin.miss }, empty: b.empty,
      tokens: b.tokens.map((t) => ({ w: t.w, from: t.from, to: t.to, tag: t.tag, punct: !!t.punct })),
      phrases: b.phrases.map(({ c, key, pinned, left }) => ({
        key, pinned, left, rel: c.rel, from: c.from, to: c.to, say: c.say ? { metres: c.say.metres, n: c.say.n, unit: c.say.unit } : null, move: c.move || null,
        mentions: c.mentions.map((m) => ({ words: m.words, cat: m.cat })), matches: c.matches.map((m) => ({ l: m.L.id, m: m.other?.id || null, w: m.w })),
      })),
      answers: b.answers.map((x) => x.a),
    };
  }

  // The slower half: what each phrase was worth, how the area shrank, where to look, what to ask.
  detail({ input, asked }) {
    const b = this.think(input), f = this.finder, worth = {};
    for (const { c, key, left } of b.phrases) worth[key] = left ? 0 : f.worth(c, b.starts);
    if (b.near) worth["@spot"] = Math.max(0, f.full - entropy(f.apply(f.terrain.prior, b.near)));
    return { worth, steps: this.steps(b), patches: b.empty ? [] : this.patches(b), questions: b.empty ? [] : this.ask(b.p, new Set([...asked, ...input.answers.map((a) => a.id)])) };
  }

  ask(p, asked) {
    return this.finder.next(p, asked).map((s) => ({ id: s.q.id, kind: s.q.kind, l: s.q.L.id, m: s.q.M?.id || null, bits: s.bits, now: s.now, later: s.later, gain: s.gain }));
  }

  steps(b) {
    const f = this.finder, mark = (label, p) => { const m = f.measure(p); return { label, houses: m.houses, hectares: m.region.hectares, bits: m.bits }; };
    const out = [{ ...mark("start", f.terrain.prior), houses: f.world.houses }];
    const live = b.usable;
    live.forEach((c, i) => out.push(mark("phrase:" + i, i === live.length - 1 && !b.answers.length && !b.near ? b.p : posterior(f.vocab, live.slice(0, i + 1), b.starts))));
    let p = live.length ? posterior(f.vocab, live, b.starts) : f.terrain.prior;
    b.answers.forEach((a, i) => { p = f.apply(p, [a]); out.push(mark("answer:" + i, p)); });
    if (b.near) out.push(mark("spot:0", b.p));
    return out;
  }

  // The 90% area, split into the separate patches of ground it is made of.
  patches(b) {
    const { terrain: t, houseCells, world, senses } = this.finder, { inside } = b.region, label = new Int32Array(t.n), out = [];
    for (let s = 0; s < t.n; s++) {
      if (!inside[s] || label[s]) continue;
      const id = out.length + 1, stack = [s];
      let share = 0, cells = 0, top = s;
      label[s] = id;
      while (stack.length) {
        const i = stack.pop(), x = i % t.nx, y = (i / t.nx) | 0;
        share += b.p[i]; cells++;
        if (b.p[i] > b.p[top]) top = i;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const u = x + dx, v = y + dy;
          if (u < 0 || v < 0 || u >= t.nx || v >= t.ny) continue;
          const j = v * t.nx + u;
          if (inside[j] && !label[j]) { label[j] = id; stack.push(j); }
        }
      }
      out.push({ share, hectares: (cells * CELL * CELL) / 10000, houses: 0, x: t.x(top), y: t.y(top), near: "", top });
    }
    for (const c of houseCells) if (label[c]) out[label[c] - 1].houses++;
    const named = world.landmarks.filter((L) => !L.line && !L.gone);
    return out.sort((a, c) => c.share - a.share).slice(0, 6).filter((p) => p.share > 0.01).map(({ top, ...p }) => {
      let best = null, bd = Infinity;
      for (const L of named) { const d = senses.gap(L)[top]; if (d < bd) { bd = d; best = L; } }
      return { ...p, near: best ? best.name.split(",")[0] : "" };
    });
  }

  surface({ input, key }) {
    const b = this.think(input), hit = b.phrases.find((p) => p.key === key);
    if (!hit || !hit.c.matches.length) return null;
    const c = hit.pinned ? { ...hit.c, matches: hit.c.matches.filter((m) => m.L.id === hit.pinned) } : hit.c;
    return this.finder.surface(c, b.starts);
  }

  // When a phrase fits several landmarks: which one, given everything else that was said.
  which({ input, key }) {
    const f = this.finder, b = this.think({ ...input, overrides: { ...input.overrides, pinned: Object.fromEntries(Object.entries(input.overrides.pinned).filter(([k]) => k !== key)) } });
    const hit = b.phrases.find((p) => p.key === key), S = b.starts[0]?.L || null;
    if (!hit || !hit.c.matches.length) return [];
    const parts = hit.c.matches.map((m) => clauseSurface(f.vocab, { ...hit.c, matches: [m] }, S)), share = parts.map(() => 0);
    for (let i = 0; i < b.p.length; i++) {
      let sum = 0;
      for (const q of parts) if (q) sum += q[i];
      if (sum > 0) parts.forEach((q, k) => { if (q) share[k] += (b.p[i] * q[i]) / sum; });
    }
    const total = share.reduce((a, v) => a + v, 0) || 1, count = {};
    for (const L of f.world.landmarks) count[L.name] = (count[L.name] || 0) + 1;
    return hit.c.matches.map((m, k) => {
      let near = "", bd = Infinity;
      if (count[m.L.name] > 1) for (const L of f.world.landmarks) if (count[L.name] === 1 && !L.line && !L.gone) { const d = Math.hypot(L.x - m.L.x, L.y - m.L.y); if (d < bd) { bd = d; near = L.name.split(",")[0]; } }
      return { l: m.L.id, m: m.other?.id || null, share: share[k] / total, near };
    }).sort((a, c) => c.share - a.share);
  }

  // ------------------------------------------------------------ the games
  truth({ id, x, y }) { const q = this.finder.questions.find((x) => x.id === id); return q ? this.finder.truth(q, x, y) : false; }

  address({ x, y, lang }) { const a = spokenAddress(this.finder, x, y, lang); return a && { text: a.text, miss: a.miss }; }

  route({ base, x, y, person }) {
    const { terrain: t, senses } = this.finder, to = t.standable(x, y), { T } = senses.walk(this.byId.get(base));
    const back = march(t, [t.standable(person.x, person.y)]);
    return { way: [...descend(t, T, to)].reverse(), walk: [...descend(t, back.T, to), [person.x, person.y]], x: t.x(to), y: t.y(to), miss: Math.hypot(t.x(to) - person.x, t.y(to) - person.y) };
  }

  // Seconds lost if the machine takes the call by itself, asking only while it pays.
  alone({ text, x, y }) {
    const f = this.finder, asked = new Set();
    let p = f.find(text).p, spent = 0;
    for (let k = 0; k < 6; k++) {
      const best = rank(p, f.questions, asked, 3).map((s) => ({ ...s, ...worthAsking(f.terrain, p, s.q.yes) })).sort((a, b) => b.gain - a.gain)[0];
      if (!best || best.gain <= 0) break;
      asked.add(best.q.id); spent += SECONDS_PER_QUESTION;
      p = bayes(p, best.q.yes, f.truth(best.q, x, y));
    }
    const { pin } = f.measure(p);
    return Math.round(spent + secondsLost(Math.hypot(pin.x - x, pin.y - y)));
  }

  caller({ n }) {
    const f = this.finder, r = rng(9000 + n * 7), t = f.terrain;
    for (let tries = 0; ; tries++) {
      let u = r(), c = 0;
      while (c < t.n - 1 && (u -= t.prior[c]) > 0) c++;
      const lang = r.pick(f.world.langs), pool = factsAt(f, t.x(c), t.y(c)), facts = [];
      while (facts.length < 2 && pool.length) { const x = pool.splice(Math.floor(r() * pool.length), 1)[0]; if (!facts.some((o) => o.L === x.L)) facts.push(x); }
      if (facts.length === 2 || tries > 40) return { who: "Caller " + (n + 1), lang, x: t.x(c), y: t.y(c), text: facts.length ? sentenceFor(facts, lang) : "I don't know where I am." };
    }
  }

  // How this person used "near" and "minutes", now that the true spot is known.
  readings({ input, x, y }) {
    const b = this.think(input), { senses: s, terrain: t } = this.finder, c = t.standable(x, y), out = { near: [], walk: [] };
    for (const cl of b.usable) {
      const m = cl.matches[0];
      if (!m || m.w < 0.4) continue;
      if (cl.rel === "near" && !cl.say) out.near.push(Math.max(8, s.gap(m.L)[c]) / 48);
      if (cl.say?.time && ["near", "past", "from"].includes(cl.rel)) out.walk.push(s.walk(m.L).T[c] / cl.say.metres);
    }
    return out;
  }

  facts({ id, x, y, input }) {
    const L = this.byId.get(id), { senses: s, terrain: t } = this.finder, b = this.think(input), c = t.standable(x, y);
    if (!L) return { walk: 0, sight: 0, sound: 0, gap: 0 };
    const sight = s.sight(L), sound = s.sound(L);
    let a = 0, h = 0, sum = 0;
    for (let i = 0; i < t.n; i++) if (b.region.inside[i]) { a += b.p[i] * sight[i]; h += b.p[i] * sound[i]; sum += b.p[i]; }
    return { walk: s.walk(L).T[c], gap: s.gap(L)[c], sight: a / (sum || 1), sound: h / (sum || 1) };
  }
}
