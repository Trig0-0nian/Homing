// @ts-check
// The page's side of the conversation: promises out, one job at a time, newest wins.
// If the worker dies it can be started again and handed the same town.

import { store } from "../state/store.jsx";

/** @typedef {import("./protocol.jsx").BrainApi} Api */
/** @typedef {{ id: number, method: string, args: any, latest?: string, ok: (v: any) => void, no: (e: any) => void, sent?: number }} Job */

export class Stale extends Error { constructor() { super("A newer request took over"); this.name = "Stale"; } }
const PATIENCE = 25000;

export class BrainClient {
  /** @param {string} source The worker's code, carried inside the page so one file is enough. */
  constructor(source) {
    this.source = source;
    /** @type {Job[]} */ this.queue = [];
    /** @type {Job | null} */ this.busy = null;
    this.n = 0;
    /** @type {any} */ this.town = null;
    this.state = store(/** @type {{ is: "starting" | "ready" | "failed", why?: string, where?: "worker" | "page" }} */ ({ is: "starting" }));
    this.start();
  }

  start() {
    this.state.set({ is: "starting" });
    try {
      if (new URLSearchParams(location.search).has("noworker")) throw new Error("asked for none");
      const url = URL.createObjectURL(new Blob([this.source], { type: "text/javascript" }));
      const w = (this.worker = new Worker(url));
      w.onmessage = ({ data }) => {
        if (data.hello) { URL.revokeObjectURL(url); this.where = "worker"; this.state.set({ is: "ready", where: "worker" }); this.next(); return; }
        const job = this.busy;
        if (!job || job.id !== data.id) return;
        this.busy = null;
        if (data.error) job.no(new Error(data.error)); else job.ok(data.out);
        this.next();
      };
      w.onerror = (e) => { e.preventDefault?.(); if (this.where === "worker") this.fail(e.message || "The worker stopped"); else this.inPage(); };
    } catch { this.inPage(); }
  }

  // Some browsers won't start a worker from a file on disk. Then the same code runs here.
  inPage() {
    try {
      this.worker = undefined;
      if (!(/** @type {any} */ (self).HomingBrain)) (0, eval)(this.source);
      this.local = /** @type {any} */ (self).HomingBrain;
      this.where = "page";
      this.state.set({ is: "ready", where: "page" });
      this.next();
    } catch (e) { this.fail(String(/** @type {any} */ (e)?.message || e)); }
  }

  /** @param {string} why */
  fail(why) {
    this.worker?.terminate(); this.where = undefined;
    const lost = [this.busy, ...this.queue].filter(Boolean);
    this.busy = null; this.queue = [];
    for (const j of lost) /** @type {Job} */ (j).no(new Error(why));
    this.state.set({ is: "failed", why });
  }

  restart() { this.worker?.terminate(); this.where = undefined; this.busy = null; this.queue = []; this.start(); return this.town ? this.ask("load", this.town) : Promise.resolve(null); }

  /**
   * @template {keyof Api} K
   * @param {K} method @param {Parameters<Api[K]>[0]} args
   * @param {string} [latest] Requests that share this name replace each other while waiting.
   * @returns {Promise<ReturnType<Api[K]>>}
   */
  ask(method, args, latest) {
    if (method === "load") { this.town = args; for (const j of this.queue.splice(0)) j.no(new Stale()); }
    if (latest) { const i = this.queue.findIndex((j) => j.latest === latest); if (i >= 0) this.queue.splice(i, 1)[0].no(new Stale()); }
    return new Promise((ok, no) => { this.queue.push({ id: ++this.n, method, args, latest, ok, no }); this.next(); });
  }

  next() {
    if (this.busy || !this.queue.length || this.state.get().is !== "ready") return;
    const job = /** @type {Job} */ (this.queue.shift());
    this.busy = job;
    if (this.worker) {
      this.worker.postMessage({ id: job.id, method: job.method, args: job.args });
      setTimeout(() => { if (this.busy === job) this.fail("It took too long to answer"); }, PATIENCE);
      return;
    }
    setTimeout(() => {
      try { job.ok(this.local.handle(job.method, job.args)); } catch (e) { job.no(e); }
      if (this.busy === job) this.busy = null;
      if (job.method === "load") { const warm = () => { if (this.local.warm()) setTimeout(warm, 40); }; setTimeout(warm, 300); }
      this.next();
    }, 0);
  }
}
/** Swallow "a newer request took over", pass everything else on. @param {any} e */
export const unlessStale = (e) => { if (!(e instanceof Stale)) throw e; };
