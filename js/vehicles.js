// Chunky toy vehicle frames, riders, and the extruded "drawn" tires with novelty skins.
import { compose, hex, shade } from './gl.js';

export const FRAMES = [
  { id: 'kart', name: 'Toy Bike', icon: '🛵', stars: 0 },
  { id: 'wood', name: 'Woody', icon: '🪵', stars: 3 },
  { id: 'coaster', name: 'Coaster', icon: '🎢', stars: 6 },
  { id: 'neon', name: 'Neon Rider', icon: '💠', stars: 10 },
  { id: 'pig', name: 'Piggy', icon: '🐷', stars: 14 },
  { id: 'duck', name: 'Ducky', icon: '🦆', stars: 18 },
];

export const SKINS = [
  { id: 'ink', name: 'Ink', icon: '✒️', stars: 0 },
  { id: 'pencil', name: 'Pencil', icon: '✏️', stars: 2 },
  { id: 'tentacle', name: 'Tentacle', icon: '🐙', stars: 5 },
  { id: 'bread', name: 'Baguette', icon: '🥖', stars: 8 },
  { id: 'candy', name: 'Candy Cane', icon: '🍬', stars: 11 },
  { id: 'neon', name: 'Neon Tube', icon: '💡', stars: 15 },
];

const C = {
  ink: hex('#24242c'), skin: hex('#ffcf9e'), white: hex('#ffffff'), dark: hex('#2a2a35'),
  visor: hex('#1d2a44'), wood: hex('#b9783f'), wood2: hex('#9c6232'), gold: hex('#ffcb3a'),
  pink: hex('#ff9ec4'), pink2: hex('#f27aab'), yellow: hex('#ffd93a'), orange: hex('#ff8c1a'),
  cyan: hex('#3ef4ff', 1), silver: hex('#c9d2dc'),
};

// ---------- tires ----------
function skinAt(skin, t, i, base) {
  switch (skin) {
    case 'pencil': {
      if (t < 0.07) return [C.pink, 1.05];
      if (t < 0.11) return [C.silver, 1.05];
      if (t > 0.95) return [C.dark, 0.55];
      if (t > 0.86) return [hex('#f2c48d'), 0.85];
      return [i % 2 ? C.yellow : shade(C.yellow, 0.88), 1];
    }
    case 'tentacle':
      return [i % 3 === 0 ? hex('#ffc2e2') : hex('#a052c9'), 1.45 * (1 - 0.6 * t)];
    case 'bread':
      return [i % 5 === 2 ? hex('#ffe6b0') : hex('#d99440'), 1.55];
    case 'candy':
      return [Math.floor(i / 2) % 2 ? C.white : hex('#ef3b4f'), 1.15];
    case 'neon':
      return [hex('#5af7ff', 1), 0.9];
    default:
      return [base || C.ink, 1];
  }
}

/** Builds a solid 3D tire by extruding the drawn polyline (shape.points) around an axle pose. */
export function buildTire(mesh, p, shape, scale, skin, opts = {}) {
  const pts = shape.points;
  const n = pts.length;
  const half = 0.12 * (opts.thick || 1);
  const depth = 0.34;
  const base = opts.tint || null;
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const t = i / (n - 2);
    const [col, k] = skinAt(skin, t, i, base);
    const h = half * k;
    const ax = a.x * scale, ay = a.y * scale, bx = b.x * scale, by = b.y * scale;
    if (Math.hypot(bx - ax, by - ay) < 1e-4) continue;
    mesh.bar(p, ax, ay, bx, by, h, depth * (skin === 'bread' ? 1.15 : 1), col, 0, 63);
  }
  // hub
  mesh.box(0, 0, 0, 0.12, 0.12, depth + 0.08, C.silver, p);
}

