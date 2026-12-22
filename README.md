# TIDAL KART — ride the tide shortcut

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/yangguang155/makefun-x-kart-tide/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/yangguang155/makefun-x-kart-tide/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

An original kart racer for the make.fun "Make the best kart racer game"
bounty (`best-kart-racer-game-20261222-1600`).

Eight karts, three laps, one island circuit — and a **tide channel**
cutting diagonally across the top-right sweeper. The tide flips every
13 seconds. At **high tide** the channel fills with bright water: the
current shoves you down it and top speed jumps, but steering goes
slippery. At **low tide** the same shortcut is cracked mud that drags
you slower than the road. The race opens at full high tide, so the
shortcut is live four seconds after GO — but by lap two the water may
be gone. Read the tide gauge, commit or stay out, and grab the item
pads floating in the channel itself if you dare.

![Cover: eight-kart pack launching past START/FINISH, full circuit, item pads, lap/pos HUD, labelled high-tide channel](screenshots/01-tidal-kart-grid.png)
![First-lap fight inside the open tide channel, current arrows showing the push](screenshots/02-tide-channel-open.png)
![Low tide: the shortcut is cracked mud and the HUD warns it is slow](screenshots/03-low-tide-mud.png)
![Finish standings after three laps](screenshots/04-finish-standings.png)

## How to play

Open `game/index.html` in any desktop browser — that's it. It plays
offline from static files, no network, no build step, no assets:
every pixel and sound is generated from code.

- **Drive:** `WASD` or arrow keys · **Drift:** hold `Shift` in corners
- **Item:** `Space`, or click the red USE ITEM button (or anywhere)
- **Pause:** `P` / `Esc` / click `II` · **Restart:** `R` · **Mute:** `M`
- You start 4th of 8. Items: **Turbo Can** (boost with flames),
  **Bubble Shield** (blocks one slick), **Oil Slick** (drop it; victims
  spin one full turn). Racers further back draw stronger items.
- AI rivals take the channel at high tide, and the gamblers among them
  try the mud. Mild rubber-banding keeps the pack honest.

## Source layout

- `game/src/track-layout.js` — circuit spline, tide channel geometry,
  surfaces, progress mapping through the shortcut, grid, item pads.
- `game/src/kart-physics.js` — race state, kart physics, tide cycle,
  AI steering, items, laps, standings (no DOM; the verifier drives it).
- `game/src/kart-scene.js` — state → drawing primitives, HUD, overlays,
  mouse buttons. One frame builder for browser and screenshots alike.
- `game/src/kart-audio.js` — synthesized WebAudio effects.
- `game/src/kart-input.js` — canvas painter, keyboard/mouse, game loop.
- `game/index.html` — the offline page shell.

## Run / verify

```sh
node main.ts            # or: node main.ts /path/to/output
```

`main.ts` (Node 22+, zero dependencies) loads the exact track, physics
and scene code the browser runs, proves the race end to end (countdown
lock, launch, drift, braking, high-tide channel beating mud by >25%,
pad pickup, boost/shield/slick/spin/block, a full 3-lap autopilot race
with a winner and all eight places), checks the cover still reads at
160px thumbnail size, renders the four 1280×800 screenshots from the
same scene primitives with a software rasterizer and hand-written PNG
encoder, then copies `game/` and `screenshots/` to the output
directory and writes `dossier.json` via the vendored `buildDossier`.
Deterministic: seeded RNG, fixed timesteps. Exits non-zero on failure.

## License

MIT (see `LICENSE`). Original code, art, names and sounds.
