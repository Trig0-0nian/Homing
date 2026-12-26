// Everyone has their own "near" and their own "five minutes". When the true spot is known,
// each use of the word is one noisy reading of the speaker's scale, and the log of that
// scale has a normal posterior in closed form.

const PRIOR_VAR = 0.45 ** 2, NOISE_VAR = 0.55 ** 2;
const TYPICAL = { near: 48, walk: 75 };

export function emptyPersonal() {
  return { near: 1, walk: 1, seen: { near: [], walk: [] } };
}

export function learn(personal, word, reading) {
  const log = Math.log(Math.max(0.15, Math.min(6, reading)));
  const seen = { ...personal.seen, [word]: [...personal.seen[word], log].slice(-40) };
  const n = seen[word].length, sum = seen[word].reduce((a, b) => a + b, 0);
  const mean = sum / NOISE_VAR / (1 / PRIOR_VAR + n / NOISE_VAR);
  return { ...personal, seen, [word]: Math.exp(mean) };
}

export const metresFor = (personal, word) => Math.round(TYPICAL[word] * personal[word]);
export const typical = TYPICAL;
