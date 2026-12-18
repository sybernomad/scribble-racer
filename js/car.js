// Vehicle physics: one rigid chassis plus two spinning wheels of any drawn shape.
// Sequential-impulse contacts against the track polyline, run in small substeps.

import { PRESETS, WHEEL_RMIN } from './shape.js';

export const G = 20;
const OMEGA_MAX = 11; // rad/s of the wheel relative to the chassis
const TAU_MAX = 18; // motor torque per wheel
const BODY_PTS = [
  { x: -1.55, y: -0.3 }, { x: 1.55, y: -0.3 }, { x: -1.5, y: 0.35 }, { x: 1.5, y: 0.35 },
  { x: 0, y: -0.35 }, { x: -0.75, y: -0.35 }, { x: 0.75, y: -0.35 },
];
const HEAD = { x: 0.15, y: 1.0 };
const AXLES = [{ x: -1.25, y: -0.45 }, { x: 1.25, y: -0.45 }];

const SURF = {
  ground: { mu: 0.95, grip: 0.35 },
  wall: { mu: 0.25, grip: 1.9 },
  ice: { mu: 0.04, grip: 0.95 },
};

const tmp = { nx: 0, ny: 0, depth: 0, mat: '' };

export class Car {
  constructor(track, opts) {
    this.track = track;
    this.name = opts.name;
    this.color = opts.color;
    this.isPlayer = !!opts.isPlayer;
    this.lane = opts.lane || 0; // depth (z) of this racer's lane
    this.id = opts.isPlayer ? 'p' : 'r';
    this.frame = opts.frame || 'kart';
    this.skin = opts.skin || 'ink';
    this.m = 1;
    this.I = 1.8;
    this.power = 1;
    this.shape = PRESETS.circle();
    this.wheels = AXLES.map((off) => ({ off, theta: Math.random() * 6, W: 0, scale: 1, melt: 0, contact: false, sub: 0 }));
    this.boost = 30;
    this.boostTime = 0;
    this.item = null;
    this.scribbleTime = 0;
    this.scribbleShape = PRESETS.scribble();
    this.finished = false;
    this.finishTime = 0;
    this.dead = 0; // respawn timer
    this.upsideTime = 0;
    this.airTime = 0;
    this.stuckTime = 0;
    this.lastProgressX = 0;
    this.events = []; // for sound/particles: {type, x, y}
    this.throttle = 0;
    this.spawn(track.startX, 0);
  }

  spawn(x, lift = 0.5) {
    const r = this.activeShape().radius;
    this.x = x;
    this.y = this.track.groundY(x) + r + 0.45 + 0.4 + lift;
    // look a bit around for the highest ground under the car
    for (const dx of [-1.6, 0, 1.6]) this.y = Math.max(this.y, this.track.groundY(x + dx) + r + 0.9 + lift);
    this.a = 0; this.vx = 0; this.vy = 0; this.w = 0;
    for (const wh of this.wheels) { wh.W = 0; wh.scale = 1; wh.melt = 0; }
    this.upsideTime = 0; this.stuckTime = 0;
  }

  activeShape() {
    return this.scribbleTime > 0 ? this.scribbleShape : this.shape;
  }

  setShape(shape) {
    this.shape = shape;
    for (const wh of this.wheels) { wh.scale = 1; wh.melt = 0; }
  }

  wheelRadius(wh) { return this.activeShape().radius * wh.scale; }

  useBoost() {
    if (this.boost >= 34 && this.boostTime <= 0 && !this.dead) {
      this.boost -= 34;
      this.boostTime = 1.4;
      this.events.push({ type: 'boost' });
      return true;
    }
    return false;
  }

  kill(reason) {
    if (this.dead > 0 || this.finished) return;
    this.dead = 1.1;
    this.events.push({ type: 'die', reason, x: this.x, y: this.y });
  }

  axleWorld(wh) {
    const c = Math.cos(this.a), s = Math.sin(this.a);
    return { x: this.x + c * wh.off.x - s * wh.off.y, y: this.y + s * wh.off.x + c * wh.off.y };
  }

