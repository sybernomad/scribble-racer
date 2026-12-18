// 2.5D side-scrolling renderer: flat-shaded voxel-style track, toy vehicles, extruded wheels.
import { GL, Mesh, perspective, lookAt, mul, pose, hex, shade } from './gl.js';
import { buildVehicle, buildTire } from './vehicles.js';

export const HALF_W = 3.4; // half width of the track (z)
export const LANES = { p: 1.45, r: -1.45 };
const W = HALF_W;

export const THEMES = {
  meadow: { sky: ['#8fd8ff', '#eafaff'], fog: '#dff3ff', top: ['#86df5e', '#77d152'], dirt: ['#d1914f', '#c07f41'], far: '#93d96f', props: 'hills' },
  beach: { sky: ['#7fdcff', '#fff4d8'], fog: '#e8f7f5', top: ['#ffe28d', '#f8d679'], dirt: ['#f4bb60', '#e6a84e'], far: '#9fe3c9', props: 'palms' },
  desert: { sky: ['#ffd2a0', '#fff3df'], fog: '#ffedd2', top: ['#ffd56d', '#f6c658'], dirt: ['#eda24b', '#db8f3d'], far: '#f6cf87', props: 'pyramids' },
  snow: { sky: ['#b5ddff', '#f5faff'], fog: '#e9f3ff', top: ['#ffffff', '#e6f2ff'], dirt: ['#9fc6ea', '#8cb5dc'], far: '#dcebfb', props: 'peaks' },
  volcano: { sky: ['#ffaf98', '#ffe3c8'], fog: '#ffd9c6', top: ['#93788f', '#846981'], dirt: ['#5f4a64', '#523f57'], far: '#a7869b', props: 'volcanos' },
  sky: { sky: ['#bdaeff', '#ffe1f4'], fog: '#f2e4ff', top: ['#a6f1d7', '#92e6c9'], dirt: ['#c8a7ff', '#b694f3'], far: '#e6d6ff', props: 'clouds' },
};

