// Lantern Bay circuit geometry: one closed spline, sampled once, shared by
// physics (nearest-sample progress), AI steering, rendering and the minimap.
// The bay is a harbour loop: a long lantern-lit home straight along the south
// quay, a fast eastern sweep, a tight hairpin by the lighthouse rocks, an
// S-bend over the fish market, and a western descent back to the grid.
// A dirt service lane cuts the hairpin: shorter, narrower, and easy to miss.

export const WORLD = { w: 2600, h: 1700 };
export const ROAD_HALF = 118;          // half the asphalt width, world units
export const KERB_HALF = 138;          // asphalt plus the red-white kerb
export const TOTAL_LAPS = 3;

// Control points of the centreline, driven counter-clockwise from the grid.
const CONTROL = [
  [430, 1330], [1050, 1345], [1680, 1300], [2080, 1120], [2240, 820],
  [2140, 520], [1820, 360], [1400, 430], [1120, 640], [820, 430],
  [470, 360], [250, 560], [230, 940], [300, 1210],
];

const SAMPLES_PER_SEGMENT = 56;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t
      + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
      + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    y: 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t
      + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
      + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  };
}

function buildCentreline() {
  const pts = [];
  const n = CONTROL.length;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s++) {
      pts.push(catmullRom(p0, p1, p2, p3, s / SAMPLES_PER_SEGMENT));
    }
  }
  // Tangents, normals and cumulative distance for every sample.
  let length = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    a.dist = length;
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[(i - 1 + pts.length) % pts.length];
    const next = pts[(i + 1) % pts.length];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const m = Math.hypot(dx, dy) || 1;
    pts[i].tx = dx / m;
    pts[i].ty = dy / m;
    pts[i].nx = -dy / m;
    pts[i].ny = dx / m;
    pts[i].angle = Math.atan2(dy, dx);
  }
  return { pts, length };
}

const built = buildCentreline();
export const CENTRELINE = built.pts;
export const SAMPLE_COUNT = CENTRELINE.length;
export const TRACK_LENGTH = built.length;
export const SAMPLE_STEP = TRACK_LENGTH / SAMPLE_COUNT;

// The start/finish line sits on the Lantern Straight, far enough east that
// the whole two-by-four grid fits on the straight behind it.
export const FINISH_INDEX = 47;

// The dirt shortcut: a straight service lane across the lighthouse hairpin.
export const SHORTCUT = { ax: 2010, ay: 1010, bx: 1960, by: 560, half: 52 };

export function sampleAt(index) {
  const n = SAMPLE_COUNT;
  return CENTRELINE[((Math.round(index) % n) + n) % n];
}

// A point on the road: fraction of a lap along, lateral offset across.
export function roadPoint(fraction, lateral = 0) {
  const s = sampleAt(fraction * SAMPLE_COUNT);
  return {
    x: s.x + s.nx * lateral,
    y: s.y + s.ny * lateral,
    angle: s.angle,
    index: Math.round(fraction * SAMPLE_COUNT) % SAMPLE_COUNT,
  };
}

// Nearest centreline sample near a kart's last known index. Searching a
// window keeps progress honest through the shortcut: the lane rejoins ahead
// of where it left, so a kart that takes it genuinely gains samples.
export function nearestSample(x, y, hintIndex) {
  let best = hintIndex;
  let bestD = Infinity;
  for (let off = -46; off <= 46; off += 2) {
    const idx = ((hintIndex + off) % SAMPLE_COUNT + SAMPLE_COUNT) % SAMPLE_COUNT;
    const s = CENTRELINE[idx];
    const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (d < bestD) { bestD = d; best = idx; }
  }
  for (let off = -2; off <= 2; off++) {
    const idx = ((best + off) % SAMPLE_COUNT + SAMPLE_COUNT) % SAMPLE_COUNT;
    const s = CENTRELINE[idx];
    const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (d < bestD) { bestD = d; best = idx; }
  }
  const s = CENTRELINE[best];
  const lateral = (x - s.x) * s.nx + (y - s.y) * s.ny;
  return { index: best, lateral, distance: Math.sqrt(bestD) };
}

