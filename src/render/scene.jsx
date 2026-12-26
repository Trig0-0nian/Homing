// WebGL2 painter. Order matters: ground, odds wash, shadows (stencilled so they never
// double up), route, solids, bird shadows, birds.

import { buildGround, buildSolids, buildVan, Flat } from "./mesh.jsx";
import { lifeMeshes } from "./life.jsx";
import { C, THEMES, paletteArray } from "./theme.jsx";

const HEAD = "#version 300 es\nprecision highp float;\n";
const FLAT_V = HEAD + `layout(location=0) in vec3 a; uniform mat4 M; uniform vec3 P[20]; out vec3 c;
void main(){ c=P[int(a.z+.5)]; gl_Position=M*vec4(a.xy,0.,1.); }`;
const FLAT_F = HEAD + `in vec3 c; out vec4 o; void main(){ o=vec4(c,1.); }`;
const SOLID_V = HEAD + `layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in float k;
uniform mat4 M; uniform vec3 P[20]; uniform vec3 sun; uniform vec3 shade; uniform vec4 place; uniform float grow; uniform float size; out vec3 c; out vec3 wall; out float house;
void main(){ float cs=cos(place.z), sn=sin(place.z); vec3 r=p*size; vec3 q=vec3(r.x*cs-r.y*sn+place.x,r.x*sn+r.y*cs+place.y,r.z*grow+place.w); vec3 m=vec3(n.x*cs-n.y*sn,n.x*sn+n.y*cs,n.z);
 float l=n.z>.9?1.:smoothstep(-.25,.75,dot(m,sun)); vec3 b=P[int(k+.5)]; c=mix(b*shade,b,l);
 wall=vec3(dot(q.xy,vec2(-m.y,m.x)),q.z,dot(q.xy,m.xy)); house=(k>8.5&&k<12.5&&m.z<.5)?1.:0.; gl_Position=M*vec4(q,1.); }`;
// Windows: one in three is lit, chosen by where it is. They fade to an even glow when too small to see.
const SOLID_F = HEAD + `in vec3 c; in vec3 wall; in float house; out vec4 o; uniform float lamps; uniform vec3 lamp;
float hash(vec3 v){ return fract(sin(dot(v,vec3(12.99,78.23,37.72)))*43758.5453); }
void main(){ vec3 k=c; if(lamps>0.&&house>.5){ vec2 g=vec2(wall.x/3.4,wall.y/4.1); vec2 w=fwidth(g)+1e-4; vec2 f=fract(g); vec2 e=smoothstep(vec2(.28,.3)-w,vec2(.28,.3)+w,f)*(1.-smoothstep(vec2(.66,.74)-w,vec2(.66,.74)+w,f));
 float on=step(.66,hash(vec3(floor(g),floor(wall.z*.5)))); float near=1.-smoothstep(.35,1.1,max(w.x,w.y)); k=mix(k,lamp,lamps*mix(.07,e.x*e.y*on,near)); } o=vec4(k,1.); }`;
const SHADOW_V = HEAD + `layout(location=0) in vec3 p; uniform mat4 M; uniform vec2 lean; uniform vec4 place; uniform float grow; uniform float size;
void main(){ float cs=cos(place.z), sn=sin(place.z); vec3 r=p*size; vec3 q=vec3(r.x*cs-r.y*sn+place.x,r.x*sn+r.y*cs+place.y,r.z*grow+place.w); gl_Position=M*vec4(q.xy+lean*q.z,0.,1.); }`;
const SHADOW_F = HEAD + `uniform vec4 tint; out vec4 o; void main(){ o=tint; }`;
const WASH_V = HEAD + `layout(location=0) in vec2 a; uniform mat4 M; uniform vec4 box; out vec2 u; void main(){ u=a; gl_Position=M*vec4(mix(box.xy,box.zw,a),0.,1.); }`;
const WASH_F = HEAD + `in vec2 u; out vec4 o; uniform sampler2D t; uniform vec3 tint; uniform float amount; uniform float edge;
void main(){ vec4 s=texture(t,u); float v=s.r*7.; float w=fwidth(v)+1e-4; float f=fract(v);
 float line=(1.-smoothstep(0.,w*1.6,min(f,1.-f)))*step(.45,v); float band=floor(v)/7.;
 float e=s.g; float ew=fwidth(e)+1e-4; float rim=(1.-smoothstep(ew*.9,ew*2.1,abs(e-.5)))*edge;
 float a=max((band*.5+line*.55)*amount, rim); o=vec4(tint,1.)*a; }`;
