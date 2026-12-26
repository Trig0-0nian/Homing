// Same word splitting as training/grammar.py, plus character offsets for the highlighter.

const PUNCT = new Set(",.;:!?।¿¡");

export function tokenize(text) {
  const out = [];
  let from = -1, kind = null, i = 0;
  const flush = (end) => {
    if (from >= 0) {
      const raw = text.slice(from, end).replace(/[’‘`´]/g, "'");
      if (raw.replace(/['-]/g, "")) out.push({ w: raw, from, to: end });
    }
    from = -1; kind = null;
  };
  for (; i < text.length; i++) {
    const ch = text[i];
    if (PUNCT.has(ch)) { flush(i); out.push({ w: ch, from: i, to: i + 1, punct: true }); continue; }
    const digit = /\p{N}/u.test(ch);
    const joiner = /['’‘`´\-\u200c\u200d]/.test(ch);
    if (digit || joiner || /[\p{L}\p{M}]/u.test(ch)) {
      const k = digit ? "d" : joiner ? "x" : "l";
      if (from >= 0 && k !== "x" && kind !== "x" && kind !== null && k !== kind) flush(i);
      if (from < 0) { from = i; kind = k; } else if (k !== "x") kind = k;
    } else flush(i);
  }
  flush(text.length);
  return out;
}