const RAINBOW = ['#ff4d5e', '#ff9a3c', '#ffd93a', '#5bd66b', '#3cb6ff', '#8f6bff'].map((c) => hex(c));
const WHITE = hex('#ffffff'), BLACK = hex('#26262e');

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Renderer3D {
  constructor(canvas, overlay) {
    this.cv = canvas;
    this.overlay = overlay;
    this.g = new GL(canvas);
    this.bStatic = this.g.createBuffer();
    this.bStaticT = this.g.createBuffer();
    this.bDyn = this.g.createBuffer();
    this.bDynT = this.g.createBuffer();
    this.mDyn = new Mesh(20000);
    this.mDynT = new Mesh(4000);
    this.particles = [];
    this.reactions = [];
    this.cam = { x: 0, y: 0 };
    this.time = 0;
    this.track = null;
    this.vp = null;
  }

  resize(w, h, dpr, viewH) {
    this.w = w; this.h = h; this.dpr = dpr; this.viewH = viewH;
    this.cv.width = Math.round(w * dpr);
    this.cv.height = Math.round(h * dpr);
  }

  // ---------------- static world ----------------
  setTrack(track) {
    if (this.track === track) return;
    this.track = track;
    const th = THEMES[track.level.theme] || THEMES.meadow;
    this.theme = th;
    this.fogCol = hex(th.fog);
    this.cv.style.background = `linear-gradient(${th.sky[0]}, ${th.sky[1]} 70%)`;
    const M = new Mesh(60000), T = new Mesh(4000);
    const P = track.pts;
    const R = rng(track.pts.length * 31 + 7);
    const top = th.top.map((c) => hex(c)), dirt = th.dirt.map((c) => hex(c));
    const airs = track.zones.filter((z) => z.type === 'air');
    const inAir = (x) => airs.some((z) => x > z.x0 + 1 && x < z.x1 - 1);
    let base = Infinity;
    for (const p of P) if (!inAir(p.x)) base = Math.min(base, p.y);
    base -= 3;
    this.base = base;
    let stripe = 0;

    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1], m = track.mat[i];
      const dx = b.x - a.x, dy = b.y - a.y;
      if (Math.abs(dx) < 0.05) {
        // vertical riser
        const y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y), x = a.x;
        const c = m === 'wall' ? RAINBOW[stripe++ % 6] : shade(dirt[0], 0.95);
        if (dy > 0) M.quad([x, y0, -W], [x, y0, W], [x, y1, W], [x, y1, -W], c);
        else M.quad([x, y0, W], [x, y0, -W], [x, y1, -W], [x, y1, W], c);
        continue;
      }
      const len = Math.hypot(dx, dy);
      const step = m === 'bridge' ? 0.55 : 1;
      const n = Math.max(1, Math.ceil(len / step));
      for (let j = 0; j < n; j++) {
        const t0 = j / n, t1 = (j + 1) / n;
        const x0 = a.x + dx * t0, y0 = a.y + dy * t0, x1 = a.x + dx * t1, y1 = a.y + dy * t1;
        const bi = Math.floor((x0 + x1) / 2 + 1000);
        const zs = [-W, -W / 2, 0, W / 2, W];
        for (let k = 0; k < 4; k++) {
          let c;
          if (m === 'wall') c = RAINBOW[(stripe + k) % 6];
          else if (m === 'ice') c = (bi + k) % 2 ? hex('#bfeaff') : hex('#e2f6ff');
          else if (m === 'bridge') c = j % 2 ? hex('#c98b4a') : hex('#b5783c');
          else c = top[(bi + k) % 2];
          M.quad([x0, y0, zs[k + 1]], [x1, y1, zs[k + 1]], [x1, y1, zs[k]], [x0, y0, zs[k]], c);
        }
        if (m === 'wall') stripe++;
        // lane divider dashes
        if (m !== 'wall' && bi % 2 === 0 && Math.abs(dy) < len * 0.7) {
          const e = 0.025;
          M.quad([x0, y0 + e, 0.07], [x1, y1 + e, 0.07], [x1, y1 + e, -0.07], [x0, y0 + e, -0.07], m === 'bridge' ? hex('#8a5a2b') : WHITE);
        }
        // front face strata (down to the base level)
        if (m === 'bridge') {
          M.quad([x0, y0 - 0.4, W], [x1, y1 - 0.4, W], [x1, y1, W], [x0, y0, W], hex('#8a5a2b'));
          continue;
        }
        const lipC = m === 'wall' ? RAINBOW[(stripe + 2) % 6] : m === 'ice' ? hex('#9fdcff') : shade(top[bi % 2], 0.82);
        M.quad([x0, y0 - 0.4, W], [x1, y1 - 0.4, W], [x1, y1, W], [x0, y0, W], lipC);
        let off = 0.4;
        for (let band = 0; band < 14; band++) {
          const ya = y0 - off, yb = y1 - off;
          if (Math.max(ya, yb) <= base) break;
          const h = 1;
          const c = shade(dirt[(bi + band) % 2], 1 - Math.min(band, 6) * 0.05);
          const la = Math.max(base, ya - h), lb = Math.max(base, yb - h);
          M.quad([x0, la, W], [x1, lb, W], [x1, yb, W], [x0, ya, W], c);
          off += h;
        }
      }
    }

    // ground planes in front of and behind the track (so it sits in a world, not on air)
    const gx0 = P[0].x - 80, gx1 = P[P.length - 1].x + 120;
    const far = hex(th.far);
    // split the planes around chasms so the gaps read as real drops
    const cuts = airs.map((z) => [z.x0 + 2, z.x1 - 2]).sort((a, b) => a[0] - b[0]);
    let cx0 = gx0;
    const plane = (xa, xb, y, cf, cb) => {
      M.quad([xa, y, -W], [xb, y, -W], [xb, y, -220], [xa, y, -220], cb);
      M.quad([xa, y, 40], [xb, y, 40], [xb, y, W], [xa, y, W], cf);
    };
    for (const [a, b] of cuts) {
      plane(cx0, a, base, shade(far, 1.05), far);
      const deep = this.fogCol;
      plane(a, b, base - 40, deep, deep);
      cx0 = b;
    }
    plane(cx0, gx1, base, shade(far, 1.05), far);
    // edge stripe along the front ground
    for (let x = Math.floor(gx0); x < gx1; x += 2) if (!cuts.some(([a, b]) => x + 1 > a && x < b)) M.quad([x, base + 0.01, W + 1.2], [x + 1, base + 0.01, W + 1.2], [x + 1, base + 0.01, W + 0.6], [x, base + 0.01, W + 0.6], shade(far, 0.9));

    // zones
    for (const z of track.zones) {
      const cx = (z.x0 + z.x1) / 2, hx = (z.x1 - z.x0) / 2;
      if (z.type === 'water') {
        const bottom = Math.max(base, z.level - 7.6);
        const hy = (z.level - bottom) / 2;
        T.box(cx, bottom + hy, 0, hx, hy, W - 0.02, { top: hex('#7ff0f0', 0.7), side: hex('#22c7d6', 0.55) }, undefined, 63 & ~8);
      } else if (z.type === 'lava') {
        const bottom = z.level - 1.6;
        M.box(cx, (z.level + bottom) / 2, 0, hx, (z.level - bottom) / 2, W - 0.02, { top: hex('#ffb12e', 0.75), side: hex('#ff5a1f', 0.6) });
        for (let k = 0; k < hx * 1.2; k++) {
          const bx = z.x0 + R() * hx * 2, bz = (R() - 0.5) * W * 1.6;
          M.box(bx, z.level + 0.03, bz, 0.25 + R() * 0.3, 0.04, 0.25 + R() * 0.3, hex('#ffe066', 0.9), undefined, 4);
        }
      } else if (z.type === 'river') {
        const bottom = z.level - 2.5;
        T.box(cx, (z.level + bottom) / 2, 0, hx, (z.level - bottom) / 2, W + 6, { top: hex('#7ff0f0', 0.75), side: hex('#22c7d6', 0.6) }, undefined, 63 & ~8);
        // canyon walls
        for (const [x, dir] of [[z.x0, 1], [z.x1, -1]]) {
          const y1 = z.deck, y0 = bottom;
          for (let k = 0; k < 4; k++) {
            const za = -W + (k * W) / 2, zb = za + W / 2;
            const c = dirt[k % 2];
            if (dir > 0) M.quad([x, y0, zb], [x, y0, za], [x, y1, za], [x, y1, zb], c);
            else M.quad([x, y0, za], [x, y0, zb], [x, y1, zb], [x, y1, za], c);
          }
        }
        // bridge rails & posts
        const wood = hex('#9a6431');
        for (let x = z.x0 + 0.3; x <= z.x1; x += 2) {
          for (const zz of [W - 0.15, -W + 0.15]) M.box(x, z.deck + 0.55, zz, 0.12, 0.55, 0.12, wood);
        }
        for (const zz of [W - 0.15, -W + 0.15]) M.box(cx, z.deck + 1.0, zz, hx, 0.08, 0.1, hex('#c98b4a'));
        M.box(cx, z.deck - 0.6, 0, hx, 0.18, W, hex('#7a4b22'), undefined, 8 | 16);
      } else if (z.type === 'air') {
        // fluffy clouds far below the gap
        for (let x = z.x0 + 2; x < z.x1 - 2; x += 2.5 + R() * 2) {
          for (const zz of [(R() - 0.5) * W, -W - 4 - R() * 10]) this.cloud(M, x, z.kill - 3 - R() * 6, zz, 0.6 + R() * 0.5, R);
        }
        // warning stripes on the launch lip
        for (let k = 0; k < 6; k++) M.box(z.x0 + 2, track.groundY(z.x0 + 1.9) + 0.05, -W + 0.6 + k * 1.15, 0.1, 0.05, 0.4, k % 2 ? BLACK : hex('#ffd93a'), undefined, 4 | 16);
      }
    }

    // start & finish arches + checkpoints
    this.arch(M, track.startX - 3.6, track.groundY(track.startX - 3.6), false);
    this.arch(M, track.finishX, track.groundY(track.finishX), true);
    for (const cp of track.checkpoints.slice(1)) {
      const gy = track.groundY(cp.x);
      M.box(cp.x, gy + 1.2, -W - 0.3, 0.08, 1.2, 0.08, hex('#ffffff'));
      M.box(cp.x + 0.45, gy + 2.1, -W - 0.3, 0.42, 0.28, 0.05, hex('#ff5fa2'));
    }

    // background props
    const props = th.props;
    for (let x = -40; x < gx1 - 60; x += 26 + R() * 34) {
      const z = -26 - R() * 70;
      const s = 0.7 + R() * 0.8;
      this.prop(M, props, x, base, z, s, R);
      if (R() < 0.5) this.prop(M, props === 'clouds' ? 'clouds' : 'trees', x + 12, base, -14 - R() * 6, 0.6 + R() * 0.4, R, th);
    }
    // clouds everywhere
    for (let x = -40; x < gx1; x += 14 + R() * 26) {
      const y = base + 16 + R() * 14 + (props === 'clouds' ? -6 : 0);
      this.cloud(M, x, y, -30 - R() * 80, 0.8 + R() * 1.4, R);
    }

    this.g.upload(this.bStatic, M, false);
    this.g.upload(this.bStaticT, T, false);
  }

  arch(M, x, gy, finish) {
    for (const z of [W + 0.4, -W - 0.4]) {
      for (let k = 0; k < 9; k++) M.box(x, gy + 0.35 + k * 0.7, z, 0.35, 0.35, 0.35, RAINBOW[k % 6]);
    }
    for (let k = 0; k < 16; k++) {
      const z = -W - 0.4 + k * ((2 * W + 0.8) / 15);
      M.box(x, gy + 6.6, z, 0.3, 0.3, 0.3, (k % 2) ? BLACK : WHITE);
      M.box(x, gy + 7.2, z, 0.3, 0.3, 0.3, (k % 2) ? WHITE : BLACK);
    }
    if (finish) {
      for (let r = 0; r < 2; r++) for (let k = 0; k < 12; k++) {
        const z = -W + (k + 0.5) * (2 * W / 12);
        M.box(x + r * 0.5 - 0.25, gy + 0.02, z, 0.25, 0.02, W / 12, ((r + k) % 2) ? BLACK : WHITE, undefined, 4);
      }
    }
  }

  cloud(M, x, y, z, s, R) {
    const c = WHITE;
    M.box(x, y, z, 2.2 * s, 0.8 * s, 1.4 * s, c);
    M.box(x + 1.2 * s, y + 0.8 * s, z, 1.3 * s, 0.7 * s, 1.1 * s, c);
    M.box(x - 1.4 * s, y + 0.4 * s, z + 0.3, 1.0 * s, 0.6 * s, 1.0 * s, c);
    if (R() < 0.5) M.box(x + 2.6 * s, y + 0.2 * s, z - 0.4, 0.9 * s, 0.5 * s, 0.9 * s, c);
  }

  prop(M, type, x, base, z, s, R, th) {
    switch (type) {
      case 'pyramids': {
        const c1 = hex('#f2c46a'), c2 = hex('#e2ae52');
        const L = 7;
        for (let l = 0; l < L; l++) {
          const hw = (L - l) * 1.6 * s;
          M.box(x, base + (l + 0.5) * 1.3 * s, z, hw, 0.65 * s, hw, { top: c1, side: l % 2 ? c1 : c2 });
        }
        break;
      }
      case 'peaks': {
        const L = 8;
        for (let l = 0; l < L; l++) {
          const hw = (L - l) * 1.5 * s;
          const c = l > 4 ? hex('#ffffff') : l % 2 ? hex('#9db7d6') : hex('#8aa6c8');
          M.box(x, base + (l + 0.5) * 1.5 * s, z, hw, 0.75 * s, hw * 0.8, c);
        }
        break;
      }
      case 'volcanos': {
        const L = 7;
        for (let l = 0; l < L; l++) {
          const hw = (L - l) * 1.4 * s + 1.5;
          M.box(x, base + (l + 0.5) * 1.4 * s, z, hw, 0.7 * s, hw, l % 2 ? hex('#6e566f') : hex('#7d647e'));
        }
        M.box(x, base + L * 1.4 * s + 0.1, z, 1.3, 0.2, 1.3, hex('#ff7a1f', 0.9));
        for (let k = 0; k < 3; k++) M.box(x + k * 1.2, base + L * 1.4 * s + 2 + k * 2, z, 0.8 + k * 0.4, 0.8 + k * 0.4, 0.8 + k * 0.4, hex('#b8a8b6'));
        break;
      }
      case 'palms': {
        const h = 5 + R() * 3;
        for (let k = 0; k < h; k++) M.box(x + k * 0.12, base + k + 0.5, z, 0.3, 0.5, 0.3, k % 2 ? hex('#b07a45') : hex('#9b6a3a'));
        const tx = x + h * 0.12, ty = base + h + 0.3;
        for (let k = 0; k < 4; k++) M.box(tx, ty, z, 2.2, 0.15, 0.5, hex('#3cbf5a'), undefined, 63, 0);
        M.box(tx, ty, z, 0.5, 0.15, 2.2, hex('#35ad51'));
        M.box(tx, ty + 0.25, z, 0.6, 0.25, 0.6, hex('#4fd36b'));
        break;
      }
      case 'hills': {
        const L = 4;
        for (let l = 0; l < L; l++) {
          const hw = (L - l) * 3 * s;
          M.box(x, base + (l + 0.5) * 1.4 * s, z, hw, 0.7 * s, hw * 0.7, l % 2 ? hex('#7fcf5c') : hex('#6fc24f'));
        }
        break;
      }
      case 'trees': {
        const trunk = hex('#9b6a3a');
        M.box(x, base + 1, z, 0.25, 1, 0.25, trunk);
        const leaf = th && th.props === 'snow' ? hex('#e8f4ff') : hex('#45c262');
        M.box(x, base + 2.4, z, 1.2, 0.6, 1.2, leaf);
        M.box(x, base + 3.3, z, 0.8, 0.5, 0.8, shade(leaf, 1.08));
        M.box(x, base + 4.0, z, 0.4, 0.35, 0.4, shade(leaf, 1.15));
        break;
      }
      default:
        this.cloud(M, x, base + 6 + R() * 10, z, 1 + s, R);
    }
  }

  // ---------------- effects ----------------
  emit(type, x, y, z, n = 6) {
    const cols = {
      splash: ['#2fd3e0', '#8ff4f4', '#ffffff'], spark: ['#ff8a1e', '#ffd23f', '#ff4d1e'],
      dust: ['#e8d4a8', '#d9c08c'], poof: ['#ffffff', '#e9e9f2'], confetti: ['#ff4d5e', '#ffd93a', '#3cb6ff', '#5bd66b', '#8f6bff'],
      boost: ['#ffd23f', '#ff8a1e'],
    }[type] || ['#ffffff'];
    for (let i = 0; i < n; i++) {
      const p = {
        x, y, z: z + (Math.random() - 0.5) * 0.8,
        vx: (Math.random() - 0.5) * 4, vy: Math.random() * 4, vz: (Math.random() - 0.5) * 3,
        life: 0.6 + Math.random() * 0.5, size: 0.12 + Math.random() * 0.1, g: 12,
        col: hex(cols[(Math.random() * cols.length) | 0], type === 'spark' || type === 'boost' ? 0.8 : 0),
      };
      if (type === 'splash') { p.vy = 3 + Math.random() * 5; p.vx = -2 + Math.random() * 3; p.size = 0.14; }
      if (type === 'spark') p.vy = 2 + Math.random() * 6;
      if (type === 'dust') { p.vy = Math.random() * 1.5; p.vx = -1 - Math.random() * 2; p.life = 0.45; p.size = 0.1; }
      if (type === 'poof') { p.vx *= 1.6; p.vy = (Math.random() - 0.2) * 5; p.size = 0.18; p.g = 4; }
      if (type === 'confetti') { p.vy = 5 + Math.random() * 7; p.vx = (Math.random() - 0.3) * 6; p.vz = (Math.random() - 0.5) * 6; p.life = 1.6; p.g = 9; }
      if (type === 'boost') { p.vx = -3 - Math.random() * 3; p.vy = Math.random(); p.size = 0.15; p.life = 0.35; p.g = 0; }
      this.particles.push(p);
    }
  }

  react(car, emoji) {
    if (!this.overlay) return;
    // don't stack the same emoji
    for (const r of this.reactions) if (r.car === car && r.emoji === emoji && r.t < 0.6) return;
    const el = document.createElement('div');
    el.className = 'react';
    el.textContent = emoji;
    this.overlay.appendChild(el);
    this.reactions.push({ el, car, emoji, t: 0, dx: (Math.random() - 0.5) * 0.6 });
  }

  clearReactions() {
    for (const r of this.reactions) r.el.remove();
    this.reactions = [];
    this.particles = [];
  }

  follow(car, dt, snap) {
    const tx = car.x + 2.2 + Math.max(0, Math.min(3, car.vx * 0.18));
    const ty = car.y + 0.6;
    const k = snap ? 1 : 1 - Math.exp(-dt * 4);
    this.cam.x += (tx - this.cam.x) * k;
    this.cam.y += (ty - this.cam.y) * (snap ? 1 : 1 - Math.exp(-dt * 3));
  }

  project(x, y, z) {
    const m = this.vp;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    return { x: ((cx / cw + 1) / 2) * this.w, y: ((1 - cy / cw) / 2) * this.h, ok: cw > 0 };
  }

  // ---------------- frame ----------------
  draw(game, dt) {
    const { track, cars } = game;
    this.setTrack(track);
    this.time += dt;
    const g = this.g, gl = g.gl;

    // camera
    const aspect = this.w / this.h;
    const fov = (32 * Math.PI) / 180;
    const tv = Math.tan(fov / 2);
    const upperFrac = Math.max(0.35, this.viewH / this.h);
    let dist = Math.max(9.5 / (tv * aspect), 5.5 / (tv * upperFrac));
    dist = Math.max(13, Math.min(80, dist));
    const shift = 1 - (2 * this.viewH * 0.52) / this.h;
    const dir = [-0.2, 0.3, 1];
    const dl = Math.hypot(...dir);
    const t = [this.cam.x, this.cam.y, 0];
    const eye = [t[0] + (dir[0] / dl) * dist, t[1] + (dir[1] / dl) * dist, t[2] + (dir[2] / dl) * dist];
    const proj = perspective(fov, aspect, 1, dist + 320, shift);
    this.vp = mul(proj, lookAt(eye, t));

    gl.viewport(0, 0, this.cv.width, this.cv.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(g.u.uVP, false, this.vp);
    gl.uniform3f(g.u.uEye, eye[0], eye[1], eye[2]);
    gl.uniform2f(g.u.uFog, dist + 40, dist + 260);
    gl.uniform3f(g.u.uFogCol, this.fogCol[0], this.fogCol[1], this.fogCol[2]);

    // dynamic geometry
    const D = this.mDyn, DT = this.mDynT;
    D.reset(); DT.reset();
    const x0 = this.cam.x - dist * 0.9 - 10, x1 = this.cam.x + dist * 0.9 + 10;

    // pickups (one per lane)
    for (const pk of track.pickups) {
      if (pk.x < x0 || pk.x > x1) continue;
      for (const car of cars) {
        if ((pk.taken[car.id] || 0) > game.time) continue;
        const bob = Math.sin(this.time * 3 + pk.x) * 0.15;
        const col = pk.type === 'boost' ? hex('#ffd23f', 0.45) : hex('#ff6ad5', 0.45);
        D.boxY(pk.x, pk.y + bob, car.lane, 0.36, this.time * 2 + pk.x, col);
        D.boxY(pk.x, pk.y + bob, car.lane, 0.2, -this.time * 3, pk.type === 'boost' ? hex('#ff8a1e', 0.6) : hex('#ffffff', 0.6));
      }
    }

    // lava bubbles + updraft swirls
    for (const z of track.zones) {
      if (z.x1 < x0 || z.x0 > x1) continue;
      if (z.type === 'lava') {
        for (let k = 0; k < 10; k++) {
          const ph = (this.time * 0.8 + k * 0.37) % 1;
          const bx = z.x0 + ((k * 5.3) % (z.x1 - z.x0));
          D.box(bx, z.level + ph * 0.8, ((k * 1.7) % (W * 1.6)) - W * 0.8, 0.15 * (1 - ph) + 0.05, 0.15 * (1 - ph) + 0.05, 0.15 * (1 - ph) + 0.05, hex('#ffd23f', 0.9));
        }
      }
      if (z.type === 'air') {
        for (let k = 0; k < 18; k++) {
          const ph = (this.time * 0.6 + k * 0.29) % 1;
          const bx = z.x0 + 2 + ((k * 3.7) % (z.x1 - z.x0 - 4));
          const by = z.kill + ph * (z.ceil - z.kill);
          DT.box(bx + Math.sin(ph * 6 + k) * 0.4, by, ((k * 2.3) % (W * 1.8)) - W * 0.9, 0.06, 0.35, 0.06, [1, 1, 1, 0.55 * Math.sin(ph * Math.PI)]);
        }
      }
    }

    // cars
    for (const car of cars) {
      if (car.dead > 0) continue;
      const an = car._anim || (car._anim = { bob: 0, vb: 0, pvy: car.vy });
      const acc = (car.vy - an.pvy) / Math.max(dt, 1e-3);
      an.pvy = car.vy;
      an.vb += (-an.bob * 120 - an.vb * 9 - Math.max(-60, Math.min(60, acc)) * 0.4) * Math.min(dt, 0.05);
      an.bob = Math.max(-0.25, Math.min(0.25, an.bob + an.vb * Math.min(dt, 0.05)));
      const lean = Math.max(-0.35, Math.min(0.35, -car.w * 0.05 + (car.boostTime > 0 ? -0.15 : 0)));
      const p = pose(car.x, car.y, car.lane, car.a);
      const shape = car.activeShape();
      for (const wh of car.wheels) {
        const ax = car.axleWorld(wh);
        const wp = pose(ax.x, ax.y, car.lane, wh.theta);
        const scrib = car.scribbleTime > 0;
        buildTire(D, wp, shape, wh.scale, scrib ? 'ink' : car.skin, { tint: scrib ? hex('#d93fb0') : wh.melt > 0.3 ? hex('#7a3010') : null });
      }
      buildVehicle(D, p, car.frame, hex(car.color), { bob: an.bob, lean });
      if (car.boostTime > 0 && Math.random() < 0.7) {
        const bx = car.x - Math.cos(car.a) * 1.7, by = car.y - Math.sin(car.a) * 1.7;
        this.emit('boost', bx, by, car.lane, 1);
      }
      // ground shadow
      const gy = track.groundY(car.x);
      if (car.y - gy < 8) {
        const s = Math.max(0.3, 1 - (car.y - gy) / 8);
        D.box(car.x, gy + 0.03, car.lane, 1.6 * s, 0.01, 0.55 * s, [0.2, 0.2, 0.25, 0], undefined, 4);
      }
    }

    // particles
    const st = Math.min(dt, 0.05);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const q = this.particles[i];
      q.life -= dt;
      if (q.life <= 0) { this.particles.splice(i, 1); continue; }
      q.vy -= q.g * st;
      q.x += q.vx * st; q.y += q.vy * st; q.z += q.vz * st;
      const s = q.size * Math.min(1, q.life * 3);
      D.box(q.x, q.y, q.z, s, s, s, q.col, undefined, 63, q.life * 5);
    }

    g.upload(this.bDyn, D, true);
    g.upload(this.bDynT, DT, true);
    g.draw(this.bStatic);
    g.draw(this.bDyn);
    g.draw(this.bStaticT, true);
    g.draw(this.bDynT, true);

    // floating emoji reactions
    for (let i = this.reactions.length - 1; i >= 0; i--) {
      const r = this.reactions[i];
      r.t += dt;
      if (r.t > 1.4 || r.car.dead > 0.9) { r.el.remove(); this.reactions.splice(i, 1); continue; }
      const s = this.project(r.car.x + r.dx, r.car.y + 2.6 + r.t * 0.9, r.car.lane);
      r.el.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -50%) scale(${Math.min(1, r.t * 6)})`;
      r.el.style.opacity = String(Math.min(1, (1.4 - r.t) * 2.5));
    }
  }
}
