// Rival brain: looks ahead, picks a preset wheel for the coming terrain (with human-ish delay and mistakes).
import { PRESETS } from './shape.js';

const BEST = {
  flat: 'bigCircle', hills: 'bigCircle', stairs: 'star', wall: 'star', down: 'circle',
  ice: 'star', water: 'cross', lava: 'bigCircle', air: 'cross',
};
const ALT = { bigCircle: 'circle', star: 'circle', cross: 'star', circle: 'circle' };

export class RivalAI {
  constructor(car, track, skill) {
    this.car = car;
    this.track = track;
    this.skill = skill;
    this.shapes = {};
    for (const k of Object.keys(PRESETS)) this.shapes[k] = PRESETS[k]();
    this.current = 'circle';
    this.target = 'circle';
    this.pending = null;
    this.pendingAt = 0;
    this.itemTimer = 0;
    car.power = 0.66 + skill * 0.22;
    car.setShape(this.shapes.circle);
  }

  update(dt, time, player) {
    const car = this.car;
    if (car.dead > 0) {
      // learned the hard way: respawn with the right wheel
      if (this.target && this.current !== this.target) {
        this.pending = this.target;
        this.pendingAt = time;
        this.learnUntil = time + 15;
      }
      return;
    }
    const look = 4 + Math.max(0, car.vx) * (0.35 + this.skill * 0.25);
    const ahead = this.track.sectionAt(car.x + look);
    const here = this.track.sectionAt(car.x + 1.5);
    // when already inside a hazard, keep the tool for it until clear of it
    const hazard = ['water', 'air', 'lava', 'stairs', 'wall', 'ice'];
    let type = hazard.includes(here.type) && car.x < here.x1 - 1 ? here.type : ahead.type;
    let want = BEST[type] || 'circle';
    if (want !== this.target) {
      this.target = want;
      this.targetAt = time;
      this.pending = want === this.current ? null : want;
      // sometimes the rival grabs a so-so shape first
      if (this.pending && time > (this.learnUntil || 0) && Math.random() < 0.15 + (1 - this.skill) * 0.6) this.pending = ALT[want];
      this.pendingAt = time + (2.6 - this.skill * 1.8) * (0.7 + Math.random() * 0.6);
    }
    // stuck (or just slow) with the wrong wheel? fix it, like a player would
    if ((car.stuckTime > 1.5 || time - (this.targetAt || 0) > 4.5) && this.current !== want && !this.pending) {
      this.pending = want;
      this.pendingAt = time + 0.8 + (1 - this.skill);
      this.learnUntil = time + 15;
    }
    if (this.pending && time >= this.pendingAt) {
      this.current = this.pending;
      this.pending = null;
      car.setShape(this.shapes[this.current]);
      car.events.push({ type: 'redraw' });
    }

    // rubber band: keep races close but beatable
    const gap = car.x - player.x;
    const base = 0.66 + this.skill * 0.22;
    // eases off when ahead of you, pushes a little when far behind
    car.power = base + (gap < -25 ? 0.08 : 0) - (gap > 6 ? 0.1 : 0) - (gap > 20 ? 0.12 : 0);

    // boost on easy ground
    if (car.boost >= 34 && (type === 'flat' || type === 'hills') && Math.random() < dt * (0.08 + this.skill * 0.3) && gap < 5) car.useBoost();

    // items: scribble the player when they're close
    if (car.item) {
      this.itemTimer += dt;
      if (this.itemTimer > 1.5 + (1 - this.skill) * 3 && Math.abs(gap) < 40) {
        this.itemTimer = 0;
        car.item = null;
        player.scribbleTime = 3;
        car.events.push({ type: 'scribbled', target: player });
      }
    }

    // stuck? rivals reset like a player would
    if (car.stuckTime > 4) {
      car.stuckTime = 0;
      car.kill('stuck');
    }
  }
}
