// TIDAL KART scene builder: race state -> drawing primitives. The browser
// paints these on canvas; the Node verifier rasterizes the exact same
// primitives into the screenshots, so what judges see is what players get.
var TideScene = (function () {
  'use strict';
  var T = TideTrack, R = TideRace;

  function prims() { return []; }
  function rect(p, x, y, w, h, c, a) { p.push({ k: 'r', x: x, y: y, w: w, h: h, c: c, a: a == null ? 1 : a }); }
  function roundRect(p, x, y, w, h, rad, c, a) { p.push({ k: 'rr', x: x, y: y, w: w, h: h, rad: rad, c: c, a: a == null ? 1 : a }); }
  function circle(p, x, y, r, c, a) { p.push({ k: 'c', x: x, y: y, r: r, c: c, a: a == null ? 1 : a }); }
  function ellipse(p, x, y, rx, ry, c, a) { p.push({ k: 'e', x: x, y: y, rx: rx, ry: ry, c: c, a: a == null ? 1 : a }); }
  function ring(p, x, y, r, w, c, a) { p.push({ k: 'co', x: x, y: y, r: r, w: w, c: c, a: a == null ? 1 : a }); }
  function line(p, x1, y1, x2, y2, w, c, a) { p.push({ k: 'l', x1: x1, y1: y1, x2: x2, y2: y2, w: w, c: c, a: a == null ? 1 : a }); }
  function poly(p, pts, c, a) { p.push({ k: 'p', pts: pts, c: c, a: a == null ? 1 : a }); }
  function text(p, x, y, s, size, c, align, a) {
    p.push({ k: 'tx', x: x, y: y, s: s, size: size, c: c, align: align || 'center',
             a: a == null ? 1 : a, shadow: '#10222e' });
  }
  function rotatedBox(cx, cy, angle, len, wid) {
    var ca = Math.cos(angle), sa = Math.sin(angle), pts = [];
    [[len / 2, wid / 2], [len / 2, -wid / 2], [-len / 2, -wid / 2], [-len / 2, wid / 2]]
      .forEach(function (q) { pts.push(cx + q[0] * ca - q[1] * sa, cy + q[0] * sa + q[1] * ca); });
    return pts;
  }
  function fmtTime(sec) {
    var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  var ITEM_LABEL = { boost: 'TURBO CAN', shield: 'BUBBLE SHIELD', slick: 'OIL SLICK' };

  function buttons(state) {
    var list = [
      { id: 'item', x: 1052, y: 8, w: 150, h: 48, label: 'USE ITEM' },
      { id: 'pause', x: 1210, y: 8, w: 30, h: 48, label: 'II' },
      { id: 'restart', x: 1244, y: 8, w: 30, h: 48, label: 'R' }
    ];
    if (state.mode === 'finished') {
      list.push({ id: 'again', x: 490, y: 596, w: 300, h: 54, label: 'RACE AGAIN (R)' });
    }
    return list;
  }

  function drawSeaAndIsland(p, state) {
    p.push({ k: 'g', x: 0, y: 0, w: 1280, h: 800, c: '#0b5e7d', c2: '#083a56' });
    for (var i = 0; i < 90; i++) {                     // deterministic wave flecks
      var x = (i * 173 + 41) % 1280, y = 78 + ((i * 97 + 13) % 700);
      var wob = Math.sin(state.time * 1.6 + i) * 3;
      line(p, x + wob, y, x + 22 + wob, y, 3, '#7fd4e8', 0.35);
    }
    roundRect(p, 66, 96, 1148, 668, 150, '#e8cf8f');   // sand rim
    roundRect(p, 92, 118, 1096, 624, 132, '#57a64b');  // grass island
    for (var g = 0; g < 70; g++) {                     // grass tufts
      var gx = 150 + (g * 211) % 980, gy = 160 + (g * 131) % 540;
      line(p, gx, gy, gx + 4, gy - 9, 3, '#3f8a36', 0.8);
      line(p, gx + 7, gy, gx + 12, gy - 8, 3, '#6cbf5c', 0.8);
    }
    // Palm-ish trees in the infield and outside corners.
    [[430, 330], [640, 430], [330, 300], [1020, 560], [700, 300], [520, 540], [840, 520]]
      .forEach(function (tree) {
        circle(p, tree[0], tree[1] + 4, 17, '#000000', 0.18);
        line(p, tree[0], tree[1] + 12, tree[0] + 3, tree[1] - 8, 7, '#8a5a2b');
        for (var f = 0; f < 6; f++) {
          var a = f / 6 * Math.PI * 2 + 0.4;
          line(p, tree[0] + 3, tree[1] - 8,
            tree[0] + 3 + Math.cos(a) * 30, tree[1] - 8 + Math.sin(a) * 15 - 6, 6, '#2e7d32');
        }
        circle(p, tree[0] + 3, tree[1] - 8, 7, '#43a047');
      });
  }

  function drawInfieldBillboard(p, state) {
    ellipse(p, 470, 470, 92, 40, '#1d9fd1', 0.8);          // infield pond
    ellipse(p, 445, 462, 40, 16, '#7fe3ff', 0.55);
    circle(p, 505, 478, 10, '#2e7d32'); circle(p, 432, 482, 8, '#43a047');
    for (var f = 0; f < 46; f++) {                          // flower flecks
      var fx = 300 + (f * 167) % 620, fy = 250 + (f * 113) % 330;
      circle(p, fx, fy, 3.4, ['#ff7ab6', '#ffd76a', '#ffffff'][f % 3], 0.9);
    }
    roundRect(p, 282, 318, 344, 92, 14, '#0a2436', 0.9);
    text(p, 454, 346, 'TIDE FLIPS EVERY 13s', 18, '#ffd76a');
    text(p, 454, 378, 'HIGH = FAST CHANNEL', 17, '#7fe3ff');
    text(p, 454, 402, 'LOW = SLOW MUD', 17, '#ffcf8a');
  }

  function drawTideChannel(p, state) {
    var ch = T.CHANNEL, high = R.tideIsHigh(state.time), level = R.tideLevelAt(state.time);
    // Sandy banks, then water (high) or cracked mud (low).
    line(p, ch.ax, ch.ay, ch.bx, ch.by, T.CHANNEL_HALF * 2 + 26, '#d9bd7a');
    line(p, ch.ax, ch.ay, ch.bx, ch.by, T.CHANNEL_HALF * 2, high ? '#1d9fd1' : '#8a6a44');
    if (high) {
      line(p, ch.ax, ch.ay, ch.bx, ch.by, T.CHANNEL_HALF * 2 - 26, '#35bce8', 0.85);
      for (var i = 1; i <= 6; i++) {                   // current arrows
        var t = i / 7, x = ch.ax + (ch.bx - ch.ax) * t, y = ch.ay + (ch.by - ch.ay) * t;
        var ca = Math.cos(ch.angle), sa = Math.sin(ch.angle);
        var pulse = 0.55 + 0.4 * Math.sin(state.time * 5 - i * 1.3);
        poly(p, [x + ca * 26, y + sa * 26,
                 x - ca * 14 - sa * 17, y - sa * 14 + ca * 17,
                 x - ca * 14 + sa * 17, y - sa * 14 - ca * 17], '#ffffff', pulse);
      }
    } else {
      for (var m = 0; m < 26; m++) {                   // mud cracks + puddles
        var mt = (m * 37 % 100) / 100;
        var mx = ch.ax + (ch.bx - ch.ax) * mt + ((m * 53) % 41) - 20;
        var my = ch.ay + (ch.by - ch.ay) * mt + ((m * 29) % 41) - 20;
        line(p, mx - 12, my, mx + 4, my + 6, 3, '#6d5233');
        line(p, mx + 4, my + 6, mx + 15, my - 3, 3, '#6d5233');
        if (m % 4 === 0) ellipse(p, mx + 16, my + 10, 15, 6, '#4d90a8', 0.7);
      }
    }
    // Gate posts + banner naming the mechanic, mid-channel.
    var mx2 = (ch.ax + ch.bx) / 2, my2 = (ch.ay + ch.by) / 2;
    var nx = -Math.sin(ch.angle), ny = Math.cos(ch.angle);
    [-1, 1].forEach(function (side) {
      var gx = mx2 + nx * side * (T.CHANNEL_HALF + 14), gy = my2 + ny * side * (T.CHANNEL_HALF + 14);
      circle(p, gx, gy, 13, '#5b3a1a');
      circle(p, gx, gy, 9, '#a9713a');
      circle(p, gx, gy, 4, '#ffd76a');
    });
    var label = high ? 'TIDE CHANNEL: FAST + SLIPPERY' : 'LOW TIDE: MUD = SLOW SHORTCUT';
    var bannerX = 868, bannerY = my2 + 66;
    roundRect(p, bannerX - 238, bannerY - 21, 476, 42, 12, '#083a56', 0.92);
    text(p, bannerX, bannerY, label, 18, high ? '#aee9ff' : '#ffe1a8');
    // Tide level pips under the banner.
    for (var pip = 0; pip < 5; pip++) {
      circle(p, bannerX - 52 + pip * 26, bannerY + 36, 8,
        pip < Math.round(level * 5) ? '#35bce8' : '#33566b');
    }
  }

  function drawRoad(p, state) {
    var cl = T.centerline;
    for (var i = 0; i < T.SAMPLES; i += 3) {           // asphalt ribbon
      var a = cl[i], b = cl[(i + 3) % T.SAMPLES];
      line(p, a.x, a.y, b.x, b.y, T.ROAD_HALF * 2, '#3d434c');
    }
    for (var j = 0; j < T.SAMPLES; j += 6) {           // red/white curbs
      var c = cl[j], col = (j / 6) % 2 === 0 ? '#e63b2e' : '#f5f5f5';
      circle(p, c.x + c.nx * (T.ROAD_HALF - 3), c.y + c.ny * (T.ROAD_HALF - 3), 6, col);
      circle(p, c.x - c.nx * (T.ROAD_HALF - 3), c.y - c.ny * (T.ROAD_HALF - 3), 6, col);
    }
    for (var d = 0; d < T.SAMPLES; d += 14) {          // centre dashes
      var e = cl[d], f = cl[(d + 6) % T.SAMPLES];
      line(p, e.x, e.y, f.x, f.y, 5, '#ffd76a', 0.75);
    }
    // Start/finish checker band + gantry posts.
    var s = cl[T.START_INDEX];
    for (var row = 0; row < 2; row++) for (var colI = 0; colI < 10; colI++) {
      var off = -T.ROAD_HALF + 5 + colI * 10;
      var along = (row - 0.5) * 11;
      var cx = s.x + s.nx * off + Math.cos(s.angle) * along;
      var cy = s.y + s.ny * off + Math.sin(s.angle) * along;
      poly(p, rotatedBox(cx, cy, s.angle, 11, 10),
        (row + colI) % 2 === 0 ? '#111111' : '#ffffff');
    }
    [-1, 1].forEach(function (side) {
      var gx = s.x + s.nx * side * (T.ROAD_HALF + 16), gy = s.y + s.ny * side * (T.ROAD_HALF + 16);
      circle(p, gx, gy, 11, '#26313c'); circle(p, gx, gy, 6, '#ffd76a');
    });
    text(p, s.x, s.y - 72, 'START / FINISH', 20, '#ffffff');
  }

  function drawItemPadsAndSlicks(p, state) {
    state.slicks.forEach(function (slick) {
      ellipse(p, slick.x, slick.y, 24, 15, '#14181f', 0.92);
      ellipse(p, slick.x - 6, slick.y - 4, 12, 6, '#7a4fd0', 0.55);
      ellipse(p, slick.x + 7, slick.y + 3, 9, 5, '#2ec4b6', 0.5);
    });
    state.pads.forEach(function (pad, i) {
      if (pad.cooldown > 0) {
        ring(p, pad.x, pad.y, 15, 4, '#ffffff', 0.25);
        return;
      }
      var bob = Math.sin(state.time * 4 + i * 1.7) * 2;
      circle(p, pad.x, pad.y + 4, 18, '#000000', 0.22);
      circle(p, pad.x, pad.y + bob, 17, '#ffcf3f');
      ring(p, pad.x, pad.y + bob, 17, 4, '#e63b2e');
      text(p, pad.x, pad.y + bob + 1, '?', 26, '#7a2b12');
    });
  }

  function drawKart(p, state, kart) {
    var ca = Math.cos(kart.angle), sa = Math.sin(kart.angle);
    function at(fwd, side) { return [kart.x + fwd * ca - side * sa, kart.y + fwd * sa + side * ca]; }
    ellipse(p, kart.x + 3, kart.y + 6, 24, 15, '#000000', 0.28);          // shadow
    if (kart.boostT > 0) {                                                // turbo flames
      var flick = 16 + Math.sin(state.time * 40 + kart.id) * 7;
      var tip = at(-26 - flick, 0), l = at(-18, 9), r = at(-18, -9);
      poly(p, [tip[0], tip[1], l[0], l[1], r[0], r[1]], '#ff7a45');
      var tip2 = at(-24 - flick * 0.55, 0);
      poly(p, [tip2[0], tip2[1], l[0], l[1], r[0], r[1]], '#ffd76a');
    }
    [[13, 15], [13, -15], [-13, 15], [-13, -15]].forEach(function (w) {   // wheels
      var c = at(w[0], w[1]);
      poly(p, rotatedBox(c[0], c[1], kart.angle + (w[0] > 0 ? kart.steerVis * 0.35 : 0), 13, 8), '#16181c');
    });
    poly(p, rotatedBox(kart.x, kart.y, kart.angle, 42, 26), kart.body);  // body
    var nose = at(17, 0);
    poly(p, rotatedBox(nose[0], nose[1], kart.angle, 14, 18), kart.body);
    var stripe = at(2, 0);
    poly(p, rotatedBox(stripe[0], stripe[1], kart.angle, 34, 7), '#ffffff', 0.85);
    var seat = at(-6, 0);
    circle(p, seat[0], seat[1], 10, '#26313c');                           // seat
    var head = at(-4, 0);
    circle(p, head[0], head[1], 8.5, kart.helmet);                        // helmet
    var visor = at(1, 0);
    poly(p, rotatedBox(visor[0], visor[1], kart.angle, 6, 11), '#bfe9ff');
    var wing = at(-20, 0);
    poly(p, rotatedBox(wing[0], wing[1], kart.angle, 7, 30), '#26313c'); // rear wing
    text(p, kart.x, kart.y + 1, String(kart.id + 1), 15, '#26313c');
    if (kart.shieldT > 0) {
      ring(p, kart.x, kart.y, 31, 5, '#7fe3ff', 0.85);
      ring(p, kart.x, kart.y, 26, 3, '#ffffff', 0.5);
    }
    if (kart.spinT > 0) {
      for (var st = 0; st < 3; st++) {
        var a = state.time * 9 + st * 2.1;
        text(p, kart.x + Math.cos(a) * 24, kart.y - 22 + Math.sin(a) * 6, '*', 24, '#ffd76a');
      }
    }
    if (kart.isPlayer) {
      var bob = Math.sin(state.time * 6) * 3;
      poly(p, [kart.x - 11, kart.y - 44 + bob, kart.x + 11, kart.y - 44 + bob, kart.x, kart.y - 30 + bob], '#ffcf3f');
      text(p, kart.x, kart.y - 58 + bob, 'YOU', 19, '#ffcf3f');
    } else {
      text(p, kart.x, kart.y - 29, kart.name, 12, '#ffffff', 'center', 0.92);
    }
  }

  function drawHud(p, state) {
    var me = R.player(state), high = R.tideIsHigh(state.time);
    rect(p, 0, 0, 1280, 64, '#0a2436', 0.96);
    rect(p, 0, 64, 1280, 4, '#35bce8');
    text(p, 14, 33, 'TIDAL KART', 24, '#ffd76a', 'left');
    text(p, 228, 33, 'LAP ' + me.lap + '/' + R.TOTAL_LAPS, 24, '#ffffff', 'left');
    text(p, 382, 33, 'POS ' + me.place + '/8', 24, me.place === 1 ? '#7dff8a' : '#ffffff', 'left');
    text(p, 536, 33, fmtTime(state.time), 22, '#aee9ff', 'left');
    // Tide gauge: the whole mechanic on one bar.
    text(p, 800, 17, high ? 'TIDE HIGH: FAST' : 'TIDE LOW: MUDDY',
      17, high ? '#7fe3ff' : '#ffcf8a');
    roundRect(p, 676, 30, 248, 14, 7, '#33566b');
    roundRect(p, 676, 30, Math.max(14, 248 * R.tideLevelAt(state.time)), 14, 7,
      high ? '#35bce8' : '#c9a25e');
    text(p, 800, 56, 'flips in ' + Math.ceil(R.secondsToTideFlip(state.time)) + 's', 14, '#cfe8f2');
    // Held item slot.
    roundRect(p, 938, 8, 106, 48, 10, me.item ? '#7a4d12' : '#1d3547');
    if (me.item) {
      circle(p, 960, 32, 14, me.item === 'boost' ? '#ff7a45' : me.item === 'shield' ? '#7fe3ff' : '#2b2f36');
      text(p, 960, 33, me.item === 'boost' ? '>' : me.item === 'shield' ? 'O' : '~', 24, '#ffffff');
      text(p, 1012, 32, ITEM_LABEL[me.item].split(' ')[0], 13, '#ffd76a');
    } else {
      text(p, 991, 32, 'NO ITEM', 17, '#7d97a8');
    }
    buttons(state).forEach(function (b) {
      if (b.id === 'again') return;
      roundRect(p, b.x, b.y, b.w, b.h, 10, b.id === 'item' && me.item ? '#e63b2e' : '#1d4e68');
      text(p, b.x + b.w / 2, b.y + b.h / 2 + 1, b.label, b.w > 60 ? 19 : 20, '#ffffff');
    });
    rect(p, 0, 774, 1280, 26, '#0a2436', 0.88);
    text(p, 640, 788,
      'WASD / ARROWS drive - SHIFT drift - SPACE or click USE ITEM - P pause - R restart - M mute',
      16, '#cfe8f2');
    if (state.messageT > 0 && state.message) {
      roundRect(p, 390, 86, 500, 52, 14, '#0a2436', 0.9);
      text(p, 640, 113, state.message, 32, '#ffd76a');
    }
  }

  function drawOverlays(p, state) {
    if (state.mode === 'countdown') {
      var n = Math.ceil(state.countdownT);
      roundRect(p, 330, 196, 620, 150, 20, '#0a2436', 0.88);
      text(p, 640, 238, 'TIDAL KART - 3 LAPS, 8 RACERS', 30, '#ffd76a');
      text(p, 640, 282, 'The tide channel shortcut flips every 13s:', 21, '#ffffff');
      text(p, 640, 312, 'HIGH tide = fast + slippery, LOW tide = slow mud', 21, '#7fe3ff');
      circle(p, 640, 430, 62, '#e63b2e', 0.94);
      ring(p, 640, 430, 62, 6, '#ffffff');
      text(p, 640, 432, state.countdownT > 0.4 ? String(Math.min(3, n)) : 'GO', 64, '#ffffff');
    }
    if (state.mode === 'paused') {
      rect(p, 0, 0, 1280, 800, '#04121e', 0.55);
      roundRect(p, 440, 300, 400, 170, 18, '#0a2436', 0.96);
      text(p, 640, 352, 'PAUSED', 44, '#ffd76a');
      text(p, 640, 402, 'P or click II to resume', 21, '#ffffff');
      text(p, 640, 434, 'R to restart the race', 21, '#aee9ff');
    }
    if (state.mode === 'finished') {
      var me = R.player(state);
      rect(p, 0, 0, 1280, 800, '#04121e', 0.5);
      roundRect(p, 390, 150, 500, 510, 20, '#0a2436', 0.97);
      text(p, 640, 196, me.place === 1 ? 'YOU WIN THE TIDE!' : 'FINISHED #' + me.place + ' OF 8',
        38, me.place === 1 ? '#7dff8a' : '#ffd76a');
      text(p, 640, 234, 'Your time ' + fmtTime(me.finishTime) + ' - winner: ' +
        (state.winner ? state.winner.name : '-'), 20, '#aee9ff');
      R.standings(state).forEach(function (kart, i) {
        var y = 282 + i * 38;
        circle(p, 462, y, 13, kart.body);
        text(p, 462, y + 1, String(kart.id + 1), 16, '#26313c');
        text(p, 492, y, '#' + (i + 1) + '  ' + kart.name, 24,
          kart.isPlayer ? '#ffd76a' : '#ffffff', 'left');
        text(p, 818, y, kart.finished ? fmtTime(kart.finishTime) : 'lap ' + kart.lap,
          20, '#aee9ff', 'right');
      });
      var again = buttons(state).filter(function (b) { return b.id === 'again'; })[0];
      roundRect(p, again.x, again.y, again.w, again.h, 14, '#e63b2e');
      text(p, again.x + again.w / 2, again.y + again.h / 2 + 1, again.label, 24, '#ffffff');
    }
  }

  function buildFrame(state) {
    var p = prims();
    drawSeaAndIsland(p, state);
    drawInfieldBillboard(p, state);
    drawTideChannel(p, state);
    drawRoad(p, state);
    drawItemPadsAndSlicks(p, state);
    state.karts.slice()
      .sort(function (a, b) { return a.y - b.y; })
      .forEach(function (kart) { drawKart(p, state, kart); });
    drawHud(p, state);
    drawOverlays(p, state);
    return p;
  }

  return { buildFrame: buildFrame, buttons: buttons, ITEM_LABEL: ITEM_LABEL, fmtTime: fmtTime };
})();