const BIRD_V = HEAD + `layout(location=0) in vec4 b; layout(location=1) in vec3 pos; layout(location=2) in vec4 how;
uniform mat4 M; uniform float size; uniform vec2 lean; uniform float flatten; uniform vec3 coats[3]; out vec4 c; uniform vec4 tint;
void main(){ float fold=how.z, beat=sin(how.y+b.x*1.1); float span=mix(1.,.36,fold); float lift=beat*.8*(1.-fold);
 float side=b.y; vec3 q=vec3(b.x*mix(1.,.82,fold), side*span*(1.-.28*abs(lift)), abs(side)*lift);
 float g=size*mix(1.,.8,fold); q*=g; float s=sin(how.x), k=cos(how.x);
 vec3 w=vec3(q.x*k-q.y*s,q.x*s+q.y*k,q.z)+pos;
 if(flatten>.5){ w=vec3(w.xy+lean*w.z*1.,.0); c=tint*(1.-.45*clamp(pos.z/130.,0.,1.)); }
 else { vec3 coat=coats[int(how.w+.5)]; c=vec4(mix(coat,coat*b.z,1.),1.); }
 gl_Position=M*vec4(w,1.); if(flatten<.5) gl_Position.z-=.004; }`;
const BIRD_F = HEAD + `in vec4 c; out vec4 o; void main(){ o=c; }`;

export class Scene {
  constructor(canvas) {
    const gl = canvas.getContext("webgl2", { antialias: true, stencil: true, alpha: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("webgl2");
    this.gl = gl; this.canvas = canvas;
    this.theme = THEMES.day;
    this.prog = {
      flat: this.program(FLAT_V, FLAT_F), solid: this.program(SOLID_V, SOLID_F), shadow: this.program(SHADOW_V, SHADOW_F),
      wash: this.program(WASH_V, WASH_F), bird: this.program(BIRD_V, BIRD_F),
    };
    this.ground = this.vao([[0, 3]]); this.solid = this.vao([[0, 3], [1, 3], [2, 1]]); this.van = this.vao([[0, 3], [1, 3], [2, 1]]); this.route = this.vao([[0, 3]], true);
    this.fill(this.van, buildVan(), 7);
    this.life = {};
    for (const [k, d] of Object.entries(lifeMeshes())) { this.life[k] = this.vao([[0, 3], [1, 3], [2, 1]]); this.fill(this.life[k], d, 7); }
    this.movers = [];
    this.quad = this.vao([[0, 2]]); this.fill(this.quad, new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]), 2);
    this.tex = gl.createTexture();
    this.wash = 0; this.edge = 0; this.grow = 1;
    this.sun = [0.55, -0.35, 0.75]; this.lean = [-0.62, 0.42];
    this.vans = [];
    this.birds();
  }

