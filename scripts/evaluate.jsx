// Closed-loop test: invent callers, let them talk, see how far off the pin lands.
//   npm run evaluate          writes src/ui/results.json, which the notes page draws from

import { readFileSync, writeFileSync } from "node:fs";
import { rng } from "../src/engine/rng.jsx";
import { Finder } from "../src/engine/finder.jsx";
import { factsAt, sentenceFor, spokenAddress } from "../src/engine/speak.jsx";
import { answer, rank } from "../src/engine/questions.jsx";
import { Net } from "../src/listener/net.jsx";
import { candidates, listen } from "../src/listener/parse.jsx";
import { town } from "../src/world/index.jsx";

const net = new Net(JSON.parse(readFileSync("src/listener/weights.json", "utf8")));
const out = { trained: net.meta };
const median = (v) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
const pct = (v, q) => { const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };

// ---------------------------------------------------------------- 1. reading: hand-written sentences
const KEY = {
  behind: /\b(behind|back of|pichon|pechon|detr[aá]s|atr[aá]s)|পেছন|পিছন/, front: /\b(opposite|in front|across from|facing|faces|samne|ulto|ulta|frente|enfrente)|সামনে|উল্টো/, beside: /\b(next to|beside|next door|pashe|al lado|contiguo|junto|pegado)|পাশে/, near: /\b(near|close to|around|kache|kachei|cerca|por el)|কাছে/,
  past: /\b(past|after|par hoye|pasando|pore)\b|পার হয়ে|পরে/, before: /\b(before|age|antes)\b|আগে/, toofar: /too far|turn back|beshi chole|te pasaste|বেশি চলে/, between: /\b(between|majhkhane|entre)\b|মাঝখানে/, from: /\b(from|theke|desde|de donde)\b|থেকে/, see: /\b(can see|dekha jay|dekhtesi|veo)\b|দেখা যায়/, nosee: /can't see|don't see|jay na|no veo|দেখা যায় না/, hear: /\b(hear|shona|oye)\b|শোনা/, smell: /\b(smell|smoke|dhoa|huele)\b|ধোঁয়া|গন্ধ/, across: /\b(other side|far side|opposite side|opare|otro lado)\b|ওপারে/, on: /\b(on the|edge of|upore|dhare)\b|উপরে|ধারে/, turnL: /\bleft|bame|izquierda|বামে/, turnR: /\bright at|turn right|dane|derecha en|ডানে/, north: /north|norte|উত্তর/, south: /south|\bsur\b|দক্ষিণ/, east: /\beast|\beste\b|পূর্ব/, west: /\bwest|oeste|পশ্চিম/, at: /\b(in the|at the|under)\b|ভেতরে/, far: /nowhere near|long way/,
};
const NOUNS = JSON.parse(readFileSync("training/nouns.json", "utf8"));
function keywords(text) {
  const s = text.toLowerCase(), frames = [];
  for (const [cat, words] of Object.entries(NOUNS)) if (words.some((w) => s.includes(w))) frames.push(cat);
  const rels = Object.keys(KEY).filter((k) => KEY[k].test(s));
  return frames.map((cat, i) => [rels[Math.min(i, rels.length - 1)] || "near", cat]);
}
const hand = JSON.parse(readFileSync(process.argv.includes("--dev") ? "training/dev.json" : "training/handwritten.json", "utf8")).items;
const score = (reader) => {
  const t = {};
  for (const [lang, text, gold, dist] of hand) {
    const s = (t[lang] ||= { hit: 0, got: 0, want: 0, exact: 0, n: 0, cat: 0 });
    const got = reader(text), left = got.frames.map((f) => [...f]);
    let hit = 0;
    for (const [rel, cat] of gold) {
      const ok = rel.split("|"), kinds = cat.split("|"), k = left.findIndex((f) => kinds.includes(f[1]) && ok.includes(f[0]));
      if (k >= 0) { left.splice(k, 1); hit++; }
      if (got.frames.some((f) => kinds.includes(f[1]))) s.cat++;
    }
    s.hit += hit; s.got += got.frames.length; s.want += gold.length; s.n++;
    if (hit === gold.length && left.length === 0) s.exact++;
    void dist;
  }
  const all = Object.values(t).reduce((a, b) => ({ hit: a.hit + b.hit, got: a.got + b.got, want: a.want + b.want, exact: a.exact + b.exact, n: a.n + b.n, cat: a.cat + b.cat }));
  const f = (s) => ({ f1: +(2 * s.hit / (s.got + s.want)).toFixed(3), landmark: +(s.cat / s.want).toFixed(3), exact: +(s.exact / s.n).toFixed(3), sentences: s.n });
  return { all: f(all), ...Object.fromEntries(Object.entries(t).map(([k, v]) => [k, f(v)])) };
};
const viaNet = (text) => ({ frames: listen(net, text).clauses.flatMap((c) => c.mentions.map((m) => [c.rel, m.cat])) });
out.reading = { network: score(viaNet), keywords: score((t) => ({ frames: keywords(t) })) };
if (process.argv.includes("--misses")) for (const [, text, gold] of hand) { const g = viaNet(text).frames; if (!gold.every(([r, c]) => g.some((f) => c.split("|").includes(f[1]) && r.split("|").includes(f[0])))) console.log(text, "\n   want", JSON.stringify(gold), "\n   got ", JSON.stringify(g)); }
console.log(JSON.stringify(out.reading, null, 1));
if (process.argv.includes("--reading")) {
  // Rescoring the reader alone leaves the caller results as they were.
  const had = JSON.parse(readFileSync("src/ui/results.json", "utf8"));
  writeFileSync("src/ui/results.json", JSON.stringify({ ...had, ...out }, null, 1));
  process.exit(0);
}

