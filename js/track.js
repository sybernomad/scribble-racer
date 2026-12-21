// Course building: a ground polyline (solid below), hazard zones, pickups and hints.

export const HINTS = {
  flat: { icon: '🛣️', text: 'Open road — big round wheels!' },
  hills: { icon: '⛰️', text: 'Hills — round wheels roll best' },
  stairs: { icon: '🪜', text: 'Stairs — draw jagged wheels to climb!' },
  wall: { icon: '🧱', text: 'Steep wall — spiky wheels grip!' },
  ice: { icon: '🧊', text: 'Ice — spikes dig in, circles slide!' },
  water: { icon: '🌊', text: 'Water — draw paddles to swim!' },
  lava: { icon: '🌋', text: 'Lava — big round wheels keep you above it!' },
  air: { icon: '🌀', text: 'Updraft — draw a propeller to fly!' },
  down: { icon: '⬇️', text: 'Drop ahead!' },
  bridge: { icon: '🌉', text: 'Bridge!' },
};

// Level list. Each section: [type, length/param]
export const LEVELS = [
  { name: 'First Scribbles', par: 23, rival: 'Smudge', skill: 0.15, hints: true, theme: 'meadow',
    sections: [['flat', 30], ['hills', 55], ['bridge', 14], ['stairs', 3], ['flat', 25], ['hills', 50]] },
  { name: 'Splash Course', par: 22, rival: 'Blotch', skill: 0.25, hints: true, theme: 'beach',
    sections: [['hills', 40], ['water', 30], ['flat', 25], ['stairs', 4], ['hills', 40]] },
  { name: 'Brick by Brick', par: 36, rival: 'Doodles', skill: 0.35, hints: true, theme: 'desert',
    sections: [['flat', 25], ['wall', 4], ['bridge', 16], ['hills', 40], ['stairs', 5], ['down', 4], ['water', 36], ['flat', 25]] },
  { name: 'Cold Feet', par: 43, rival: 'Frost Pen', skill: 0.45, hints: true, theme: 'snow',
    sections: [['hills', 35], ['ice', 60], ['stairs', 4], ['water', 34], ['ice', 45], ['flat', 25]] },
  { name: 'Hot Wheels', par: 34, rival: 'Ember', skill: 0.5, hints: true, theme: 'volcano',
    sections: [['flat', 30], ['lava', 14], ['hills', 40], ['wall', 5], ['lava', 18], ['stairs', 4], ['flat', 25]] },
  { name: 'Head in the Clouds', par: 35, rival: 'Zephyr', skill: 0.6, hints: true, theme: 'sky',
    sections: [['hills', 35], ['air', 30], ['bridge', 18], ['flat', 15], ['ice', 45], ['air', 38], ['stairs', 4], ['flat', 20]] },
  { name: 'Everything Everywhere', par: 51, rival: 'Graphite', skill: 0.72, hints: false, theme: 'desert',
    sections: [['flat', 20], ['stairs', 5], ['water', 36], ['lava', 16], ['ice', 50], ['air', 36], ['wall', 5], ['hills', 40]] },
  { name: 'The Gauntlet', par: 55, rival: 'Inkwell', skill: 0.82, hints: false, theme: 'volcano',
    sections: [['hills', 30], ['wall', 6], ['lava', 20], ['water', 42], ['air', 44], ['ice', 55], ['stairs', 6], ['lava', 18], ['flat', 20]] },
  { name: 'Final Sketch', par: 59, rival: 'Master Quill', skill: 0.95, hints: false, theme: 'sky',
    sections: [['flat', 15], ['air', 40], ['stairs', 6], ['lava', 22], ['wall', 6], ['water', 46], ['ice', 60], ['air', 46], ['hills', 40], ['lava', 20], ['flat', 15]] },
];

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

