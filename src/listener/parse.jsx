// Per-word labels -> clauses -> landmarks on this map.

import { parseDistance } from "./distance.jsx";
import { tokenize } from "./tokenize.jsx";
import { COMMON, NOUN } from "./words.jsx";

const argmax = (v) => { let b = 0; for (let i = 1; i < v.length; i++) if (v[i] > v[b]) b = i; return b; };
const MOVE = { DIR_N: [0, 1], DIR_S: [0, -1], DIR_E: [1, 0], DIR_W: [-1, 0] };

export function listen(net, text, block, names) {
  const tokens = tokenize(text);
  if (!tokens.length) return { tokens, clauses: [] };
  const read = net.read(tokens.map((t) => t.w));
  let clauseId = 0;
  tokens.forEach((t, i) => {
    const r = read[i];
    t.tag = t.punct ? "O" : net.tags[argmax(r.tag)];
    if (i && r.clause > 0.5) clauseId++;
    t.clause = clauseId;
  });

  const spans = [];
  const open = (type, i) => spans.push({ type, i, j: i, clause: tokens[i].clause });
  tokens.forEach((t, i) => {
    const last = spans[spans.length - 1], joins = last && last.j === i - 1;
    if (t.tag === "LM_B" || t.tag === "LM_I") {
      // Two nouns with nothing between them ("ghat tea stall") are one name.
      if (joins && last.type === "LM" && (t.tag === "LM_I" || !ARTICLE.test(t.w.toLowerCase()))) last.j = i; else open("LM", i);
    } else if (t.tag === "DIST_B" || t.tag === "DIST_I") {
      if (joins && last.type === "DIST" && t.tag === "DIST_I") last.j = i; else open("DIST", i);
    } else if (MOVE[t.tag]) {
      if (joins && last.type === t.tag) last.j = i; else open(t.tag, i);
    }
  });

  for (const s of spans) {
    s.words = tokens.slice(s.i, s.j + 1).map((t) => t.w);
    if (s.type === "LM") {
      const cat = new Float32Array(net.cats.length), rel = new Float32Array(net.rels.length);
      for (let k = s.i; k <= s.j; k++) {
        read[k].cat.forEach((v, c) => (cat[c] += v));
        read[k].rel.forEach((v, c) => (rel[c] += v));
      }
      cat[0] = 0; rel[0] = 0;
      s.cat = net.cats[argmax(cat)];
      s.rel = net.rels[argmax(rel)];
      s.sure = Math.max(...cat) / (s.j - s.i + 1);
    } else if (s.type === "DIST") s.say = parseDistance(s.words, block);
  }

  // A landmark the reader can't put a kind to is more likely an ordinary word. Let it go.
  for (const s of spans) if (s.type === "LM" && s.sure < 0.42 && !s.words.some((w) => names?.has(plain(w)))) { s.type = "unsure"; for (let k = s.i; k <= s.j; k++) tokens[k].tag = "O"; }

  const clauses = [];
  const marks = spans.filter((s) => s.type === "LM");
  for (let k = 0; k < marks.length; k++) {
    const s = marks[k];
    const c = { rel: s.rel, mentions: [s], say: null, from: s.i, to: s.j, id: s.clause };
    if (s.rel === "between" && marks[k + 1]?.rel === "between" && marks[k + 1].i - s.j < 8) {
      c.mentions.push(marks[k + 1]); c.to = marks[k + 1].j; k++;
    }
    clauses.push(c);
  }

  // A distance belongs to the landmark in its own clause; failing that, to the one just before it.
  const steps = spans.filter((s) => s.type !== "LM" && s.type !== "unsure");
  for (let k = 0; k < steps.length; k++) {
    const s = steps[k];
    if (s.type === "DIST") {
      const next = steps[k + 1], prev = steps[k - 1];
      if (next && MOVE[next.type] && next.i - s.j <= 3 && !next.say) { next.say = s.say; continue; }
      if (prev && MOVE[prev.type] && !prev.say && s.i - prev.j <= 2) { prev.say = s.say; continue; }
      if (!s.say) continue;
      const own = clauses.filter((c) => c.id === s.clause && !c.say && c.rel !== "between");
      const before = clauses.filter((c) => c.to < s.i);
      const owner = own.sort((a, b) => Math.min(Math.abs(a.from - s.j), Math.abs(s.i - a.to)) - Math.min(Math.abs(b.from - s.j), Math.abs(s.i - b.to)))[0]
        || (before.length && !before[before.length - 1].say ? before[before.length - 1] : null);
      if (owner) { owner.say = s.say; owner.from = Math.min(owner.from, s.i); owner.to = Math.max(owner.to, s.j); }
    }
  }
  for (const s of steps) {
    if (!MOVE[s.type]) continue;
    const m = s.say ? (s.say.bare && s.say.n < 12 ? s.say.n * (block || 92) : s.say.metres) : block || 92, [dx, dy] = MOVE[s.type];
    const before = clauses.filter((c) => c.to < s.i);
    const owner = [...before].reverse().find((c) => c.rel === "from") || before[before.length - 1] || clauses[0];
    if (!owner) continue;
    owner.move = [(owner.move?.[0] || 0) + dx * m, (owner.move?.[1] || 0) + dy * m];
    owner.to = Math.max(owner.to, s.j);
    if (owner.say && !s.say) { owner.move = [dx * owner.say.metres, dy * owner.say.metres]; owner.say = null; }
  }

  for (const c of clauses) {
    for (const t of tokens) if (t.clause === c.id && t.tag === "REL") { const k = tokens.indexOf(t); c.from = Math.min(c.from, k); c.to = Math.max(c.to, k); }
  }
  clauses.sort((a, b) => a.from - b.from);
  return { tokens, clauses };
}

