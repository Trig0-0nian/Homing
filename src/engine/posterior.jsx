// Bayes on the grid. Clauses arrive already matched to landmarks; each one may point at
// several (which mosque?), and the start of the route may be unknown (coming from where?).
// Both are summed over, never guessed.

import { DIRECTIONAL } from "./vocabulary.jsx";
import { CELL } from "./terrain.jsx";

const TRUST = 0.94; // the rest is the chance the caller has this one wrong

export function clauseSurface(vocab, clause, S) {
  const { t } = vocab;
  const out = new Float32Array(t.n);
  let any = false;
  for (const { L, w, other } of clause.matches) {
    let f;
    if (clause.move) f = vocab.moved(L, clause.move[0], clause.move[1]);
    else f = vocab.surface(clause.rel, L, { say: clause.say, S, other });
    if (!f) continue;
    any = true;
    for (let i = 0; i < t.n; i++) out[i] += w * f[i];
  }
  return any ? out : null;
}

export function posterior(vocab, clauses, starts) {
  const { t } = vocab;
  const total = new Float32Array(t.n);
  const scenarios = starts.length ? starts : [{ L: null, w: 1 }];
  const fixed = clauses.filter((c) => !DIRECTIONAL.has(c.rel)).map((c) => clauseSurface(vocab, c, null)).filter(Boolean).map((f) => robust(t, f));
  const routed = clauses.filter((c) => DIRECTIONAL.has(c.rel));
  const list = routed.length ? scenarios : [{ L: null, w: 1 }];
  for (const s of list) {
    const p = Float32Array.from(t.prior);
    for (const f of fixed) for (let i = 0; i < t.n; i++) p[i] *= f[i];
    for (const c of routed) {
      const f = clauseSurface(vocab, c, s.L);
      if (!f) continue;
      robust(t, f);
      for (let i = 0; i < t.n; i++) p[i] *= f[i];
    }
    for (let i = 0; i < t.n; i++) total[i] += s.w * p[i];
  }
  return normalise(total, t.prior);
}

function robust(t, f) {
  let mean = 0;
  for (let i = 0; i < t.n; i++) mean += t.prior[i] * f[i];
  const floor = (1 - TRUST) * mean;
  for (let i = 0; i < t.n; i++) f[i] = TRUST * f[i] + floor;
  return f;
}

export function normalise(p, fallback) {
  let sum = 0;
  for (let i = 0; i < p.length; i++) sum += p[i];
  if (!(sum > 0) || !Number.isFinite(sum)) return Float32Array.from(fallback);
  for (let i = 0; i < p.length; i++) p[i] /= sum;
  return p;
}

export function entropy(p) {
  let h = 0;
  for (let i = 0; i < p.length; i++) if (p[i] > 0) h -= p[i] * Math.log2(p[i]);
  return h;
}

// Smallest set of cells holding the given share of the probability.
export function region(p, share = 0.9) {
  const idx = [];
  for (let i = 0; i < p.length; i++) if (p[i] > 1e-7) idx.push(i);
  idx.sort((a, b) => p[b] - p[a]);
  const inside = new Uint8Array(p.length);
  let sum = 0, cells = 0;
  for (const i of idx) { if (sum >= share) break; sum += p[i]; inside[i] = 1; cells++; }
  return { inside, cells, hectares: (cells * CELL * CELL) / 10000 };
}

// The single pin that is least far off on average: a weighted geometric median, by Weiszfeld.
export function bestPin(t, p) {
  let top = 0;
  for (let i = 0; i < p.length; i++) if (p[i] > p[top]) top = i;
  const idx = [];
  const cut = p[top] * 0.004;
  for (let i = 0; i < p.length; i++) if (p[i] > cut) idx.push(i);
  const run = (x, y) => {
    let miss = 0;
    for (let k = 0; k < 14; k++) {
      let sx = 0, sy = 0, sw = 0;
      miss = 0;
      for (const i of idx) {
        const dx = t.x(i) - x, dy = t.y(i) - y, d = Math.hypot(dx, dy);
        const w = p[i] / Math.max(4, d);
        sx += w * t.x(i); sy += w * t.y(i); sw += w; miss += p[i] * d;
      }
      x = sx / sw; y = sy / sw;
    }
    return { x, y, miss };
  };
  const a = run(t.x(top), t.y(top));
  const cell = t.standable(a.x, a.y);
  return { x: t.x(cell), y: t.y(cell), cell, miss: a.miss };
}
