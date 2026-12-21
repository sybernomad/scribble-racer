import { Track, LEVELS, HINTS } from './track.js';
import { Car } from './car.js';
import { RivalAI } from './ai.js';
import { Renderer3D, LANES } from './render3d.js';
import { buildWheel, PRESETS, WHEEL_RMAX, SIZE_GAIN } from './shape.js';
import { FRAMES, SKINS } from './vehicles.js';

const $ = (id) => document.getElementById(id);
const SAVE_KEY = 'scribble-racer-v1';
const STEP = 1 / 60;
const SUBSTEPS = 8;
const PLAYER_COLOR = '#3f8cff';
const RIVAL_COLOR = '#ff5a3c';

// ---------------- save data ----------------
const defaults = { unlocked: 1, stars: {}, best: {}, bestSolo: {}, sound: true, frame: 'kart', skin: 'ink', mode: 'solo' };
const save = (() => {
  try { return Object.assign({}, defaults, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); }
  catch { return { ...defaults }; }
})();
// saves from before v2 stored 'race' only because it was the old default: switch them to solo once
if (!save.v || save.v < 2) { save.mode = 'solo'; save.v = 2; }
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch {} };
const totalStars = () => Object.values(save.stars).reduce((a, b) => a + b, 0);

// ---------------- audio (tiny synth) ----------------
let actx = null;
function beep(freq, dur = 0.12, type = 'square', vol = 0.08, slide = 0) {
  if (!save.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), actx.currentTime + dur);
    g.gain.setValueAtTime(vol, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + dur);
    o.connect(g).connect(actx.destination);
    o.start(); o.stop(actx.currentTime + dur);
  } catch {}
}
const sfx = {
  count: () => beep(440, 0.15), go: () => beep(880, 0.3),
  draw: () => beep(620, 0.08, 'triangle', 0.07, 300),
  pickup: () => beep(700, 0.15, 'triangle', 0.08, 500),
  boost: () => beep(200, 0.5, 'sawtooth', 0.06, 600),
  die: () => beep(300, 0.4, 'sawtooth', 0.07, -250),
  scribble: () => beep(500, 0.35, 'square', 0.05, -380),
  splash: () => beep(180, 0.25, 'sine', 0.08, -100),
  win: () => { beep(523, 0.15); setTimeout(() => beep(659, 0.15), 140); setTimeout(() => beep(784, 0.3), 280); },
  lose: () => { beep(392, 0.2); setTimeout(() => beep(330, 0.35), 180); },
};

// ---------------- renderer ----------------
let renderer;
try {
  renderer = new Renderer3D($('game'), $('reactions'));
} catch (e) {
  document.body.innerHTML = '<p style="font:18px sans-serif;padding:24px">Sorry — this game needs WebGL, which your browser has turned off.</p>';
  throw e;
}

// ---------------- screens ----------------
const screens = ['menu', 'how', 'levels', 'pause', 'result', 'garage'];
function show(id) {
  for (const s of screens) $(s).classList.toggle('hidden', s !== id);
  document.body.classList.toggle('in-menu', !!id && id !== 'pause' && id !== 'result');
  if (renderer) layout();
}
let backTo = 'menu';
document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => show(backTo)));
$('btn-play').onclick = () => { buildLevelGrid(); backTo = 'menu'; show('levels'); };
$('btn-how').onclick = () => { backTo = 'menu'; show('how'); };
$('btn-garage').onclick = () => { buildGarage(); backTo = 'menu'; show('garage'); };
const syncSound = () => ($('btn-sound').textContent = save.sound ? '🔊' : '🔇');
$('btn-sound').onclick = () => { save.sound = !save.sound; persist(); syncSound(); };
syncSound();

document.querySelectorAll('#mode-toggle button').forEach((b) => {
  b.onclick = () => { save.mode = b.dataset.mode; persist(); buildLevelGrid(); };
});

