// Tiny dependency-free WebGL layer: flat-shaded colored triangles, one directional light, fog.

const VS = `
attribute vec3 aPos;
attribute vec3 aNor;
attribute vec4 aCol;
uniform mat4 uVP;
uniform vec3 uEye;
uniform vec3 uLight;
uniform float uMode;
uniform vec2 uFog;
varying vec3 vCol;
varying float vA;
varying float vFog;
void main() {
  gl_Position = uVP * vec4(aPos, 1.0);
  float d = max(dot(aNor, uLight), 0.0);
  float hemi = 0.5 + 0.5 * aNor.y;
  vec3 lit = aCol.rgb * (0.5 + 0.55 * d) * (0.88 + 0.12 * hemi);
  if (uMode < 0.5) { lit = mix(lit, aCol.rgb * 1.1, aCol.a); vA = 1.0; }
  else { vA = aCol.a; }
  vCol = lit;
  float dist = length(aPos - uEye);
  vFog = clamp((dist - uFog.x) / (uFog.y - uFog.x), 0.0, 0.85);
}`;

const FS = `
precision mediump float;
uniform vec3 uFogCol;
varying vec3 vCol;
varying float vA;
varying float vFog;
void main() {
  gl_FragColor = vec4(mix(vCol, uFogCol, vFog), vA);
}`;

export const FLOATS = 10; // pos3 nor3 col4

export class GL {
  constructor(canvas) {
    const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: false })
      || canvas.getContext('experimental-webgl');
    if (!gl) throw new Error('WebGL not available');
    this.gl = gl;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(p);
    gl.useProgram(p);
    this.prog = p;
    this.aPos = gl.getAttribLocation(p, 'aPos');
    this.aNor = gl.getAttribLocation(p, 'aNor');
    this.aCol = gl.getAttribLocation(p, 'aCol');
    this.u = {};
    for (const n of ['uVP', 'uEye', 'uLight', 'uMode', 'uFog', 'uFogCol']) this.u[n] = gl.getUniformLocation(p, n);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clearColor(0, 0, 0, 0);
    const L = [0.38, 0.82, 0.48];
    const l = Math.hypot(...L);
    gl.uniform3f(this.u.uLight, L[0] / l, L[1] / l, L[2] / l);
  }

  createBuffer() { return { buf: this.gl.createBuffer(), n: 0, cap: 0 }; }

  upload(b, mesh, dynamic) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
    const len = mesh.n * FLOATS;
    if (len > b.cap) {
      b.cap = Math.max(len, b.cap * 2);
      gl.bufferData(gl.ARRAY_BUFFER, b.cap * 4, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.data.subarray(0, len));
    b.n = mesh.n;
  }

  draw(b, transparent = false) {
    if (!b.n) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
    const st = FLOATS * 4;
    gl.enableVertexAttribArray(this.aPos);
    gl.vertexAttribPointer(this.aPos, 3, gl.FLOAT, false, st, 0);
    gl.enableVertexAttribArray(this.aNor);
    gl.vertexAttribPointer(this.aNor, 3, gl.FLOAT, false, st, 12);
    gl.enableVertexAttribArray(this.aCol);
    gl.vertexAttribPointer(this.aCol, 4, gl.FLOAT, false, st, 24);
    gl.uniform1f(this.u.uMode, transparent ? 1 : 0);
    if (transparent) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
    }
    gl.drawArrays(gl.TRIANGLES, 0, b.n);
    if (transparent) {
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    }
  }
}

// ---------- math (column-major mat4) ----------
export function perspective(fovy, aspect, near, far, shiftY = 0) {
  const f = 1 / Math.tan(fovy / 2);
  const m = new Float32Array(16);
  m[0] = f / aspect; m[5] = f;
  m[9] = -shiftY;
  m[10] = (far + near) / (near - far); m[11] = -1;
  m[14] = (2 * far * near) / (near - far);
  return m;
}

export function lookAt(e, t, up = [0, 1, 0]) {
  let zx = e[0] - t[0], zy = e[1] - t[1], zz = e[2] - t[2];
  let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  const m = new Float32Array(16);
  m[0] = xx; m[1] = yx; m[2] = zx;
  m[4] = xy; m[5] = yy; m[6] = zy;
  m[8] = xz; m[9] = yz; m[10] = zz;
  m[12] = -(xx * e[0] + xy * e[1] + xz * e[2]);
  m[13] = -(yx * e[0] + yy * e[1] + yz * e[2]);
  m[14] = -(zx * e[0] + zy * e[1] + zz * e[2]);
  m[15] = 1;
  return m;
}

export function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}

// ---------- poses: rotation about Z plus translation (all our moving parts rotate in the race plane) ----------
export const pose = (x = 0, y = 0, z = 0, a = 0) => ({ x, y, z, c: Math.cos(a), s: Math.sin(a) });
export function compose(p, lx, ly, lz = 0, a = 0) {
  const ca = Math.cos(a), sa = Math.sin(a);
  return {
    x: p.x + p.c * lx - p.s * ly,
    y: p.y + p.s * lx + p.c * ly,
    z: p.z + lz,
    c: p.c * ca - p.s * sa,
    s: p.s * ca + p.c * sa,
  };
}
const ID = pose();

