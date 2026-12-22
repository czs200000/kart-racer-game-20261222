// Rendering: the whole bay is painted once into an off-screen canvas
// (grass, harbour, asphalt, kerbs, lanterns, pines, market roofs), then
// each frame blits the camera's slice and draws the living parts on top:
// karts, crates, boost pads, slicks, sparks, particles and the HUD.

import {
  CENTRELINE, FINISH_INDEX, KERB_HALF, ROAD_HALF, SAMPLE_COUNT,
  SHORTCUT, TOTAL_LAPS, WORLD, buildScenery, sampleAt,
} from './track.js';
import { ITEMS } from './items.js';

export const VIEW = { w: 1280, h: 720 };
const FONT = '"Trebuchet MS","Segoe UI",system-ui,sans-serif';

export function formatTime(seconds) {
  if (!seconds || seconds < 0) return '0:00.0';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function centrelinePath(ctx) {
  ctx.beginPath();
  CENTRELINE.forEach((s, i) => {
    if (i === 0) ctx.moveTo(s.x, s.y);
    else ctx.lineTo(s.x, s.y);
  });
  ctx.closePath();
}

let staticWorld = null;

function paintStaticWorld() {
  const c = document.createElement('canvas');
  c.width = WORLD.w;
  c.height = WORLD.h;
  const ctx = c.getContext('2d');
  const scenery = buildScenery();

  // Grass with mowing stripes.
  const grass = ctx.createLinearGradient(0, 0, 0, WORLD.h);
  grass.addColorStop(0, '#57a047');
  grass.addColorStop(0.75, '#4c9440');
  grass.addColorStop(1, '#3f7f3a');
  ctx.fillStyle = grass;
  ctx.fillRect(0, 0, WORLD.w, WORLD.h);
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  for (let x = 0; x < WORLD.w; x += 260) ctx.fillRect(x, 0, 130, 1490);

  // The harbour along the south edge, with a stone quay.
  const sea = ctx.createLinearGradient(0, 1470, 0, WORLD.h);
  sea.addColorStop(0, '#1b7fa8');
  sea.addColorStop(1, '#0d4d73');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 1470, WORLD.w, WORLD.h - 1470);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  for (let i = 0; i < 90; i++) {
    const x = (i * 173) % WORLD.w;
    const y = 1500 + ((i * 97) % 170);
    ctx.fillRect(x, y, 42 + (i % 5) * 12, 3);
  }
  ctx.fillStyle = '#8d8578';
  ctx.fillRect(0, 1452, WORLD.w, 20);
  ctx.fillStyle = '#6f675c';
  ctx.fillRect(0, 1468, WORLD.w, 5);
  for (const buoy of scenery.buoys) {
    ctx.fillStyle = '#e63b2e';
    ctx.beginPath(); ctx.arc(buoy.x, buoy.y, 9, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(buoy.x, buoy.y, 4, 0, 6.29); ctx.fill();
  }

  // Sandy run-off apron under the whole circuit.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  centrelinePath(ctx);
  ctx.strokeStyle = '#d9c08a';
  ctx.lineWidth = KERB_HALF * 2 + 44;
  ctx.stroke();

  // The dirt shortcut lane across the hairpin, with tyre ruts.
  ctx.beginPath();
  ctx.moveTo(SHORTCUT.ax, SHORTCUT.ay);
  ctx.lineTo(SHORTCUT.bx, SHORTCUT.by);
  ctx.strokeStyle = '#b98d55';
  ctx.lineWidth = SHORTCUT.half * 2 + 18;
  ctx.stroke();
  ctx.strokeStyle = '#a37a44';
  ctx.lineWidth = SHORTCUT.half * 2;
  ctx.stroke();
  ctx.setLineDash([26, 30]);
  ctx.strokeStyle = 'rgba(90,62,30,0.55)';
  ctx.lineWidth = 7;
  for (const off of [-24, 24]) {
    ctx.beginPath();
    ctx.moveTo(SHORTCUT.ax + off, SHORTCUT.ay);
    ctx.lineTo(SHORTCUT.bx + off, SHORTCUT.by);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Kerbs: white bed, red dashes over it, then the asphalt itself.
  centrelinePath(ctx);
  ctx.strokeStyle = '#f4f1e8';
  ctx.lineWidth = KERB_HALF * 2;
  ctx.stroke();
  ctx.setLineDash([52, 52]);
  centrelinePath(ctx);
  ctx.strokeStyle = '#d63a2c';
  ctx.lineWidth = KERB_HALF * 2;
  ctx.stroke();
  ctx.setLineDash([]);
  centrelinePath(ctx);
  const asphalt = ctx.createLinearGradient(0, 0, WORLD.w, WORLD.h);
  asphalt.addColorStop(0, '#454b57');
  asphalt.addColorStop(0.5, '#3b414d');
  asphalt.addColorStop(1, '#434a56');
  ctx.strokeStyle = asphalt;
  ctx.lineWidth = ROAD_HALF * 2;
  ctx.stroke();
  // Worn racing line and centre dashes.
  centrelinePath(ctx);
  ctx.strokeStyle = 'rgba(0,0,0,0.13)';
  ctx.lineWidth = 74;
  ctx.stroke();
  ctx.setLineDash([34, 44]);
  centrelinePath(ctx);
  ctx.strokeStyle = 'rgba(245,240,220,0.75)';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.setLineDash([]);

  // Grid slots behind the line, pole position marked.
  for (let id = 0; id < 8; id++) {
    const row = Math.floor(id / 2);
    const col = id % 2;
    const idx = FINISH_INDEX - Math.round(SAMPLE_COUNT * (0.007 + row * 0.0145));
    const s = sampleAt(idx);
    const x = s.x + s.nx * (col === 0 ? -52 : 52);
    const y = s.y + s.ny * (col === 0 ? -52 : 52);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(s.angle);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 4;
    ctx.strokeRect(-30, -24, 60, 48);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = `bold 22px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(id + 1), 0, 1);
    ctx.restore();
  }

  // The chequered start/finish line.
  const fin = sampleAt(FINISH_INDEX);
  ctx.save();
  ctx.translate(fin.x, fin.y);
  ctx.rotate(fin.angle);
  const cell = 19.7;
  for (let r = 0; r < 12; r++) {
    for (let colI = 0; colI < 2; colI++) {
      ctx.fillStyle = (r + colI) % 2 === 0 ? '#14161a' : '#f7f5ee';
      ctx.fillRect(colI * cell - cell, -ROAD_HALF + r * cell, cell, cell);
    }
  }
  ctx.restore();

  // Market houses and pines.
  for (const house of scenery.houses) {
    ctx.save();
    ctx.translate(house.x, house.y);
    ctx.rotate(house.rot);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(-house.w / 2 + 6, -house.w / 3 + 8, house.w, house.w * 0.66);
    ctx.fillStyle = '#efe3cb';
    ctx.fillRect(-house.w / 2, -house.w / 3, house.w, house.w * 0.66);
    ctx.fillStyle = `hsl(${house.roof} 55% 46%)`;
    ctx.beginPath();
    ctx.moveTo(-house.w / 2 - 5, 0);
    ctx.lineTo(0, -house.w / 2);
    ctx.lineTo(house.w / 2 + 5, 0);
    ctx.lineTo(0, house.w / 2.4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  for (const tree of scenery.trees) {
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath(); ctx.arc(tree.x + 7, tree.y + 9, tree.r, 0, 6.29); ctx.fill();
    ctx.fillStyle = tree.tone > 0.5 ? '#2e6b34' : '#357a3a';
    ctx.beginPath(); ctx.arc(tree.x, tree.y, tree.r, 0, 6.29); ctx.fill();
    ctx.fillStyle = tree.tone > 0.5 ? '#3f8a46' : '#479a4e';
    ctx.beginPath(); ctx.arc(tree.x - tree.r * 0.25, tree.y - tree.r * 0.3, tree.r * 0.62, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath(); ctx.arc(tree.x - tree.r * 0.35, tree.y - tree.r * 0.42, tree.r * 0.3, 0, 6.29); ctx.fill();
  }

  // The lighthouse on the hairpin rocks.
  const lh = { x: 1835, y: 790 };
  ctx.fillStyle = '#9b958a';
  ctx.beginPath(); ctx.arc(lh.x, lh.y, 74, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#7e786e';
  ctx.beginPath(); ctx.arc(lh.x - 22, lh.y + 18, 40, 0, 6.29); ctx.fill();
  for (let ring = 5; ring >= 1; ring--) {
    ctx.fillStyle = ring % 2 ? '#e63b2e' : '#f7f5ee';
    ctx.beginPath(); ctx.arc(lh.x, lh.y, ring * 9, 0, 6.29); ctx.fill();
  }
  ctx.fillStyle = '#ffd23e';
  ctx.beginPath(); ctx.arc(lh.x, lh.y, 8, 0, 6.29); ctx.fill();

  // Lanterns: poles with warm globes all the way round the bay.
  for (const lantern of scenery.lanterns) {
    const glow = ctx.createRadialGradient(lantern.x, lantern.y, 2, lantern.x, lantern.y, 46);
    glow.addColorStop(0, `hsla(${lantern.hue} 95% 72% / 0.5)`);
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(lantern.x, lantern.y, 46, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#26313a';
    ctx.beginPath(); ctx.arc(lantern.x, lantern.y, 5, 0, 6.29); ctx.fill();
    ctx.fillStyle = `hsl(${lantern.hue} 95% 68%)`;
    ctx.beginPath(); ctx.arc(lantern.x, lantern.y, 9, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(lantern.x - 3, lantern.y - 3, 3, 0, 6.29); ctx.fill();
  }

  // Painted infield lettering and corner names, like a real circuit.
  ctx.save();
  ctx.translate(1180, 930);
  ctx.rotate(-0.03);
  ctx.font = `900 92px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.20)';
  ctx.fillText('LANTERN BAY', 0, 0);
  ctx.font = `700 34px ${FONT}`;
  ctx.fillText('· GRAND PRIX ·', 0, 48);
  ctx.restore();
  ctx.font = `700 25px ${FONT}`;
  ctx.fillStyle = 'rgba(20,40,30,0.55)';
  ctx.textAlign = 'center';
  ctx.fillText('LIGHTHOUSE HAIRPIN', 2075, 700);
  ctx.fillText('FISH-MARKET S', 1010, 585);
  ctx.fillText('LANTERN STRAIGHT', 1120, 1452);
  return c;
}

function drawKart(ctx, kart, time) {
  ctx.save();
  ctx.translate(kart.x, kart.y);
  // Shadow first, unrotated offset.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(5, 8, 30, 19, kart.angle, 0, 6.29);
  ctx.fill();
  ctx.rotate(kart.angle + (kart.drifting ? kart.driftDir * 0.32 : 0));

  // Boost flames.
  if (kart.boost > 0) {
    const flicker = 26 + Math.sin(time * 42 + kart.id * 3) * 9;
    for (const off of [-11, 11]) {
      const flame = ctx.createLinearGradient(-26, off, -26 - flicker - 22, off);
      flame.addColorStop(0, '#fff3b0');
      flame.addColorStop(0.45, '#ffb52e');
      flame.addColorStop(1, 'rgba(230,59,46,0)');
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(-24, off - 7);
      ctx.lineTo(-26 - flicker - 24, off);
      ctx.lineTo(-24, off + 7);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Wheels with pale hubs.
  ctx.fillStyle = '#17191d';
  for (const [wx, wy] of [[17, -20], [17, 20], [-18, -21], [-18, 21]]) {
    roundRect(ctx, wx - 10, wy - 6, 20, 12, 5);
    ctx.fill();
    ctx.fillStyle = '#cfd6dd';
    ctx.beginPath(); ctx.arc(wx, wy, 3.4, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#17191d';
  }
  // Body: nose cone, side pods, rear wing.
  ctx.fillStyle = kart.dark;
  roundRect(ctx, -30, -17, 18, 34, 5); ctx.fill();
  ctx.fillStyle = kart.colour;
  roundRect(ctx, -24, -19, 44, 38, 11); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(18, -13);
  ctx.lineTo(38, -5);
  ctx.lineTo(38, 5);
  ctx.lineTo(18, 13);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  roundRect(ctx, -16, -5, 34, 10, 5); ctx.fill();
  ctx.fillStyle = kart.dark;
  ctx.font = `900 17px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(kart.id + 1), 0, 1);
  // Seat and driver helmet.
  ctx.fillStyle = '#23272e';
  ctx.beginPath(); ctx.arc(-13, 0, 11, 0, 6.29); ctx.fill();
  ctx.fillStyle = kart.colour;
  ctx.beginPath(); ctx.arc(-13, 0, 8.6, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath(); ctx.arc(-16, -3, 3.2, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#1b2733';
  roundRect(ctx, -9, -6, 6, 12, 3); ctx.fill();
  ctx.restore();

  // Shield bubble rides above the kart.
  if (kart.shield > 0) {
    const pulse = 40 + Math.sin(time * 6 + kart.id) * 3;
    ctx.strokeStyle = 'rgba(55,200,232,0.9)';
    ctx.lineWidth = 3.5;
    ctx.fillStyle = 'rgba(55,200,232,0.16)';
    ctx.beginPath(); ctx.arc(kart.x, kart.y, pulse, 0, 6.29); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(kart.x, kart.y, pulse - 6, -2.4, -1.2); ctx.stroke();
  }
}

function drawCrate(ctx, crate, time) {
  if (crate.taken > 0) return;
  const bob = Math.sin(time * 3.4 + crate.spin) * 4;
  ctx.save();
  ctx.translate(crate.x, crate.y + bob);
  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 52);
  glow.addColorStop(0, 'rgba(255,210,62,0.55)');
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, 52, 0, 6.29); ctx.fill();
  ctx.rotate(Math.sin(time * 2.2 + crate.spin) * 0.16);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  roundRect(ctx, -21, -16, 46, 46, 9); ctx.fill();
  const face = ctx.createLinearGradient(-24, -24, 24, 24);
  face.addColorStop(0, '#ffe066');
  face.addColorStop(0.55, '#ffb52e');
  face.addColorStop(1, '#f2762e');
  ctx.fillStyle = face;
  roundRect(ctx, -24, -24, 48, 48, 10); ctx.fill();
  ctx.strokeStyle = '#fff7dd';
  ctx.lineWidth = 3.5;
  roundRect(ctx, -24, -24, 48, 48, 10); ctx.stroke();
  ctx.fillStyle = '#7a3c05';
  ctx.font = `900 32px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, 2);
  ctx.restore();
}

function drawPad(ctx, pad, time) {
  ctx.save();
  ctx.translate(pad.x, pad.y);
  ctx.rotate(pad.angle);
  const pulse = 0.65 + Math.sin(time * 7) * 0.3;
  ctx.fillStyle = `rgba(18,181,165,${0.35 + pulse * 0.3})`;
  roundRect(ctx, -34, -30, 68, 60, 10); ctx.fill();
  ctx.strokeStyle = `rgba(190,255,246,${pulse})`;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (const off of [-18, 4]) {
    ctx.beginPath();
    ctx.moveTo(off - 10, -19);
    ctx.lineTo(off + 10, 0);
    ctx.lineTo(off - 10, 19);
    ctx.stroke();
  }
  ctx.restore();
}

function panel(ctx, x, y, w, h, fill = 'rgba(13,32,42,0.82)') {
  ctx.fillStyle = fill;
  roundRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, w, h, 14);
  ctx.stroke();
}

function drawMinimap(ctx, state) {
  const x = VIEW.w - 292;
  const y = VIEW.h - 206;
  const w = 272;
  const h = 186;
  panel(ctx, x, y, w, h, 'rgba(13,32,42,0.93)');
  const sx = (wx) => x + 14 + (wx / WORLD.w) * (w - 28);
  const sy = (wy) => y + 12 + (wy / WORLD.h) * (h - 24);
  ctx.beginPath();
  CENTRELINE.forEach((s, i) => {
    if (i === 0) ctx.moveTo(sx(s.x), sy(s.y));
    else ctx.lineTo(sx(s.x), sy(s.y));
  });
  ctx.closePath();
  ctx.strokeStyle = '#f4f1e8';
  ctx.lineWidth = 7;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.strokeStyle = '#454b57';
  ctx.lineWidth = 4;
  ctx.stroke();
  const fin = sampleAt(FINISH_INDEX);
  ctx.fillStyle = '#ffd23e';
  ctx.fillRect(sx(fin.x) - 3, sy(fin.y) - 7, 6, 14);
  for (const kart of state.karts) {
    ctx.fillStyle = kart.colour;
    ctx.strokeStyle = kart.human ? '#fff' : 'rgba(0,0,0,0.45)';
    ctx.lineWidth = kart.human ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.arc(sx(kart.x), sy(kart.y), kart.human ? 6.5 : 5, 0, 6.29);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = `700 12px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('LANTERN BAY', x + 14, y + 18);
}

function drawHud(ctx, state) {
  const player = state.karts.find((k) => k.human);
  ctx.textBaseline = 'alphabetic';

  // Lap counter and race clock, top left.
  panel(ctx, 18, 16, 236, 92);
  ctx.fillStyle = '#ffd23e';
  ctx.font = `900 46px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(`LAP ${player.lap}/${TOTAL_LAPS}`, 34, 66);
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = `700 19px ${FONT}`;
  ctx.fillText(`⏱ ${formatTime(state.raceTime)}`, 36, 94);
  if (player.bestLap) {
    ctx.fillStyle = 'rgba(160,230,220,0.9)';
    ctx.font = `600 15px ${FONT}`;
    ctx.fillText(`best ${formatTime(player.bestLap)}`, 140, 94);
  }

  // Position and the running order, top right.
  panel(ctx, VIEW.w - 254, 16, 236, 196);
  ctx.fillStyle = '#fff';
  ctx.font = `900 52px ${FONT}`;
  ctx.textAlign = 'left';
  const suffix = ['st', 'nd', 'rd'][player.position - 1] || 'th';
  ctx.fillText(`${player.position}${suffix}`, VIEW.w - 236, 72);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = `700 17px ${FONT}`;
  ctx.fillText('of 8 karts', VIEW.w - 128, 72);
  state.standings.forEach((id, i) => {
    const kart = state.karts[id];
    const y = 100 + i * 14.5;
    ctx.fillStyle = kart.colour;
    ctx.beginPath(); ctx.arc(VIEW.w - 226, y - 4, 5, 0, 6.29); ctx.fill();
    ctx.fillStyle = kart.human ? '#ffd23e' : 'rgba(255,255,255,0.88)';
    ctx.font = `${kart.human ? 900 : 600} 14px ${FONT}`;
    ctx.fillText(`${i + 1}. ${kart.name}${kart.finished ? ' 🏁' : ''}`, VIEW.w - 214, y);
  });

  // Held item, bottom left: big icon, name, and how to fire it.
  panel(ctx, 18, VIEW.h - 128, 252, 110);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = `700 14px ${FONT}`;
  ctx.fillText('ITEM — press E or click', 34, VIEW.h - 102);
  if (player.item) {
    const def = ITEMS[player.item];
    ctx.fillStyle = def.colour;
    ctx.beginPath(); ctx.arc(60, VIEW.h - 62, 30, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(60, VIEW.h - 62, 30, 0, 6.29); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = '40px serif';
    ctx.textAlign = 'center';
    ctx.fillText(def.icon, 60, VIEW.h - 48);
    ctx.textAlign = 'left';
    ctx.fillStyle = def.colour;
    ctx.font = `900 23px ${FONT}`;
    ctx.fillText(def.name, 96, VIEW.h - 62);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = `600 13.5px ${FONT}`;
    wrapText(ctx, def.blurb, 96, VIEW.h - 40, 160, 16);
  } else {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 2;
    roundRect(ctx, 34, VIEW.h - 92, 58, 58, 10);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = `700 16px ${FONT}`;
    ctx.fillText('drive through', 108, VIEW.h - 66);
    ctx.fillText('a ? crate', 108, VIEW.h - 44);
  }
  if (player.shield > 0) {
    ctx.fillStyle = '#37c8e8';
    ctx.font = `800 15px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText('⬢ shield up', 254, VIEW.h - 102);
    ctx.textAlign = 'left';
  }

  // Speedometer, bottom centre-right.
  const kmh = Math.round(Math.abs(player.speed) * 0.42);
  panel(ctx, VIEW.w - 470, VIEW.h - 104, 158, 86);
  ctx.fillStyle = player.boost > 0 ? '#ffb52e' : '#fff';
  ctx.font = `900 44px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(String(kmh), VIEW.w - 372, VIEW.h - 52);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = `700 15px ${FONT}`;
  ctx.fillText('km/h', VIEW.w - 330, VIEW.h - 52);
  ctx.textAlign = 'left';
  if (player.drifting) {
    ctx.fillStyle = player.driftCharge > 0.85 ? '#37c8e8' : '#ffe9a8';
    ctx.font = `900 16px ${FONT}`;
    ctx.fillText(player.driftCharge > 0.85 ? 'BOOST READY!' : 'drifting…', VIEW.w - 452, VIEW.h - 28);
  }

  drawMinimap(ctx, state);

  // Banner announcements: final lap, item names, the flag.
  if (state.banner && state.time < state.banner.until) {
    const remain = state.banner.until - state.time;
    const elapsed = state.time - state.banner.from;
    const alpha = Math.min(1, remain / 0.4, elapsed / 0.22);
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.textAlign = 'center';
    ctx.font = `900 54px ${FONT}`;
    ctx.lineWidth = 9;
    ctx.strokeStyle = 'rgba(10,26,36,0.85)';
    ctx.strokeText(state.banner.text, VIEW.w / 2, 132);
    ctx.fillStyle = state.banner.colour || '#ffd23e';
    ctx.fillText(state.banner.text, VIEW.w / 2, 132);
    if (state.banner.sub) {
      ctx.font = `700 22px ${FONT}`;
      ctx.lineWidth = 6;
      ctx.strokeText(state.banner.sub, VIEW.w / 2, 166);
      ctx.fillStyle = '#fff';
      ctx.fillText(state.banner.sub, VIEW.w / 2, 166);
    }
    ctx.restore();
  }
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineHeight;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, cy);
}

function drawTitle(ctx, state) {
  ctx.fillStyle = 'rgba(8,24,34,0.42)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  panel(ctx, 56, 48, 560, 624, 'rgba(10,30,42,0.92)');
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd23e';
  ctx.font = `900 64px ${FONT}`;
  ctx.fillText('LANTERN BAY', 92, 148);
  ctx.fillStyle = '#12b5a5';
  ctx.fillText('GRAND PRIX', 92, 214);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = `600 20px ${FONT}`;
  wrapText(ctx, 'Eight karts, three laps of the harbour circuit. Drift the hairpin, '
    + 'raid the item crates, and cross the chequered line first.', 92, 252, 480, 27);

  ctx.font = `800 19px ${FONT}`;
  ctx.fillStyle = '#ffd23e';
  ctx.fillText('HOW TO RACE', 92, 330);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = `600 18px ${FONT}`;
  const lines = [
    '↑ / W  accelerate      ↓ / S  brake & reverse',
    '← → / A D  steer          SHIFT  drift (release = boost)',
    'E or mouse click  use item      P pause · R restart · M mute',
    'Mouse: hold to steer toward the pointer.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, 92, 362 + i * 27));

  ctx.fillStyle = '#ffd23e';
  ctx.font = `800 19px ${FONT}`;
  ctx.fillText('IN THE CRATES', 92, 492);
  ctx.font = `600 17px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  Object.values(ITEMS).forEach((def, i) => {
    ctx.fillText(`${def.icon}  ${def.name} — ${def.blurb}`, 92, 522 + i * 24);
  });

  const pulse = 0.75 + Math.sin(state.time * 4) * 0.25;
  ctx.fillStyle = `rgba(255,210,62,${pulse})`;
  ctx.font = `900 27px ${FONT}`;
  ctx.fillText('▶  Press ENTER or click to race', 92, 652);
}

function drawResults(ctx, state) {
  const player = state.karts.find((k) => k.human);
  ctx.fillStyle = 'rgba(8,24,34,0.45)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  panel(ctx, 340, 58, 600, 604, 'rgba(10,30,42,0.94)');
  ctx.textAlign = 'center';
  const won = player.position === 1;
  ctx.font = '74px serif';
  ctx.fillText(won ? '🏆' : '🏁', VIEW.w / 2, 152);
  ctx.fillStyle = won ? '#ffd23e' : '#fff';
  ctx.font = `900 52px ${FONT}`;
  const suffix = ['st', 'nd', 'rd'][player.position - 1] || 'th';
  ctx.fillText(won ? 'YOU WIN!' : `FINISHED ${player.position}${suffix}`, VIEW.w / 2, 214);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = `600 19px ${FONT}`;
  ctx.fillText(`Your time ${formatTime(player.finishTime)} · best lap ${formatTime(player.bestLap)}`, VIEW.w / 2, 246);

  state.standings.forEach((id, i) => {
    const kart = state.karts[id];
    const y = 292 + i * 40;
    if (kart.human) {
      ctx.fillStyle = 'rgba(255,210,62,0.18)';
      roundRect(ctx, 392, y - 27, 496, 36, 9);
      ctx.fill();
    }
    ctx.fillStyle = kart.colour;
    ctx.beginPath(); ctx.arc(430, y - 8, 11, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `900 15px ${FONT}`;
    ctx.fillText(String(kart.id + 1), 430, y - 3);
    ctx.textAlign = 'left';
    ctx.fillStyle = kart.human ? '#ffd23e' : 'rgba(255,255,255,0.94)';
    ctx.font = `${kart.human ? 900 : 700} 22px ${FONT}`;
    ctx.fillText(`${i + 1}.  ${kart.name}`, 456, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = `600 19px ${FONT}`;
    ctx.fillText(kart.finished ? formatTime(kart.finishTime) : `lap ${kart.lap}`, 862, y);
    ctx.textAlign = 'center';
  });

  const pulse = 0.75 + Math.sin(state.time * 4) * 0.25;
  ctx.fillStyle = `rgba(255,210,62,${pulse})`;
  ctx.font = `900 24px ${FONT}`;
  ctx.fillText('Press ENTER or click to race again', VIEW.w / 2, 632);
}

// Main entry: camera, world slice, living layer, HUD and overlays.
export function drawScene(ctx, state) {
  if (!staticWorld) staticWorld = paintStaticWorld();
  const player = state.karts.find((k) => k.human);

  let camX;
  let camY;
  let zoom;
  if (state.phase === 'title') {
    zoom = Math.min(VIEW.w / WORLD.w, VIEW.h / WORLD.h) * 1.02;
    camX = WORLD.w / 2;
    camY = WORLD.h / 2;
  } else {
    zoom = state.zoom || 0.94;
    const lookX = player.x + Math.cos(player.angle) * 120;
    const lookY = player.y + Math.sin(player.angle) * 120;
    camX = state.camX !== undefined ? state.camX : lookX;
    camY = state.camY !== undefined ? state.camY : lookY;
    const halfW = VIEW.w / zoom / 2;
    const halfH = VIEW.h / zoom / 2;
    camX = Math.max(halfW - 60, Math.min(WORLD.w - halfW + 60, camX));
    camY = Math.max(halfH - 60, Math.min(WORLD.h - halfH + 60, camY));
  }

  ctx.fillStyle = '#0d4d73';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  ctx.save();
  ctx.translate(VIEW.w / 2, VIEW.h / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-camX, -camY);
  ctx.drawImage(staticWorld, 0, 0);

  for (const pad of state.pads) drawPad(ctx, pad, state.time);
  for (const slick of state.slicks) {
    ctx.fillStyle = 'rgba(160,105,25,0.85)';
    ctx.beginPath(); ctx.ellipse(slick.x, slick.y, 30, 22, slick.age, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,205,110,0.75)';
    ctx.beginPath(); ctx.ellipse(slick.x - 8, slick.y - 6, 13, 8, slick.age, 0, 6.29); ctx.fill();
    ctx.font = '24px serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7a4a08';
    ctx.fillText('●', slick.x, slick.y + 8);
  }
  for (const crate of state.crates) drawCrate(ctx, crate, state.time);
  for (const p of state.projectiles) {
    const glow = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, 40);
    glow.addColorStop(0, 'rgba(216,170,255,0.9)');
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(p.x, p.y, 40, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#b06ee8';
    ctx.font = '34px serif';
    ctx.textAlign = 'center';
    ctx.fillText('✦', p.x, p.y + 12);
  }
  for (const particle of state.particles) {
    const a = 1 - particle.age / particle.life;
    ctx.globalAlpha = Math.max(0, a) * 0.85;
    ctx.fillStyle = particle.colour;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.r * (1.6 - a * 0.6), 0, 6.29);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const sorted = [...state.karts].sort((a, b) => a.y - b.y);
  for (const kart of sorted) drawKart(ctx, kart, state.time);

  // Name plates, with a bouncing marker over your own kart.
  ctx.textAlign = 'center';
  for (const kart of state.karts) {
    if (state.phase === 'title') break;
    ctx.font = `800 16px ${FONT}`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(10,26,36,0.8)';
    const label = kart.human ? '▼ YOU' : kart.name;
    const bob = kart.human ? Math.sin(state.time * 5) * 4 : 0;
    ctx.strokeText(label, kart.x, kart.y - 42 + bob);
    ctx.fillStyle = kart.human ? '#ffd23e' : 'rgba(255,255,255,0.92)';
    ctx.fillText(label, kart.x, kart.y - 42 + bob);
  }
  ctx.restore();

  if (state.phase !== 'title') drawHud(ctx, state);

  if (state.phase === 'countdown') {
    const n = Math.ceil(state.countdownT);
    ctx.textAlign = 'center';
    ctx.font = `900 150px ${FONT}`;
    ctx.lineWidth = 16;
    ctx.strokeStyle = 'rgba(10,26,36,0.85)';
    const label = state.countdownT > 0.12 ? String(Math.max(1, n)) : 'GO!';
    ctx.strokeText(label, VIEW.w / 2, VIEW.h / 2 + 30);
    ctx.fillStyle = label === 'GO!' ? '#5ee06e' : '#ffd23e';
    ctx.fillText(label, VIEW.w / 2, VIEW.h / 2 + 30);
    ctx.font = `800 26px ${FONT}`;
    ctx.lineWidth = 7;
    ctx.strokeText('Lantern Bay Grand Prix — 3 laps, 8 karts', VIEW.w / 2, 84);
    ctx.fillStyle = '#fff';
    ctx.fillText('Lantern Bay Grand Prix — 3 laps, 8 karts', VIEW.w / 2, 84);
    ctx.font = `700 20px ${FONT}`;
    ctx.strokeText('↑ drive · ←→ steer · SHIFT drift · E item', VIEW.w / 2, VIEW.h - 26);
    ctx.fillText('↑ drive · ←→ steer · SHIFT drift · E item', VIEW.w / 2, VIEW.h - 26);
  }

  if (state.phase === 'title') drawTitle(ctx, state);
  if (state.phase === 'results') drawResults(ctx, state);
  if (state.paused && state.phase === 'race') {
    ctx.fillStyle = 'rgba(8,24,34,0.55)';
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = `900 64px ${FONT}`;
    ctx.fillText('PAUSED', VIEW.w / 2, VIEW.h / 2 - 10);
    ctx.font = `700 22px ${FONT}`;
    ctx.fillText('P to resume · R to restart · M mute', VIEW.w / 2, VIEW.h / 2 + 36);
  }
  if (state.muted) {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = `700 16px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText('🔇 muted (M)', VIEW.w - 24, VIEW.h - 222);
  }
}
