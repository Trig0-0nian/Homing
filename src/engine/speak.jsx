// The other direction: from a place to words. Used to write a spoken address for a door,
// and to play callers. The wording here is separate from the training grammar on purpose.

import { noun } from "../listener/words.jsx";
import { DIRECTIONAL } from "./vocabulary.jsx";
import { entropy, normalise } from "./posterior.jsx";

const T = {
  en: {
    near: "near {L}", beside: "right next to {L}", behind: "behind {L}", front: "opposite {L}", left: "to the left of {L}", right: "to the right of {L}", north: "north of {L}", south: "south of {L}", east: "east of {L}", west: "west of {L}",
    between: "between {L} and {M}", past: "{D}past {L}", before: "just before {L}", toofar: "if you reach {L} you've gone too far", see: "you can see {L}", hear: "you can hear {L}", smell: "you can smell {L}", across: "on the other side of {L}", on: "on {L}", at: "at {L}", away: "{D}from {L}",
    time: (n) => `${say(n, "en")} minute${n > 1 ? "s" : ""} `, metres: (n) => `${n} metres `, from: "coming from {L}, ", and: ", ", end: "",
  },
  bn: {
    near: "{L} কাছে", beside: "{L} ঠিক পাশে", behind: "{L} পেছনে", front: "{L} উল্টো দিকে", left: "{L} বাম পাশে", right: "{L} ডান পাশে", north: "{L} উত্তর দিকে", south: "{L} দক্ষিণ দিকে", east: "{L} পূর্ব দিকে", west: "{L} পশ্চিম দিকে",
    between: "{L0} আর {M} মাঝখানে", past: "{L0} পার হয়ে {D}", before: "{L} একটু আগে", toofar: "{L0} দেখলে বুঝবেন বেশি চলে গেছেন", see: "{L0} দেখা যায়", hear: "{L} শব্দ শোনা যায়", smell: "{L} গন্ধ আসে", across: "{L} ওপারে", on: "{L} ধারে", at: "{L} ভেতরে", away: "{L0} থেকে {D}",
    time: (n) => `${say(n, "bn")} মিনিট `, metres: (n) => `${bd(n)} মিটার `, from: "{L0} থেকে আসলে ", and: ", ", end: "।",
  },
  rb: {
    near: "{L} er kache", beside: "{L} er thik pashe", behind: "{L} er pichone", front: "{L} er ulto dike", left: "{L} er bam pashe", right: "{L} er dan pashe", north: "{L} er uttor dike", south: "{L} er dokkhin dike", east: "{L} er purbo dike", west: "{L} er poschim dike",
    between: "{L} ar {M} er majhkhane", past: "{L} par hoye {D}", before: "{L} er ektu age", toofar: "{L} dekhle bujhben beshi chole gechen", see: "{L} dekha jay", hear: "{L} er shobdo shona jay", smell: "{L} er gondho ashe", across: "{L} er opare", on: "{L} er dhare", at: "{L} er vitore", away: "{L} theke {D}",
    time: (n) => `${say(n, "rb")} minute `, metres: (n) => `${n} meter `, from: "{L} theke ashle ", and: ", ", end: "",
  },
  es: {
    near: "cerca de {L}", beside: "al lado de {L}", behind: "detrás de {L}", front: "frente a {L}", left: "a la izquierda de {L}", right: "a la derecha de {L}", north: "al norte de {L}", south: "al sur de {L}", east: "al este de {L}", west: "al oeste de {L}",
    between: "entre {L} y {M}", past: "{D}pasando {L}", before: "un poco antes de {L}", toofar: "si llegas a {L} ya te pasaste", see: "se ve {L}", hear: "se oye {L}", smell: "llega el olor de {L}", across: "al otro lado de {L}", on: "sobre {L}", at: "en {L}", away: "a {D}de {L}",
    time: (n) => `${say(n, "es")} minuto${n > 1 ? "s" : ""} `, metres: (n) => `${n} metros `, from: "viniendo de {L}, ", and: ", ", end: "",
  },
};
const COUNT = { en: "one two three four five six seven eight nine ten", bn: "এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ", rb: "ek dui tin char pach choy sat at noy dosh", es: "un dos tres cuatro cinco seis siete ocho nueve diez" };
const say = (n, lang) => COUNT[lang].split(" ")[n - 1] || String(n);
const bd = (n) => String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[d]);

// Bangla genitive: মসজিদ -> মসজিদের, পাম্প -> পাম্পের, নদী -> নদীর
function genitive(w) {
  const last = w[w.length - 1];
  if (/[ািীুূৃেৈোৌ]/.test(last)) return w + "র";
  if (/[ংঃ]/.test(last)) return w + "য়ের";
  return w + "ের";
}

export function phrase(fact, lang) {
  const t = T[lang], L = noun(fact.L, lang), M = fact.other ? noun(fact.other, lang) : "";
  const rel = fact.rel === "near" && fact.say ? "away" : fact.rel;
  const D = fact.say ? (fact.say.time ? t.time(fact.say.n) : t.metres(fact.say.n)) : "";
  let s = t[rel].replace("{L0}", L).replace("{L}", lang === "bn" ? genitive(L) : L).replace("{M}", lang === "bn" ? genitive(M) : M).replace("{D}", D);
  if (lang === "es") s = s.replace(/\bde el\b/g, "del").replace(/\ba el\b/g, "al");
  return s.replace(/\s+/g, " ").trim();
}