function buildLevelGrid() {
  document.querySelectorAll('#mode-toggle button').forEach((b) => {
    const on = b.dataset.mode === save.mode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', on);
  });
  $('mode-note').textContent = save.mode === 'solo'
    ? 'No rival — ★ finish · ★ no crashes · ★ beat par time'
    : 'Beat your rival — win by 3s for ★★, by 7s for ★★★';
  const grid = $('level-grid');
  grid.innerHTML = '';
  LEVELS.forEach((lvl, i) => {
    const b = document.createElement('button');
    const locked = i >= save.unlocked;
    b.className = 'lvl' + (locked ? ' locked' : '');
    const icons = [...new Set(lvl.sections.map((s) => s[0]))].filter((t) => t !== 'flat').map((t) => HINTS[t].icon).join('');
    const st = save.stars[i] || 0;
    b.innerHTML = `<b>${locked ? '🔒' : i + 1}</b><span class="icons">${icons}</span><span class="stars">${'★'.repeat(st)}${'☆'.repeat(3 - st)}</span>`;
    b.title = lvl.name;
    if (!locked) b.onclick = () => startRace(i);
    grid.appendChild(b);
  });
}

function buildGarage() {
  const stars = totalStars();
  $('garage-stars').textContent = `★ ${stars}`;
  const fill = (el, list, key) => {
    el.innerHTML = '';
    for (const it of list) {
      const b = document.createElement('button');
      const locked = stars < it.stars;
      b.className = 'item' + (locked ? ' locked' : '') + (save[key] === it.id ? ' sel' : '');
      b.innerHTML = `<span class="ic">${locked ? '🔒' : it.icon}</span><span class="nm">${it.name}</span>${locked ? `<span class="need">★ ${it.stars}</span>` : ''}`;
      if (!locked) b.onclick = () => { save[key] = it.id; persist(); buildGarage(); syncDemo(); };
      el.appendChild(b);
    }
  };
  fill($('garage-frames'), FRAMES, 'frame');
  fill($('garage-skins'), SKINS, 'skin');
}

// ---------------- game state ----------------
let game = null;
let paused = false;

function startRace(levelIndex) {
  const track = new Track(levelIndex);
  const solo = save.mode === 'solo';
  const player = new Car(track, { name: 'You', color: PLAYER_COLOR, isPlayer: true, lane: solo ? 0 : LANES.p, frame: save.frame, skin: save.skin });
  player.spawn(track.startX, 0);
  let rival = null, ai = null;
  if (!solo) {
    const rf = FRAMES[(levelIndex + 1) % FRAMES.length].id;
    const rs = SKINS[levelIndex % SKINS.length].id;
    rival = new Car(track, { name: LEVELS[levelIndex].rival, color: RIVAL_COLOR, lane: LANES.r, frame: rf, skin: rs });
    rival.spawn(track.startX, 0);
    ai = new RivalAI(rival, track, LEVELS[levelIndex].skill);
  }
  game = {
    level: levelIndex, track, player, rival, ai, cars: rival ? [rival, player] : [player], solo, crashes: 0,
    time: 0, raceTime: 0, countdown: 3.5, state: 'countdown', shownHints: new Set(),
    resultTimer: -1, rivalDoneAt: -1, acc: 0, lastCount: 4, lead: 0,
  };
  if (!history.length) addHistory(player.shape);
  else player.setShape(history[0]);
  showPadShape(player.shape);
  paused = false;
  show(null);
  renderer.clearReactions();
  $('hud').classList.remove('hidden');
  $('panel').classList.remove('hidden');
  $('prog-rival').classList.toggle('hidden', solo);
  $('hint').classList.add('hidden');
  $('toast').classList.add('hidden');
  layout();
  renderer.follow(player, 1, true);
}

function endToMenu() {
  game = null;
  renderer.clearReactions();
  $('hud').classList.add('hidden');
  $('panel').classList.add('hidden');
  buildLevelGrid();
  backTo = 'menu';
  show('levels');
  layout();
}

