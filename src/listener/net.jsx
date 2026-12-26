// The listener's forward pass, written out by hand. No runtime, no server: about 390,000
// signed bytes and four matrix shapes. Mirrors training/train.py line for line.

const BUCKETS = 8192, MAX_WORDS = 44, MAX_GRAMS = 30;

function fnv(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) % BUCKETS;
}

function grams(word) {
  const w = "<" + word.toLowerCase() + ">";
  const g = [fnv("=" + w)];
  for (let n = 2; n <= 4; n++) for (let i = 0; i + n <= w.length; i++) g.push(fnv(w.slice(i, i + n)));
  return g.slice(0, MAX_GRAMS);
}

const sigmoid = (v) => 1 / (1 + Math.exp(-v));

export class Net {
  constructor(file) {
    this.tags = file.tags; this.cats = file.cats; this.rels = file.rels; this.meta = file.meta;
    const bin = atob(file.data);
    const bytes = new Int8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    this.w = {};
    for (const [name, shape, off, scale] of file.table) {
      const size = shape.reduce((a, b) => a * b, 1), v = new Float32Array(size);
      for (let i = 0; i < size; i++) v[i] = bytes[off + i] * scale;
      this.w[name] = { v, rows: shape.length > 1 ? shape[0] : 1, cols: shape[shape.length - 1] };
    }
    this.embed = this.w.emb.cols;
    this.hidden = this.w["inp.W"].cols;
    this.words = new Map();
  }

  // out = x W + b
  linear(x, name) {
    const { v: W, cols } = this.w[name + ".W"], b = this.w[name + ".b"].v;
    const out = Float32Array.from(b);
    for (let i = 0; i < x.length; i++) {
      const xi = x[i];
      if (xi === 0) continue;
      const row = i * cols;
      for (let j = 0; j < cols; j++) out[j] += xi * W[row + j];
    }
    return out;
  }

  word(w) {
    let h = this.words.get(w);
    if (h) return h;
    const g = grams(w), { v } = this.w.emb, e = new Float32Array(this.embed);
    for (const k of g) for (let j = 0; j < this.embed; j++) e[j] += v[k * this.embed + j] / g.length;
    h = this.linear(e, "inp").map((x) => Math.max(0, x));
    if (this.words.size > 4000) this.words.clear();
    this.words.set(w, h);
    return h;
  }

  gru(xs, name, reverse) {
    const H = this.hidden, out = new Array(xs.length);
    let h = new Float32Array(H);
    for (let s = 0; s < xs.length; s++) {
      const t = reverse ? xs.length - 1 - s : s, x = xs[t];
      const xh = new Float32Array(x.length + H);
      xh.set(x); xh.set(h, x.length);
      const z = this.linear(xh, name + ".z").map(sigmoid);
      const r = this.linear(xh, name + ".r").map(sigmoid);
      for (let j = 0; j < H; j++) xh[x.length + j] = r[j] * h[j];
      const c = this.linear(xh, name + ".h").map(Math.tanh);
      const n = new Float32Array(H);
      for (let j = 0; j < H; j++) n[j] = (1 - z[j]) * h[j] + z[j] * c[j];
      out[t] = h = n;
    }
    return out;
  }

  both(xs, a, b) {
    const f = this.gru(xs, a, false), r = this.gru(xs, b, true);
    return f.map((v, i) => { const o = new Float32Array(v.length * 2); o.set(v); o.set(r[i], v.length); return o; });
  }

  // words -> per-word probabilities. Long messages are read in overlapping windows.
  read(words) {
    const out = [];
    for (let at = 0; at < words.length; at += MAX_WORDS - 12) {
      const part = words.slice(at, at + MAX_WORDS);
      const top = this.both(this.both(part.map((w) => this.word(w)), "f1", "b1"), "f2", "b2");
      top.forEach((v, i) => {
        const k = at + i;
        if (out[k] && i < 6) return;
        out[k] = { tag: softmax(this.linear(v, "tag")), cat: softmax(this.linear(v, "cat")), rel: softmax(this.linear(v, "rel")), clause: sigmoid(this.linear(v, "clause")[0]) };
      });
      if (at + MAX_WORDS >= words.length) break;
    }
    return out;
  }
}

function softmax(v) {
  let top = -Infinity, sum = 0;
  for (const x of v) top = Math.max(top, x);
  const out = v.map((x) => Math.exp(x - top));
  for (const x of out) sum += x;
  return out.map((x) => x / sum);
}