export function sentenceFor(facts, lang) {
  const t = T[lang];
  const s = facts.map((f) => phrase(f, lang)).join(t.and) + t.end;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const TALL = new Set(["mosque", "church", "watertower", "mobiletower", "chimney", "tree", "temple"]);

// Everything true enough to say about (x, y).
export function factsAt(finder, x, y, { nearest = 12, S = finder.homeStarts[0]?.L } = {}) {
  const { senses, vocab, world, terrain } = finder;
  const c = terrain.standable(x, y), out = [];
  const close = world.landmarks.map((L) => ({ L, d: senses.gap(L)[c] })).sort((a, b) => a.d - b.d);
  const add = (rel, L, extra = {}) => {
    const f = vocab.surface(rel, L, { S, ...extra });
    if (!f) return;
    let top = 0;
    for (const v of f) top = Math.max(top, v);
    if (f[c] / top > 0.5) out.push({ rel, L, S: DIRECTIONAL.has(rel) ? S : null, ...extra });
  };
  for (const { L, d } of close.slice(0, nearest)) {
    if (L.cat === "road" && d < 14) { add("on", L); continue; }
    if (L.line) { if (d < 26) add(L.cat === "railway" ? "beside" : "on", L); if (S) add("across", L); continue; }
    if (d < 34) add("beside", L);
    if (d < 75) for (const r of ["behind", "front", "left", "right", "near"]) add(r, L);
    if (S && L !== S) { add("past", L); add("before", L); if (d < 160) add("toofar", L); }
    if (d > 60 && d < 420) {
      const m = senses.walk(L).T[c], n = Math.max(1, Math.round(m / 75));
      if (Math.abs(m / 75 - n) < 0.28 && n <= 6) { const say = { metres: n * 75, n, unit: "minute", time: true, vague: true }; add("near", L, { say }); if (S && L !== S) add("past", L, { say }); }
    }
    if (d < 240) for (const r of ["north", "south", "east", "west"]) add(r, L);
  }
  for (const { L, d } of close) if (d > 45) { if (TALL.has(L.cat) && !L.gone) add("see", L); if (L.cat === "railway") add("hear", L); if (L.cat === "chimney") add("smell", L); }
  const pts = close.filter((e) => !e.L.line).slice(0, 8);
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) add("between", pts[i].L, { other: pts[j].L });
  return out;
}

const PLAIN = { behind: 0, front: 0, beside: 0, between: 0.15, past: 0.12, near: 0.18, on: 0.1, before: 0.3, toofar: 0.35, across: 0.2, see: 0.25, hear: 0.3, smell: 0.3, left: 0.4, right: 0.4, north: 0.55, south: 0.55, east: 0.55, west: 0.55 };

// Pick the few facts that leave the least room for doubt, preferring the ones people use.
export function nameDoor(finder, x, y, most = 3, skip = []) {
  const { terrain, vocab, senses } = finder, c = terrain.standable(x, y);
  const px = terrain.x(c), py = terrain.y(c);
  const facts = factsAt(finder, x, y).filter((f) => !skip.some((o) => o.L === f.L && o.rel === f.rel)).map((f) => {
    // Without a name of its own, "the mosque" could be any mosque: sum over all of them.
    const twins = f.L.say || f.L.unique ? [f.L] : finder.world.landmarks.filter((l) => l.cat === f.L.cat && !l.say);
    const v = new Float32Array(terrain.n);
    for (const L of twins) { const s = vocab.surface(f.rel, L, f); if (s) for (let i = 0; i < v.length; i++) v[i] += (0.94 * s[i] + 0.012) / twins.length; }
    return { ...f, v };
  });
  let p = Float32Array.from(terrain.prior);
  const near = new Float32Array(terrain.n);
  for (let i = 0; i < terrain.n; i++) near[i] = Math.exp(-((terrain.x(i) - px) ** 2 + (terrain.y(i) - py) ** 2) / (2 * 30 ** 2));
  const chosen = [];
  for (let k = 0; k < most; k++) {
    let best = null, bs = -Infinity, bp = null;
    for (const f of facts) {
      const uses = (o, L) => L && (o.L === L || o.other === L);
      if (chosen.some((o) => uses(o, f.L) || uses(o, f.other) || (o.say && f.say) || (["see", "hear", "smell"].includes(o.rel) && o.rel === f.rel) || (o.rel === f.rel && f.rel === "between"))) continue;
      let sum = 0, hit = 0;
      for (let i = 0; i < p.length; i++) { const w = p[i] * f.v[i]; sum += w; hit += w * near[i]; }
      const score = Math.log2(hit / sum + 1e-9) - (PLAIN[f.rel] ?? 0.3) * 1.3;
      if (score > bs) { bs = score; best = f; }
    }
    if (!best) break;
    bp = normalise(p.map((v, i) => v * best.v[i]), p);
    if (k && entropy(p) - entropy(bp) < 0.25) break;
    chosen.push(best); p = bp;
  }
  void senses;
  const order = { past: 0, across: 0, on: 1, behind: 2, front: 2, beside: 2, between: 2, near: 3, see: 5, hear: 5, smell: 5, toofar: 6 };
  chosen.sort((a, b) => (order[a.rel] ?? 3) - (order[b.rel] ?? 3));
  return { facts: chosen.map(({ v, ...f }) => f), p };
}

// An address is only as good as the trip it leads to. Say it, have the listener read it back,
// and if that lands too far from the door, try again without the phrase that let it down.
export function spokenAddress(finder, x, y, lang, close = 32) {
  const attempt = (skip) => {
    const { facts } = nameDoor(finder, x, y, 3, skip);
    if (!facts.length) return null;
    const text = sentenceFor(facts, lang), belief = finder.find(text);
    const miss = Math.hypot(belief.pin.x - x, belief.pin.y - y);
    return { facts, text, belief, miss, cost: miss + belief.houses * 0.5 };
  };
  let best = attempt([]);
  if (!best || best.miss <= close) return best;
  for (const f of best.facts) { const t = attempt([f]); if (t && t.cost < best.cost) best = t; if (best.miss <= close) break; }
  return best;
}
