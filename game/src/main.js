// Lantern Bay Grand Prix — game state, input and the main loop.
// Eight karts, three laps of a harbour circuit, item crates that favour
// whoever is losing, a drift that pays out in boost, and a dirt shortcut
// across the lighthouse hairpin for anyone brave enough to look for it.

import {
  BOOST_PADS, CRATE_ROWS, FINISH_INDEX, SAMPLE_COUNT, SAMPLE_STEP,
  TOTAL_LAPS, TRACK_LENGTH, roadPoint,
} from './track.js';
import {
  aiControls, collectPickups, collideKarts, makeGrid,
  refreshPositions, stepKart,
} from './karts.js';
import {
  ITEMS, makeBoostPads, makeCrates, stepProjectiles, stepSlicks, useItem,
} from './items.js';
import { drawScene } from './render.js';
import { engineSound, initAudio, isMuted, setMuted, sfx } from './audio.js';

const canvas = document.getElementById('race');
const ctx = canvas.getContext('2d');
document.getElementById('fallback').style.display = 'none';

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const state = {
  phase: 'title',           // title | countdown | race | results
  paused: false,
  muted: false,
  time: 0,
  raceTime: 0,
  countdownT: 0,
  lastCountBeep: 99,
  karts: makeGrid(),
  crates: makeCrates(CRATE_ROWS, roadPoint),
  pads: makeBoostPads(BOOST_PADS, roadPoint),
  slicks: [],
  projectiles: [],
  particles: [],
  events: [],
  finishOrder: [],
  standings: [],
  banner: null,
  camX: undefined,
  camY: undefined,
  zoom: 0.94,
  finishDelay: 0,
  rand: seededRand(20261222),
  shotMode: false,
};
refreshPositions(state);

const player = () => state.karts.find((k) => k.human);

function banner(text, sub = '', colour = '#ffd23e', seconds = 2.2) {
  state.banner = { text, sub, colour, from: state.time, until: state.time + seconds };
}

function resetRace(toCountdown = true) {
  state.karts = makeGrid();
  state.crates = makeCrates(CRATE_ROWS, roadPoint);
  state.slicks = [];
  state.projectiles = [];
  state.particles = [];
  state.events = [];
  state.finishOrder = [];
  state.raceTime = 0;
  state.finishDelay = 0;
  state.paused = false;
  state.banner = null;
  state.rand = seededRand(20261222);
  const me = player();
  state.camX = me.x + 160;
  state.camY = me.y;
  refreshPositions(state);
  if (toCountdown) {
    state.phase = 'countdown';
    state.countdownT = 3.4;
    state.lastCountBeep = 99;
  }
}

// ---- input ---------------------------------------------------------------

const keys = new Set();
let itemQueued = false;
let mouseHeld = false;
let mouseX = 640;
let mouseY = 360;

function startFromMenu() {
  initAudio();
  if (state.phase === 'title' || state.phase === 'results') resetRace(true);
}

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
    event.preventDefault();
  }
  if (event.repeat) return;
  keys.add(key);
  initAudio();
  if (key === 'enter') startFromMenu();
  if (key === 'e' || key === ' ') itemQueued = true;
  if (key === 'p' && state.phase === 'race') state.paused = !state.paused;
  if (key === 'r' && (state.phase === 'race' || state.phase === 'countdown')) resetRace(true);
  if (key === 'm') state.muted = setMuted(!isMuted());
});
window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));
window.addEventListener('blur', () => { keys.clear(); mouseHeld = false; });

function pointerPosition(event) {
  const rect = canvas.getBoundingClientRect();
  mouseX = (event.clientX - rect.left) / rect.width * 1280;
  mouseY = (event.clientY - rect.top) / rect.height * 720;
}
canvas.addEventListener('pointerdown', (event) => {
  pointerPosition(event);
  initAudio();
  if (state.phase === 'title' || state.phase === 'results') {
    startFromMenu();
    return;
  }
  mouseHeld = true;
  itemQueued = true;   // a click fires the item; holding steers
});
canvas.addEventListener('pointermove', pointerPosition);
window.addEventListener('pointerup', () => { mouseHeld = false; });
canvas.addEventListener('contextmenu', (event) => event.preventDefault());

