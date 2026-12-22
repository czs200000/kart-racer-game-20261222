// Items: what the glowing crates hold, and what each one does when fired.
// The pool is weighted by race position, so the leader mostly draws defence
// and the tail draws the comebacks: that is what keeps a 3-lap race alive.

export const ITEMS = {
  pepper: {
    name: 'Rocket Pepper', icon: '➤', colour: '#e63b2e',
    blurb: 'A fiery boost, right now.',
  },
  comet: {
    name: 'Tailwind Comet', icon: '☄', colour: '#ffb52e',
    blurb: 'A long, huge boost for the back of the pack.',
  },
  shield: {
    name: 'Bubble Shield', icon: '⬢', colour: '#37c8e8',
    blurb: 'Blocks one hit, then pops.',
  },
  jam: {
    name: 'Slick Jam', icon: '●', colour: '#c98a2d',
    blurb: 'Drop a sticky slick behind you.',
  },
  spark: {
    name: 'Seeker Spark', icon: '✦', colour: '#b06ee8',
    blurb: 'Homes in on the kart ahead and spins it once.',
  },
};

// Position 1..8 -> weights. Leaders defend, the tail attacks.
const POOLS = [
  { jam: 34, shield: 34, pepper: 22, spark: 10 },
  { jam: 26, shield: 26, pepper: 30, spark: 18 },
  { pepper: 34, spark: 26, shield: 20, jam: 20 },
  { pepper: 36, spark: 30, shield: 16, jam: 18 },
  { pepper: 34, spark: 34, comet: 14, shield: 18 },
  { comet: 26, pepper: 30, spark: 30, shield: 14 },
  { comet: 38, pepper: 26, spark: 26, shield: 10 },
  { comet: 48, pepper: 22, spark: 22, shield: 8 },
];

export function rollItem(position, rand) {
  const pool = POOLS[Math.max(0, Math.min(7, position - 1))];
  let total = 0;
  for (const k in pool) total += pool[k];
  let roll = rand() * total;
  for (const k in pool) {
    roll -= pool[k];
    if (roll <= 0) return k;
  }
  return 'pepper';
}

// A crate row on the road. Crates respawn a few seconds after being taken.
export function makeCrates(rows, roadPoint) {
  const crates = [];
  for (const row of rows) {
    for (const lateral of row.laterals) {
      const p = roadPoint(row.at, lateral);
      crates.push({ x: p.x, y: p.y, taken: 0, spin: (row.at * 40 + lateral) % 6.28 });
    }
  }
  return crates;
}

export function makeBoostPads(pads, roadPoint) {
  return pads.map((pad) => {
    const p = roadPoint(pad.at, pad.lateral);
    return { x: p.x, y: p.y, angle: p.angle };
  });
}

// Fire a kart's held item into the shared race state. Returns a short event
// word so the caller can play the right sound and flash the right banner.
export function useItem(state, kart) {
  const item = kart.item;
  if (!item || kart.spin > 0 || kart.finished) return null;
  kart.item = null;
  kart.itemAge = 0;
  if (item === 'pepper') {
    kart.boost = Math.max(kart.boost, 1.15);
    kart.boostPower = 1.32;
    return 'boost';
  }
  if (item === 'comet') {
    kart.boost = Math.max(kart.boost, 2.6);
    kart.boostPower = 1.48;
    return 'comet';
  }
  if (item === 'shield') {
    kart.shield = 9;
    return 'shield';
  }
  if (item === 'jam') {
    state.slicks.push({
      x: kart.x - Math.cos(kart.angle) * 44,
      y: kart.y - Math.sin(kart.angle) * 44,
      owner: kart.id, age: 0, life: 22,
    });
    return 'jam';
  }
  if (item === 'spark') {
    const target = nearestAhead(state, kart);
    state.projectiles.push({
      x: kart.x + Math.cos(kart.angle) * 40,
      y: kart.y + Math.sin(kart.angle) * 40,
      angle: kart.angle, speed: 560, owner: kart.id,
      target: target ? target.id : -1, age: 0, life: 6,
    });
    return 'spark';
  }
  return null;
}

export function nearestAhead(state, kart) {
  let best = null;
  let bestGap = Infinity;
  for (const other of state.karts) {
    if (other.id === kart.id || other.finished) continue;
    const gap = other.progress - kart.progress;
    if (gap > 4 && gap < bestGap) { bestGap = gap; best = other; }
  }
  return best;
}

// One hit, exactly one spin: a shield eats the hit instead, and a kart that
// is already spinning or just recovered cannot be chained.
export function applyHit(state, kart, cause) {
  if (kart.finished || kart.spin > 0 || kart.grace > 0) return null;
  if (kart.shield > 0) {
    kart.shield = 0;
    kart.grace = 1.2;
    state.events.push({ kind: 'shield-pop', x: kart.x, y: kart.y, kart: kart.id });
    return 'blocked';
  }
  kart.spin = 1.15;
  kart.spinDir = cause === 'jam' ? -1 : 1;
  kart.boost = 0;
  kart.grace = 2.4;
  state.events.push({ kind: 'spin', x: kart.x, y: kart.y, kart: kart.id });
  return 'spun';
}

export function stepProjectiles(state, dt) {
  for (const p of state.projectiles) {
    p.age += dt;
    const target = state.karts[p.target];
    if (target && !target.finished) {
      const want = Math.atan2(target.y - p.y, target.x - p.x);
      let turn = want - p.angle;
      while (turn > Math.PI) turn -= Math.PI * 2;
      while (turn < -Math.PI) turn += Math.PI * 2;
      p.angle += Math.max(-3.4 * dt, Math.min(3.4 * dt, turn));
    }
    p.speed = Math.min(760, p.speed + 420 * dt);
    p.x += Math.cos(p.angle) * p.speed * dt;
    p.y += Math.sin(p.angle) * p.speed * dt;
    if (p.age > 0.25) {
      for (const kart of state.karts) {
        if (kart.id === p.owner || kart.finished) continue;
        if (Math.hypot(kart.x - p.x, kart.y - p.y) < 34) {
          applyHit(state, kart, 'spark');
          p.life = 0;
          break;
        }
      }
    }
  }
  state.projectiles = state.projectiles.filter((p) => p.age < p.life);
}

export function stepSlicks(state, dt) {
  for (const slick of state.slicks) {
    slick.age += dt;
    if (slick.age < 0.8) continue;
    for (const kart of state.karts) {
      if (kart.finished) continue;
      if (Math.hypot(kart.x - slick.x, kart.y - slick.y) < 32) {
        if (applyHit(state, kart, 'jam')) slick.life = 0;
        break;
      }
    }
  }
  state.slicks = state.slicks.filter((s) => s.age < s.life);
}