// ---------------------------------------------------------------- 2. naming doors: is the address any good when read back?
out.doors = {};
for (const id of ["kolmipur", "higueron"]) {
  const F = new Finder(town(id), net), r = rng(77), miss = [], hs = F.world.buildings.filter((b) => !b.lm);
  while (miss.length < 200) {
    const b = r.pick(hs), x = b.poly.reduce((s, p) => s + p[0], 0) / 4, y = b.poly.reduce((s, p) => s + p[1], 0) / 4;
    if (Math.abs(x) < 620 && Math.abs(y) < 410) miss.push(spokenAddress(F, x, y, r.pick(F.world.langs))?.miss ?? 999);
  }
  out.doors[id] = { doors: miss.length, median: Math.round(median(miss)), within50: +(miss.filter((m) => m <= 50).length / miss.length).toFixed(3) };
  console.log("doors", id, JSON.stringify(out.doors[id]));
}
if (process.argv.includes("--doors")) { const had = JSON.parse(readFileSync("src/ui/results.json", "utf8")); writeFileSync("src/ui/results.json", JSON.stringify({ ...had, ...out }, null, 1)); process.exit(0); }

// ---------------------------------------------------------------- 3. finding: simulated callers
const N = +(process.env.N || 400);
out.finding = {};
for (const id of ["kolmipur", "higueron"]) {
  const world = town(id), F = new Finder(world, net), r = rng(id === "kolmipur" ? 11 : 12);
  const cum = []; let s = 0;
  for (const v of F.terrain.prior) cum.push((s += v));
  const rows = { 1: [], 2: [], 3: [], 4: [] }, pinOnly = { 1: [], 2: [], 3: [], 4: [] }, cover = { 0.5: 0, 0.7: 0, 0.9: 0, 0.95: 0 }, houses = [];
  const ask = { none: [], best: [[], [], []], random: [[], [], []] };
  let covN = 0;
  for (let k = 0; k < N; k++) {
    const u = r(), c = cum.findIndex((v) => v >= u), x = F.terrain.x(c), y = F.terrain.y(c);
    const lang = r.pick(world.langs);
    const pool = factsAt(F, x, y), said = [];
    while (said.length < 4 && pool.length) {
      let f = pool.splice(Math.floor(r() * pool.length), 1)[0];
      if (said.some((o) => o.L === f.L)) continue;
      if (f.say) { const n = Math.max(1, Math.round(f.say.n * Math.exp(0.3 * r.gauss()))); f = { ...f, say: { ...f.say, n } }; }
      if (r() < 0.06) { const w = factsAt(F, F.terrain.x(cum.findIndex((v) => v >= r())), 0)[0]; if (w) f = w; } // simply wrong
      said.push(f);
    }
    for (let m = 1; m <= Math.min(4, said.length); m++) {
      const text = sentenceFor(said.slice(0, m), lang), b = F.find(text);
      rows[m].push(Math.hypot(b.pin.x - x, b.pin.y - y));
      // What a map search does: drop the pin on the landmark whose name matches best.
      const h = listen(net, text).clauses[0], L = h && candidates(h.mentions[0], world.landmarks).list[0]?.L;
      pinOnly[m].push(L ? Math.hypot(L.x - x, L.y - y) : 400);
      if (m === 3) {
        houses.push(b.houses); covN++;
        const order = [...b.p.keys()].sort((i, j) => b.p[j] - b.p[i]); let acc = 0;
        for (const i of order) { acc += b.p[i]; if (i === c) break; }
        for (const q of Object.keys(cover)) if (acc <= +q + 1e-6) cover[q]++;
      }
      if (m === 2 && k % 2 === 0) {
        ask.none.push(Math.hypot(b.pin.x - x, b.pin.y - y));
        for (const how of ["best", "random"]) {
          let p = b.p; const asked = new Set();
          for (let j = 0; j < 3; j++) {
            const q = how === "best" ? rank(p, F.questions, asked, 1)[0]?.q : F.questions[Math.floor(r() * F.questions.length)];
            if (q) { asked.add(q.id); p = answer(p, q.yes, r() < q.yes[c]); }
            const pin = F.measure(p).pin;
            ask[how][j].push(Math.hypot(pin.x - x, pin.y - y));
          }
        }
      }
    }
  }
  out.finding[id] = {
    callers: N,
    error: Object.fromEntries(Object.entries(rows).map(([m, v]) => [m, { median: Math.round(median(v)), p80: Math.round(pct(v, 0.8)) }])),
    nearestLandmark: Object.fromEntries(Object.entries(pinOnly).map(([m, v]) => [m, Math.round(median(v))])),
    coverage: Object.fromEntries(Object.entries(cover).map(([q, n]) => [q, +(n / covN).toFixed(3)])),
    houses: { median: median(houses), of: world.houses },
    asking: { none: Math.round(median(ask.none)), best: ask.best.map((v) => Math.round(median(v))), random: ask.random.map((v) => Math.round(median(v))) },
  };
  console.log(id, JSON.stringify(out.finding[id], null, 1));
}
writeFileSync("src/ui/results.json", JSON.stringify(out, null, 1));
