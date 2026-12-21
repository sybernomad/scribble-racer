// Turns a finger-drawn stroke into a wheel shape and measures what it is good at.

export const WHEEL_RMAX = 1.35;
export const WHEEL_RMIN = 0.35;
const SAMPLES = 44;
// a stroke reaching ~80% of the way from the pad's center to its edge already makes the biggest wheel
export const SIZE_GAIN = 1.25;

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function smooth(pts, passes) {
  let p = pts;
  for (let k = 0; k < passes; k++) {
    const out = [p[0]];
    for (let i = 1; i < p.length - 1; i++) {
      out.push({
        x: (p[i - 1].x + p[i].x * 2 + p[i + 1].x) / 4,
        y: (p[i - 1].y + p[i].y * 2 + p[i + 1].y) / 4,
      });
    }
    out.push(p[p.length - 1]);
    p = out;
  }
  return p;
}

function resample(pts, n) {
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + dist(pts[i], pts[i - 1]));
  const total = L[L.length - 1];
  if (total < 1e-6) return null;
  const out = [];
  let j = 1;
  for (let k = 0; k < n; k++) {
    const target = (total * k) / (n - 1);
    while (j < pts.length - 1 && L[j] < target) j++;
    const seg = L[j] - L[j - 1] || 1;
    const t = Math.min(1, Math.max(0, (target - L[j - 1]) / seg));
    out.push({
      x: pts[j - 1].x + (pts[j].x - pts[j - 1].x) * t,
      y: pts[j - 1].y + (pts[j].y - pts[j - 1].y) * t,
    });
  }
  return out;
}

function pathLength(pts) {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += dist(pts[i], pts[i - 1]);
  return s;
}

/**
 * stroke: [{x,y}] in drawing-box pixels (y down). boxSize: box width in px.
 * Returns a wheel { points (world units, y up, centered), radius, closed, grip, paddle, round, speed }
 * or null when the stroke is too small to be a wheel.
 */
export function buildWheel(stroke, boxSize) {
  if (!stroke || stroke.length < 2) return null;
  let pts = stroke.map((p) => ({ x: p.x, y: p.y }));
  if (pathLength(pts) < boxSize * 0.08) return null;
  pts = smooth(pts, 2);

  // bounding extent to decide closedness
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const extent = Math.max(maxX - minX, maxY - minY, 1);
  const closed = pts.length > 6 && dist(pts[0], pts[pts.length - 1]) < extent * 0.3;
  if (closed) pts.push({ ...pts[0] });

  const rs = resample(pts, SAMPLES);
  if (!rs) return null;

  // centroid (arc-length uniform samples => simple mean is fine)
  let cx = 0, cy = 0;
  const body = closed ? rs.slice(0, -1) : rs;
  for (const p of body) { cx += p.x; cy += p.y; }
  cx /= body.length; cy /= body.length;

  let maxR = 0;
  for (const p of rs) maxR = Math.max(maxR, Math.hypot(p.x - cx, p.y - cy));
  if (maxR < 2) return null;

  const radius = Math.min(WHEEL_RMAX, Math.max(WHEEL_RMIN, (maxR / (boxSize * 0.5)) * WHEEL_RMAX * SIZE_GAIN));
  const s = radius / maxR;
  const points = rs.map((p) => ({ x: (p.x - cx) * s, y: -(p.y - cy) * s }));
  return analyse(points, closed, radius);
}

