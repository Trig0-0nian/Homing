// An open line between two browsers: one person describes, the other watches the flock.
// Messages are sealed with AES-GCM before they leave; the key lives after the # in the link,
// which browsers never send to a server. The relay is a public MQTT broker and sees only noise.
// Two tabs of the same browser also find each other directly, with no network at all.

import { LineMessage, accept } from "../schema/index.jsx";

const RELAYS = ["wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt", "wss://test.mosquitto.org:8081/mqtt"];
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (b) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const un64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export const newKey = () => b64(crypto.getRandomValues(new Uint8Array(16)));

// ---- the six MQTT 3.1.1 packets this needs
const str = (s) => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
const packet = (type, body) => { let n = body.length; const len = []; do { let d = n % 128; n = Math.floor(n / 128); if (n) d |= 128; len.push(d); } while (n); return new Uint8Array([type, ...len, ...body]); };
const CONNECT = (id) => packet(0x10, [...str("MQTT"), 4, 2, 0, 45, ...str(id)]);
const SUBSCRIBE = (topic) => packet(0x82, [0, 1, ...str(topic), 0]);
const PUBLISH = (topic, data) => packet(0x30, [...str(topic), ...data]);
const PING = new Uint8Array([0xc0, 0]);

export class Line {
  constructor(key, role, { relays = RELAYS, onMessage = () => {}, onState = () => {} } = {}) {
    Object.assign(this, { key, role, relays, onMessage, onState });
    this.id = b64(crypto.getRandomValues(new Uint8Array(6)));
    this.state = "opening"; this.n = 0; this.at = 0; this.seen = new Set(); this.closed = false;
  }

  async open() {
    const raw = un64(this.key);
    this.secret = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode("room:" + this.key)));
    this.topic = "homing/" + b64(h.slice(0, 12));
    try { this.tab = new BroadcastChannel(this.topic); this.tab.onmessage = (e) => this.take(new Uint8Array(e.data), true); } catch { this.tab = null; }
    this.dial(); this.send({ type: "hello" });
    this.pulse = setInterval(() => { this.send({ type: "here" }); if (this.ready) this.ws.send(PING); }, 12000);
    return this;
  }

  // Two pages in one browser talk directly, so a dead relay doesn't mean a dead line.
  set(state) { if (this.near && state !== "talking") return; if (state !== this.state) { this.state = state; this.onState(state); } }

  dial() {
    if (this.closed || (typeof navigator !== "undefined" && navigator.onLine === false)) { this.set("offline"); return this.again(); }
    let ws;
    try { ws = new WebSocket(this.relays[this.at % this.relays.length], "mqtt"); } catch { return this.again(); }
    this.ws = ws; ws.binaryType = "arraybuffer";
    let buf = new Uint8Array(0);
    const late = setTimeout(() => ws.close(), 7000);
    ws.onopen = () => ws.send(CONNECT("homing-" + this.id));
    ws.onmessage = (e) => {
      const more = new Uint8Array(e.data), all = new Uint8Array(buf.length + more.length);
      all.set(buf); all.set(more, buf.length); buf = all;
      for (;;) {
        let i = 1, len = 0, mul = 1, whole = false;
        while (i < buf.length && i < 5) { const d = buf[i++]; len += (d & 127) * mul; mul *= 128; if (!(d & 128)) { whole = true; break; } }
        if (!whole || buf.length < i + len) break;
        const type = buf[0] >> 4, body = buf.slice(i, i + len);
        buf = buf.slice(i + len);
        if (type === 2) { if (body[1] !== 0) { ws.close(); return; } ws.send(SUBSCRIBE(this.topic)); }
        else if (type === 9) { clearTimeout(late); this.ready = true; this.tries = 0; this.set("waiting"); this.send({ type: "hello" }); }
        else if (type === 3) this.take(body.slice(2 + (body[0] << 8) + body[1]));
      }
    };
    ws.onclose = () => { clearTimeout(late); this.ready = false; if (!this.closed) { this.at++; this.again(); } };
    ws.onerror = () => {};
  }

  again() {
    if (this.closed) return;
    this.tries = (this.tries || 0) + 1;
    if (this.tries > this.relays.length) this.set("offline");
    clearTimeout(this.retry); this.retry = setTimeout(() => this.dial(), Math.min(15000, 900 * this.tries));
  }

  async send(msg) {
    if (!this.secret) return;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const body = enc.encode(JSON.stringify({ ...msg, from: this.id, role: this.role, n: ++this.n, t: Date.now() }));
    const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, this.secret, body));
    const out = new Uint8Array(12 + sealed.length); out.set(iv); out.set(sealed, 12);
    this.tab?.postMessage(out.buffer.slice(0));
    if (this.ready) this.ws.send(PUBLISH(this.topic, out));
  }

  async take(bytes, direct = false) {
    let m;
    if (bytes.length > 8192) return;
    try { m = accept(LineMessage, JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, this.secret, bytes.slice(12)))), null); } catch { return; }
    if (!m) return; // sealed with the right key, but not a message this app sends
    if (m.from === this.id || m.role === this.role || this.seen.has(m.from + m.n)) return;
    this.seen.add(m.from + m.n);
    if (this.seen.size > 600) this.seen = new Set([...this.seen].slice(-200));
    this.near = direct || this.near; this.set("talking");
    if (m.type === "hello") this.send({ type: "here" });
    clearTimeout(this.quiet); this.quiet = setTimeout(() => { this.near = false; this.set(this.ready ? "waiting" : "offline"); }, 30000);
    this.onMessage(m);
  }

  close() { this.closed = true; clearInterval(this.pulse); clearTimeout(this.retry); clearTimeout(this.quiet); this.ws?.close(); this.tab?.close(); }
}
