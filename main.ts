// TIDAL KART — verifier, scripted races and screenshot renderer.
//
//   node main.ts [output-dir]
//
// Node 22+ erasable TypeScript, zero dependencies. It loads the exact
// track-layout.js, kart-physics.js and kart-scene.js the browser runs,
// proves the race end to end (countdown, grid, tide channel at high and
// low water, item pickups, slick spins, shield blocks, three laps, a
// winner), renders four 1280x800 screenshots from the same scene
// primitives with a small software rasterizer + PNG encoder (node:zlib
// only), then hands in game/, screenshots/ and dossier.json (argv[2],
// else $MAKEFUN_OUTPUT_DIR, else /output, falling back to ./output).
// Deterministic: seeded RNG, fixed timesteps, no clock.
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import * as vm from 'node:vm';
import { buildDossier } from './vendor/makefun-game.ts';

type Prim = { k: string; [key: string]: any };

const here: string = import.meta.dirname;
const gameDir = path.join(here, 'game');
const shotDir = path.join(here, 'screenshots');

let failures = 0;
function check(ok: boolean, what: string): void {
  console.log((ok ? '  ok   ' : '  FAIL ') + what);
  if (!ok) failures++;
}

/* ---------- load the shipped game code (no eval, no new Function) ---------- */
const moduleFiles = ['track-layout.js', 'kart-physics.js', 'kart-scene.js',
  'kart-audio.js', 'kart-input.js'];
const sources: Record<string, string> = {};
for (const f of moduleFiles)
  sources[f] = fs.readFileSync(path.join(gameDir, 'src', f), 'utf8');
const html = fs.readFileSync(path.join(gameDir, 'index.html'), 'utf8');
const sandbox: any = { console };
vm.createContext(sandbox);
for (const f of ['track-layout.js', 'kart-physics.js', 'kart-scene.js'])
  vm.runInContext(sources[f], sandbox, { filename: f });
const Track = sandbox.TideTrack;
const Race = sandbox.TideRace;
const Scene = sandbox.TideScene;