// ---------- riders ----------
function rider(mesh, p, color, bob, lean, opts = {}) {
  const q = compose(p, opts.x || -0.3, (opts.y || 0) + bob, 0, lean);
  const shirt = opts.shirt || shade(color, 0.8);
  // legs
  mesh.bar(q, 0.0, 0.45, 0.55, -0.15, 0.12, 0.14, C.visor, 0.18);
  mesh.bar(q, 0.0, 0.45, 0.55, -0.15, 0.12, 0.14, C.visor, -0.18);
  // torso
  mesh.box(0.05, 0.85, 0, 0.24, 0.34, 0.27, shirt, q);
  // arms to bars
  if (!opts.noArms) {
    mesh.bar(q, 0.12, 1.05, 0.95, 0.75, 0.09, 0.09, shirt, 0.24);
    mesh.bar(q, 0.12, 1.05, 0.95, 0.75, 0.09, 0.09, shirt, -0.24);
  }
  // head + helmet
  mesh.box(0.12, 1.47, 0, 0.27, 0.27, 0.27, C.skin, q);
  mesh.box(0.08, 1.6, 0, 0.31, 0.2, 0.31, { top: color, side: color }, q);
  mesh.box(0.38, 1.47, 0, 0.04, 0.09, 0.2, C.visor, q);
  mesh.box(0.0, 1.6, 0, 0.32, 0.06, 0.33, C.white, q, 16 | 32 | 4);
}

