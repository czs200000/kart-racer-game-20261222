// Karts: the eight racers, their arcade physics, and the rival drivers.
// Physics is velocity-based so drifting is real: steering turns the nose,
// grip bleeds off sideways velocity, and holding drift loosens that grip
// while charging a mini-boost that fires when you let go.

import {
  FINISH_INDEX, SAMPLE_COUNT, SAMPLE_STEP, TRACK_LENGTH, TOTAL_LAPS,
  nearestSample, roadPoint, sampleAt, surfaceAt, SURFACE_GRIP, SURFACE_TOP,
} from './track.js';
import { rollItem, useItem } from './items.js';

// Eight original harbour racers. You are the teal kart, starting 6th:
// close enough to see the leaders, far enough to need the items.
export const RACERS = [
  { name: 'Pippa', colour: '#e63b2e', dark: '#8f1d14', skill: 0.995 },
  { name: 'Marco', colour: '#2e7de6', dark: '#174a8f', skill: 0.985 },
  { name: 'Suki', colour: '#f2b01e', dark: '#9a6d08', skill: 0.978 },
  { name: 'Odo', colour: '#7ac74f', dark: '#477a2b', skill: 0.97 },
  { name: 'Rhea', colour: '#b06ee8', dark: '#6b3d94', skill: 0.963 },
  { name: 'YOU', colour: '#12b5a5', dark: '#0a6e64', skill: 1, human: true },
  { name: 'Bram', colour: '#f2762e', dark: '#9a4a16', skill: 0.955 },
  { name: 'Ines', colour: '#e85d9e', dark: '#94355f', skill: 0.948 },
];

const BASE_TOP_SPEED = 448;   // world units per second on asphalt
const ACCEL = 330;
const BRAKE = 520;
const REVERSE_TOP = 130;

export function makeKart(id) {
  const def = RACERS[id];
  // Two-by-four starting grid just behind the finish line, pole on the left.
  const row = Math.floor(id / 2);
  const col = id % 2;
  const back = 0.007 + row * 0.0145;
  const spot = roadPoint(FINISH_INDEX / SAMPLE_COUNT - back, col === 0 ? -52 : 52);
  return {
    id, name: def.name, colour: def.colour, dark: def.dark,
    human: Boolean(def.human), skill: def.skill,
    x: spot.x, y: spot.y, angle: spot.angle,
    vx: 0, vy: 0, speed: 0,
    sampleIndex: spot.index, lateral: col === 0 ? -52 : 52,
    // Progress is measured from the finish line, so the grid starts
    // negative and 3 full laps ends exactly back on the chequers.
    progress: -back * TRACK_LENGTH - col * 8,
    lap: 1, position: id + 1,
    item: null, itemAge: 0, shield: 0, boost: 0, boostPower: 1,
    spin: 0, spinDir: 1, grace: 0, finished: false, finishTime: 0,
    drifting: false, driftCharge: 0, driftDir: 0,
    surface: 'road', offRoad: 0,
    aiLane: (col === 0 ? -1 : 1) * (18 + id * 7),
    aiWobble: id * 1.37, aiItemTimer: 2 + id,
    bestLap: 0, lapStart: 0, lastLapTime: 0,
  };
}

export function makeGrid() {
  return RACERS.map((_, id) => makeKart(id));
}

