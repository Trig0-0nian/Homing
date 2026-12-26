// @ts-check
// What the address bar knows. Everything read from a link is treated as written by a stranger.
import { Link, accept } from "../schema/index.jsx";

/** @typedef {import("../schema/index.jsx").LinkT} LinkT */
const EMPTY = /** @type {LinkT} */ ({ town: null, mode: null, say: null, answers: [], line: null, at: null, page: null });

/** @param {string} hash @returns {LinkT} */
export function parseLink(hash) {
  const raw = (hash || "").replace(/^#/, "");
  if (raw === "notes" || raw === "licence") return { ...EMPTY, page: raw };
  const q = new URLSearchParams(raw);
  const at = (q.get("at") || "").split(",");
  return accept(Link, {
    town: q.get("town") || null, mode: q.get("mode") || null, say: q.get("say"), line: q.get("line"), page: null,
    answers: (q.get("yn") || "").split("~").filter(Boolean).map((s) => ({ yes: s[0] === "y", id: s.slice(1) })),
    at: at.length === 2 && at[0] ? { lat: Number(at[0]), lon: Number(at[1]), name: q.get("name") || "Shared place" } : null,
  }, EMPTY);
}

/**
 * @param {{ town: { id: string, name: string, real?: boolean, lat: number, lon: number }, mode: string, say: string, answers: { id: string, yes: boolean }[] }} s
 */
export function writeLink({ town, mode, say, answers }) {
  const q = new URLSearchParams();
  if (town.real) { q.set("at", `${town.lat.toFixed(5)},${town.lon.toFixed(5)}`); q.set("name", town.name); } else q.set("town", town.id);
  if (mode !== "say") q.set("mode", mode);
  if (say) q.set("say", say);
  if (answers.length) q.set("yn", answers.map((a) => (a.yes ? "y" : "n") + a.id).join("~"));
  return "#" + q.toString();
}
