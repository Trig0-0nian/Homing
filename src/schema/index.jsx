// @ts-check
// Every shape that crosses a border: from the network, from a link, from disk, or between the
// page and the worker. Anything that fails here is refused at the door with a readable reason.
// The TypeScript types are read off these schemas, so the two can't drift apart.

import * as v from "valibot";

const Finite = v.pipe(v.number(), v.finite());
const Lat = v.pipe(Finite, v.minValue(-90), v.maxValue(90));
const Lon = v.pipe(Finite, v.minValue(-180), v.maxValue(180));
const Share = v.pipe(Finite, v.minValue(0), v.maxValue(1));
const Count = v.pipe(v.number(), v.integer(), v.minValue(0));
const Text = (/** @type {number} */ max) => v.pipe(v.string(), v.maxLength(max));

export const MODES = /** @type {const} */ (["say", "call", "lost", "door"]);
export const LANGS = /** @type {const} */ (["en", "bn", "rb", "es"]);
export const Mode = v.picklist(MODES);
export const Lang = v.picklist(LANGS);

// ---------------------------------------------------------------- what the page asks the worker
export const Answer = v.object({ id: Text(120), yes: v.boolean() });

// Which landmark was meant, and which phrases to leave out, both keyed by the phrase itself so
// they survive small edits to the sentence.
export const Overrides = v.object({ pinned: v.record(v.string(), v.string()), left: v.array(v.string()) });
export const NO_OVERRIDES = Object.freeze({ pinned: Object.freeze({}), left: Object.freeze([]) });

// Where a phone says it is, in metres from the middle of the map, and how far off it may be.
export const Spot = v.object({ x: Finite, y: Finite, miss: v.pipe(Finite, v.minValue(0), v.maxValue(100000)) });
export const CaseInput = v.object({ text: Text(600), answers: v.array(Answer), overrides: Overrides, spot: v.optional(Spot) });

export const Step = v.object({ label: v.string(), houses: Count, hectares: Finite, bits: Finite });
export const Patch = v.object({ share: Share, hectares: Finite, houses: Count, x: Finite, y: Finite, near: v.string() });

// ---------------------------------------------------------------- saved cases
export const STATUS = /** @type {const} */ (["open", "sent", "found"]);
export const CaseStatus = v.picklist(STATUS);
export const Case = v.object({
  id: v.pipe(v.string(), v.regex(/^[A-Z]{3}-\d{4}$/)),
  version: v.literal(1),
  createdAt: v.pipe(v.string(), v.isoTimestamp()),
  updatedAt: v.pipe(v.string(), v.isoTimestamp()),
  town: v.object({ id: Text(80), name: Text(120), real: v.boolean(), lat: Lat, lon: Lon }),
  input: CaseInput,
  result: v.object({ houses: Count, hectares: Finite, bits: Finite, x: Finite, y: Finite }),
  status: CaseStatus,
  note: Text(400),
  outcome: v.optional(v.object({ miss: Finite, lost: Finite, alone: Finite, questions: Count })),
});

// ---------------------------------------------------------------- settings and links
export const Theme = v.picklist(["day", "night", "sun"]);
export const Settings = v.object({
  theme: v.fallback(Theme, "day"),
  sound: v.fallback(v.boolean(), false),
  rail: v.fallback(v.picklist(["slim", "wide"]), "slim"),
  life: v.fallback(v.boolean(), true),
  units: v.fallback(v.picklist(["metric", "feet"]), "metric"),
  voice: v.fallback(v.string(), "en-US"),
});

export const Link = v.object({
  town: v.fallback(v.nullable(Text(80)), null),
  mode: v.fallback(v.nullable(Mode), null),
  say: v.fallback(v.nullable(Text(600)), null),
  answers: v.fallback(v.array(Answer), []),
  line: v.fallback(v.nullable(v.pipe(v.string(), v.regex(/^[\w-]{16,40}$/))), null),
  at: v.fallback(v.nullable(v.object({ lat: Lat, lon: Lon, name: Text(120) })), null),
  page: v.fallback(v.nullable(v.picklist(["notes", "licence"])), null),
});

export const Personal = v.object({
  near: v.pipe(Finite, v.minValue(0.1), v.maxValue(10)),
  walk: v.pipe(Finite, v.minValue(0.1), v.maxValue(10)),
  seen: v.object({ near: v.array(Finite), walk: v.array(Finite) }),
});