function humanControls() {
  const me = player();
  let steer = 0;
  if (keys.has('arrowleft') || keys.has('a')) steer -= 1;
  if (keys.has('arrowright') || keys.has('d')) steer += 1;
  let throttle = keys.has('arrowup') || keys.has('w') ? 1 : 0;
  const brake = keys.has('arrowdown') || keys.has('s') ? 1 : 0;
  if (mouseHeld && state.phase === 'race') {
    // Steer toward the pointer and keep the throttle open: mouse-only play.
    const want = Math.atan2(mouseY - 360, mouseX - 640);
    let delta = want - me.angle;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    steer = Math.max(-1, Math.min(1, delta * 2.2));
    throttle = 1;
  }
  return {
    steer,
    throttle,
    brake,
    drift: keys.has('shift'),
    useItem: itemQueued,
    topScale: 1,
  };
}

// ---- race events -> banners and sound ------------------------------------

function drainEvents() {
  const me = player();
  for (const event of state.events) {
    const mine = event.kart === me.id;
    if (event.kind === 'pickup' && mine) {
      const def = ITEMS[event.item];
      banner(`${def.icon} ${def.name}!`, 'Press E or click to use it', def.colour, 1.8);
      sfx.pickup();
    } else if (event.kind === 'lap' && mine) {
      if (event.lap === TOTAL_LAPS) {
        banner('🏁 FINAL LAP!', 'Everything you have — now', '#ffd23e', 2.4);
        sfx.lap(true);
      } else {
        banner(`LAP ${event.lap} / ${TOTAL_LAPS}`, '', '#fff', 1.6);
        sfx.lap(false);
      }
    } else if (event.kind === 'finish') {
      const kart = state.karts[event.kart];
      if (mine) {
        const place = state.finishOrder.indexOf(me.id) + 1;
        banner(place === 1 ? '🏁 1st — YOU WIN!' : `🏁 Finished ${place}${['st', 'nd', 'rd'][place - 1] || 'th'}`,
          '', place === 1 ? '#ffd23e' : '#fff', 3);
        state.finishDelay = 1.6;
      } else if (state.finishOrder.length === 1) {
        banner(`${kart.name} takes the flag!`, 'Bring it home', '#fff', 2.2);
      }
    } else if (event.kind === 'spin' && mine) {
      banner('💫 SPUN OUT!', '', '#ff8a7a', 1.4);
      sfx.spin();
    } else if (event.kind === 'shield-pop' && mine) {
      banner('⬢ Shield saved you!', '', '#37c8e8', 1.6);
      sfx.shieldPop();
    } else if (event.kind === 'drift-boost' && mine) {
      sfx.boost();
    } else if (event.kind === 'pad' && mine) {
      sfx.pad();
    } else if (event.kind === 'bump' && Math.hypot(event.x - me.x, event.y - me.y) < 220) {
      sfx.bump();
    }
  }
  state.events = [];
}

function fireItem(kart) {
  const used = useItem(state, kart);
  if (!used || !kart.human) return;
  if (used === 'boost' || used === 'comet') {
    banner(used === 'comet' ? '☄ TAILWIND COMET!' : '➤ ROCKET PEPPER!', '', '#ffb52e', 1.4);
    sfx.boost();
  } else if (used === 'shield') sfx.shield();
  else if (used === 'spark') sfx.spark();
  else if (used === 'jam') sfx.jam();
}

// ---- simulation step ------------------------------------------------------

function step(dt) {
  state.time += dt;
  if (state.phase === 'title' || state.phase === 'results') {
    if (state.rand() < dt * 0.14) sfx.gull();
    return;
  }
  if (state.paused) return;

  if (state.phase === 'countdown') {
    state.countdownT -= dt;
    const beep = Math.ceil(state.countdownT);
    if (beep !== state.lastCountBeep && beep >= 1 && beep <= 3) {
      state.lastCountBeep = beep;
      sfx.countdown(false);
    }
    if (state.countdownT <= 0) {
      state.phase = 'race';
      state.raceTime = 0;
      for (const kart of state.karts) kart.lapStart = 0;
      banner('GO!', '', '#5ee06e', 1.1);
      sfx.countdown(true);
    }
  } else if (state.phase === 'race') {
    state.raceTime += dt;
  }

  const me = player();
  for (const kart of state.karts) {
    let controls;
    if (kart.human && !kart.finished) {
      controls = humanControls();
    } else {
      controls = aiControls(state, kart, dt);
    }
    if (state.phase === 'race' && controls.useItem) fireItem(kart);
    stepKart(state, kart, controls, dt);
  }
  itemQueued = false;

  collideKarts(state);
  collectPickups(state, dt);
  stepProjectiles(state, dt);
  stepSlicks(state, dt);
  refreshPositions(state);
  drainEvents();

  for (const particle of state.particles) {
    particle.age += dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
  }
  state.particles = state.particles.filter((p) => p.age < p.life);

  // Camera glides after the player, leaning into the direction of travel.
  const targetX = me.x + Math.cos(me.angle) * 130;
  const targetY = me.y + Math.sin(me.angle) * 130;
  if (state.camX === undefined) { state.camX = targetX; state.camY = targetY; }
  const ease = Math.min(1, dt * 4.2);
  state.camX += (targetX - state.camX) * ease;
  state.camY += (targetY - state.camY) * ease;

  engineSound(me.speed / 448, me.boost > 0, state.phase === 'race');

  if (state.finishDelay > 0) {
    state.finishDelay -= dt;
    if (state.finishDelay <= 0 && state.phase === 'race') {
      state.phase = 'results';
      refreshPositions(state);
      sfx.fanfare(me.position === 1);
      engineSound(0, false, false);
    }
  }
}

