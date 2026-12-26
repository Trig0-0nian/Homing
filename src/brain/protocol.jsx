// @ts-check
// What the page and the worker say to each other. Landmarks travel as ids, probabilities as
// typed arrays that are handed over, not copied.

/** @typedef {import("../schema/index.jsx").CaseInputT} CaseInput */
/** @typedef {{ l: string, m: string | null, w: number }} Match */
/** @typedef {{ key: string, rel: string, from: number, to: number, say: null | { metres: number, n: number, unit: string }, move: null | [number, number], mentions: { words: string[], cat: string }[], matches: Match[], left: boolean, pinned: string | null }} Phrase */
/** @typedef {{ w: string, from: number, to: number, tag: string, punct: boolean }} Token */
/** @typedef {{ p: Float32Array, rim: Float32Array | null, inside: Uint8Array, hectares: number, houses: number, bits: number, full: number, pin: { x: number, y: number, miss: number }, empty: boolean, tokens: Token[], phrases: Phrase[], answers: { id: string, yes: boolean }[] }} Belief */
/** @typedef {{ id: string, kind: string, l: string, m: string | null, bits: number, now: number, later: number, gain: number }} Question */
/** @typedef {{ worth: Record<string, number>, steps: import("../schema/index.jsx").StepT[], patches: import("../schema/index.jsx").PatchT[], questions: Question[] }} Detail */
/** @typedef {{ text: string, miss: number }} Address */
/** @typedef {{ way: [number, number][], walk: [number, number][], x: number, y: number, miss: number }} Route */
/** @typedef {{ walk: number, sight: number, sound: number, gap: number }} LandmarkFacts */

/** @typedef {{ kind: Uint8Array, tall: Float32Array, cost: Float32Array, prior: Float32Array }} Ground */
/** @typedef {{ world: any, ground: Ground, meshes: null | { flat: Float32Array, solid: Float32Array }, full: number }} Loaded */

/**
 * Everything the worker can be asked.
 * @typedef {{
 *   load: (a: { town?: string, world?: any, own: any[], personal: any, solid: boolean }) => Loaded,
 *   convert: (a: { text: string, place: any }) => { world: any },
 *   plan: (a: { ids: string[] }) => { world: any, ground: Ground, walks: Record<string, Float32Array>, doors: Record<string, number> },
 *   tune: (a: { personal: any }) => boolean,
 *   read: (a: CaseInput) => Belief,
 *   detail: (a: { input: CaseInput, asked: string[] }) => Detail,
 *   surface: (a: { input: CaseInput, key: string }) => Float32Array | null,
 *   which: (a: { input: CaseInput, key: string }) => { l: string, m: string | null, share: number, near: string }[],
 *   truth: (a: { id: string, x: number, y: number }) => boolean,
 *   address: (a: { x: number, y: number, lang: string }) => Address | null,
 *   route: (a: { base: string, x: number, y: number, person: { x: number, y: number } }) => Route,
 *   alone: (a: { text: string, x: number, y: number }) => number,
 *   caller: (a: { n: number }) => { who: string, lang: string, x: number, y: number, text: string },
 *   readings: (a: { input: CaseInput, x: number, y: number }) => { near: number[], walk: number[] },
 *   facts: (a: { id: string, x: number, y: number, input: CaseInput }) => LandmarkFacts
 * }} BrainApi
 */

export const METHODS = /** @type {const} */ (["load", "convert", "plan", "tune", "read", "detail", "surface", "which", "truth", "address", "route", "alone", "caller", "readings", "facts"]);