  // one physics substep
  step(dt, raceOn) {
    const tr = this.track;
    if (this.dead > 0) {
      this.dead -= dt;
      if (this.dead <= 0) {
        const cp = tr.checkpointFor(this.x);
        this.spawn(cp.x, 0.6);
      }
      return;
    }
    const shape = this.activeShape();
    const P = shape.points;
    const boosting = this.boostTime > 0;
    const omegaMax = OMEGA_MAX * (boosting ? 1.4 : 1) * this.power;
    const throttle = this.finished ? 0 : raceOn ? 1 : 0;
    this.throttle = throttle;

    // ---- external forces
    this.vy -= G * dt;
    if (boosting) {
      const f = G * 0.75 * dt;
      this.vx += Math.cos(this.a) * f;
      this.vy += Math.sin(this.a) * f;
    }

    const water = tr.zoneAt(this.x, 'water');
    const air = tr.zoneAt(this.x, 'air');
    const lava = tr.zoneAt(this.x, 'lava');

    // wheel inertia & motor
    for (const wh of this.wheels) {
      const r = shape.radius * wh.scale;
      wh.Iw = Math.max(0.03, 0.5 * 0.3 * r * r);
      const rel = wh.W - this.w;
      const target = -omegaMax * throttle;
      let dL = (target - rel) * wh.Iw * 0.5;
      const lim = TAU_MAX * (1 + 0.7 * shape.grip) * this.power * (boosting ? 1.3 : 1) * dt;
      if (throttle === 0) dL = Math.max(-0.4 * dt, Math.min(0.4 * dt, dL));
      dL = Math.max(-lim, Math.min(lim, dL));
      wh.W += dL / wh.Iw;
      this.w -= (dL / this.I) * 0.08;
    }

    // ---- water: buoyancy, drag, paddle thrust
    if (water) {
      const depthBody = water.level - this.y;
      const sub = Math.max(0, Math.min(1, (depthBody + 0.6) / 1.2));
      if (sub > 0) {
        this.vy += G * 1.4 * sub * dt;
        this.vy *= 1 - 2.6 * sub * dt;
        this.vx *= 1 - 0.7 * sub * dt;
        this.w *= 1 - 2.5 * sub * dt;
        this.w += (-this.a * 3) * sub * dt; // keep level-ish when floating
      }
      for (const wh of this.wheels) {
        const ax = this.axleWorld(wh);
        const r = shape.radius * wh.scale;
        const frac = Math.max(0, Math.min(1, (water.level - (ax.y - r)) / (2 * r)));
        wh.sub = frac;
        if (frac > 0) {
          const rel = wh.W - this.w;
          const spin = Math.max(-1, Math.min(1, -rel / OMEGA_MAX));
          const thrust = G * (0.035 + 1.3 * Math.max(0, (shape.paddle - 0.4) / 0.6) ** 1.3) * spin * frac * 0.5;
          this.vx += Math.cos(this.a) * thrust * dt;
          this.vy += Math.sin(this.a) * thrust * dt * 0.3;
          wh.W -= rel * shape.paddle * 4 * frac * dt; // paddles feel the water
        }
      }
      if (Math.random() < 0.05 * Math.abs(this.vx)) this.events.push({ type: 'splash', x: this.x - 1.3, y: water.level });
    } else for (const wh of this.wheels) wh.sub = 0;

    // ---- updraft: propeller lift
    if (air) {
      let lift = 0;
      for (const wh of this.wheels) {
        const rel = Math.abs(wh.W - this.w);
        const eff = Math.max(0, (shape.paddle - 0.55) / 0.45);
        lift += 0.5 * G * 1.75 * eff * Math.min(1, rel / OMEGA_MAX) * Math.min(1, wh.scale * shape.radius / 0.9);
      }
      const fade = Math.max(0, Math.min(1, (air.ceil - this.y) / 3));
      this.vy += lift * fade * dt;
      this.vx += lift * 0.3 * dt;
      this.vy *= 1 - 0.5 * dt;
      this.liftNow = lift * fade;
      if (this.y < air.kill) this.kill('fall');
    } else this.liftNow = 0;

    // ---- contacts
    const c = Math.cos(this.a), s = Math.sin(this.a);
    let anyContact = false;
    for (const wh of this.wheels) {
      const ax = this.x + c * wh.off.x - s * wh.off.y;
      const ay = this.y + s * wh.off.x + c * wh.off.y;
      const rAx = ax - this.x, rAy = ay - this.y;
      const ct = Math.cos(wh.theta), st = Math.sin(wh.theta);
      const sc = wh.scale;
      wh.contact = false;
      let inLava = false;
      for (let i = 0; i < P.length; i++) {
        const lx = P[i].x * sc, ly = P[i].y * sc;
        const px = ax + ct * lx - st * ly;
        const py = ay + st * lx + ct * ly;
        if (lava && py < lava.level && px > lava.x0 && px < lava.x1) inLava = true;
        if (!tr.contact(px, py, tmp)) continue;
        wh.contact = true;
        anyContact = true;
        const surf = SURF[tmp.mat] || SURF.ground;
        const mu = surf.mu + surf.grip * shape.grip;
        this.resolve(px, py, rAx, rAy, wh, px - ax, py - ay, tmp.nx, tmp.ny, tmp.depth, mu, dt);
        if (tmp.mat === 'wall' || tmp.mat === 'ice') { wh.stick = 0.3; wh.snx = tmp.nx; wh.sny = tmp.ny; }
      }
      // spiky wheels dig in: a pull toward walls/ice they were just touching
      if (wh.stick > 0) {
        wh.stick -= dt;
        const pull = G * 0.55 * shape.grip * shape.grip;
        this.vx -= wh.snx * pull * dt;
        this.vy -= wh.sny * pull * dt;
      }
      if (inLava) {
        wh.melt += dt;
        wh.scale = Math.max(WHEEL_RMIN / shape.radius, wh.scale - 0.11 * dt);
        if (Math.random() < 0.15) this.events.push({ type: 'spark', x: ax, y: lava.level });
      }
    }
    // chassis points
    const pts = [...BODY_PTS, HEAD];
    for (let i = 0; i < pts.length; i++) {
      const q = pts[i];
      const px = this.x + c * q.x - s * q.y;
      const py = this.y + s * q.x + c * q.y;
      if (lava && i >= 4 && i <= 6 && py < lava.level && px > lava.x0 && px < lava.x1) { this.kill('lava'); return; }
      if (!tr.contact(px, py, tmp)) continue;
      if (q === HEAD) this.headHit = true;
      const surf = SURF[tmp.mat] || SURF.ground;
      this.resolve(px, py, px - this.x, py - this.y, null, 0, 0, tmp.nx, tmp.ny, tmp.depth, surf.mu * 0.6, dt);
    }

    if (!anyContact) this.airTime += dt; else this.airTime = 0;
    // gentle self-righting in the air so the toy stays fun
    if (this.airTime > 0.15 && !water) {
      this.w += (-this.a * 3.5 - this.w * 1.2) * dt;
    } else if (this.airTime < 0.3) {
      // arcade assist: keep the chassis roughly following the ground slope (no wheelie flips)
      const span = 1.6;
      const gyF = tr.groundY(this.x + span), gyB = tr.groundY(this.x - span);
      const slopeA = Math.max(-1.0, Math.min(1.0, Math.atan2(gyF - gyB, span * 2)));
      const err = this.a - slopeA;
      const ex = Math.abs(err) - 0.25;
      if (ex > 0) this.w -= (Math.sign(err) * ex * 16 + this.w * Math.min(1, ex * 2) * 1.5) * dt;
    }

    // ---- integrate
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.a += this.w * dt;
    if (this.a > Math.PI) this.a -= Math.PI * 2;
    if (this.a < -Math.PI) this.a += Math.PI * 2;
    for (const wh of this.wheels) wh.theta += wh.W * dt;

    if (this.y < tr.groundY(this.x) - 14) this.kill('fall');
    if (this.x < -26) { this.x = -26; this.vx = Math.max(0, this.vx); }
  }