$('btn-pause').onclick = () => pause(true);
$('btn-resume').onclick = () => pause(false);
$('btn-restart').onclick = () => startRace(game.level);
$('btn-quit').onclick = endToMenu;
$('btn-again').onclick = () => startRace(game.level);
$('btn-menu').onclick = endToMenu;
$('btn-next').onclick = () => startRace(Math.min(LEVELS.length - 1, game.level + 1));
function pause(p) {
  if (!game || game.state === 'done') return;
  paused = p;
  show(p ? 'pause' : null);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });

$('btn-boost').onclick = () => {
  if (game && game.state === 'race' && game.player.useBoost()) { sfx.boost(); renderer.react(game.player, '🔥'); }
};
$('btn-item').onclick = () => {
  if (!game || game.state !== 'race' || !game.player.item || !game.rival) return;
  game.player.item = null;
  game.rival.scribbleTime = 3;
  renderer.react(game.rival, '🌀');
  renderer.react(game.player, '😈');
  sfx.scribble();
};
$('btn-reset').onclick = () => {
  if (!game || game.state !== 'race') return;
  game.player.kill('reset');
};

let toastTimer = 0;
function toast(text, dur = 1.2) {
  const t = $('toast');
  t.textContent = text;
  t.classList.remove('hidden');
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  toastTimer = dur;
}

// ---------------- drawing pad ----------------
const pad = $('pad');
const pctx = pad.getContext('2d');
let stroke = null;
let padShape = null;
const history = [];

function padRect() { return pad.getBoundingClientRect(); }
function padBox() { const r = padRect(); return Math.min(r.width, r.height); }

function padPoint(e) {
  const r = padRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function clearPad() {
  const dpr = window.devicePixelRatio || 1;
  pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  pctx.clearRect(0, 0, pad.width, pad.height);
}

function showPadShape(shape) {
  padShape = shape;
  clearPad();
  const r = padRect();
  if (shape) {
    const k = (padBox() * 0.5) / (WHEEL_RMAX * SIZE_GAIN);
    pctx.strokeStyle = 'rgba(20,20,30,0.18)';
    pctx.lineWidth = 9; pctx.lineCap = 'round'; pctx.lineJoin = 'round';
    pctx.beginPath();
    shape.points.forEach((p, i) => (i ? pctx.lineTo(r.width / 2 + p.x * k, r.height / 2 - p.y * k) : pctx.moveTo(r.width / 2 + p.x * k, r.height / 2 - p.y * k)));
    pctx.stroke();
  }
}

function drawStroke() {
  clearPad();
  pctx.strokeStyle = '#111118';
  pctx.lineWidth = 9; pctx.lineCap = 'round'; pctx.lineJoin = 'round';
  pctx.beginPath();
  stroke.forEach((p, i) => (i ? pctx.lineTo(p.x, p.y) : pctx.moveTo(p.x, p.y)));
  pctx.stroke();
}

pad.addEventListener('pointerdown', (e) => {
  if (!game || (game.player.scribbleTime > 0)) return;
  e.preventDefault();
  pad.setPointerCapture(e.pointerId);
  stroke = [padPoint(e)];
  $('pad-label').classList.add('hidden');
  drawStroke();
});
pad.addEventListener('pointermove', (e) => {
  if (!stroke) return;
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of evs) stroke.push(padPoint(ev));
  drawStroke();
});
const finishStroke = () => {
  if (!stroke || !game) { stroke = null; return; }
  const shape = buildWheel(stroke, padBox());
  stroke = null;
  if (!shape) { toast('Too tiny! Draw bigger'); showPadShape(padShape); return; }
  applyShape(shape);
  addHistory(shape);
};
pad.addEventListener('pointerup', finishStroke);
pad.addEventListener('pointercancel', finishStroke);

function applyShape(shape) {
  const pl = game.player;
  pl.setShape(shape);
  showPadShape(shape);
  sfx.draw();
  for (const wh of pl.wheels) {
    const a = pl.axleWorld(wh);
    renderer.emit('poof', a.x, a.y, pl.lane, 6);
  }
  renderer.react(pl, '✏️');
}