let lastTimestamp = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  if (!state.shotMode) {
    // Fixed substeps keep the physics identical at any refresh rate.
    let remaining = dt;
    while (remaining > 0) {
      const slice = Math.min(remaining, 1 / 120);
      step(slice);
      remaining -= slice;
    }
  }
  drawScene(ctx, state);
  requestAnimationFrame(frame);
}

// ---- deterministic screenshot scenes --------------------------------------
// ?shot=1..5 stages a real race moment with the game's own code and freezes
// it, so screenshots are honest renders: grid, item fight, hairpin drift,
// the winning crossing, and the results table.

function place(kart, fraction, lateral, speed, lapBase, angleOffset = 0) {
  const spot = roadPoint(fraction, lateral);
  kart.x = spot.x;
  kart.y = spot.y;
  kart.angle = spot.angle + angleOffset;
  kart.vx = Math.cos(kart.angle) * speed;
  kart.vy = Math.sin(kart.angle) * speed;
  kart.speed = speed;
  kart.sampleIndex = spot.index;
  kart.lateral = lateral;
  const pastLine = (spot.index - FINISH_INDEX + SAMPLE_COUNT) % SAMPLE_COUNT;
  kart.progress = lapBase * TRACK_LENGTH + pastLine * SAMPLE_STEP;
  kart.lap = Math.min(TOTAL_LAPS, lapBase + 1);
  kart.item = null;
  kart.shield = 0;
  kart.boost = 0;
  kart.spin = 0;
  kart.drifting = false;
  kart.driftCharge = 0;
  kart.finished = false;
}

function confetti(x, y, count, rand) {
  const colours = ['#ffd23e', '#12b5a5', '#e63b2e', '#2e7de6', '#e85d9e', '#7ac74f'];
  for (let i = 0; i < count; i++) {
    state.particles.push({
      x: x + (rand() - 0.5) * 520,
      y: y - rand() * 300,
      vx: (rand() - 0.5) * 60,
      vy: 40 + rand() * 80,
      life: 2.4, age: rand() * 0.9,
      r: 5 + rand() * 5,
      colour: colours[i % colours.length],
    });
  }
}