// ---------- mesh builder ----------
export class Mesh {
  constructor(cap = 4096) {
    this.data = new Float32Array(cap * FLOATS);
    this.n = 0;
  }
  reset() { this.n = 0; }
  ensure(k) {
    if ((this.n + k) * FLOATS > this.data.length) {
      const d = new Float32Array(Math.max(this.data.length * 2, (this.n + k) * FLOATS));
      d.set(this.data);
      this.data = d;
    }
  }
  v(x, y, z, nx, ny, nz, c) {
    const d = this.data, o = this.n * FLOATS;
    d[o] = x; d[o + 1] = y; d[o + 2] = z;
    d[o + 3] = nx; d[o + 4] = ny; d[o + 5] = nz;
    d[o + 6] = c[0]; d[o + 7] = c[1]; d[o + 8] = c[2]; d[o + 9] = c.length > 3 ? c[3] : 0;
    this.n++;
  }
  // quad from 4 world points in counter-clockwise order (seen from the front)
  quad(p0, p1, p2, p3, c) {
    this.ensure(6);
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p3[0] - p0[0], vy = p3[1] - p0[1], vz = p3[2] - p0[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    this.v(...p0, nx, ny, nz, c); this.v(...p1, nx, ny, nz, c); this.v(...p2, nx, ny, nz, c);
    this.v(...p0, nx, ny, nz, c); this.v(...p2, nx, ny, nz, c); this.v(...p3, nx, ny, nz, c);
  }
  /**
   * Box with local center (cx,cy,cz) and half sizes, rotated/placed by pose p.
   * faces bitmask: 1 +x, 2 -x, 4 +y, 8 -y, 16 +z, 32 -z. Color c or per-face colors via c.top/c.side.
   */
  box(cx, cy, cz, hx, hy, hz, c, p = ID, faces = 63, a = 0) {
    this.ensure(36);
    const q = a ? compose(p, cx, cy, cz, a) : compose(p, cx, cy, cz);
    const P = (x, y, z) => [q.x + q.c * x - q.s * y, q.y + q.s * x + q.c * y, q.z + z];
    const top = c.top || c, side = c.side || c;
    const n = [
      [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], [hx, -hy, hz],
    ];
    if (faces & 1) this.quadN(P(hx, -hy, -hz), P(hx, hy, -hz), P(hx, hy, hz), P(hx, -hy, hz), q.c, q.s, 0, side);
    if (faces & 2) this.quadN(P(-hx, -hy, hz), P(-hx, hy, hz), P(-hx, hy, -hz), P(-hx, -hy, -hz), -q.c, -q.s, 0, side);
    if (faces & 4) this.quadN(P(-hx, hy, hz), P(hx, hy, hz), P(hx, hy, -hz), P(-hx, hy, -hz), -q.s, q.c, 0, top);
    if (faces & 8) this.quadN(P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, -hy, hz), P(-hx, -hy, hz), q.s, -q.c, 0, side);
    if (faces & 16) this.quadN(P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz), 0, 0, 1, c.front || side);
    if (faces & 32) this.quadN(P(hx, -hy, -hz), P(-hx, -hy, -hz), P(-hx, hy, -hz), P(hx, hy, -hz), 0, 0, -1, side);
    void n;
  }
  quadN(p0, p1, p2, p3, nx, ny, nz, c) {
    this.ensure(6);
    this.v(...p0, nx, ny, nz, c); this.v(...p1, nx, ny, nz, c); this.v(...p2, nx, ny, nz, c);
    this.v(...p0, nx, ny, nz, c); this.v(...p2, nx, ny, nz, c); this.v(...p3, nx, ny, nz, c);
  }
  // a beam between two local points (in the pose's XY plane)
  bar(p, x1, y1, x2, y2, half, hz, c, lz = 0, faces = 63) {
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    this.box((x1 + x2) / 2, (y1 + y2) / 2, lz, len / 2 + half * 0.5, half, hz, c, p, faces, Math.atan2(dy, dx));
  }
  // axis-aligned box spinning around the world Y axis (pickups)
  boxY(x, y, z, h, ang, c) {
    this.ensure(36);
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const P = (lx, ly, lz) => [x + ca * lx + sa * lz, y + ly, z - sa * lx + ca * lz];
    const N = (lx, lz) => [ca * lx + sa * lz, -sa * lx + ca * lz];
    let nn;
    nn = N(1, 0); this.quadN(P(h, -h, h), P(h, -h, -h), P(h, h, -h), P(h, h, h), nn[0], 0, nn[1], c);
    nn = N(-1, 0); this.quadN(P(-h, -h, -h), P(-h, -h, h), P(-h, h, h), P(-h, h, -h), nn[0], 0, nn[1], c);
    nn = N(0, 1); this.quadN(P(-h, -h, h), P(h, -h, h), P(h, h, h), P(-h, h, h), nn[0], 0, nn[1], c);
    nn = N(0, -1); this.quadN(P(h, -h, -h), P(-h, -h, -h), P(-h, h, -h), P(h, h, -h), nn[0], 0, nn[1], c);
    this.quadN(P(-h, h, h), P(h, h, h), P(h, h, -h), P(-h, h, -h), 0, 1, 0, c);
    this.quadN(P(-h, -h, -h), P(h, -h, -h), P(h, -h, h), P(-h, -h, h), 0, -1, 0, c);
  }
}

export const hex = (s, e = 0) => {
  const v = parseInt(s.slice(1), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255, e];
};
export const shade = (c, k) => [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k), c[3] || 0];
