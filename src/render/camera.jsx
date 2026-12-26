// Parallel projection from a high corner, on springs. No vanishing point: a metre is a
// metre everywhere on the map, which is the whole reason to draw it this way.

import { clamp } from "../engine/geometry.jsx";

export class Camera {
  constructor() {
    this.at = { x: 0, y: 0, zoom: Math.log(0.9), yaw: -0.32 };
    this.to = { ...this.at };
    this.v = { x: 0, y: 0, zoom: 0, yaw: 0 };
    this.pitch = 0.92;
    this.w = 1; this.h = 1; this.shiftX = 0; this.shiftY = 0;
    this.glide = [0, 0]; this.held = false; this.bounds = [640, 430];
  }

  get zoom() { return Math.exp(this.at.zoom); }

  size(w, h, shiftX, shiftY) { this.w = w; this.h = h; this.shiftX = shiftX; this.shiftY = shiftY; }

  step(dt, stiff = 26) {
    if (!this.held && Math.hypot(...this.glide) > 1) {
      this.to.x += this.glide[0] * dt; this.to.y += this.glide[1] * dt;
      const k = Math.exp(-4 * dt); this.glide[0] *= k; this.glide[1] *= k;
    }
    this.to.x = clamp(this.to.x, -this.bounds[0], this.bounds[0]); this.to.y = clamp(this.to.y, -this.bounds[1], this.bounds[1]);
    this.to.zoom = clamp(this.to.zoom, Math.log(0.42), Math.log(6));
    const s = this.held ? 260 : stiff, c = 2 * Math.sqrt(s);
    const steps = Math.max(1, Math.ceil(dt / 0.012)), h = dt / steps;
    for (let n = 0; n < steps; n++) for (const k of ["x", "y", "zoom", "yaw"]) {
      this.v[k] += ((this.to[k] - this.at[k]) * s - this.v[k] * c) * h;
      this.at[k] += this.v[k] * h;
    }
  }

  snap() { this.at = { ...this.to }; this.v = { x: 0, y: 0, zoom: 0, yaw: 0 }; }

  project(x, y, z = 0) {
    const c = Math.cos(this.at.yaw), s = Math.sin(this.at.yaw), k = this.zoom;
    const dx = x - this.at.x, dy = y - this.at.y;
    const u = dx * c - dy * s, v = dx * s + dy * c;
    return [this.w / 2 + this.shiftX + u * k, this.h / 2 + this.shiftY - (v * Math.sin(this.pitch) + z * Math.cos(this.pitch)) * k];
  }

  unproject(px, py) {
    const c = Math.cos(this.at.yaw), s = Math.sin(this.at.yaw), k = this.zoom;
    const u = (px - this.w / 2 - this.shiftX) / k, v = -(py - this.h / 2 - this.shiftY) / k / Math.sin(this.pitch);
    return [this.at.x + u * c + v * s, this.at.y - u * s + v * c];
  }

  // Column-major clip matrix for the shaders.
  matrix() {
    const c = Math.cos(this.at.yaw), s = Math.sin(this.at.yaw), k = this.zoom;
    const sp = Math.sin(this.pitch), cp = Math.cos(this.pitch);
    const X = (2 * k) / this.w, Y = (2 * k) / this.h, D = 1 / 5000;
    const ox = (2 * this.shiftX) / this.w, oy = (-2 * this.shiftY) / this.h;
    const { x, y } = this.at;
    const tx = -(x * c - y * s), ty = -(x * s + y * c);
    return new Float32Array([
      c * X, s * sp * Y, s * cp * D, 0,
      -s * X, c * sp * Y, c * cp * D, 0,
      0, cp * Y, -sp * D, 0,
      tx * X + ox, ty * sp * Y + oy, ty * cp * D, 1,
    ]);
  }

  // Frame a box of ground (metres) inside the free part of the screen.
  frame(x0, y0, x1, y1, room = 0.62, most = 3.4) {
    const c = Math.cos(this.to.yaw), s = Math.sin(this.to.yaw);
    let u = 1, v = 1;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) {
      u = Math.max(u, Math.abs((x - cx) * c - (y - cy) * s)); v = Math.max(v, Math.abs((x - cx) * s + (y - cy) * c) * Math.sin(this.pitch));
    }
    const freeW = this.w / 2 - Math.abs(this.shiftX), freeH = this.h / 2 - Math.abs(this.shiftY);
    this.to.x = cx; this.to.y = cy; this.glide = [0, 0];
    this.to.zoom = Math.log(Math.min(most, (room * freeW) / u, (room * freeH) / v));
  }
}