function setupShot(which) {
  state.shotMode = true;
  state.time = 12.35;
  const me = player();
  const rivals = state.karts.filter((k) => !k.human);
  const rand = seededRand(777);

  if (which === 1) {
    // The grid: eight karts, chequered line, crates up the Lantern Straight.
    resetRace(false);
    state.phase = 'race';   // the GO! moment, grid still in formation
    state.raceTime = 0;
    banner('GO!', 'Lantern Bay Grand Prix — 3 laps, 8 karts', '#5ee06e', 99);
    state.zoom = 0.92;
    state.camX = 980;
    state.camY = 1290;
    refreshPositions(state);
  } else if (which === 2) {
    // Lap 2 item fight: boosting through the crate row, spark in the air.
    state.phase = 'race';
    state.raceTime = 24.6;
    place(rivals[0], 0.566, -34, 430, 1);
    place(rivals[1], 0.552, 44, 425, 1);
    place(me, 0.538, -16, 486, 1);
    place(rivals[2], 0.524, 52, 418, 1);
    place(rivals[3], 0.51, -58, 410, 1);
    place(rivals[4], 0.496, 20, 402, 1);
    place(rivals[5], 0.482, -30, 396, 1);
    place(rivals[6], 0.468, 58, 388, 1);
    me.item = 'pepper';
    me.boost = 0.8;
    me.boostPower = 1.32;
    me.bestLap = 15.8;
    rivals[1].shield = 6;
    state.projectiles = [{
      x: me.x + 150, y: me.y - 66, angle: me.angle, speed: 640,
      owner: me.id, target: rivals[1].id, age: 0.4, life: 6,
    }];
    state.slicks = [{ x: me.x - 170, y: me.y + 96, owner: rivals[2].id, age: 3, life: 22 }];
    banner('➤ ROCKET PEPPER!', 'Seeker Spark away — 3rd and hunting', '#ffb52e', 99);
    state.zoom = 0.96;
    state.camX = me.x + 120;
    state.camY = me.y - 30;
    refreshPositions(state);
  } else if (which === 3) {
    // Final lap: drifting the dirt shortcut across the lighthouse hairpin.
    state.phase = 'race';
    state.raceTime = 38.2;
    place(rivals[0], 0.322, -30, 392, 2);
    place(rivals[1], 0.312, 46, 386, 2);
    place(me, 0.302, 0, 452, 2);
    me.x = 1986;
    me.y = 792;
    me.angle = -Math.PI / 2 + 0.1;
    me.vx = Math.cos(me.angle) * 452;
    me.vy = Math.sin(me.angle) * 452;
    me.drifting = true;
    me.driftDir = -1;
    me.driftCharge = 1.05;
    me.item = 'spark';
    me.shield = 7;
    me.bestLap = 15.1;
    place(rivals[2], 0.288, -52, 398, 2);
    place(rivals[3], 0.278, 30, 390, 2);
    place(rivals[4], 0.266, -24, 384, 2);
    place(rivals[5], 0.254, 56, 376, 2);
    place(rivals[6], 0.242, -48, 368, 2);
    for (let i = 0; i < 26; i++) {
      state.particles.push({
        x: me.x + (rand() - 0.5) * 90,
        y: me.y + 30 + rand() * 130,
        vx: (rand() - 0.5) * 70, vy: 60 + rand() * 90,
        life: 0.5, age: rand() * 0.35, r: 4 + rand() * 4,
        colour: i % 3 ? '#37c8e8' : '#ffe9a8',
      });
    }
    banner('🏁 FINAL LAP!', 'The dirt shortcut — drift boost charged', '#ffd23e', 99);
    state.zoom = 0.96;
    state.camX = 2020;
    state.camY = 760;
    refreshPositions(state);
  } else if (which === 4) {
    // Crossing first: chequered line, confetti, rivals beaten behind.
    state.phase = 'race';
    state.raceTime = 47.6;
    place(me, 0.074, -18, 502, 2);
    me.progress = TOTAL_LAPS * TRACK_LENGTH + 70;
    me.boost = 0.7;
    me.boostPower = 1.34;
    me.bestLap = 14.8;
    place(rivals[0], 0.056, 46, 438, 2);
    place(rivals[1], 0.049, -54, 430, 2);
    place(rivals[2], 0.042, 24, 422, 2);
    place(rivals[3], 0.035, -30, 414, 2);
    place(rivals[4], 0.028, 58, 406, 2);
    place(rivals[5], 0.021, -58, 398, 2);
    place(rivals[6], 0.014, 12, 390, 2);
    me.finished = true;
    me.finishTime = 47.6;
    state.finishOrder = [me.id];
    confetti(me.x + 60, me.y - 40, 90, rand);
    banner('🏁 1st — YOU WIN!', 'Lantern Bay Grand Prix champion', '#ffd23e', 99);
    state.zoom = 0.96;
    state.camX = me.x + 90;
    state.camY = me.y - 20;
    refreshPositions(state);
  } else if (which === 5) {
    // The results table after a win.
    setupShot(4);
    state.phase = 'results';
    const times = [49.1, 50.4, 51.2, 52.7, 54.3, 56.9, 59.4];
    rivals.forEach((kart, i) => {
      kart.finished = true;
      kart.finishTime = times[i];
    });
    state.finishOrder = [me.id, ...rivals.map((k) => k.id)];
    state.banner = null;
    refreshPositions(state);
  }
  // Frozen scenes show their banner fully faded in.
  if (state.banner) state.banner.from = state.time - 0.6;
}

const params = new URLSearchParams(window.location.search);
const shot = Number(params.get('shot'));
if (shot >= 1 && shot <= 5) setupShot(shot);

requestAnimationFrame(frame);
