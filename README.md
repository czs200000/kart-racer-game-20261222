# Lantern Bay Grand Prix

[![make.fun bounty](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/czs200000/kart-racer-game-20261222/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/czs200000/kart-racer-game-20261222/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

Eight karts, three laps of a lantern-lit harbour circuit, and a dirt
shortcut across the lighthouse hairpin for anyone brave enough to look
for it. You start sixth in the teal kart. Cross the chequered line first.

Built for the make.fun bounty: https://make.fun/bounty/best-kart-racer-game-20261222-1600

## The race

- **The circuit** — Lantern Straight along the quay, a fast eastern sweep,
  the lighthouse hairpin, the fish-market S-bend, and a western descent.
  Kerbs are friendly, grass is slow, the harbour is slower, and the dirt
  service lane cuts the hairpin if you find its entrance.
- **Drifting** — hold SHIFT through a corner: the kart slides, sparks fly,
  and releasing a charged drift pays out a mini-boost. Blue sparks mean
  the big one.
- **Items** — glowing ? crates hand out Rocket Peppers, Tailwind Comets,
  Bubble Shields, Slick Jam and homing Seeker Sparks. The pool favours
  whoever is losing, so no race is settled until the flag.
- **Rivals** — Pippa, Marco, Suki, Odo, Rhea, Bram and Ines each hold a
  racing line, brake for curvature, fire their items, and shove back.

## Controls

| Input | Action |
|---|---|
| ↑ / W | accelerate |
| ↓ / S | brake and reverse |
| ← → / A D | steer |
| SHIFT | drift (release for boost) |
| E or mouse click | use item |
| Mouse held | steer toward the pointer |
| P / R / M | pause / restart / mute |

## Run it

Static files, no build step, no network. Serve `game/` with any static
server, or from this repository:

```sh
node serve.ts        # then open http://localhost:8080
```

Hand-in check (writes `out/dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/index.html` + `game/style.css` — the page, one letterboxed canvas
- `game/src/track.js` — circuit spline, surfaces, scenery, crate placement
- `game/src/karts.js` — racer physics, drifting, rival drivers, pickups
- `game/src/items.js` — item pool, projectiles, slicks, hit rules
- `game/src/render.js` — painted bay, karts, HUD, minimap, screens
- `game/src/audio.js` — synthesised engine and effects (WebAudio, no files)
- `game/src/main.js` — state, input, loop, screenshot scenes (`?shot=1..5`)
- `main.ts` — copies `game/` and `screenshots/` out and writes the dossier
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged

MIT licensed. All art, names and sounds are original to this entry.
