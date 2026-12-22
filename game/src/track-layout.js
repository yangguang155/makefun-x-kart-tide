// TIDAL KART track layout: one closed island circuit, a diagonal tide
// channel shortcut across the infield, item pads and the start grid.
// Pure geometry, no DOM: the browser and the Node verifier share this.
var TideTrack = (function () {
  'use strict';
  var W = 1280, H = 800;
  var ROAD_HALF = 50;          // half width of the asphalt ribbon
  var CHANNEL_HALF = 40;       // half width of the tide channel
  var SAMPLES = 720;

  // Clockwise circuit. Start/finish sits on the bottom straight.
  var CONTROL = [
    [470, 692], [760, 692], [1010, 668], [1136, 540], [1146, 348],
    [1052, 206], [860, 158], [560, 158], [330, 176], [196, 268],
    [178, 452], [252, 600], [356, 676]
  ];

  function catmullRomClosed(points, samples) {
    var out = [], n = points.length;
    for (var i = 0; i < samples; i++) {
      var t = i / samples * n, seg = Math.floor(t), u = t - seg;
      var p0 = points[(seg - 1 + n) % n], p1 = points[seg % n];
      var p2 = points[(seg + 1) % n], p3 = points[(seg + 2) % n];
      var u2 = u * u, u3 = u2 * u;
      function axis(a, b, c, d) {
        return 0.5 * ((2 * b) + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 +
          (-a + 3 * b - 3 * c + d) * u3);
      }
      out.push({ x: axis(p0[0], p1[0], p2[0], p3[0]), y: axis(p0[1], p1[1], p2[1], p3[1]) });
    }
    return out;
  }

  var centerline = catmullRomClosed(CONTROL, SAMPLES);
  for (var i = 0; i < SAMPLES; i++) {
    var a = centerline[i], b = centerline[(i + 1) % SAMPLES];
    a.angle = Math.atan2(b.y - a.y, b.x - a.x);
    a.nx = -Math.sin(a.angle); a.ny = Math.cos(a.angle); // left normal
  }

  function nearestSample(x, y, hint) {
    var best = 0, bestD = Infinity;
    if (hint == null) {
      for (var i = 0; i < SAMPLES; i++) {
        var dx = x - centerline[i].x, dy = y - centerline[i].y, d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = i; }
      }
    } else {
      for (var k = -70; k <= 70; k++) {
        var j = ((hint + k) % SAMPLES + SAMPLES) % SAMPLES;
        var ex = x - centerline[j].x, ey = y - centerline[j].y, dd = ex * ex + ey * ey;
        if (dd < bestD) { bestD = dd; best = j; }
      }
    }
    return { index: best, dist: Math.sqrt(bestD) };
  }

  // The tide channel: a straight cut from the right-hand straight to the
  // top straight, skipping the top-right sweeper. It is reachable about
  // four seconds after GO, while the opening high tide still holds, and
  // the 26s tide period means later laps meet it in a different state.
  // Entry/exit anchor to centerline samples so progress maps through it.
  var entryNear = nearestSample(1142, 430, null);
  var exitNear = nearestSample(780, 158, null);
  var CHANNEL = {
    ax: centerline[entryNear.index].x, ay: centerline[entryNear.index].y,
    bx: centerline[exitNear.index].x, by: centerline[exitNear.index].y,
    entryIndex: entryNear.index, exitIndex: exitNear.index
  };
  CHANNEL.angle = Math.atan2(CHANNEL.by - CHANNEL.ay, CHANNEL.bx - CHANNEL.ax);
  CHANNEL.length = Math.hypot(CHANNEL.bx - CHANNEL.ax, CHANNEL.by - CHANNEL.ay);

  function channelProjection(x, y) {
    var vx = CHANNEL.bx - CHANNEL.ax, vy = CHANNEL.by - CHANNEL.ay;
    var t = ((x - CHANNEL.ax) * vx + (y - CHANNEL.ay) * vy) / (CHANNEL.length * CHANNEL.length);
    var tc = Math.max(0, Math.min(1, t));
    var px = CHANNEL.ax + vx * tc, py = CHANNEL.ay + vy * tc;
    return { t: t, dist: Math.hypot(x - px, y - py), x: px, y: py };
  }

  // Surface under a point: 'road', 'channel' or 'grass'.
  function surfaceAt(x, y, hint) {
    var ch = channelProjection(x, y);
    if (ch.t > 0.02 && ch.t < 0.98 && ch.dist < CHANNEL_HALF) return 'channel';
    var near = nearestSample(x, y, hint);
    if (near.dist < ROAD_HALF) return 'road';
    if (ch.t >= -0.02 && ch.t <= 1.02 && ch.dist < CHANNEL_HALF) return 'channel';
    return 'grass';
  }

  // Race progress as a centerline sample coordinate (0..SAMPLES). Inside
  // the channel it interpolates entry -> exit, so the shortcut counts.
  function progressAt(x, y, hint) {
    var ch = channelProjection(x, y);
    var near = nearestSample(x, y, hint);
    if (ch.t > 0.03 && ch.t < 0.97 && ch.dist < CHANNEL_HALF + 6 &&
        near.dist > ROAD_HALF - 4) {
      var span = (CHANNEL.exitIndex - CHANNEL.entryIndex + SAMPLES) % SAMPLES;
      return (CHANNEL.entryIndex + span * ch.t) % SAMPLES;
    }
    return near.index;
  }

  // Start/finish line sample (bottom straight, heading east).
  var startNear = nearestSample(560, 692, null);
  var START_INDEX = startNear.index;

  function gridSlot(slot) {
    // Two columns behind the line, staggered like a real grid.
    var back = 46 + Math.floor(slot / 2) * 58;
    var idx = ((START_INDEX - Math.round(back / 4.4)) % SAMPLES + SAMPLES) % SAMPLES;
    var c = centerline[idx];
    var lane = (slot % 2 === 0 ? -1 : 1) * 24;
    return { x: c.x + c.nx * lane, y: c.y + c.ny * lane, angle: c.angle, index: idx };
  }

  // Item pads: rows across the road at four points of the lap.
  var PAD_SPOTS = [[880, 680], [560, 158], [186, 360], [300, 640]];
  var itemPads = [];
  PAD_SPOTS.forEach(function (spot) {
    var near = nearestSample(spot[0], spot[1], null);
    var c = centerline[near.index];
    [-26, 0, 26].forEach(function (lane) {
      itemPads.push({ x: c.x + c.nx * lane, y: c.y + c.ny * lane, index: near.index, cooldown: 0 });
    });
  });
  // Two pads floating in the channel itself: the tide route pays extra.
  [0.38, 0.62].forEach(function (t) {
    itemPads.push({
      x: CHANNEL.ax + (CHANNEL.bx - CHANNEL.ax) * t,
      y: CHANNEL.ay + (CHANNEL.by - CHANNEL.ay) * t,
      index: -1, cooldown: 0
    });
  });

  function pointAhead(index, samplesAhead, lane) {
    var idx = ((Math.round(index + samplesAhead) % SAMPLES) + SAMPLES) % SAMPLES;
    var c = centerline[idx];
    return { x: c.x + c.nx * (lane || 0), y: c.y + c.ny * (lane || 0), angle: c.angle, index: idx };
  }

  return {
    W: W, H: H, SAMPLES: SAMPLES, ROAD_HALF: ROAD_HALF, CHANNEL_HALF: CHANNEL_HALF,
    centerline: centerline, CHANNEL: CHANNEL, START_INDEX: START_INDEX,
    itemPads: itemPads, nearestSample: nearestSample, surfaceAt: surfaceAt,
    progressAt: progressAt, channelProjection: channelProjection,
    gridSlot: gridSlot, pointAhead: pointAhead
  };
})();