  resolve(px, py, rAx, rAy, wh, rWx, rWy, nx, ny, depth, mu, dt) {
    const m = this.m, I = this.I;
    const Iw = wh ? wh.Iw : 1;
    const vel = () => {
      let vx = this.vx - this.w * rAy, vy = this.vy + this.w * rAx;
      if (wh) { vx += -wh.W * rWy; vy += wh.W * rWx; }
      else { vx += -this.w * rWy; vy += this.w * rWx; }
      return [vx, vy];
    };
    const kOf = (dx, dy) => {
      const ca = rAx * dy - rAy * dx;
      let k = 1 / m + (ca * ca) / I;
      if (wh) { const cw = rWx * dy - rWy * dx; k += (cw * cw) / Iw; }
      return k;
    };
    const apply = (jx, jy) => {
      this.vx += jx / m; this.vy += jy / m;
      this.w += (rAx * jy - rAy * jx) / I;
      if (wh) wh.W += (rWx * jy - rWy * jx) / Iw;
    };
    let [vx, vy] = vel();
    const vn = vx * nx + vy * ny;
    const bias = Math.min(2, (0.08 * Math.max(0, depth - 0.006)) / dt);
    if (vn >= bias) return;
    const jn = (bias - vn) / kOf(nx, ny);
    apply(jn * nx, jn * ny);
    const tx = -ny, ty = nx;
    [vx, vy] = vel();
    const vt = vx * tx + vy * ty;
    let jt = -vt / kOf(tx, ty);
    const maxF = mu * jn;
    jt = Math.max(-maxF, Math.min(maxF, jt));
    apply(jt * tx, jt * ty);
  }