// ---------------------------------------------------------------- which landmark is meant

const COUSINS = {
  teastall: ["shop", "restaurant"], shop: ["teastall", "bakery", "market"], bakery: ["shop"], restaurant: ["hotel", "teastall"], hotel: ["restaurant"],
  lake: ["river", "pond"], pond: ["lake"], river: ["canal", "lake"], canal: ["river"], park: ["field"], field: ["park"], station: ["railway"], railway: ["station"],
  mobiletower: ["watertower"], watertower: ["mobiletower"], church: ["temple"], temple: ["church"], crossing: ["road"], garage: ["petrol", "shop"], hospital: ["pharmacy"], statue: ["park"], barber: ["shop"], tubewell: ["pond"],
};

function dice(a, b) {
  if (a === b) return 1;
  if (a.length < 3 || b.length < 3) return 0;
  const set = new Map();
  for (let i = 0; i < a.length - 1; i++) { const g = a.slice(i, i + 2); set.set(g, (set.get(g) || 0) + 1); }
  let hit = 0;
  for (let i = 0; i < b.length - 1; i++) { const g = b.slice(i, i + 2), n = set.get(g) || 0; if (n) { hit++; set.set(g, n - 1); } }
  return (2 * hit) / (a.length + b.length - 2);
}

const plain = (w) => w.toLowerCase().replace(/'s$/, "");

const ARTICLE = /^(the|a|an|some|this|el|la|los|las|un|una|de|del|er|ta|ekta|একটা|একটি)$/;
const NOUN_WORDS = {};
const nounWords = (cat) => (NOUN_WORDS[cat] ||= (NOUN[cat] || []).flatMap((n) => n.toLowerCase().split(" ")).filter((w) => !ARTICLE.test(w)));

// Every proper name on this map. A name counts even if the network has never met the word.
export const namesOf = (landmarks) => new Set(landmarks.flatMap((L) => L.alias || []).filter((a) => a.length > 2 && !COMMON.has(a)));

export function candidates(mention, landmarks) {
  let pool = landmarks.filter((L) => L.cat === mention.cat), exact = true;
  // "The station mosque" is the mosque called Station, not the station: prefer whatever on this
  // map accounts for every word that was said.
  const content = mention.words.map(plain).filter((w) => !ARTICLE.test(w));
  const explains = (L) => content.filter((w) => [...(L.alias || []), ...nounWords(L.cat)].some((a) => dice(w, a) > 0.8)).length;
  if (content.length > 1 && !pool.some((L) => explains(L) === content.length)) {
    const full = landmarks.filter((L) => explains(L) === content.length);
    if (full.length) pool = full;
  }
  const own = mention.words.map(plain).filter((w) => w.length > 2 && !COMMON.has(w));
  if (own.length) {
    const named = landmarks.filter((L) => (L.alias || []).some((a) => !COMMON.has(a) && own.some((w) => dice(w, a) > 0.88)));
    if (named.length && !named.some((L) => L.cat === mention.cat)) pool = named;
  }
  if (!pool.length) {
    exact = false;
    pool = landmarks.filter((L) => (COUSINS[mention.cat] || []).includes(L.cat));
  }
  if (!pool.length) return { list: [], exact: false };
  const words = mention.words.map(plain);
  const scored = pool.map((L) => {
    let s = 0;
    for (const a of L.alias || []) for (const w of words) {
      const d = dice(w, a);
      if (d > 0.62) s = Math.max(s, d);
    }
    return { L, w: 1 + 40 * s ** 3 };
  });
  const sum = scored.reduce((a, b) => a + b.w, 0);
  const list = scored.map((c) => ({ L: c.L, w: c.w / sum })).sort((a, b) => b.w - a.w).slice(0, 8);
  const kept = list.reduce((a, b) => a + b.w, 0);
  return { list: list.map((c) => ({ ...c, w: c.w / kept })), exact };
}

export function ground(clauses, world) {
  const missing = [];
  const out = clauses.map((c) => {
    const found = c.mentions.map((m) => candidates(m, world.landmarks));
    found.forEach((f, i) => { if (!f.list.length) missing.push(c.mentions[i]); });
    let matches;
    if (c.rel === "between") {
      const a = found[0].list, b = found[1] ? found[1].list : found[0].list;
      matches = [];
      for (const p of a.slice(0, 4)) for (const q of b.slice(0, 4)) if (p.L !== q.L) matches.push({ L: p.L, other: q.L, w: p.w * q.w });
      const sum = matches.reduce((s, m) => s + m.w, 0) || 1;
      matches.forEach((m) => (m.w /= sum));
    } else matches = found[0].list;
    return { ...c, matches, exact: found.every((f) => f.exact) };
  });
  // "Where the old cinema was", with no route after it, is a place and not a starting point.
  const routed = out.some((c) => ["past", "before", "toofar", "turnL", "turnR", "across"].includes(c.rel));
  if (!routed) for (const c of out) if (c.rel === "from" && !c.say && !c.move) c.rel = "near";
  const from = out.filter((c) => c.rel === "from" && c.matches.length);
  const starts = from.length ? from[0].matches.map(({ L, w }) => ({ L, w })) : world.starts.map((s) => ({ L: world.landmarks.find((l) => l.id === s.id), w: s.w })).filter((s) => s.L);
  return { clauses: out, starts, missing };
}