export class Track {
  constructor(levelIndex) {
    const lvl = LEVELS[levelIndex];
    this.level = lvl;
    this.pts = [];
    this.mat = []; // material of segment i (pts[i] -> pts[i+1])
    this.zones = [];
    this.sections = [];
    this.checkpoints = [];
    this.pickups = [];
    this.decor = [];
    const R = rng(1000 + levelIndex * 7919);
    this.rand = R;

    let x = -30, y = 0;
    const add = (nx, ny, m = 'ground') => {
      if (this.pts.length) this.mat.push(m);
      this.pts.push({ x: nx, y: ny });
      x = nx; y = ny;
    };
    add(-30, 6); // back wall
    add(-30, 0, 'ground');
    add(0, 0);
    // starting straight
    add(14, 0);
    this.startX = 4;
    this.checkpoints.push({ x: 4 });

    const pickupAlt = { i: levelIndex % 2 };
    const placePickup = (px) => {
      pickupAlt.i++;
      this.pickups.push({ x: px, type: pickupAlt.i % 3 === 0 ? 'item' : 'boost', y: 0, taken: {} });
    };

    for (const [type, p] of lvl.sections) {
      const x0 = x, y0 = y;
      this.checkpoints.push({ x: x0 + 1.5 });
      switch (type) {
        case 'flat': {
          add(x + p, y);
          placePickup(x0 + p * 0.5);
          break;
        }
        case 'hills': {
          const humps = Math.max(1, Math.round(p / 22));
          const amp = 1.5 + R() * 2;
          const N = Math.ceil(p / 1.2);
          for (let i = 1; i <= N; i++) {
            const t = i / N;
            add(x0 + p * t, y0 + amp * Math.sin(Math.PI * t * humps) ** 2 * (0.7 + 0.3 * Math.sin(t * 9)));
          }
          placePickup(x0 + p * 0.5 / humps);
          break;
        }
        case 'stairs': {
          add(x + 4, y);
          for (let i = 0; i < p; i++) {
            const h = 1.05 + R() * 0.35;
            add(x, y + h, 'wall');
            add(x + 2.6 + R() * 0.8, y);
          }
          add(x + 6, y);
          break;
        }
        case 'bridge': {
          add(x + 3, y);
          add(x + p, y, 'bridge');
          add(x + 3, y);
          this.zones.push({ type: 'river', x0: x0 + 3, x1: x0 + 3 + p, level: y0 - 4.2, deck: y0 });
          placePickup(x0 + 3 + p / 2);
          break;
        }
        case 'down': {
          add(x + 3, y);
          for (let i = 0; i < p; i++) {
            add(x, y - 1.3, 'wall');
            add(x + 3, y);
          }
          add(x + 6, y);
          break;
        }
        case 'wall': {
          add(x + 4, y);
          const h = p;
          const ang = (45 * Math.PI) / 180;
          const N = 8;
          const dx = h / Math.tan(ang);
          // rounded foot so wheels roll into the climb instead of bonking
          const f = 0.9;
          for (let i = 1; i <= 4; i++) {
            const t = i / 4;
            add(x0 + 4 + f * t, y0 + f * Math.tan(ang) * t * t * 0.5, 'wall');
          }
          const fx = x, fy = y;
          for (let i = 1; i <= N; i++) add(fx + (dx * i) / N, fy + (h * i) / N, 'wall');
          add(x + 10, y);
          // ease back down
          add(x + 10, y - h * 0.5);
          add(x + 8, y);
          break;
        }
        case 'ice': {
          add(x + 3, y);
          const N = Math.ceil(p / 1.2);
          const amp = 3.2;
          const humps = Math.max(1, Math.round(p / 24));
          for (let i = 1; i <= N; i++) {
            const t = i / N;
            // asymmetric humps: steep icy climbs
            const ph = (t * humps) % 1;
            const hy = ph < 0.55 ? Math.sin((ph / 0.55) * Math.PI / 2) : Math.cos(((ph - 0.55) / 0.45) * Math.PI / 2);
            add(x0 + 3 + p * t, y0 + amp * hy * hy, 'ice');
          }
          add(x + 3, y);
          this.zones.push({ type: 'ice', x0, x1: x });
          break;
        }
        case 'water': {
          const depth = 7;
          add(x + 2, y);
          add(x + 4, y - depth);
          add(x + p, y);
          const exitLen = 12;
          add(x + exitLen, y0 + 0.2);
          add(x + 6, y0 + 0.2);
          y = y0 + 0.2;
          this.zones.push({ type: 'water', x0: x0 + 2, x1: x0 + 6 + p + exitLen, level: y0 - 0.8 });
          break;
        }
        case 'lava': {
          const dep = 2.4;
          add(x + 3, y);
          for (let i = 1; i <= 6; i++) add(x0 + 3 + i, y0 - dep * (1 - Math.cos((i / 6) * Math.PI)) / 2);
          add(x + p, y);
          for (let i = 1; i <= 6; i++) add(x0 + 9 + p + i, y0 - dep * (1 + Math.cos((i / 6) * Math.PI)) / 2);
          add(x + 6, y0);
          this.zones.push({ type: 'lava', x0: x0 + 3, x1: x0 + 3 + 6 + p + 6, level: y0 - dep + 0.8 });
          break;
        }
        case 'air': {
          // launch ramp, chasm with updraft, landing
          const N = 10;
          for (let i = 1; i <= N; i++) {
            const t = i / N;
            add(x0 + 8 * t, y0 + 3 * t * t);
          }
          const top = y;
          const gapStart = x;
          add(x + 0.01, top - 30, 'wall');
          add(x + p, top - 30);
          add(x + 0.01, top - 1, 'wall');
          add(x + 8, top - 1);
          this.zones.push({ type: 'air', x0: gapStart - 2, x1: gapStart + p + 2, ceil: top + 7, kill: top - 12 });
          break;
        }
      }
      this.sections.push({ type, x0, x1: x });
    }
    // finish straight
    add(x + 10, y);
    this.finishX = x;
    this.sections.push({ type: 'flat', x0: x - 10, x1: x + 40, finish: true });
    add(x + 40, y);
    add(x, y + 8, 'wall');
    this.endX = x;

    for (const pk of this.pickups) pk.y = this.groundY(pk.x) + 1.4;

    // decorations (doodle clouds and grass tufts)
    for (let dx = -20; dx < this.endX; dx += 18 + R() * 25) this.decor.push({ type: 'cloud', x: dx, y: 9 + R() * 6, s: 0.8 + R() * 0.8 });
    this.minY = Math.min(...this.pts.map((p) => p.y));
    this.maxY = Math.max(...this.pts.map((p) => p.y));
  }