  // once per frame bookkeeping
  update(dt, raceTime) {
    if (this.boostTime > 0) this.boostTime -= dt;
    if (this.scribbleTime > 0) {
      this.scribbleTime -= dt;
      if (this.scribbleTime <= 0) for (const wh of this.wheels) wh.scale = 1;
    }
    if (!this.dead) this.boost = Math.min(100, this.boost + dt * 3);
    // upside-down / stuck recovery
    const upside = Math.abs(this.a) > 1.9 || this.headHit;
    this.headHit = false;
    if (upside && !this.dead) this.upsideTime += dt; else this.upsideTime = 0;
    if (this.upsideTime > 1.2) {
      this.upsideTime = 0;
      this.events.push({ type: 'flip' });
      this.spawn(this.x - 1, 0.8);
    }
    if (raceTime > 0 && !this.finished && !this.dead) {
      if (this.x > this.lastProgressX + 1.5) { this.lastProgressX = this.x; this.stuckTime = 0; }
      else this.stuckTime += dt;
    }
  }
}

export function collideCars(a, b) {
  if (a.dead || b.dead) return;
  const circlesOf = (car) => {
    const out = [{ x: car.x, y: car.y + 0.1, r: 0.8 }];
    for (const wh of car.wheels) {
      const p = car.axleWorld(wh);
      out.push({ x: p.x, y: p.y, r: car.wheelRadius(wh) * 0.85 });
    }
    return out;
  };
  const ca = circlesOf(a), cb = circlesOf(b);
  for (const p of ca) for (const q of cb) {
    const dx = q.x - p.x, dy = q.y - p.y;
    const d = Math.hypot(dx, dy);
    const minD = p.r + q.r;
    if (d >= minD || d < 1e-4) continue;
    const nx = dx / d, ny = dy / d;
    const push = (minD - d) / 2;
    a.x -= nx * push; a.y -= ny * push;
    b.x += nx * push; b.y += ny * push;
    const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (rv < 0) {
      const j = -rv * 0.65;
      a.vx -= nx * j; a.vy -= ny * j;
      b.vx += nx * j; b.vy += ny * j;
      if (-rv > 3) { a.events.push({ type: 'bump', x: p.x + nx * p.r, y: p.y + ny * p.r }); }
    }
  }
}