console.log('Validating TIDAL KART…');
const allSource = html + moduleFiles.map((f: string) => sources[f]).join('\n');
check(!/https?:|url\(|@import|<img|<link|fetch\(/i.test(allSource),
  'game has no external URLs, images, fonts, imports or fetches');
check(!/\beval\s*\(|new Function/.test(allSource),
  'game uses no eval / new Function (hosted CSP safe)');
check(moduleFiles.every((f: string) => html.includes('src/' + f)),
  'index.html loads the five game modules from game/src');
for (const token of ['TIDAL KART', 'tideLevelAt', 'steeringTarget', 'useItem',
                     'buildFrame', 'AudioContext', 'requestAnimationFrame',
                     'keydown', 'mousedown', 'TOTAL_LAPS'])
  check(allSource.includes(token), 'game contains ' + token);

/* ---------- track + tide geometry ---------- */
check(Track.centerline.length === 720 && Track.itemPads.length === 14,
  'circuit sampled at 720 points with 14 item pads (12 road + 2 channel)');
check(Track.CHANNEL.length > 380,
  'tide channel shortcut is ' + Math.round(Track.CHANNEL.length) + 'px long');
const midChannel = {
  x: (Track.CHANNEL.ax + Track.CHANNEL.bx) / 2,
  y: (Track.CHANNEL.ay + Track.CHANNEL.by) / 2
};
check(Track.surfaceAt(midChannel.x, midChannel.y, null) === 'channel',
  'channel midpoint is channel surface, not road or grass');
check(Track.surfaceAt(640, 430, null) === 'grass', 'infield centre is slow grass');
check(Race.tideLevelAt(0) > 0.99 && Race.tideIsHigh(0),
  'race opens at full high tide: the shortcut hook is live at GO');
check(Race.tideLevelAt(13) < 0.01 && !Race.tideIsHigh(13),
  'half a period later the channel is exposed mud');
check(Math.abs(Race.secondsToTideFlip(0) - 6.5) < 0.01,
  'tide flips every 13s (first flip 6.5s after GO)');

/* ---------- simulation helpers ---------- */
function simulate(state: any, seconds: number, onStep?: (s: any) => void): any {
  const dt = 1 / 60;
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) {
    const input = Race.autopilotInput(state, Race.player(state));
    Race.stepRace(state, dt, input);
    if (onStep) onStep(state);
  }
  return state;
}

/* ---------- countdown, grid, driving feel ---------- */
{
  const s = Race.newRace(7);
  check(s.karts.length === 8 && s.mode === 'countdown',
    'eight karts on the grid behind the start line');
  const gridSpread = Math.max(...s.karts.map((k: any) => k.x)) -
    Math.min(...s.karts.map((k: any) => k.x));
  check(gridSpread > 60, 'grid is staggered over ' + Math.round(gridSpread) + 'px');
  simulate(s, 3.0);
  check(s.mode === 'countdown' && s.karts.every((k: any) => k.speed === 0),
    'karts stay locked during the countdown');
  simulate(s, 1.0);
  check(s.mode === 'racing' && s.events.includes('go'), 'countdown ends in GO');
  const me = Race.player(s);
  check(me.speed > 60, 'player kart launches under autopilot throttle (' +
    Math.round(me.speed) + ' px/s)');
  const before = me.angle;
  Race.stepRace(s, 0.5, { throttle: 1, brake: 0, steer: 1, drift: true });
  check(Math.abs(me.angle - before) > 0.15, 'steering + drift turns the kart');
  const fast = me.speed;
  Race.stepRace(s, 0.8, { throttle: 0, brake: 1, steer: 0, drift: false });
  check(me.speed < fast, 'braking sheds speed (' + Math.round(fast) +
    ' -> ' + Math.round(me.speed) + ' px/s)');
}

/* ---------- tide channel: high water fast, low mud slow ---------- */
function channelRun(atTime: number): number {
  const s = Race.newRace(11);
  Race.skipCountdown(s);
  s.time = atTime;
  const kart = Race.player(s);
  const ch = Track.CHANNEL;
  kart.x = ch.ax + (ch.bx - ch.ax) * 0.15;
  kart.y = ch.ay + (ch.by - ch.ay) * 0.15;
  kart.angle = ch.angle;
  kart.speed = 200;
  kart.progress = Track.progressAt(kart.x, kart.y, null);
  const startX = kart.x, startY = kart.y;
  for (let i = 0; i < 90; i++)
    Race.stepRace(s, 1 / 60, { throttle: 1, brake: 0, steer: 0, drift: false });
  return Math.hypot(kart.x - startX, kart.y - startY);
}
{
  const highRun = channelRun(0.5);    // high tide: current + boost of speed
  const mudRun = channelRun(13);      // low tide: mud drag
  check(highRun > mudRun * 1.25,
    'high-tide channel run ' + Math.round(highRun) + 'px beats mud run ' +
    Math.round(mudRun) + 'px in 1.5s');
}

/* ---------- items: pickup, boost, shield, slick, spin, block ---------- */
{
  const s = Race.newRace(3);
  Race.skipCountdown(s);
  const me = Race.player(s);
  const pad = s.pads[0];
  me.x = pad.x; me.y = pad.y; me.speed = 120;
  Race.stepRace(s, 1 / 60, { throttle: 1, brake: 0, steer: 0, drift: false });
  check(me.item !== null && pad.cooldown > 0,
    'driving over an item pad grants an item (' + me.item + ') and cools the pad down');
  me.item = 'boost';
  check(Race.useItem(s, me) && me.boostT > 0 && me.item === null,
    'turbo can fires and is consumed');
  me.item = 'shield';
  Race.useItem(s, me);
  check(me.shieldT > 0, 'bubble shield raises');
  const rival = s.karts[1];
  rival.item = 'slick';
  Race.useItem(s, rival);
  check(s.slicks.length === 1, 'oil slick drops behind the rival');
  me.x = s.slicks[0].x; me.y = s.slicks[0].y; me.speed = 200;
  Race.stepRace(s, 1 / 60, { throttle: 1, brake: 0, steer: 0, drift: false });
  check(me.spinT === 0 && s.slicks.length === 0,
    'shield blocks the slick: no spin, slick consumed');
  me.shieldT = 0;
  s.slicks.push({ x: me.x, y: me.y, owner: 1, age: 2, life: 26 });
  Race.stepRace(s, 1 / 60, { throttle: 1, brake: 0, steer: 0, drift: false });
  check(me.spinT > 0, 'unshielded slick spins the kart out');
  const angleBefore = me.angle;
  simulate(s, 1.3);
  check(me.spinT <= 0 && Math.abs(me.angle - angleBefore) > 2,
    'spin lasts about one full turn, then grip returns');
}

/* ---------- a whole race, headless ---------- */
let channelVisits = 0, padPickups = 0, maxSpeed = 0;
const raceState = Race.newRace(20261223);
simulate(raceState, 4.0);   // countdown + launch
let guard = 0;
while (raceState.mode !== 'finished' && guard < 60 * 240) {
  simulate(raceState, 1 / 60, (s: any) => {
    if (s.karts.some((k: any) => k.surface === 'channel')) channelVisits++;
    padPickups += s.events.filter((e: string) => e === 'pickup').length;
    maxSpeed = Math.max(maxSpeed, ...s.karts.map((k: any) => k.speed));
    s.events.length = 0;
  });
  guard++;
}
{
  const me = Race.player(raceState);
  const places = raceState.karts.map((k: any) => k.place).sort();
  check(raceState.mode === 'finished' && me.finished,
    'autopilot completes the full 3-lap race in ' + Scene.fmtTime(me.finishTime));
  check(me.finishTime > 28 && me.finishTime < 150,
    'race duration is sane (' + Math.round(me.finishTime) + 's for 3 laps)');
  check(JSON.stringify(places) === '[1,2,3,4,5,6,7,8]',
    'all eight places are assigned exactly once');
  check(raceState.winner !== null, 'a winner crosses the line first: ' + raceState.winner.name);
  check(channelVisits > 200,
    'karts really race the tide channel (' + channelVisits + ' kart-frames inside it)');
  check(padPickups > 0, 'item pads are picked up during the race');
  check(maxSpeed > 300, 'turbo boosts break 300 px/s (peak ' + Math.round(maxSpeed) + ')');
  check(me.lap === 3, 'lap counter reaches the final lap');
  const fresh = Race.newRace(20261223);
  check(fresh.mode === 'countdown' && fresh.time === 0 &&
        fresh.karts.every((k: any) => k.lap === 1 && !k.finished),
    'restart returns to a clean grid');
}

/* ---------- screenshot states (scripted moments of real races) ---------- */
function shotAfter(seconds: number): any {
  const s = Race.newRace(20261223);
  simulate(s, 3.4 + seconds);
  s.events.length = 0;
  return s;
}
const coverState = shotAfter(3.0);              // pack launching, tide high
const channelState = shotAfter(5.6);            // first tide-channel fight
if (!Race.player(channelState).item) Race.player(channelState).item = 'boost';
Race.useItem(channelState, Race.player(channelState));
const mudState = shotAfter(14.5);               // low tide, muddy shortcut
const SHOTS: { file: string; state: any; caption: string; labels: string[] }[] = [
  { file: '01-tidal-kart-grid.png', state: coverState,
    caption: 'cover: eight-kart pack launching past START/FINISH, full circuit, ' +
      'item pads, lap/pos HUD and the labelled high-tide channel shortcut',
    labels: ['TIDAL KART', 'LAP 1/3', 'POS', 'START / FINISH',
             'TIDE CHANNEL: FAST + SLIPPERY', 'YOU'] },
  { file: '02-tide-channel-open.png', state: channelState,
    caption: 'first-lap fight for the open tide channel, current arrows, turbo flames',
    labels: ['TIDE CHANNEL: FAST + SLIPPERY', 'LAP 1/3', 'TIDE HIGH'] },
  { file: '03-low-tide-mud.png', state: mudState,
    caption: 'low tide: the shortcut is cracked mud and the HUD warns it is slow',
    labels: ['LOW TIDE: MUD = SLOW SHORTCUT', 'TIDE LOW'] },
  { file: '04-finish-standings.png', state: raceState,
    caption: 'finish: full standings after three laps, winner and times',
    labels: ['FINISHED #', 'RACE AGAIN (R)', 'LAP 3/3'] }
];
for (const shot of SHOTS) {
  const prims: Prim[] = Scene.buildFrame(shot.state);
  const texts = prims.filter((p: Prim) => p.k === 'tx').map((p: Prim) => String(p.s));
  check(prims.length > 700, shot.file + ': dense frame (' + prims.length + ' shapes)');
  for (const label of shot.labels)
    check(texts.some((t: string) => t.indexOf(label) >= 0),
      shot.file + ': shows "' + label + '"');
}
check(coverState.karts.filter((k: any) => k.y > 560).length >= 5,
  'cover frame keeps at least five karts in the launch pack near the line');

/* ---------- software rasterizer (same prims the browser paints) ---------- */
function parseColour(c: string): number[] {
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
}
class FB {
  w: number; h: number; data: Uint8ClampedArray;
  constructor(w: number, h: number) { this.w = w; this.h = h; this.data = new Uint8ClampedArray(w * h * 4); }
  span(y: number, x0: number, x1: number, c: string, a: number): void {
    if (y < 0 || y >= this.h) return;
    const rgb = parseColour(c);
    const xa = Math.max(0, Math.floor(Math.min(x0, x1)));
    const xb = Math.min(this.w - 1, Math.ceil(Math.max(x0, x1)));
    for (let x = xa; x <= xb; x++) {
      const i = (y * this.w + x) * 4;
      if (a >= 1) { this.data[i] = rgb[0]; this.data[i + 1] = rgb[1]; this.data[i + 2] = rgb[2]; }
      else {
        this.data[i] = this.data[i] * (1 - a) + rgb[0] * a;
        this.data[i + 1] = this.data[i + 1] * (1 - a) + rgb[1] * a;
        this.data[i + 2] = this.data[i + 2] * (1 - a) + rgb[2] * a;
      }
      this.data[i + 3] = 255;
    }
  }
  rect(x: number, y: number, w: number, h: number, c: string, a: number): void {
    for (let yy = Math.floor(y); yy < y + h; yy++) this.span(yy, x, x + w, c, a);
  }
  grad(x: number, y: number, w: number, h: number, c1: string, c2: string): void {
    const A = parseColour(c1), B = parseColour(c2);
    for (let yy = Math.floor(y); yy < y + h; yy++) {
      const t = h <= 0 ? 0 : (yy - y) / h;
      const mix = '#' + A.map((v: number, i: number) =>
        Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
      this.span(yy, x, x + w, mix, 1);
    }
  }
  roundRect(x: number, y: number, w: number, h: number, rad: number, c: string, a: number): void {
    const r = Math.min(rad, w / 2, h / 2);
    for (let yy = Math.floor(y); yy < y + h; yy++) {
      let inset = 0;
      if (yy < y + r) inset = r - Math.sqrt(Math.max(0, r * r - (y + r - yy) * (y + r - yy)));
      else if (yy > y + h - r) inset = r - Math.sqrt(Math.max(0, r * r - (yy - (y + h - r)) * (yy - (y + h - r))));
      this.span(yy, x + inset, x + w - inset, c, a);
    }
  }
  ellipse(x: number, y: number, rx: number, ry: number, c: string, a: number): void {
    if (rx <= 0 || ry <= 0) return;
    for (let yy = Math.floor(y - ry); yy <= Math.ceil(y + ry); yy++) {
      const dy = (yy - y) / ry;
      if (Math.abs(dy) > 1) continue;
      const dx = rx * Math.sqrt(1 - dy * dy);
      this.span(yy, x - dx, x + dx, c, a);
    }
  }
  ellipseOutline(x: number, y: number, rx: number, ry: number, w: number, c: string, a: number): void {
    const steps = Math.max(48, Math.floor((rx + ry) * 2.2));
    for (let i = 0; i < steps; i++) {
      const t = i / steps * Math.PI * 2;
      this.ellipse(x + Math.cos(t) * rx, y + Math.sin(t) * ry, w / 2, w / 2, c, a);
    }
  }
  poly(pts: number[], c: string, a: number): void {
    const n = pts.length / 2;
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < n; i++) { minY = Math.min(minY, pts[i * 2 + 1]); maxY = Math.max(maxY, pts[i * 2 + 1]); }
    for (let yy = Math.floor(minY); yy <= Math.ceil(maxY); yy++) {
      const xs: number[] = [];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const x1 = pts[i * 2], y1 = pts[i * 2 + 1], x2 = pts[j * 2], y2 = pts[j * 2 + 1];
        if ((y1 <= yy && y2 > yy) || (y2 <= yy && y1 > yy))
          xs.push(x1 + (yy - y1) / (y2 - y1) * (x2 - x1));
      }
      xs.sort((u: number, v: number) => u - v);
      for (let i = 0; i + 1 < xs.length; i += 2) this.span(yy, xs[i], xs[i + 1], c, a);
    }
  }
  line(x1: number, y1: number, x2: number, y2: number, c: string, w: number, a: number): void {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.max(1, Math.ceil(dist / Math.max(1, w * 0.4)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      this.ellipse(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, w / 2, w / 2, c, a);
    }
  }
}

/* 5x7 bitmap font for HUD text */
const FONT: Record<string, string> = {
  A: '01110/10001/10001/11111/10001/10001/10001', B: '11110/10001/10001/11110/10001/10001/11110',
  C: '01110/10001/10000/10000/10000/10001/01110', D: '11100/10010/10001/10001/10001/10010/11100',
  E: '11111/10000/10000/11110/10000/10000/11111', F: '11111/10000/10000/11110/10000/10000/10000',
  G: '01110/10001/10000/10111/10001/10001/01111', H: '10001/10001/10001/11111/10001/10001/10001',
  I: '01110/00100/00100/00100/00100/00100/01110', J: '00111/00010/00010/00010/00010/10010/01100',
  K: '10001/10010/10100/11000/10100/10010/10001', L: '10000/10000/10000/10000/10000/10000/11111',
  M: '10001/11011/10101/10101/10001/10001/10001', N: '10001/11001/10101/10011/10001/10001/10001',
  O: '01110/10001/10001/10001/10001/10001/01110', P: '11110/10001/10001/11110/10000/10000/10000',
  Q: '01110/10001/10001/10001/10101/10010/01101', R: '11110/10001/10001/11110/10100/10010/10001',
  S: '01111/10000/10000/01110/00001/00001/11110', T: '11111/00100/00100/00100/00100/00100/00100',
  U: '10001/10001/10001/10001/10001/10001/01110', V: '10001/10001/10001/10001/10001/01010/00100',
  W: '10001/10001/10001/10101/10101/10101/01010', X: '10001/01010/00100/00100/00100/01010/10001',
  Y: '10001/10001/01010/00100/00100/00100/00100', Z: '11111/00001/00010/00100/01000/10000/11111',
  '0': '01110/10001/10011/10101/11001/10001/01110', '1': '00100/01100/00100/00100/00100/00100/01110',
  '2': '01110/10001/00001/00110/01000/10000/11111', '3': '11110/00001/00001/01110/00001/00001/11110',
  '4': '00010/00110/01010/10010/11111/00010/00010', '5': '11111/10000/11110/00001/00001/10001/01110',
  '6': '00110/01000/10000/11110/10001/10001/01110', '7': '11111/00001/00010/00100/01000/01000/01000',
  '8': '01110/10001/10001/01110/10001/10001/01110', '9': '01110/10001/10001/01111/00001/00010/01100',
  ' ': '00000/00000/00000/00000/00000/00000/00000', '/': '00001/00010/00010/00100/01000/01000/10000',
  ':': '00000/00100/00100/00000/00100/00100/00000', '-': '00000/00000/00000/01110/00000/00000/00000',
  '.': '00000/00000/00000/00000/00000/00110/00110', '!': '00100/00100/00100/00100/00100/00000/00100',
  '?': '01110/10001/00001/00110/00100/00000/00100', '+': '00000/00100/00100/01110/00100/00100/00000',
  "'": '00100/00100/01000/00000/00000/00000/00000', ',': '00000/00000/00000/00000/00110/00100/01000',
  '(': '00010/00100/01000/01000/01000/00100/00010', ')': '01000/00100/00010/00010/00010/00100/00010',
  '*': '00000/10101/01110/10101/00000/00000/00000', '>': '10000/01000/00100/00010/00100/01000/10000',
  '<': '00001/00010/00100/00010/00100/00010/00001', '=': '00000/00000/11111/00000/11111/00000/00000',
  '%': '11001/11010/00010/00100/01000/01011/10011', '#': '01010/01010/11111/01010/11111/01010/01010', '~': '00000/00000/01001/10110/00000/00000/00000'
};
function drawText(fb: FB, x: number, y: number, s: string, size: number, c: string, align: string, a: number): void {
  const scale = size / 7;
  const width = s.length * scale * 6 - scale;
  let cx = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
  const top = y - size / 2;
  for (const rawCh of s.toUpperCase()) {
    const glyph = FONT[rawCh] || FONT['?'];
    const rows = glyph.split('/');
    for (let ry = 0; ry < 7; ry++)
      for (let rx = 0; rx < 5; rx++)
        if (rows[ry][rx] === '1')
          fb.rect(cx + rx * scale, top + ry * scale, scale + 0.4, scale + 0.4, c, a);
    cx += scale * 6;
  }
}
function drawPrim(fb: FB, p: Prim): void {
  const a: number = p.a == null ? 1 : p.a;
  if (a <= 0) return;
  switch (p.k) {
    case 'g': fb.grad(p.x, p.y, p.w, p.h, p.c, p.c2); break;
    case 'r': fb.rect(p.x, p.y, p.w, p.h, p.c, a); break;
    case 'rr': fb.roundRect(p.x, p.y, p.w, p.h, p.rad, p.c, a); break;
    case 'c': fb.ellipse(p.x, p.y, p.r, p.r, p.c, a); break;
    case 'e': fb.ellipse(p.x, p.y, p.rx, p.ry, p.c, a); break;
    case 'co': fb.ellipseOutline(p.x, p.y, p.r, p.r, Math.max(1, p.w), p.c, a); break;
    case 'eo': fb.ellipseOutline(p.x, p.y, p.rx, p.ry, Math.max(1, p.w), p.c, a); break;
    case 'p': fb.poly(p.pts, p.c, a); break;
    case 'l': fb.line(p.x1, p.y1, p.x2, p.y2, p.c, Math.max(1, p.w), a); break;
    case 'tx':
      if (p.shadow) drawText(fb, p.x + 2, p.y + 2, String(p.s), p.size, p.shadow, p.align || 'center', a);
      drawText(fb, p.x, p.y, String(p.s), p.size, p.c, p.align || 'center', a);
      break;
  }
}

/* hand-written PNG encoder */
const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t.push(c >>> 0);
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(fb: FB): Buffer {
  const raw = Buffer.alloc(fb.h * (1 + fb.w * 4));
  for (let y = 0; y < fb.h; y++) {
    raw[y * (1 + fb.w * 4)] = 0;
    Buffer.from(fb.data.buffer, y * fb.w * 4, fb.w * 4)
      .copy(raw, y * (1 + fb.w * 4) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(fb.w, 0);
  ihdr.writeUInt32BE(fb.h, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

console.log('Rendering screenshots…');
const renderedShots: { file: string; png: Buffer }[] = [];
let coverFb: FB | null = null;
for (const shot of SHOTS) {
  const prims: Prim[] = Scene.buildFrame(shot.state);
  const fb = new FB(1280, 800);
  for (const p of prims) drawPrim(fb, p);
  if (!coverFb) coverFb = fb;
  const png = encodePng(fb);
  renderedShots.push({ file: shot.file, png });
  try {
    fs.mkdirSync(shotDir, { recursive: true });
    fs.writeFileSync(path.join(shotDir, shot.file), png);
  } catch { /* grader mounts the repo read-only; the output copy is the hand-in */ }
  check(png.length <= 262144,
    shot.file + ' is ' + Math.round(png.length / 1024) + ' KiB (<= 256 KiB), 1280x800 — ' + shot.caption);
}

/* 160px thumbnail self-check: box-downscale the cover and confirm the
   circuit, the blue tide channel and the kart pack survive as shapes. */
{
  const fb = coverFb as FB;
  const tw = 160, th = 100, cell = 8;
  const colours = new Set<string>();
  let channelBlue = 0, kartColour = 0;
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    let r = 0, g = 0, b = 0;
    for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) {
      const i = ((ty * cell + y) * fb.w + tx * cell + x) * 4;
      r += fb.data[i]; g += fb.data[i + 1]; b += fb.data[i + 2];
    }
    r /= 64; g /= 64; b /= 64;
    colours.add([r >> 5, g >> 5, b >> 5].join(','));
    if (b > 150 && g > 110 && r < 110) channelBlue++;       // tide water cyan
    if (r > 170 && g > 120 && b < 110) kartColour++;          // yellow/orange karts + pads
  }
  check(colours.size > 60,
    '160px cover thumbnail keeps ' + colours.size + ' colour buckets (not a grey decoy)');
  check(channelBlue > 25,
    '160px thumbnail: tide channel still reads as a blue cut (' + channelBlue + ' cells)');
  check(kartColour > 12,
    '160px thumbnail: kart pack and item pads still pop (' + kartColour + ' cells)');
}

if (failures > 0) {
  console.error('\n' + failures + ' check(s) failed.');
  process.exit(1);
}

/* ---------- hand in ---------- */
function writableDir(dir: string): boolean {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, '.write-probe');
    fs.writeFileSync(probe, 'ok');
    fs.rmSync(probe);
    return true;
  } catch {
    return false;
  }
}
let out = process.argv[2] ?? process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
if (!writableDir(out)) out = path.resolve('./output');
fs.mkdirSync(out, { recursive: true });
fs.cpSync(gameDir, path.join(out, 'game'), { recursive: true });
fs.mkdirSync(path.join(out, 'screenshots'), { recursive: true });
for (const shot of renderedShots)
  fs.writeFileSync(path.join(out, 'screenshots', shot.file), shot.png);
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000
};
const dossier: any = buildDossier(out, caps);
fs.writeFileSync(path.join(out, 'dossier.json'), dossier);
try {
  fs.copyFileSync(path.join(out, 'dossier.json'), path.join(here, 'dossier.json'));
} catch { /* repo copy is best-effort when the tree is read-only */ }
console.log('TIDAL KART — ride the tide shortcut');
console.log('  screenshots: ' + SHOTS.map((s: any) => s.file).join(', '));
console.log('  handed in to: ' + out + ' (game/, screenshots/, dossier.json)');
console.log('All checks passed.');