function addHistory(shape) {
  const i = history.indexOf(shape);
  if (i >= 0) history.splice(i, 1);
  history.unshift(shape);
  if (history.length > 4) history.pop();
  renderHistory();
}

function renderHistory() {
  const box = $('history');
  box.innerHTML = '';
  for (const shape of history.slice(1)) {
    const c = document.createElement('canvas');
    box.appendChild(c);
    const size = c.getBoundingClientRect().width || 40;
    const dpr = window.devicePixelRatio || 1;
    c.width = c.height = size * dpr;
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const k = (size * 0.4) / WHEEL_RMAX;
    g.strokeStyle = '#111118'; g.lineWidth = 3; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath();
    shape.points.forEach((p, i) => (i ? g.lineTo(size / 2 + p.x * k, size / 2 - p.y * k) : g.moveTo(size / 2 + p.x * k, size / 2 - p.y * k)));
    g.stroke();
    c.onclick = () => {
      if (!game || game.player.scribbleTime > 0) return;
      applyShape(shape);
      addHistory(shape);
    };
  }
}

// ---------------- layout ----------------
function layout() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth, h = window.innerHeight;
  let viewH = h;
  if (!$('panel').classList.contains('hidden')) viewH = h - $('pad-wrap').getBoundingClientRect().height - 16;
  else if (!$('garage').classList.contains('hidden')) viewH = h * 0.62;
  else if (document.body.classList.contains('in-menu')) viewH = h * 1.1;
  renderer.resize(w, h, dpr, viewH);
  const r = padRect();
  const pdpr = window.devicePixelRatio || 1;
  pad.width = r.width * pdpr; pad.height = r.height * pdpr;
  if (padShape) showPadShape(padShape);
  renderHistory();
}
window.addEventListener('resize', layout);
window.addEventListener('orientationchange', () => setTimeout(layout, 200));

// ---------------- simulation ----------------
function handleEvents(gm) {
  const { player } = gm;
  for (const car of gm.cars) {
    for (const ev of car.events) {
      switch (ev.type) {
        case 'splash':
          renderer.emit('splash', ev.x, ev.y, car.lane, 2);
          if (!car._wet) { car._wet = true; renderer.emit('splash', car.x, ev.y, car.lane, 14); renderer.react(car, '💦'); if (car.isPlayer) sfx.splash(); }
          break;
        case 'spark': renderer.emit('spark', ev.x, ev.y, car.lane, 1); break;
        case 'redraw': {
          for (const wh of car.wheels) { const a = car.axleWorld(wh); renderer.emit('poof', a.x, a.y, car.lane, 4); }
          renderer.react(car, '✏️');
          break;
        }
        case 'die':
          if (car.isPlayer) gm.crashes++;
          renderer.emit(ev.reason === 'lava' ? 'spark' : 'poof', ev.x, ev.y, car.lane, 16);
          renderer.react(car, ev.reason === 'lava' ? '🥵' : ev.reason === 'fall' ? '😱' : '😵');
          if (car.isPlayer) {
            sfx.die();
            if (ev.reason === 'lava') toast('Melted! Draw BIG wheels');
            else if (ev.reason === 'fall') toast('Fell! Draw a propeller');
          }
          break;
        case 'flip': renderer.react(car, '🙃'); if (car.isPlayer) gm.crashes++; break;
        case 'boost': if (!car.isPlayer) renderer.react(car, '🔥'); break;
        case 'scribbled':
          if (ev.target === player) { renderer.react(player, '🌀'); renderer.react(car, '😈'); toast(`${car.name} scribbled your wheels!`); sfx.scribble(); }
          break;
      }
    }
    car.events.length = 0;
    if (car._wet && !car.track.zoneAt(car.x, 'water')) car._wet = false;
  }
}

