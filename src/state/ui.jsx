// @ts-check
// What is on screen this second. Never saved, never in a link.
import { store } from "./store.jsx";

/** @typedef {{ name: string, with?: any } | null} DrawerState */
export const drawer = store(/** @type {DrawerState} */ (null));
export const palette = store(false);
export const online = store(typeof navigator === "undefined" ? true : navigator.onLine !== false);
if (typeof addEventListener === "function") for (const e of ["online", "offline"]) addEventListener(e, () => online.set(e === "online"));