/** Vehicle frame in local car space: axles at (±1.25, -0.45), x forward, y up. */
export function buildVehicle(mesh, p, frame, color, anim) {
  const bob = anim.bob || 0;
  const lean = anim.lean || 0;
  const dark = shade(color, 0.7);
  switch (frame) {
    case 'wood': {
      const w = C.wood, w2 = C.wood2;
      mesh.bar(p, -1.25, -0.45, 0.1, 0.2, 0.13, 0.12, w);
      mesh.bar(p, 0.1, 0.2, 1.25, -0.45, 0.13, 0.12, w2);
      mesh.bar(p, -1.4, 0.15, 0.6, 0.15, 0.1, 0.32, w); // plank deck
      for (let i = 0; i < 4; i++) mesh.box(-1.2 + i * 0.5, 0.26, 0, 0.02, 0.01, 0.33, w2, p, 4);
      mesh.bar(p, 1.25, -0.45, 0.85, 0.75, 0.09, 0.09, w2);
      mesh.box(0.85, 0.78, 0, 0.08, 0.08, 0.55, w, p);
      mesh.box(-1.25, -0.45, 0, 0.1, 0.1, 0.42, w2, p);
      mesh.box(1.25, -0.45, 0, 0.1, 0.1, 0.42, w2, p);
      rider(mesh, p, color, bob, lean, { y: -0.05 });
      break;
    }
    case 'coaster': {
      const red = hex('#ef3b4f');
      mesh.box(0, 0.12, 0, 1.45, 0.42, 0.55, { top: shade(red, 1.1), side: red }, p);
      mesh.box(0, 0.58, 0, 1.45, 0.05, 0.56, C.gold, p);
      mesh.box(1.35, 0.6, 0, 0.12, 0.38, 0.5, C.gold, p);
      mesh.box(-0.2, 0.25, 0.56, 0.9, 0.06, 0.02, C.white, p, 16);
      // lap bar
      mesh.bar(p, 0.45, 0.6, 0.3, 1.05, 0.06, 0.45, C.silver);
      rider(mesh, p, color, bob, lean, { x: -0.45, y: 0.0, noArms: false });
      mesh.box(-1.25, -0.45, 0, 0.12, 0.12, 0.6, C.dark, p);
      mesh.box(1.25, -0.45, 0, 0.12, 0.12, 0.6, C.dark, p);
      break;
    }
    case 'neon': {
      const body = hex('#1a1d2e');
      const glow = color[0] > color[2] ? hex('#ff4fd8', 1) : C.cyan;
      mesh.bar(p, -1.3, -0.1, 1.3, -0.1, 0.22, 0.3, body);
      mesh.bar(p, -1.3, 0.14, 1.3, 0.14, 0.03, 0.31, glow);
      mesh.bar(p, -0.9, 0.1, 0.9, 0.45, 0.2, 0.28, body);
      mesh.bar(p, -0.9, 0.48, 0.6, 0.62, 0.03, 0.29, glow);
      mesh.bar(p, 1.25, -0.45, 0.95, 0.7, 0.07, 0.07, body);
      mesh.box(0.95, 0.72, 0, 0.07, 0.07, 0.5, glow, p);
      rider(mesh, p, glow, bob, lean, { y: 0.02, shirt: body });
      break;
    }
    case 'pig': {
      const pk = C.pink, pk2 = C.pink2;
      const q = compose(p, 0, bob * 0.5, 0, lean * 0.3);
      mesh.box(-0.05, 0.25, 0, 1.15, 0.55, 0.62, { top: shade(pk, 1.05), side: pk }, q);
      mesh.box(1.25, 0.55, 0, 0.42, 0.42, 0.5, pk, q);
      mesh.box(1.72, 0.45, 0, 0.1, 0.18, 0.26, pk2, q);
      mesh.box(1.83, 0.47, 0.1, 0.02, 0.05, 0.05, C.dark, q, 1);
      mesh.box(1.83, 0.47, -0.1, 0.02, 0.05, 0.05, C.dark, q, 1);
      mesh.box(1.5, 0.75, 0.32, 0.06, 0.08, 0.08, C.dark, q);
      mesh.box(1.5, 0.75, -0.32, 0.06, 0.08, 0.08, C.dark, q);
      mesh.box(1.1, 1.05, 0.28, 0.14, 0.16, 0.1, pk2, q, 63, 0.4);
      mesh.box(1.1, 1.05, -0.28, 0.14, 0.16, 0.1, pk2, q, 63, 0.4);
      mesh.bar(q, -1.2, 0.5, -1.45, 0.75, 0.05, 0.05, pk2);
      mesh.bar(q, -1.45, 0.75, -1.3, 0.95, 0.05, 0.05, pk2);
      rider(mesh, p, color, bob, lean, { x: -0.35, y: 0.05, noArms: true });
      break;
    }
    case 'duck': {
      const y = C.yellow;
      const q = compose(p, 0, bob * 0.5, 0, lean * 0.3);
      mesh.box(-0.1, 0.25, 0, 1.15, 0.5, 0.6, { top: shade(y, 1.05), side: y }, q);
      mesh.box(-1.2, 0.6, 0, 0.25, 0.3, 0.45, y, q, 63, 0.5);
      mesh.box(1.15, 1.0, 0, 0.36, 0.38, 0.38, y, q);
      mesh.box(1.6, 0.9, 0, 0.22, 0.08, 0.24, C.orange, q);
      mesh.box(1.35, 1.15, 0.34, 0.07, 0.08, 0.05, C.dark, q);
      mesh.box(1.35, 1.15, -0.34, 0.07, 0.08, 0.05, C.dark, q);
      mesh.box(0.95, 0.55, 0, 0.2, 0.25, 0.32, y, q);
      mesh.box(-0.2, 0.45, 0.62, 0.55, 0.22, 0.05, shade(y, 0.9), q, 63, -0.2);
      mesh.box(-0.2, 0.45, -0.62, 0.55, 0.22, 0.05, shade(y, 0.9), q, 63, -0.2);
      rider(mesh, p, color, bob, lean, { x: -0.45, y: 0.05, noArms: true });
      break;
    }
    default: { // toy bike
      mesh.bar(p, -1.25, -0.45, -0.1, 0.25, 0.12, 0.12, color);
      mesh.bar(p, -0.1, 0.25, 1.25, -0.45, 0.12, 0.12, color);
      mesh.box(-0.05, -0.02, 0, 0.42, 0.25, 0.26, { top: dark, side: dark }, p); // engine
      mesh.box(-0.55, 0.33, 0, 0.45, 0.08, 0.24, C.dark, p); // seat
      mesh.bar(p, 1.25, -0.45, 0.85, 0.75, 0.08, 0.08, C.dark);
      mesh.box(0.85, 0.78, 0, 0.07, 0.07, 0.52, C.dark, p);
      mesh.box(1.0, 0.25, 0, 0.32, 0.07, 0.24, color, p, 63, -0.6); // front fender
      mesh.box(-1.35, 0.1, 0, 0.35, 0.07, 0.24, color, p, 63, 0.35); // rear fender
      mesh.box(-1.25, -0.45, 0, 0.08, 0.08, 0.42, C.silver, p);
      mesh.box(1.25, -0.45, 0, 0.08, 0.08, 0.42, C.silver, p);
      rider(mesh, p, color, bob, lean, {});
    }
  }
}