function updateGame(dt) {
  const gm = game;
  const { player, rival, track } = gm;
  gm.time += dt;

  if (gm.state === 'countdown') {
    gm.countdown -= dt;
    const n = Math.ceil(gm.countdown - 0.5);
    if (n !== gm.lastCount) {
      gm.lastCount = n;
      const cd = $('countdown');
      cd.classList.remove('hidden');
      cd.style.animation = 'none'; void cd.offsetWidth; cd.style.animation = '';
      if (n > 0) { cd.textContent = n; sfx.count(); }
      else { cd.textContent = 'GO!'; sfx.go(); }
    }
    if (gm.countdown <= 0.5) gm.state = 'race';
  } else if (gm.countdown > -0.5) {
    gm.countdown -= dt;
    if (gm.countdown <= -0.5) $('countdown').classList.add('hidden');
  }
  const raceOn = gm.state === 'race' || gm.state === 'done';
  if (gm.state === 'race') gm.raceTime += dt;

  if (raceOn && gm.ai) gm.ai.update(dt, gm.time, player);

  const h = dt / SUBSTEPS;
  for (let s = 0; s < SUBSTEPS; s++) for (const car of gm.cars) car.step(h, raceOn);
  for (const car of gm.cars) car.update(dt, gm.raceTime);

  // pickups: each lane has its own copy
  for (const pk of track.pickups) {
    for (const car of gm.cars) {
      if (car.dead > 0 || (pk.taken[car.id] || 0) > gm.time) continue;
      if (Math.abs(car.x - pk.x) < 1.6 && Math.abs(car.y - pk.y) < 2) {
        pk.taken[car.id] = gm.time + 8;
        if (pk.type === 'item' && !car.item && !gm.solo) { car.item = 'scribble'; renderer.react(car, '✏️'); }
        else { car.boost = Math.min(100, car.boost + 50); renderer.react(car, '⚡'); }
        renderer.emit('confetti', pk.x, pk.y, car.lane, 6);
        if (car.isPlayer) sfx.pickup();
      }
    }
  }

  // overtakes
  if (gm.state === 'race' && rival) {
    const lead = player.x > rival.x + 1 ? 1 : rival.x > player.x + 1 ? -1 : gm.lead;
    if (lead !== gm.lead && gm.raceTime > 2) {
      if (lead === 1) { renderer.react(player, '😎'); renderer.react(rival, '😤'); }
      else { renderer.react(rival, '😏'); }
    }
    gm.lead = lead;
  }

  // finish
  for (const car of gm.cars) {
    if (!car.finished && car.x >= track.finishX) {
      car.finished = true;
      car.finishTime = gm.raceTime;
      renderer.emit('confetti', track.finishX, track.groundY(track.finishX) + 3, car.lane, 40);
      renderer.react(car, car === player ? '🏁' : '🏆');
      if (!car.isPlayer && !player.finished) { toast(`${car.name} finished!`); gm.rivalDoneAt = gm.time; }
      if (car.isPlayer) { gm.state = 'done'; gm.resultTimer = 1.5; }
    }
  }
  if (gm.rivalDoneAt > 0 && !player.finished && gm.time - gm.rivalDoneAt > 15) {
    gm.state = 'done'; gm.resultTimer = 0.1; player.finished = true; player.finishTime = Infinity;
  }
  if (gm.resultTimer > 0) {
    gm.resultTimer -= dt;
    if (gm.resultTimer <= 0) showResult();
  }

  handleEvents(gm);

  // dust from rolling
  for (const car of gm.cars) {
    if (Math.abs(car.vx) > 4 && Math.random() < 0.25) {
      for (const wh of car.wheels) if (wh.contact && !wh.sub) { const a = car.axleWorld(wh); renderer.emit('dust', a.x, a.y - car.wheelRadius(wh), car.lane, 1); }
    }
  }

  // signs for upcoming terrain
  track.sections.forEach((sec, i) => {
    if (gm.shownHints.has(i) || sec.finish) return;
    const quiet = sec.type === 'flat' || sec.type === 'hills' || sec.type === 'bridge';
    if (!quiet && player.x > sec.x0 - 20 && player.x < sec.x0) {
      gm.shownHints.add(i);
      const hnt = HINTS[sec.type];
      const el = $('hint');
      el.innerHTML = track.level.hints ? `<span>${hnt.icon}</span> ${hnt.text}` : `<span>${hnt.icon}</span>`;
      el.classList.remove('hidden');
      el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
      gm.hintTimer = 2.8;
    }
  });
  if (gm.hintTimer > 0) { gm.hintTimer -= dt; if (gm.hintTimer <= 0) $('hint').classList.add('hidden'); }
  if (player.stuckTime > 3.5 && gm.state === 'race' && !gm.stuckHinted) {
    gm.stuckHinted = true;
    renderer.react(player, '🤔');
    toast('Stuck? Try another shape — or ↺', 2.2);
  }
  if (player.stuckTime < 1) gm.stuckHinted = false;

  if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) $('toast').classList.add('hidden'); }
}