  segIndexAt(x) {
    // last segment i with pts[i].x <= x
    const P = this.pts;
    let lo = 0, hi = P.length - 2;
    if (x <= P[0].x) return 0;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (P[mid].x <= x) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  groundY(x) {
    const P = this.pts;
    let i = this.segIndexAt(x);
    // skip vertical segments
    while (i < P.length - 2 && P[i + 1].x - P[i].x < 1e-3 && P[i + 1].x <= x) i++;
    const a = P[i], b = P[i + 1];
    const dx = b.x - a.x;
    if (dx < 1e-3) return Math.max(a.y, b.y);
    const t = Math.max(0, Math.min(1, (x - a.x) / dx));
    return a.y + (b.y - a.y) * t;
  }

  // Penetration query for a point. Returns null or {nx, ny, depth, mat}
  contact(px, py, out) {
    if (py > this.maxY + 0.01) return null;
    const gy = this.groundY(px);
    if (py >= gy) return null;
    const P = this.pts;
    const i0 = this.segIndexAt(px);
    let lo = i0, hi = i0;
    while (lo > 0 && P[lo].x > px - 1.6) lo--;
    while (hi < P.length - 2 && P[hi + 1].x < px + 1.6) hi++;
    let best = Infinity, bx = 0, by = 0, bm = 'ground', bi = i0;
    for (let i = lo; i <= hi; i++) {
      const a = P[i], b = P[i + 1];
      const ex = b.x - a.x, ey = b.y - a.y;
      const l2 = ex * ex + ey * ey;
      let t = l2 > 0 ? ((px - a.x) * ex + (py - a.y) * ey) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const cx = a.x + ex * t, cy = a.y + ey * t;
      const d = (px - cx) ** 2 + (py - cy) ** 2;
      if (d < best) { best = d; bx = cx; by = cy; bm = this.mat[i]; bi = i; }
    }
    let depth = Math.sqrt(best);
    let nx, ny;
    if (depth > 1e-5) {
      nx = (bx - px) / depth; ny = (by - py) / depth;
    } else {
      const a = P[bi], b = P[bi + 1];
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      nx = -(b.y - a.y) / l; ny = (b.x - a.x) / l;
    }
    if (depth > 1.5) { // something went very wrong (deep inside) - push straight up
      nx = 0; ny = 1; depth = gy - py;
    }
    out.nx = nx; out.ny = ny; out.depth = depth; out.mat = bm;
    return out;
  }

  zoneAt(x, type) {
    for (const z of this.zones) if (z.type === type && x >= z.x0 && x <= z.x1) return z;
    return null;
  }

  sectionAt(x) {
    for (const s of this.sections) if (x >= s.x0 && x < s.x1) return s;
    return this.sections[this.sections.length - 1];
  }

  checkpointFor(x) {
    let c = this.checkpoints[0];
    for (const cp of this.checkpoints) if (cp.x <= x) c = cp;
    return c;
  }
}
