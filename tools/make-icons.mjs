// Generates the PWA PNG icons with no dependencies: node tools/make-icons.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const PAPER = hex('#fbf8ee'), INK = hex('#2b2b3a'), BLUE = hex('#4c86f0'), YEL = hex('#ffd23f'), GRID = hex('#d6e3f3');

// signed-distance helpers in unit space (0..1)
const segDist = (px, py, ax, ay, bx, by) => {
  const ex = bx - ax, ey = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * ex + (py - ay) * ey) / (ex * ex + ey * ey)));
  return Math.hypot(px - ax - ex * t, py - ay - ey * t);
};
const starPts = (cx, cy, R, r, n = 5, rot = -Math.PI / 2) => {
  const p = [];
  for (let i = 0; i <= n * 2; i++) {
    const a = rot + (i * Math.PI) / n;
    const rr = i % 2 ? r : R;
    p.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return p;
};
const polyDist = (px, py, pts) => {
  let d = Infinity;
  for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, segDist(px, py, ...pts[i], ...pts[i + 1]));
  return d;
};
const inRoundRect = (x, y, x0, y0, x1, y1, r) => {
  const cx = Math.max(x0 + r, Math.min(x1 - r, x)), cy = Math.max(y0 + r, Math.min(y1 - r, y));
  return Math.hypot(x - cx, y - cy) <= r;
};

function render(size, maskable) {
  const buf = Buffer.alloc(size * size * 4);
  const S = 3; // supersample
  const pad = maskable ? 0.12 : 0;
  const map = (u) => pad + u * (1 - pad * 2);
  const wheelA = starPts(map(0.3), map(0.66), map(0.17) - pad, map(0.08) - pad);
  const stroke = 0.03 * (1 - pad * 2);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let acc = [0, 0, 0, 0];
    for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
      const u = (x + (sx + 0.5) / S) / size, v = (y + (sy + 0.5) / S) / size;
      let col = null, a = 1;
      // background tile
      const bgR = maskable ? 0 : 0.2;
      if (maskable || inRoundRect(u, v, 0.02, 0.02, 0.98, 0.98, bgR)) {
        col = PAPER;
        if ((u * 10) % 1 < 0.03 || (v * 10) % 1 < 0.03) col = GRID;
        if (!maskable && !inRoundRect(u, v, 0.045, 0.045, 0.955, 0.955, bgR - 0.02)) col = INK;
      } else { a = 0; col = [0, 0, 0]; }
      if (a) {
        // ground line
        if (Math.abs(v - map(0.86)) < stroke * 0.6 && u > map(0.05) && u < map(0.95)) col = INK;
        // body
        const bx0 = map(0.22), bx1 = map(0.8), by0 = map(0.4), by1 = map(0.58);
        if (inRoundRect(u, v, bx0 - stroke, by0 - stroke, bx1 + stroke, by1 + stroke, 0.06)) col = INK;
        if (inRoundRect(u, v, bx0, by0, bx1, by1, 0.05)) col = BLUE;
        // head
        const hd = Math.hypot(u - map(0.45), v - map(0.33));
        if (hd < map(0.09) - pad + stroke) col = INK;
        if (hd < map(0.09) - pad) col = v < map(0.32) ? BLUE : [255, 255, 255];
        // star wheel (back) and round wheel (front)
        if (polyDist(u, v, wheelA) < stroke * 0.9) col = INK;
        const wd = Math.hypot(u - map(0.7), v - map(0.66));
        if (Math.abs(wd - (map(0.17) - pad)) < stroke * 0.9) col = INK;
        if (wd < map(0.04) - pad || Math.hypot(u - map(0.3), v - map(0.66)) < map(0.04) - pad) col = YEL;
        // pencil scribble mark
        if (segDist(u, v, map(0.12), map(0.2), map(0.28), map(0.12)) < stroke * 0.5) col = hex('#ef5a4c');
        if (segDist(u, v, map(0.12), map(0.26), map(0.3), map(0.18)) < stroke * 0.5) col = hex('#ef5a4c');
      }
      acc[0] += col[0] * a; acc[1] += col[1] * a; acc[2] += col[2] * a; acc[3] += 255 * a;
    }
    const n = S * S, i = (y * size + x) * 4;
    const al = acc[3] / n;
    buf[i + 3] = Math.round(al);
    for (let k = 0; k < 3; k++) buf[i + k] = al > 0 ? Math.round((acc[k] / n) * (255 / al)) : 0;
  }
  return png(size, size, buf);
}

mkdirSync(new URL('../icons/', import.meta.url), { recursive: true });
const out = (name, size, mask) => writeFileSync(new URL(`../icons/${name}`, import.meta.url), render(size, mask));
out('icon-192.png', 192, false);
out('icon-512.png', 512, false);
out('icon-maskable-512.png', 512, true);
out('apple-touch-icon.png', 180, true);
console.log('icons written');