function updateHud() {
  const { player, rival, track } = game;
  const span = track.finishX - track.startX;
  const f = (c) => Math.max(0, Math.min(1, (c.x - track.startX) / span));
  $('prog-me').style.left = `${f(player) * 100}%`;
  if (rival) $('prog-rival').style.left = `${f(rival) * 100}%`;
  $('prog-fill').style.width = `${f(player) * 100}%`;
  $('boost-fill').style.height = `${player.boost}%`;
  $('btn-boost').classList.toggle('ready', player.boost >= 34);
  $('btn-boost').disabled = player.boost < 34;
  $('btn-item').classList.toggle('hidden', !player.item);
  const locked = player.scribbleTime > 0;
  const lock = $('pad-lock');
  lock.classList.toggle('hidden', !locked);
  if (locked) lock.textContent = `🌀 ${Math.ceil(player.scribbleTime)}`;
}

function showSoloResult() {
  const gm = game, { player } = gm, i = gm.level, lvl = LEVELS[i];
  const t = player.finishTime;
  const clean = gm.crashes === 0, underPar = t <= lvl.par;
  const stars = 1 + (clean ? 1 : 0) + (underPar ? 1 : 0);
  const before = totalStars();
  const prevBest = save.bestSolo[i];
  save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length, i + 2));
  save.stars[i] = Math.max(save.stars[i] || 0, stars);
  if (!prevBest || t < prevBest) save.bestSolo[i] = t;
  persist();
  sfx.win();
  const newly = [...FRAMES, ...SKINS].filter((it) => it.stars > before && it.stars <= totalStars());
  $('res-title').textContent = i === LEVELS.length - 1 ? '🏆 All courses clear!' : 'Course clear!';
  $('res-stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  let detail = `${'★'} Finished\n${clean ? '★' : '☆'} Clean run${clean ? '' : ` (${gm.crashes} crash${gm.crashes > 1 ? 'es' : ''})`}\n${underPar ? '★' : '☆'} Par ${lvl.par}s — you: ${t.toFixed(2)}s`;
  if (prevBest && t < prevBest) detail += `\n🎉 New best! (was ${prevBest.toFixed(2)}s)`;
  else if (prevBest) detail += `\nBest ${prevBest.toFixed(2)}s`;
  if (newly.length) detail += `\n\n🎁 Unlocked: ${newly.map((n) => `${n.icon} ${n.name}`).join(', ')}`;
  $('res-detail').textContent = detail;
  $('btn-next').classList.toggle('hidden', i >= LEVELS.length - 1);
  show('result');
}

