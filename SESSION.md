# SESSION — TIDAL KART (best-kart-racer-game-20261222-1600)

## Judge criteria (kit RULES, in order) and how this entry answers them

1. **Screenshots show a complete kart racer** — cover frame (01) is one
   frame with the whole circuit, the eight-kart pack launching past the
   checkered START/FINISH, `?` item pads, LAP 1/3 + POS 4/8 HUD, and
   the labelled tide channel. 02 shows the channel fight, 03 the mud
   state, 04 the finish standings.
2. **Fun / depth** — racing line vs. shortcut commitment every lap,
   tide timing (13s flips, 26s period vs ~12s laps, so each lap meets
   the channel in a different state), item comebacks (backmarkers draw
   more turbos), AI gamblers who try the mud.
3. **Feel / polish** — drift with Shift, turbo flames, shield ring,
   slick spin is exactly one turn (~1.05s) then grip returns, countdown
   lock, GO banner, lap/final-lap banners, synthesized audio events.
4. **Look / originality** — island circuit with red/white curbs, eight
   distinct kart colours + names, pads read before you hit them, the
   blue channel cut is the visual signature.
5. **Structure** — one job per file with descriptive function names:
   `track-layout.js` (surfaceAt, progressAt, gridSlot),
   `kart-physics.js` (tideLevelAt, steeringTarget, stepRace, useItem),
   `kart-scene.js` (buildFrame, drawTideChannel, drawHud),
   `kart-audio.js`, `kart-input.js`.

## The new mechanic (first-five-seconds hook)

The race opens at full high tide and the channel entry is ~4s from the
grid, so the hook is reachable immediately: **high tide = fast +
slippery shortcut with a current push; low tide = slow mud**. It is
labelled three ways on the cover: the channel banner
("TIDE CHANNEL: FAST + SLIPPERY"), the infield billboard
("TIDE FLIPS EVERY 13s / HIGH = FAST CHANNEL / LOW = SLOW MUD"), and
the HUD tide gauge with flip countdown.

## 160px thumbnail blind-comparison self-check

Cover downscaled to 160×100 and inspected visually, plus asserted in
`main.ts`: 187 colour buckets, 747 cyan channel/sea cells, 193
yellow/orange kart+pad cells. At 160px the circuit ring, the diagonal
blue channel cut, the colourful pack at bottom-right, item pads and
the HUD bar are all still discernible shapes — it beats a typical grey
track / empty-room decoy on colour, density and the one blue diagonal
that no plain oval track has. Text is not readable at 160px (expected);
the mechanic reads as shape + colour, and the 768×480 cover slot
carries the labels.

## Test results (`node main.ts`, all 70 checks pass, ~2.4s)

- No external URLs/images/fonts/fetches; no `eval`/`new Function`.
- Tide: level 1.0 at GO, 0.0 at 13s, flips every 13s.
- Channel experiment (1.5s, full throttle): high-tide run beats mud
  run by >25% (517px vs 233px in the first tuning pass).
- Items: pad pickup + cooldown, turbo fires/consumes, shield raises,
  slick drops, shield blocks slick (no spin), unshielded slick spins
  ~one full turn then grip returns.
- Full headless race (seed 20261223, player autopilot from 4th):
  finishes 3 laps in 0:35, winner PIP, player 5th, all places 1–8
  assigned once, 1119 kart-frames inside the channel, peak speed
  334 px/s under turbo.
- Screenshots: 4 PNGs, 1280×800, 50–62 KiB each (≤256 KiB), rendered
  from the same scene primitives the browser paints. States are
  scripted moments of simulated races (launch pack, channel fight,
  low-tide lap 2, finish). Inspected visually; HUD/banner overlaps
  found in round 1 were fixed and re-inspected.

## Notes

- `vendor/makefun-game.ts` copied byte-for-byte from the kit starter
  (`best-kart-racer-game-20261222-1600-kit/starter/vendor/`); md5
  verified identical at copy time. Game code is original.
- Player starts 4th so the item/comeback loop matters; AI skill
  0.90–0.99 of player top speed with ±7% rubber-banding beyond a
  260-sample gap.