function distanceToSegment(x, y, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
}

// What is under the wheels: 'road', 'kerb', 'dirt' (the shortcut lane),
// 'grass' (slow and bumpy) or 'water' at the harbour edge (very slow).
export function surfaceAt(x, y, lateral) {
  const a = Math.abs(lateral);
  if (a <= ROAD_HALF) return 'road';
  if (a <= KERB_HALF) return 'kerb';
  if (distanceToSegment(x, y, SHORTCUT.ax, SHORTCUT.ay, SHORTCUT.bx, SHORTCUT.by) <= SHORTCUT.half) {
    return 'dirt';
  }
  if (y > 1480 || x < 90 || x > WORLD.w - 90 || y < 90) return 'water';
  return 'grass';
}

export const SURFACE_GRIP = { road: 1, kerb: 0.92, dirt: 0.8, grass: 0.52, water: 0.34 };
export const SURFACE_TOP = { road: 1, kerb: 0.97, dirt: 0.88, grass: 0.55, water: 0.4 };

// Deterministic scenery, seeded so every visit sees the same bay: lanterns
// along the quay, pines on the headland, buoys in the harbour, market roofs.
function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildScenery() {
  const rand = seededRandom(20261222);
  const lanterns = [];
  for (let i = 0; i < SAMPLE_COUNT; i += 26) {
    const s = CENTRELINE[i];
    const side = (i / 26) % 2 === 0 ? 1 : -1;
    lanterns.push({
      x: s.x + s.nx * side * (KERB_HALF + 34),
      y: s.y + s.ny * side * (KERB_HALF + 34),
      hue: [18, 42, 168, 322][Math.floor(rand() * 4)],
    });
  }
  const trees = [];
  let guard = 0;
  while (trees.length < 150 && guard++ < 4000) {
    const x = 80 + rand() * (WORLD.w - 160);
    const y = 80 + rand() * 1330;
    let clear = true;
    for (let i = 0; i < SAMPLE_COUNT; i += 8) {
      const s = CENTRELINE[i];
      if ((s.x - x) ** 2 + (s.y - y) ** 2 < 210 ** 2) { clear = false; break; }
    }
    if (clear && distanceToSegment(x, y, SHORTCUT.ax, SHORTCUT.ay, SHORTCUT.bx, SHORTCUT.by) > 110) {
      trees.push({ x, y, r: 17 + rand() * 20, tone: rand() });
    }
  }
  const buoys = [];
  for (let i = 0; i < 26; i++) {
    buoys.push({ x: 140 + rand() * (WORLD.w - 280), y: 1520 + rand() * 140, phase: rand() * 6.28 });
  }
  const houses = [];
  for (let i = 0; i < 22; i++) {
    const s = sampleAt(SAMPLE_COUNT * (0.52 + rand() * 0.16));
    const side = rand() > 0.5 ? 1 : -1;
    houses.push({
      x: s.x + s.nx * side * (KERB_HALF + 185 + rand() * 120),
      y: s.y + s.ny * side * (KERB_HALF + 185 + rand() * 120),
      w: 54 + rand() * 36,
      roof: [8, 28, 196, 268][Math.floor(rand() * 4)],
      rot: rand() * 0.7 - 0.35,
    });
  }
  return { lanterns, trees, buoys, houses };
}

// Where the item crates and boost pads live, as lap fractions + lateral.
export const CRATE_ROWS = [
  { at: 0.105, laterals: [-64, 0, 64] },
  { at: 0.21, laterals: [-58, 58] },
  { at: 0.345, laterals: [-64, 0, 64] },
  { at: 0.52, laterals: [-58, 58] },
  { at: 0.66, laterals: [-64, 0, 64] },
  { at: 0.83, laterals: [-58, 58] },
  { at: 0.94, laterals: [-64, 64] },
];

export const BOOST_PADS = [
  { at: 0.135, lateral: -46 },
  { at: 0.135, lateral: 46 },
  { at: 0.44, lateral: 0 },
  { at: 0.585, lateral: -52 },
  { at: 0.745, lateral: 48 },
  { at: 0.905, lateral: 0 },
];
