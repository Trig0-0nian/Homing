// @ts-check
import { Personal, Settings, accept } from "../schema/index.jsx";
import { readKey, store, writeKey } from "./store.jsx";
import { emptyPersonal } from "../engine/personal.jsx";

const saved = readKey("settings");
export const settings = store(accept(Settings, saved && typeof saved === "object" ? saved : {}, accept(Settings, {}, /** @type {any} */ (null))));
settings.watch((s) => writeKey("settings", s));

/** @param {Partial<import("../schema/index.jsx").SettingsT>} change */
export const change = (change) => settings.set((s) => accept(Settings, { ...s, ...change }, s));

export const personal = store(accept(Personal, readKey("personal"), emptyPersonal()));
personal.watch((p) => writeKey("personal", p));

/** Small per-device numbers: which call you are on, your best time. @param {string} key @param {number} fallback */
export const tally = (key, fallback) => { const n = readKey(key); return typeof n === "number" && Number.isFinite(n) ? n : fallback; };