  program(vs, fs) {
    const { gl } = this, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const at = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name.replace("[0]", ""); at[name] = gl.getUniformLocation(p, name); }
    return { p, at };
  }

  vao(attrs, dynamic = false) {
    const { gl } = this, vao = gl.createVertexArray(), buf = gl.createBuffer();
    const stride = attrs.reduce((s, a) => s + a[1], 0) * 4;
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    let off = 0;
    for (const [loc, n] of attrs) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride, off); off += n * 4; }
    gl.bindVertexArray(null);
    return { vao, buf, count: 0, dynamic };
  }

  fill(m, data, size) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, m.buf); gl.bufferData(gl.ARRAY_BUFFER, data, m.dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    m.count = data.length / size;
  }

  birds() {
    const { gl } = this;
    // x along the body, y across, z a brightness. Two wings, a body and a tail.
    const v = [];
    const tri = (a, b, c) => { for (const p of [a, b, c]) v.push(p[0], p[1], p[2], 0); };
    for (const s of [1, -1]) { tri([0.34, 0.06 * s, 1], [-0.16, 0.05 * s, 1], [-0.12, 1 * s, 1.35]); tri([0.34, 0.06 * s, 1], [-0.12, 1 * s, 1.35], [0.2, 0.62 * s, 1.15]); }
    tri([0.66, 0, 0.9], [-0.3, 0.14, 0.9], [-0.3, -0.14, 0.9]); tri([-0.22, 0, 1], [-0.72, 0.2, 1.2], [-0.72, -0.2, 1.2]);
    this.bird = { vao: gl.createVertexArray(), shape: gl.createBuffer(), inst: gl.createBuffer(), count: v.length / 4 };
    gl.bindVertexArray(this.bird.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bird.shape); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bird.inst);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 28, 12); gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);
  }

  setTheme(name) { this.theme = THEMES[name] || THEMES.day; this.pal = null; }

  load(world, meshes) {
    this.world = world;
    this.fill(this.ground, meshes?.flat || buildGround(world), 3);
    this.fill(this.solid, meshes?.solid || buildSolids(world), 7);
    this.route.count = 0; this.vans = []; this.wash = 0; this.edge = 0;
    this.box = [-world.w / 2, -world.h / 2, world.w / 2, world.h / 2];
  }

  setSun(azimuth, elevation) {
    const e = Math.max(0.42, Math.min(1.1, elevation)), a = Math.PI / 2 - azimuth;
    const h = Math.cos(e);
    this.sun = [Math.cos(a) * h, Math.sin(a) * h, Math.sin(e)];
    const l = Math.min(1.5, 1 / Math.tan(e));
    this.lean = [-Math.cos(a) * l, -Math.sin(a) * l];
  }

  // r: a surface to show as contour bands, g: 0.5 where the outline should run.
  setOdds(nx, ny, surface, rim) {
    const { gl } = this, d = new Uint8Array(nx * ny * 2);
    for (let i = 0; i < nx * ny; i++) { d[i * 2] = surface ? Math.min(255, surface[i] * 255) : 0; d[i * 2 + 1] = rim ? Math.min(255, rim[i] * 255) : 0; }
    gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, nx, ny, 0, gl.RG, gl.UNSIGNED_BYTE, d);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.hasOdds = true;
  }

  setRoute(paths) {
    const f = new Flat();
    for (const { pts, dash, k = C.trim, w = 3.4 } of paths) dash ? f.dashes(pts, w, 7, 5, k) : f.line(pts, w, k);
    this.fill(this.route, f.data(), 3);
  }

  resize(w, h, dpr) {
    const W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
  }

  draw(camera, flock) {
    const { gl, prog, theme } = this;
    if (gl.isContextLost()) return;
    const M = camera.matrix(), P = (this.pal ||= paletteArray(theme));
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(P[0], P[1], P[2], 1); gl.clearStencil(0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);

    const use = (p) => { gl.useProgram(p.p); gl.uniformMatrix4fv(p.at.M, false, M); return p.at; };
    let u = use(prog.flat);
    gl.uniform3fv(u.P, P);
    gl.bindVertexArray(this.ground.vao); gl.drawArrays(gl.TRIANGLES, 0, this.ground.count);

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (this.hasOdds && (this.wash > 0.01 || this.edge > 0.01)) {
      u = use(prog.wash);
      gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(u.t, 0);
      gl.uniform4f(u.box, ...this.box); gl.uniform3f(u.tint, ...theme.wash); gl.uniform1f(u.amount, this.wash); gl.uniform1f(u.edge, this.edge);
      gl.bindVertexArray(this.quad.vao); gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
    const [sr, sg, sb, sa] = theme.cast;
    u = use(prog.shadow);
    gl.uniform4f(u.tint, sr * sa, sg * sa, sb * sa, sa); gl.uniform2f(u.lean, ...this.lean);
    gl.uniform4f(u.place, 0, 0, 0, 0); gl.uniform1f(u.grow, this.grow); gl.uniform1f(u.size, 1);
    gl.bindVertexArray(this.solid.vao); gl.drawArrays(gl.TRIANGLES, 0, this.solid.count);
    gl.uniform1f(u.grow, 1);
    this.moving(u);
    gl.disable(gl.STENCIL_TEST);

    if (this.route.count) { u = use(prog.flat); gl.uniform3fv(u.P, P); gl.bindVertexArray(this.route.vao); gl.drawArrays(gl.TRIANGLES, 0, this.route.count); }

    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    u = use(prog.solid);
    gl.uniform3fv(u.P, P); gl.uniform3f(u.sun, ...this.sun); gl.uniform3f(u.shade, ...theme.shade); gl.uniform1f(u.lamps, theme.lamps); gl.uniform3f(u.lamp, ...theme.lamp);
    gl.uniform4f(u.place, 0, 0, 0, 0); gl.uniform1f(u.grow, this.grow); gl.uniform1f(u.size, 1);
    gl.bindVertexArray(this.solid.vao); gl.drawArrays(gl.TRIANGLES, 0, this.solid.count);
    gl.uniform1f(u.grow, 1);
    this.moving(u);

    // The outline again, faintly, over the roofs, so it reads as one line around the block.
    if (this.hasOdds && this.edge > 0.01) {
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      u = use(prog.wash);
      gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(u.t, 0);
      gl.uniform4f(u.box, ...this.box); gl.uniform3f(u.tint, ...theme.wash); gl.uniform1f(u.amount, 0); gl.uniform1f(u.edge, this.edge * 0.42);
      gl.bindVertexArray(this.quad.vao); gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    }

    if (flock) this.drawFlock(use, camera, flock, theme);
    gl.bindVertexArray(null);
  }

  moving(u) {
    const { gl } = this;
    if (u.lamps) gl.uniform1f(u.lamps, 0);
    for (const m of [...this.vans, ...this.movers]) {
      const mesh = m.mesh ? this.life[m.mesh] : this.van;
      gl.uniform4f(u.place, m.x, m.y, m.a, m.z || 0); gl.uniform1f(u.size, m.scale || 1);
      gl.bindVertexArray(mesh.vao); gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    }
    gl.uniform1f(u.size, 1);
  }

  drawFlock(use, camera, flock, theme) {
    const { gl } = this, n = flock.n;
    if (!this.inst || this.inst.length !== n * 7) this.inst = new Float32Array(n * 7);
    const d = this.inst;
    for (let i = 0, o = 0; i < n; i++) {
      d[o++] = flock.x[i]; d[o++] = flock.y[i]; d[o++] = flock.z[i] * 1.35 + 0.8;
      d[o++] = flock.head[i]; d[o++] = flock.phase[i]; d[o++] = flock.fold[i]; d[o++] = flock.coat[i];
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bird.inst); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
    const u = use(this.prog.bird), P = this.pal, k = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    gl.uniform1f(u.size, 4.3 / Math.pow(camera.zoom, 0.52)); gl.uniform2f(u.lean, ...this.lean);
    gl.uniform3fv(u.coats, theme.coats.flatMap((n) => k(C[n])));
    const [r, g, b, a] = theme.cast;
    gl.uniform4f(u.tint, r * a * 0.8, g * a * 0.8, b * a * 0.8, a * 0.8);
    gl.bindVertexArray(this.bird.vao);
    gl.enable(gl.BLEND); gl.depthMask(false);
    gl.uniform1f(u.flatten, 1); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.bird.count, n);
    gl.disable(gl.BLEND); gl.depthMask(true);
    gl.uniform1f(u.flatten, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.bird.count, n);
  }
}

// Where the sun stands right now over the town. Good to about a degree, plenty for shadows.
export function sunAt(date, lat, lon) {
  const days = date.getTime() / 86400000 - 10957.5, rad = Math.PI / 180;
  const g = (357.529 + 0.98560028 * days) * rad, q = 280.459 + 0.98564736 * days;
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, e = 23.439 * rad;
  const dec = Math.asin(Math.sin(e) * Math.sin(l)), ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
  const h = ((18.697374558 + 24.06570982441908 * days) * 15 + lon) * rad - ra, p = lat * rad;
  return { elevation: Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(h)), azimuth: Math.atan2(-Math.sin(h), Math.cos(p) * Math.tan(dec) - Math.sin(p) * Math.cos(h)) };
}