function showResult() {
  $('btn-again').textContent = game.solo ? 'Ride again' : 'Race again';
  $('btn-next').textContent = game.solo ? 'Next course ▶' : 'Next race ▶';
  if (game.solo) return showSoloResult();
  const gm = game;
  const { player, rival } = gm;
  const won = player.finishTime < (rival.finished ? rival.finishTime : Infinity);
  const margin = (rival.finished ? rival.finishTime : player.finishTime + 8) - player.finishTime;
  let stars = 0;
  if (won) stars = 1 + (margin > 3 ? 1 : 0) + (margin > 7 ? 1 : 0);
  const i = gm.level;
  const before = totalStars();
  if (won) {
    save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length, i + 2));
    save.stars[i] = Math.max(save.stars[i] || 0, stars);
    if (!save.best[i] || player.finishTime < save.best[i]) save.best[i] = player.finishTime;
    persist();
    sfx.win();
  } else sfx.lose();
  const after = totalStars();
  const newly = [...FRAMES, ...SKINS].filter((it) => it.stars > before && it.stars <= after);
  $('res-title').textContent = won ? (i === LEVELS.length - 1 ? '🏆 Champion!' : 'You win!') : `${rival.name} wins!`;
  $('res-stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  const t = isFinite(player.finishTime) ? player.finishTime.toFixed(2) + 's' : 'DNF';
  let detail = won
    ? `Time ${t}${rival.finished ? `  ·  ahead by ${margin.toFixed(1)}s` : ''}\nBest ${save.best[i].toFixed(2)}s`
    : `Time ${t}\nTip: redraw as soon as you see a terrain sign!`;
  if (newly.length) detail += `\n\n🎁 Unlocked: ${newly.map((n) => `${n.icon} ${n.name}`).join(', ')}`;
  $('res-detail').textContent = detail;
  $('btn-next').classList.toggle('hidden', !won || i >= LEVELS.length - 1);
  show('result');
}

// ---------------- main loop ----------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (game) {
    if (!paused) {
      game.acc += dt;
      let n = 0;
      while (game.acc >= STEP && n < 5) { updateGame(STEP); game.acc -= STEP; n++; }
      if (n === 5) game.acc = 0;
      renderer.follow(game.player, dt);
      updateHud();
    }
    renderer.draw(game, paused ? 0 : dt);
  } else {
    drawMenuBackdrop(dt);
  }
  requestAnimationFrame(frame);
}

// an idle demo race behind the menus (shows your garage picks)
let demo = null;
function syncDemo() {
  if (!demo) return;
  demo.player.frame = save.frame;
  demo.player.skin = save.skin;
}
function drawMenuBackdrop(dt) {
  if (!demo) {
    const track = new Track(0);
    const car = new Car(track, { name: 'Demo', color: PLAYER_COLOR, isPlayer: true, lane: LANES.p, frame: save.frame, skin: save.skin });
    const rival = new Car(track, { name: '', color: RIVAL_COLOR, lane: LANES.r, frame: 'duck', skin: 'candy' });
    rival.spawn(track.startX + 3, 0);
    car.setShape(PRESETS.bigCircle());
    rival.setShape(PRESETS.star());
    demo = { track, cars: [rival, car], player: car, time: 0 };
    renderer.follow(car, 1, true);
  }
  demo.time += dt;
  const h = Math.min(dt, 0.05) / SUBSTEPS;
  for (let s = 0; s < SUBSTEPS; s++) for (const c of demo.cars) c.step(h, true);
  for (const c of demo.cars) {
    c.update(Math.min(dt, 0.05), demo.time);
    c.events.length = 0;
    if (c.x > demo.track.finishX - 5 || c.stuckTime > 3) { c.spawn(demo.track.startX, 0); c.stuckTime = 0; c.lastProgressX = 0; }
  }
  renderer.follow(demo.player, dt);
  renderer.draw(demo, dt);
}

show('menu');
layout();
requestAnimationFrame(frame);
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());
// debugging hook (harmless in production)
window.__scribble = { get game() { return game; }, updateGame, renderer, startRace };

// ---------------- PWA ----------------
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e;
  $('btn-install').classList.remove('hidden');
});
$('btn-install').onclick = async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  await deferredInstall.userChoice.catch(() => {});
  deferredInstall = null;
  $('btn-install').classList.add('hidden');
};
