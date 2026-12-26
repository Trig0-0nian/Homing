// What to ask next. Each question is a surface q(x) = chance of a yes at x.
// Its worth is the mutual information between the answer and the place:
//     I = H(sum p q) - sum p H(q)
// and it is only worth asking while it saves more searching than the asking costs.

import { bestPin, normalise } from "./posterior.jsx";

const h2 = (q) => (q <= 0 || q >= 1 ? 0 : -(q * Math.log2(q) + (1 - q) * Math.log2(1 - q)));

export const SECONDS_PER_QUESTION = 15;
export const secondsLost = (metres) => (metres * 1.35) / 1.25; // a detour factor, then walking pace

export function buildQuestions(senses, landmarks, starts) {
  const { t } = senses, list = [];
  const add = (id, kind, L, make, M) => list.push({ id, kind, L, M, make });
  const here = landmarks.filter((L) => !L.gone);
  for (const L of here) {
    if (L.h >= 11 && (L.unique || L.say)) add("see:" + L.id, "see", L, () => senses.sight(L));
    if (["railway", "station", "market"].includes(L.cat)) add("hear:" + L.id, "hear", L, () => senses.sound(L));
    if (L.cat === "chimney" || L.cat === "bakery") add("smell:" + L.id, "smell", L, () => senses.smell(L));
    if (L.unique) add("near:" + L.id, "near", L, () => soft(senses.gap(L), 75, 14));
  }
  for (const cat of ["pond", "mosque", "teastall", "school", "tree", "tubewell", "shop", "church", "field", "park"]) {
    const group = here.filter((L) => L.cat === cat);
    if (group.length < 2) continue;
    add("any:" + cat, "any", group[0], () => {
      const out = new Float32Array(t.n);
      for (const L of group) { const g = soft(senses.gap(L), 38, 9); for (let i = 0; i < t.n; i++) out[i] = Math.max(out[i], g[i]); }
      return out;
    });
  }
  // "Can you see a mobile tower?" means any of them.
  for (const cat of new Set(here.filter((L) => L.h >= 11 && !L.unique && !L.say).map((L) => L.cat))) {
    const group = here.filter((L) => L.cat === cat);
    add("see-any:" + cat, "see", group.find((L) => !L.say), () => {
      const out = new Float32Array(t.n).fill(1);
      for (const L of group) { const v = senses.sight(L); for (let i = 0; i < t.n; i++) out[i] *= 1 - v[i]; }
      return out.map((v) => 1 - v);
    });
  }
  const main = here.find((L) => L.cat === "road");
  if (main) add("on:" + main.id, "on", main, () => soft(senses.gap(main), 16, 5));
  const divide = here.filter((L) => (L.cat === "river" || L.cat === "railway") && (L.divide || L.line));
  for (const L of divide) if (starts[0]) add("far:" + L.id, "across", L, () => senses.farSide(starts[0].L, L).map((v) => 0.02 + 0.96 * v), starts[0].L);
  const poles = here.filter((L) => L.unique && !L.line).slice(0, 9);
  for (let i = 0; i < poles.length; i++) for (let j = i + 1; j < poles.length; j++) {
    if (Math.hypot(poles[i].x - poles[j].x, poles[i].y - poles[j].y) < 260) continue;
    add(`closer:${poles[i].id}:${poles[j].id}`, "closer", poles[i], () => {
      const a = senses.walk(poles[i]).T, b = senses.walk(poles[j]).T;
      return a.map((v, k) => 0.04 + 0.92 / (1 + Math.exp((v - b[k]) / 45)));
    }, poles[j]);
  }
  for (const q of list) Object.defineProperty(q, "yes", { get() { return (this._yes ||= this.make()); } });
  return list;
}

const soft = (gap, at, width) => gap.map((d) => 0.03 + 0.94 / (1 + Math.exp((d - at) / width)));

export function information(p, q) {
  let yes = 0, inner = 0;
  for (let i = 0; i < p.length; i++) if (p[i] > 1e-7) { yes += p[i] * q[i]; inner += p[i] * h2(q[i]); }
  return Math.max(0, h2(yes) - inner);
}

export function answer(p, q, yes) {
  const out = new Float32Array(p.length);
  for (let i = 0; i < p.length; i++) out[i] = p[i] * (yes ? q[i] : 1 - q[i]);
  return normalise(out, p);
}

export function rank(p, questions, asked = new Set(), keep = 3) {
  const scored = questions.filter((q) => !asked.has(q.id)).map((q) => ({ q, bits: information(p, q.yes) }));
  scored.sort((a, b) => b.bits - a.bits);
  const out = [];
  for (const s of scored) {
    if (s.bits < 0.012) break;
    // Three ways of asking the same thing is one question.
    if (out.some((o) => o.q.kind === s.q.kind && (o.q.L === s.q.L || s.q.kind === "closer"))) continue;
    out.push(s);
    if (out.length === keep) break;
  }
  return out;
}

export function worthAsking(t, p, q) {
  let yes = 0;
  for (let i = 0; i < p.length; i++) yes += p[i] * q[i];
  const now = secondsLost(bestPin(t, p).miss);
  const later = yes * secondsLost(bestPin(t, answer(p, q, true)).miss) + (1 - yes) * secondsLost(bestPin(t, answer(p, q, false)).miss);
  return { now, later, gain: now - later - SECONDS_PER_QUESTION };
}
