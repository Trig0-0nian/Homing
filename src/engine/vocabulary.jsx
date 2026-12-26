// Turns a phrase into a surface: how likely is someone to say this, standing here?
//
// Nearly every route word comes from one quantity, the detour
//
//     d(a, b, c) = T(a, b) + T(b, c) - T(a, c)   >= 0
//
// measured in road metres. It is zero exactly when b is on the way from a to c.
//     between A and B          d(A, x, B) ~ 0
//     past L, coming from S    d(S, L, x) ~ 0
//     before L                 d(S, x, L) ~ 0
//     "if you see L you've gone too far"      the same as before L

import { TAU, wrap } from "./geometry.jsx";

const NEAR = 62, BESIDE = 24, SLACK = 34;
const bell = (d, s) => Math.exp((-d * d) / (2 * s * s));
const lognormal = (d, m, s) => Math.exp(-(Math.log((d + 6) / (m + 6)) ** 2) / (2 * s * s));
const toward = (a, b, k) => Math.exp(k * (Math.cos(a - b) - 1));

export const COMPASS = { north: Math.PI / 2, south: -Math.PI / 2, east: 0, west: Math.PI };
export const DIRECTIONAL = new Set(["past", "before", "toofar", "turnL", "turnR", "across"]);

export class Vocabulary {
  constructor(senses, personal) {
    this.s = senses;
    this.t = senses.t;
    this.personal = personal || { near: 1, walk: 1 };
  }

  // Shape of "how far", given an optional spoken distance.
  distance(d, say, fallback, spread = 0.3) {
    if (!say) return fallback(d);
    const m = say.metres * (say.time ? this.personal.walk : 1);
    return lognormal(d, m, say.vague ? spread + 0.14 : spread);
  }

  surface(rel, L, { say = null, S = null, other = null } = {}) {
    const { s, t } = this;
    const out = new Float32Array(t.n);
    const each = (f) => { for (let i = 0; i < t.n; i++) out[i] = f(i); return out; };
    const near = NEAR * this.personal.near;
    const small = L.r > 40 || L.line ? 1.15 : 1;

    switch (rel) {
      case "see": return s.sight(L);
      case "hear": return s.sound(L);
      case "smell": return s.smell(L);
      case "nosee": { const v = s.sight(L); return each((i) => 1 - v[i]); }
      case "nohear": { const v = s.sound(L); return each((i) => 1 - v[i]); }
      case "far": { const g = s.gap(L); return each((i) => 1 - bell(g[i], 230)); }
      case "at": { const g = s.gap(L); return each((i) => bell(g[i], 13)); }
      case "beside": { const g = s.gap(L); return each((i) => bell(g[i], BESIDE * small)); }
      case "on": { const g = s.gap(L); return each((i) => bell(g[i], L.line ? 15 : 20)); }
      case "behind": case "front": case "left": case "right": {
        const g = s.gap(L);
        if (L.line) return each((i) => bell(g[i], 45));
        const base = L.front + { front: 0, behind: Math.PI, left: -Math.PI / 2, right: Math.PI / 2 }[rel];
        const reach = rel === "front" ? 30 : 38;
        return each((i) => {
          const a = Math.atan2(t.y(i) - L.y, t.x(i) - L.x);
          return toward(a, base, 2.6) * this.distance(g[i], say, (d) => bell(d, reach * small));
        });
      }
      case "north": case "south": case "east": case "west": {
        const g = s.gap(L), base = COMPASS[rel];
        return each((i) => toward(Math.atan2(t.y(i) - L.y, t.x(i) - L.x), base, 3.4) * this.distance(g[i], say, (d) => Math.exp(-d / 150)));
      }
      case "between": {
        if (!other) return this.surface("near", L, { say });
        const a = s.walk(L).T, b = s.walk(other).T;
        const span = Math.max(40, a[s.at(other)]);
        return each((i) => {
          const detour = a[i] + b[i] - span;
          const mid = Math.min(a[i], b[i]) / span;
          return Math.exp(-Math.max(0, detour) / (SLACK + span * 0.08)) * (0.35 + 0.65 * Math.min(1, mid * 3.2));
        });
      }
      case "past": {
        const b = s.walk(L).T;
        const far = (i) => this.distance(b[i], say, (d) => Math.exp(-d / (105 * this.personal.near)) * Math.min(1, d / 14));
        if (!S || S === L) return each(far);
        const a = s.walk(S).T, al = a[s.at(L)];
        return each((i) => Math.exp(-Math.max(0, al + b[i] - a[i]) / SLACK) * far(i));
      }
      case "before": case "toofar": {
        const b = s.walk(L).T;
        const loose = rel === "toofar";
        const far = (i) => this.distance(b[i], say, (d) => (loose ? Math.min(1, d / 55) * Math.exp(-d / 330) : Math.min(1, d / 12) * Math.exp(-d / 100)));
        if (!S || S === L) return each(far);
        const a = s.walk(S).T, al = a[s.at(L)];
        const slack = loose ? SLACK * 2.6 : SLACK;
        return each((i) => Math.exp(-Math.max(0, a[i] + b[i] - al) / slack) * far(i));
      }
      case "turnL": case "turnR": {
        const { T, leave } = s.walk(L);
        const far = (i) => this.distance(T[i], say, (d) => Math.exp(-d / 150) * Math.min(1, d / 14));
        if (!S || S === L) return each(far);
        const heading = s.arrival(S, L) + (rel === "turnL" ? TAU / 4 : -TAU / 4);
        return each((i) => toward(leave[i], heading, 2.2) * far(i));
      }
      case "across": {
        const g = s.gap(L);
        const reach = L.line || L.divide ? 170 : 40;
        const far = (i) => this.distance(g[i], say, (d) => Math.exp(-d / reach));
        if (!S || S === L) return each(far);
        const side = s.farSide(S, L);
        return each((i) => (0.03 + 0.97 * side[i]) * far(i));
      }
      case "from": {
        if (!say) return null;
        const { T } = s.walk(L);
        return each((i) => lognormal(T[i], say.metres * (say.time ? this.personal.walk : 1), 0.34));
      }
      default: {
        if (say) {
          const { T } = s.walk(L);
          return each((i) => lognormal(T[i], say.metres * (say.time ? this.personal.walk : 1), say.vague ? 0.44 : 0.3));
        }
        const g = s.gap(L);
        return each((i) => bell(g[i], near * small));
      }
    }
  }

  // "Two blocks toward the lake, one block up": a plain displacement from L.
  moved(L, dx, dy) {
    const { t } = this, out = new Float32Array(t.n);
    const reach = Math.hypot(dx, dy), spread = 18 + 0.16 * reach;
    for (let i = 0; i < t.n; i++) out[i] = bell(Math.hypot(t.x(i) - L.x - dx, t.y(i) - L.y - dy), spread);
    return out;
  }
}

export const turnBetween = (a, b) => wrap(b - a);