export const OwnLandmark = v.object({ cat: Text(20), x: Finite, y: Finite, name: v.fallback(Text(40), ""), gone: v.fallback(v.boolean(), false), n: Count, own: v.literal(true) });

// ---------------------------------------------------------------- the open line: strangers can send anything
const Stamp = { from: Text(24), role: v.picklist(["desk", "caller"]), n: Count, t: Finite };
export const LineMessage = v.variant("type", [
  v.object({ type: v.literal("hello"), ...Stamp }),
  v.object({ type: v.literal("here"), ...Stamp }),
  v.object({ type: v.literal("text"), text: Text(600), lang: v.optional(Lang), ...Stamp }),
  v.object({ type: v.literal("ask"), id: Text(120), text: Text(300), lang: v.optional(Lang), ...Stamp }),
  v.object({ type: v.literal("spot"), lat: Lat, lon: Lon, miss: v.pipe(Finite, v.minValue(0), v.maxValue(100000)), ...Stamp }),
  v.object({ type: v.literal("reply"), id: Text(120), yes: v.boolean(), lang: v.optional(Lang), ...Stamp }),
]);

// ---------------------------------------------------------------- other people's servers
const numeric = v.pipe(v.union([v.string(), v.number()]), v.transform(Number), v.finite());
export const NominatimReply = v.array(v.object({ name: v.optional(v.string()), display_name: v.string(), lat: numeric, lon: numeric }));
export const PhotonReply = v.object({ features: v.array(v.object({ properties: v.object({ name: v.optional(v.string()), city: v.optional(v.string()), country: v.optional(v.string()) }), geometry: v.object({ coordinates: v.tuple([Lon, Lat]) }) })) });
export const PlaceHit = v.object({ name: v.string(), place: v.string(), lat: Lat, lon: Lon });
export const WindReply = v.object({ current: v.object({ wind_speed_10m: Finite, wind_direction_10m: Finite }) });
// Overpass replies can run to megabytes; the envelope is checked here, each element as it is read, and nothing is taken out.
export const OverpassReply = v.object({ elements: v.array(v.looseObject({ type: v.picklist(["node", "way", "relation", "count", "area"]) })) });

// A world kept on the device. Old or damaged ones are dropped and fetched again.
export const KeptWorld = v.looseObject({ id: Text(80), name: v.string(), real: v.literal(true), w: Finite, h: Finite, lat: Lat, lon: Lon, roads: v.array(v.any()), water: v.array(v.any()), bridges: v.array(v.any()), buildings: v.array(v.any()), trees: v.array(v.any()), fields: v.array(v.any()), landmarks: v.array(v.looseObject({ id: v.string(), cat: v.string(), x: Finite, y: Finite, name: v.string() })), starts: v.array(v.any()) });

/** @typedef {v.InferOutput<typeof Case>} CaseT */
/** @typedef {v.InferOutput<typeof CaseInput>} CaseInputT */
/** @typedef {v.InferOutput<typeof Answer>} AnswerT */
/** @typedef {v.InferOutput<typeof Overrides>} OverridesT */
/** @typedef {v.InferOutput<typeof Settings>} SettingsT */
/** @typedef {v.InferOutput<typeof Link>} LinkT */
/** @typedef {v.InferOutput<typeof Personal>} PersonalT */
/** @typedef {v.InferOutput<typeof LineMessage>} LineMessageT */
/** @typedef {v.InferOutput<typeof PlaceHit>} PlaceHitT */
/** @typedef {v.InferOutput<typeof Step>} StepT */
/** @typedef {v.InferOutput<typeof Patch>} PatchT */

export class SchemaError extends Error {
  /** @param {string} what @param {string} where */
  constructor(what, where) { super(`${what} was not in the expected shape (${where})`); this.name = "SchemaError"; }
}

/**
 * Parse or throw something a person can read.
 * @template {v.GenericSchema} S
 * @param {S} schema @param {unknown} value @param {string} [what]
 * @returns {v.InferOutput<S>}
 */
export function check(schema, value, what = "The data") {
  const r = v.safeParse(schema, value);
  if (r.success) return r.output;
  const at = r.issues[0];
  throw new SchemaError(what, `${v.getDotPath(at) || "top level"}: ${at.message}`);
}

/**
 * Parse or fall back.
 * @template {v.GenericSchema} S
 * @param {S} schema @param {unknown} value @param {v.InferOutput<S>} fallback
 * @returns {v.InferOutput<S>}
 */
export function accept(schema, value, fallback) {
  const r = v.safeParse(schema, value);
  return r.success ? r.output : fallback;
}