function angleDelta(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Rival brains: chase a lookahead point on the centreline, offset to a
// personal racing lane that breathes slowly, brake for curvature ahead,
// take the occasional item shot, and rubber-band very gently so the pack
// stays a pack without ever feeling scripted.
export function aiControls(state, kart, dt) {
  const speedFrac = Math.min(1, Math.abs(kart.speed) / BASE_TOP_SPEED);
  const lookahead = 26 + speedFrac * 62;
  const lane = kart.aiLane + Math.sin(state.time * 0.35 + kart.aiWobble) * 26;
  const targetSample = sampleAt(kart.sampleIndex + lookahead);
  const tx = targetSample.x + targetSample.nx * lane;
  const ty = targetSample.y + targetSample.ny * lane;
  const want = Math.atan2(ty - kart.y, tx - kart.x);
  const steer = Math.max(-1, Math.min(1, angleDelta(want, kart.angle) * 2.6));

  // Curvature ahead: how much the road bends over the next stretch.
  const near = sampleAt(kart.sampleIndex + 14);
  const far = sampleAt(kart.sampleIndex + 78);
  const bend = Math.abs(angleDelta(far.angle, near.angle));
  const cornerSpeed = BASE_TOP_SPEED * kart.skill * Math.max(0.52, 1.12 - bend * 0.62);

  const player = state.karts.find((k) => k.human);
  const gap = player ? kart.progress - player.progress : 0;
  const band = Math.max(-0.045, Math.min(0.055, -gap / 9000));
  const topSpeed = Math.min(cornerSpeed, BASE_TOP_SPEED * kart.skill * (1 + band));

  kart.aiItemTimer -= dt;
  let use = false;
  if (kart.item && kart.aiItemTimer <= 0 && kart.spin <= 0) {
    use = true;
    kart.aiItemTimer = 3.5 + state.rand() * 5;
  }
  return {
    steer,
    throttle: kart.speed < topSpeed ? 1 : 0,
    brake: kart.speed > topSpeed + 46 ? 1 : 0,
    drift: Math.abs(steer) > 0.82 && kart.speed > 300,
    useItem: use,
    topScale: kart.skill * (1 + band),
  };
}

// One physics step for one kart, given normalised controls.
export function stepKart(state, kart, controls, dt) {
  const near = nearestSample(kart.x, kart.y, kart.sampleIndex);
  let idxDelta = near.index - kart.sampleIndex;
  if (idxDelta > SAMPLE_COUNT / 2) idxDelta -= SAMPLE_COUNT;
  if (idxDelta < -SAMPLE_COUNT / 2) idxDelta += SAMPLE_COUNT;
  kart.sampleIndex = near.index;
  kart.lateral = near.lateral;
  if (!kart.finished) kart.progress += idxDelta * SAMPLE_STEP;
  kart.surface = surfaceAt(kart.x, kart.y, near.lateral);
  kart.offRoad = kart.surface === 'grass' || kart.surface === 'water'
    ? kart.offRoad + dt : 0;

  const forwardX = Math.cos(kart.angle);
  const forwardY = Math.sin(kart.angle);
  let fSpeed = kart.vx * forwardX + kart.vy * forwardY;
  let lSpeed = -kart.vx * forwardY + kart.vy * forwardX;
  kart.speed = fSpeed;

  if (kart.spin > 0) {
    kart.spin -= dt;
    kart.angle += kart.spinDir * 9.5 * dt;
    fSpeed *= Math.max(0, 1 - 3.2 * dt);
    lSpeed *= Math.max(0, 1 - 3.2 * dt);
  } else if (state.phase === 'race') {
    const grip = SURFACE_GRIP[kart.surface];
    const top = BASE_TOP_SPEED * (controls.topScale || 1)
      * SURFACE_TOP[kart.surface]
      * (kart.boost > 0 ? kart.boostPower : 1);

    // Steering authority grows with speed, then eases at the very top end.
    const speedFrac = Math.min(1, Math.abs(fSpeed) / 240);
    const steerRate = 2.55 * speedFrac * (fSpeed < 0 ? -1 : 1);
    const wantDrift = controls.drift && Math.abs(controls.steer) > 0.25 && fSpeed > 235;
    if (wantDrift && !kart.drifting) {
      kart.drifting = true;
      kart.driftDir = Math.sign(controls.steer);
      kart.driftCharge = 0;
    }
    if (kart.drifting) {
      if (!controls.drift || fSpeed < 150) {
        // Release: a charged drift pays out as a mini-boost.
        if (kart.driftCharge > 0.85) {
          kart.boost = Math.max(kart.boost, 0.95);
          kart.boostPower = 1.3;
          state.events.push({ kind: 'drift-boost', x: kart.x, y: kart.y, kart: kart.id });
        } else if (kart.driftCharge > 0.4) {
          kart.boost = Math.max(kart.boost, 0.5);
          kart.boostPower = 1.2;
          state.events.push({ kind: 'drift-boost', x: kart.x, y: kart.y, kart: kart.id });
        }
        kart.drifting = false;
        kart.driftCharge = 0;
      } else {
        kart.driftCharge = Math.min(1.4, kart.driftCharge + dt);
        kart.angle += kart.driftDir * 1.55 * dt * speedFrac;
      }
    }
    kart.angle += controls.steer * steerRate * dt * (kart.drifting ? 0.55 : 1);

    if (controls.throttle) {
      fSpeed += ACCEL * grip * dt * (fSpeed < top ? 1 : 0.15);
    }
    if (controls.brake) {
      fSpeed -= (fSpeed > 8 ? BRAKE : ACCEL * 0.7) * dt;
    }
    if (kart.boost > 0) {
      kart.boost -= dt;
      fSpeed += 460 * dt;
      if (state.rand() < 0.75) {
        state.particles.push({
          x: kart.x - forwardX * 30, y: kart.y - forwardY * 30,
          vx: -forwardX * 130 + (state.rand() - 0.5) * 70,
          vy: -forwardY * 130 + (state.rand() - 0.5) * 70,
          life: 0.34, age: 0, r: 9 + state.rand() * 9,
          colour: kart.boostPower > 1.4 ? '#ffd23e' : '#ff7a2e',
        });
      }
    }
    // Drag toward the surface top speed; grass and water bite hard.
    const drag = fSpeed > top ? 2.6 : 0.32;
    fSpeed -= fSpeed * drag * dt * (controls.throttle ? 0.45 : 1);
    fSpeed = Math.max(-REVERSE_TOP, Math.min(BASE_TOP_SPEED * 1.62, fSpeed));

    // Lateral grip: the heart of the drift feel.
    const lateralGrip = kart.drifting ? 2.1 : 9.5 * grip;
    lSpeed *= Math.max(0, 1 - lateralGrip * dt);
    if (kart.drifting && state.rand() < 0.8) {
      const charged = kart.driftCharge > 0.85;
      state.particles.push({
        x: kart.x - forwardX * 18 + (state.rand() - 0.5) * 22,
        y: kart.y - forwardY * 18 + (state.rand() - 0.5) * 22,
        vx: (state.rand() - 0.5) * 90, vy: (state.rand() - 0.5) * 90,
        life: 0.3, age: 0, r: charged ? 6 : 4,
        colour: charged ? '#37c8e8' : '#ffe9a8',
      });
    }
  } else {
    fSpeed *= Math.max(0, 1 - 4 * dt);
    lSpeed *= Math.max(0, 1 - 4 * dt);
  }

  const nfx = Math.cos(kart.angle);
  const nfy = Math.sin(kart.angle);
  kart.vx = nfx * fSpeed - nfy * lSpeed;
  kart.vy = nfy * fSpeed + nfx * lSpeed;
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.x = Math.max(40, Math.min(2560, kart.x));
  kart.y = Math.max(40, Math.min(1660, kart.y));

  if (kart.shield > 0) kart.shield -= dt;
  if (kart.grace > 0) kart.grace -= dt;
  if (kart.item) kart.itemAge += dt;

  // Lap and finish bookkeeping from unwrapped progress.
  const lapNow = Math.min(TOTAL_LAPS, Math.floor(Math.max(0, kart.progress) / TRACK_LENGTH) + 1);
  if (lapNow > kart.lap && !kart.finished) {
    kart.lastLapTime = state.raceTime - kart.lapStart;
    if (!kart.bestLap || kart.lastLapTime < kart.bestLap) kart.bestLap = kart.lastLapTime;
    kart.lapStart = state.raceTime;
    kart.lap = lapNow;
    state.events.push({ kind: 'lap', kart: kart.id, lap: lapNow });
  }
  if (!kart.finished && kart.progress >= TOTAL_LAPS * TRACK_LENGTH) {
    kart.finished = true;
    kart.finishTime = state.raceTime;
    kart.lap = TOTAL_LAPS;
    state.finishOrder.push(kart.id);
    state.events.push({ kind: 'finish', kart: kart.id });
  }
}

// Soft kart-on-kart contact: push apart, scrub a little speed, no spin.
// Shoving a rival wide into a corner is a legitimate harbour tactic.
export function collideKarts(state) {
  const karts = state.karts;
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i];
      const b = karts[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 52 * 52 || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const push = (52 - d) / 2;
      const ux = dx / d;
      const uy = dy / d;
      a.x -= ux * push; a.y -= uy * push;
      b.x += ux * push; b.y += uy * push;
      const rel = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
      if (rel < 0) {
        a.vx += ux * rel * 0.42; a.vy += uy * rel * 0.42;
        b.vx -= ux * rel * 0.42; b.vy -= uy * rel * 0.42;
        if (rel < -120) {
          state.events.push({ kind: 'bump', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        }
      }
    }
  }
}

// Crates and boost pads: proximity pickups for every kart, human or rival.
export function collectPickups(state, dt) {
  for (const crate of state.crates) {
    if (crate.taken > 0) { crate.taken -= dt; continue; }
    for (const kart of state.karts) {
      if (kart.finished || kart.item) continue;
      if (Math.hypot(kart.x - crate.x, kart.y - crate.y) < 40) {
        kart.item = rollItem(kart.position, state.rand);
        kart.itemAge = 0;
        crate.taken = 6;
        state.events.push({ kind: 'pickup', kart: kart.id, item: kart.item, x: crate.x, y: crate.y });
        break;
      }
    }
  }
  for (const pad of state.pads) {
    for (const kart of state.karts) {
      if (kart.finished || kart.spin > 0) continue;
      if (Math.hypot(kart.x - pad.x, kart.y - pad.y) < 46) {
        if (kart.boost < 0.55) {
          kart.boost = 0.85;
          kart.boostPower = Math.max(kart.boostPower, 1.34);
          state.events.push({ kind: 'pad', kart: kart.id, x: pad.x, y: pad.y });
        }
      }
    }
  }
}

export function refreshPositions(state) {
  const order = [...state.karts].sort((a, b) => {
    const af = state.finishOrder.indexOf(a.id);
    const bf = state.finishOrder.indexOf(b.id);
    if (af !== -1 || bf !== -1) {
      if (af === -1) return 1;
      if (bf === -1) return -1;
      return af - bf;
    }
    return b.progress - a.progress;
  });
  order.forEach((kart, i) => { kart.position = i + 1; });
  state.standings = order.map((k) => k.id);
  return order;
}

export { useItem };
