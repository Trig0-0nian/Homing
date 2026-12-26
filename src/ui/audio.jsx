// Wings, a landing, a clap, a telephone. All of it synthesised, none of it on until asked.
export class Sound {
  constructor() { this.on = false; this.ctx = null; }

  toggle(on) {
    this.on = on;
    if (on && !this.ctx) this.build();
    if (this.ctx) { this.ctx.resume?.(); this.master.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.08); }
  }

  build() {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    const c = (this.ctx = new C());
    this.master = c.createGain(); this.master.gain.value = 0; this.master.connect(c.destination);
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) { b = 0.86 * b + 0.14 * (Math.random() * 2 - 1); d[i] = b * 2.2; }
    this.noise = buf;
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    this.band = c.createBiquadFilter(); this.band.type = "bandpass"; this.band.frequency.value = 900; this.band.Q.value = 0.7;
    this.wings = c.createGain(); this.wings.gain.value = 0;
    // Two beats that drift against each other, so it reads as many wings and not one engine.
    const mix = c.createGain(); mix.gain.value = 0.6;
    for (const f of [9.3, 11.7]) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.value = 0.28; o.connect(g); g.connect(mix.gain); o.start(); }
    src.connect(this.band); this.band.connect(mix); mix.connect(this.wings); this.wings.connect(this.master); src.start();
  }

  flight(share, speed = 0.5) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime;
    this.wings.gain.setTargetAtTime(Math.min(0.3, share * 0.34), t, 0.12);
    this.band.frequency.setTargetAtTime(520 + 900 * speed, t, 0.2);
  }

  // Wheels on rail joints, heard only while a train is close.
  train(near) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime;
    if (near < 0.05) return;
    if (t > (this.nextClack || 0)) { this.nextClack = t + 0.34; this.burst(190, 0.12, 0.16 * near, 1.4); setTimeout(() => this.burst(170, 0.12, 0.13 * near, 1.4), 95); }
  }

  burst(freq, length, gain, q = 1.2) {
    if (!this.ctx || !this.on) return;
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    s.buffer = this.noise; f.type = "bandpass"; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + length);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + length);
  }

  tone(freq, at, length, gain) {
    if (!this.ctx || !this.on) return;
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
    o.type = "triangle"; o.frequency.value = freq; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0006, t + length);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + length + 0.02);
  }

  clap() { this.burst(1700, 0.16, 0.9); this.burst(700, 0.3, 0.4); }
  land() { this.burst(260, 0.22, 0.5, 2); this.tone(196, 0, 0.5, 0.1); this.tone(294, 0.06, 0.6, 0.08); }
  ring() { for (let i = 0; i < 6; i++) { this.tone(i % 2 ? 1180 : 940, i * 0.075, 0.16, 0.13); this.tone(i % 2 ? 1180 : 940, 0.75 + i * 0.075, 0.16, 0.13); } }
  tick() { this.burst(2400, 0.04, 0.22, 3); }
}