function analyse(points, closed, radius) {
  // --- roundness: how constant the distance from the hub is
  const rr = points.map((p) => Math.hypot(p.x, p.y));
  const mean = rr.reduce((a, b) => a + b, 0) / rr.length;
  const sd = Math.sqrt(rr.reduce((a, b) => a + (b - mean) ** 2, 0) / rr.length);
  const round = Math.max(0, Math.min(1, 1 - sd / Math.max(mean, 1e-3)));

  // --- sharp outer corners (grip)
  const coarse = resample(points, 30);
  let corners = 0;
  let lastCorner = -10;
  const n = coarse.length;
  for (let i = 0; i < n; i++) {
    let a, b;
    if (i === 0 || i === n - 1) {
      if (!closed) continue;
      a = coarse[n - 2]; b = coarse[1];
      if (i === n - 1) continue; // same point as 0
    } else {
      a = coarse[i - 1]; b = coarse[i + 1];
    }
    const c = coarse[i];
    const v1x = a.x - c.x, v1y = a.y - c.y, v2x = b.x - c.x, v2y = b.y - c.y;
    const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
    if (l1 < 1e-6 || l2 < 1e-6) continue;
    const ang = Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2))));
    const r = Math.hypot(c.x, c.y);
    if (ang < (128 * Math.PI) / 180 && r > radius * 0.55 && i - lastCorner > 1) {
      corners++;
      lastCorner = i;
    }
  }
  const grip = Math.max(0, Math.min(1, corners * 0.22 + (1 - round) * 0.8));

  // --- paddle power: how much the outline faces the direction of spin
  let num = 0, den = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const p = points[i], q = points[i + 1];
    const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
    const mr = Math.hypot(mx, my);
    const sl = Math.hypot(q.x - p.x, q.y - p.y);
    if (mr < 1e-4 || sl < 1e-6) continue;
    const nx = -(q.y - p.y) / sl, ny = (q.x - p.x) / sl; // segment normal
    const tx = -my / mr, ty = mx / mr; // spin direction at that spot
    const w = sl * (mr / radius);
    num += Math.abs(nx * tx + ny * ty) * w;
    den += w;
  }
  const paddle = den > 0 ? num / den : 0;

  // the rolling speed potential: big and round
  const speed = Math.max(0, Math.min(1, (round ** 3) * (radius / WHEEL_RMAX)));

  return { points, closed, radius, round, grip, paddle, speed, corners };
}

// ---------- preset shapes (used by the rival and as the starting wheel) ----------
function fromPolar(fn, n, closed = true) {
  const stroke = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2;
    const r = fn(t);
    stroke.push({ x: 100 + Math.cos(t) * r, y: 100 + Math.sin(t) * r });
  }
  if (!closed) stroke.pop();
  return stroke;
}

export const PRESETS = {
  circle: () => buildWheel(fromPolar(() => 57, 60), 200),
  bigCircle: () => buildWheel(fromPolar(() => 80, 60), 200),
  star: () =>
    buildWheel(
      (() => {
        const s = [];
        for (let i = 0; i <= 10; i++) {
          const t = (i / 10) * Math.PI * 2 - Math.PI / 2;
          const r = i % 2 === 0 ? 71 : 35;
          s.push({ x: 100 + Math.cos(t) * r, y: 100 + Math.sin(t) * r });
        }
        // densify edges so the corners survive smoothing
        const d = [];
        for (let i = 0; i < s.length - 1; i++)
          for (let k = 0; k < 8; k++)
            d.push({ x: s[i].x + ((s[i + 1].x - s[i].x) * k) / 8, y: s[i].y + ((s[i + 1].y - s[i].y) * k) / 8 });
        d.push(s[s.length - 1]);
        return d;
      })(),
      200
    ),
  cross: () => {
    const c = { x: 100, y: 100 };
    const arms = [
      { x: 100, y: 22 }, { x: 178, y: 100 }, { x: 100, y: 178 }, { x: 22, y: 100 },
    ];
    const s = [];
    for (const a of arms) {
      for (let k = 0; k <= 10; k++) s.push({ x: c.x + ((a.x - c.x) * k) / 10, y: c.y + ((a.y - c.y) * k) / 10 });
      for (let k = 10; k >= 0; k--) s.push({ x: c.x + ((a.x - c.x) * k) / 10, y: c.y + ((a.y - c.y) * k) / 10 });
    }
    return buildWheel(s, 200);
  },
  scribble: () => {
    const s = [];
    let x = 70, y = 80;
    for (let i = 0; i < 26; i++) {
      x += Math.sin(i * 2.3) * 28;
      y += Math.cos(i * 1.7) * 24;
      s.push({ x: Math.max(40, Math.min(160, x)), y: Math.max(40, Math.min(160, y)) });
    }
    return buildWheel(s, 200);
  },
};
