// TIDAL KART race simulation: kart physics, the tide cycle, AI rivals,
// item pickups, lap counting and the finish. Pure state, no DOM, so the
// Node verifier can drive whole races headlessly.
var TideRace = (function () {
  'use strict';
  var T = TideTrack;
  var TOTAL_LAPS = 3;
  var TIDE_PERIOD = 26;                 // seconds for high -> low -> high
  var ITEMS = ['boost', 'shield', 'slick'];
  var RACERS = [
    { name: 'YOU',   body: '#ffcf3f', helmet: '#e63b2e' },
    { name: 'PIP',   body: '#3fa7ff', helmet: '#ffffff' },
    { name: 'MISO',  body: '#ff7ab6', helmet: '#7a1f4d' },
    { name: 'BRINE', body: '#39d98a', helmet: '#0c5c38' },
    { name: 'CORAL', body: '#ff7a45', helmet: '#5c240c' },
    { name: 'DUNE',  body: '#c9a2ff', helmet: '#3d1f7a' },
    { name: 'FOAM',  body: '#f2f2f2', helmet: '#20608a' },
    { name: 'GULL',  body: '#2ec4b6', helmet: '#083f3a' }
  ];

  function makeRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function tideLevelAt(time) {           // 1 = full high tide, 0 = low mud
    return 0.5 + 0.5 * Math.cos(2 * Math.PI * time / TIDE_PERIOD);
  }
  function tideIsHigh(time) { return tideLevelAt(time) > 0.5; }
  function secondsToTideFlip(time) {
    var phase = (time % TIDE_PERIOD) / TIDE_PERIOD;   // flips at .25 and .75
    var next = phase < 0.25 ? 0.25 : phase < 0.75 ? 0.75 : 1.25;
    return (next - phase) * TIDE_PERIOD;
  }

  function newRace(seed) {
    var rng = makeRng(seed == null ? 20261223 : seed);
    var karts = RACERS.map(function (r, i) {
      var slot = T.gridSlot(i === 0 ? 3 : i <= 3 ? i - 1 : i); // player starts 4th
      return {
        id: i, name: r.name, body: r.body, helmet: r.helmet, isPlayer: i === 0,
        x: slot.x, y: slot.y, angle: slot.angle, speed: 0, steerVis: 0,
        sampleHint: slot.index, progress: slot.index,
        total: wrapDelta(slot.index - T.START_INDEX),
        lap: 1, item: null, boostT: 0, shieldT: 0, spinT: 0, spinDir: 1,
        finished: false, finishTime: 0, place: i + 1,
        skill: i === 0 ? 1 : 0.90 + rng() * 0.09,
        lanePref: (rng() * 2 - 1) * 22, wobble: rng() * Math.PI * 2,
        tideGambler: rng() < 0.35, channelCommitted: false,
        itemTimer: 2 + rng() * 4, surface: 'road', drift: false
      };
    });
    return {
      mode: 'countdown', countdownT: 3.4, time: 0, rng: rng, karts: karts,
      pads: T.itemPads.map(function (p) { return { x: p.x, y: p.y, index: p.index, cooldown: 0 }; }),
      slicks: [], events: [], message: '', messageT: 0, winner: null,
      playerPlaceAtFinish: 0, muted: false
    };
  }

  function wrapDelta(d) {
    var n = T.SAMPLES;
    return ((d % n) + n * 1.5) % n - n / 2;
  }

  function player(state) { return state.karts[0]; }

  function standings(state) {
    return state.karts.slice().sort(function (a, b) {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.total - a.total;
    });
  }
  function refreshPlaces(state) {
    standings(state).forEach(function (k, i) { k.place = i + 1; });
  }

  function grantItem(state, kart) {
    // Racers further back draw stronger help; the leader mostly shields.
    var roll = state.rng();
    if (kart.place >= 6) kart.item = roll < 0.62 ? 'boost' : roll < 0.85 ? 'shield' : 'slick';
    else if (kart.place <= 2) kart.item = roll < 0.3 ? 'boost' : roll < 0.72 ? 'shield' : 'slick';
    else kart.item = ITEMS[Math.floor(roll * 3) % 3];
    if (kart.isPlayer) state.events.push('pickup');
  }

  function useItem(state, kart) {
    if (!kart.item || kart.spinT > 0 || state.mode !== 'racing') return false;
    var item = kart.item;
    kart.item = null;
    if (item === 'boost') {
      kart.boostT = 1.7;
      if (kart.isPlayer) state.events.push('boost');
    } else if (item === 'shield') {
      kart.shieldT = 7;
      if (kart.isPlayer) state.events.push('shield');
    } else if (item === 'slick') {
      state.slicks.push({
        x: kart.x - Math.cos(kart.angle) * 34, y: kart.y - Math.sin(kart.angle) * 34,
        owner: kart.id, age: 0, life: 26
      });
      if (kart.isPlayer) state.events.push('slick');
    }
    return true;
  }

  function angleDiff(a, b) {
    var d = a - b;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return d;
  }

  // Where an AI (or the verifier's autopilot) wants to point right now.
  function steeringTarget(state, kart) {
    var ch = T.CHANNEL;
    var toEntry = wrapDelta(ch.entryIndex - kart.progress);
    var inChannel = kart.surface === 'channel';
    if (!kart.channelCommitted && toEntry > 0 && toEntry < 55 &&
        (tideIsHigh(state.time) || kart.tideGambler)) {
      kart.channelCommitted = true;
    }
    if (kart.channelCommitted) {
      var proj = T.channelProjection(kart.x, kart.y);
      if (proj.t > 0.97 || (wrapDelta(kart.progress - ch.exitIndex) > 6 && !inChannel)) {
        kart.channelCommitted = false;
      } else {
        var aimT = Math.min(1, Math.max(0.12, proj.t + 0.30));
        return {
          x: ch.ax + (ch.bx - ch.ax) * aimT, y: ch.ay + (ch.by - ch.ay) * aimT,
          viaChannel: true
        };
      }
    }
    var lookAhead = 26 + Math.abs(kart.speed) * 0.16;
    var lane = kart.lanePref + Math.sin(state.time * 0.7 + kart.wobble) * 8;
    var p = T.pointAhead(kart.progress, lookAhead, lane);
    return { x: p.x, y: p.y, viaChannel: false };
  }

  function autopilotInput(state, kart) {
    var target = steeringTarget(state, kart);
    var want = Math.atan2(target.y - kart.y, target.x - kart.x);
    var diff = angleDiff(want, kart.angle);
    var ahead = T.pointAhead(kart.progress, 52, 0);
    var bend = Math.abs(angleDiff(ahead.angle, kart.angle));
    var throttle = 1, brake = 0;
    if (bend > 0.85 && kart.speed > 175) { throttle = 0.25; brake = 0.7; }
    else if (bend > 0.55 && kart.speed > 215) throttle = 0.55;
    if (Math.abs(diff) > 1.1) { throttle = 0.2; brake = kart.speed > 90 ? 0.8 : 0; }
    return {
      throttle: throttle, brake: brake,
      steer: Math.max(-1, Math.min(1, diff * 2.4)),
      drift: Math.abs(diff) > 0.62 && kart.speed > 165,
      useItem: false
    };
  }

  function aiInput(state, kart, dt) {
    var input = autopilotInput(state, kart);
    // Mild rubber-banding keeps the pack honest without teleporting anyone.
    var gap = kart.total - player(state).total;
    kart.rubber = gap < -260 ? 1.07 : gap > 260 ? 0.94 : 1;
    kart.itemTimer -= dt;
    if (kart.item && kart.itemTimer <= 0) {
      useItem(state, kart);
      kart.itemTimer = 3 + state.rng() * 5;
    }
    return input;
  }

  function stepKart(state, kart, input, dt) {
    var high = tideIsHigh(state.time);
    kart.surface = T.surfaceAt(kart.x, kart.y, kart.sampleHint);
    var topSpeed = 268 * (kart.isPlayer ? 1 : kart.skill * (kart.rubber || 1));
    var accel = 215, grip = 1;
    if (kart.surface === 'grass') { topSpeed = Math.min(topSpeed, 128); accel = 120; }
    if (kart.surface === 'channel' && high) {
      topSpeed += 46; grip = 0.52;               // current helps, steering slides
    }
    if (kart.surface === 'channel' && !high) {
      topSpeed = Math.min(topSpeed, 142); accel = 105; grip = 0.8;  // mud drag
    }
    if (kart.boostT > 0) { topSpeed = 378; accel = 330; kart.boostT -= dt; }
    if (kart.shieldT > 0) kart.shieldT -= dt;

    kart.drift = !!input.drift && kart.speed > 130 && kart.spinT <= 0;
    kart.steerVis = input.steer;
    if (kart.spinT > 0) {
      kart.spinT -= dt;
      kart.angle += kart.spinDir * 9.5 * dt;     // one full spin, then grip returns
      kart.speed = Math.max(0, kart.speed - 260 * dt);
    } else {
      var steerRate = 2.55 * grip * (kart.drift ? 1.45 : 1);
      var speedFactor = Math.min(1, Math.abs(kart.speed) / 90);
      kart.angle += input.steer * steerRate * speedFactor * dt *
        (kart.speed < 0 ? -1 : 1);
      if (input.throttle > 0 && kart.speed < topSpeed) {
        // Acceleration tapers as the kart nears its surface top speed.
        var headroom = Math.max(0.12, 1 - Math.max(0, kart.speed) / topSpeed);
        kart.speed += accel * headroom * input.throttle * dt;
      }
      if (input.brake > 0) {
        kart.speed -= (kart.speed > 12 ? 330 : 150) * input.brake * dt;
      }
    }
    // Drag toward the surface top speed; coasting bleeds speed gently.
    if (kart.speed > topSpeed) kart.speed = Math.max(topSpeed, kart.speed - 190 * dt);
    if (!input.throttle && kart.spinT <= 0) kart.speed -= kart.speed * 0.35 * dt;
    kart.speed = Math.max(-72, Math.min(392, kart.speed));

    kart.x += Math.cos(kart.angle) * kart.speed * dt;
    kart.y += Math.sin(kart.angle) * kart.speed * dt;
    if (kart.surface === 'channel' && high && kart.spinT <= 0) {
      // The tide current itself shoves every kart down-channel.
      kart.x += Math.cos(T.CHANNEL.angle) * 62 * dt;
      kart.y += Math.sin(T.CHANNEL.angle) * 62 * dt;
    }
    kart.x = Math.max(26, Math.min(T.W - 26, kart.x));
    kart.y = Math.max(86, Math.min(T.H - 24, kart.y));

    var near = T.nearestSample(kart.x, kart.y, kart.sampleHint);
    kart.sampleHint = near.index;
    var progress = T.progressAt(kart.x, kart.y, kart.sampleHint);
    var delta = wrapDelta(progress - kart.progress);
    if (Math.abs(delta) < 120) kart.total += delta;
    kart.progress = progress;
    var lapNow = Math.max(1, Math.min(TOTAL_LAPS,
      Math.floor((kart.total + 80) / T.SAMPLES) + 1));
    if (lapNow > kart.lap && !kart.finished) {
      kart.lap = lapNow;
      if (kart.isPlayer) {
        state.message = lapNow >= TOTAL_LAPS ? 'FINAL LAP!' : 'LAP ' + lapNow + ' / ' + TOTAL_LAPS;
        state.messageT = 2.2;
        state.events.push('lap');
      }
    }
    if (!kart.finished && kart.total >= TOTAL_LAPS * T.SAMPLES - 80) {
      kart.finished = true;
      kart.finishTime = state.time;
      if (!state.winner) state.winner = kart;
      if (kart.isPlayer) {
        refreshPlaces(state);
        state.playerPlaceAtFinish = kart.place;
        state.mode = 'finished';
        state.events.push('finish');
      }
    }
  }

  function collideKarts(state) {
    var ks = state.karts;
    for (var i = 0; i < ks.length; i++) for (var j = i + 1; j < ks.length; j++) {
      var a = ks[i], b = ks[j];
      var dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d > 0.01 && d < 34) {
        var push = (34 - d) / 2, ux = dx / d, uy = dy / d;
        a.x -= ux * push; a.y -= uy * push;
        b.x += ux * push; b.y += uy * push;
        var rel = (a.speed - b.speed) * 0.22;
        a.speed -= rel; b.speed += rel;
        if (a.isPlayer || b.isPlayer) state.events.push('bump');
      }
    }
  }

  function stepPickupsAndSlicks(state, dt) {
    state.pads.forEach(function (pad) {
      if (pad.cooldown > 0) pad.cooldown -= dt;
    });
    state.karts.forEach(function (kart) {
      if (!kart.item) {
        for (var i = 0; i < state.pads.length; i++) {
          var pad = state.pads[i];
          if (pad.cooldown <= 0 && Math.hypot(kart.x - pad.x, kart.y - pad.y) < 30) {
            pad.cooldown = 7;
            grantItem(state, kart);
            break;
          }
        }
      }
      for (var s = state.slicks.length - 1; s >= 0; s--) {
        var slick = state.slicks[s];
        if (slick.owner === kart.id && slick.age < 1.2) continue;
        if (Math.hypot(kart.x - slick.x, kart.y - slick.y) < 24 && kart.spinT <= 0) {
          state.slicks.splice(s, 1);
          if (kart.shieldT > 0) {
            if (kart.isPlayer) { state.message = 'SHIELD BLOCKED THE SLICK!'; state.messageT = 1.8; }
            state.events.push('shieldBlock');
          } else {
            kart.spinT = 1.05;
            kart.spinDir = state.rng() < 0.5 ? -1 : 1;
            if (kart.isPlayer) { state.message = 'OIL SLICK! YOU SPUN OUT'; state.messageT = 1.8; }
            state.events.push('spin');
          }
        }
      }
    });
    for (var s2 = state.slicks.length - 1; s2 >= 0; s2--) {
      state.slicks[s2].age += dt;
      if (state.slicks[s2].age > state.slicks[s2].life) state.slicks.splice(s2, 1);
    }
  }

  // Advance the whole race. playerInput: {throttle, brake, steer, drift}.
  function stepRace(state, dt, playerInput) {
    if (state.mode === 'paused') return state;
    var steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    var h = dt / steps;
    for (var s = 0; s < steps; s++) {
      if (state.mode === 'countdown') {
        var before = Math.ceil(state.countdownT);
        state.countdownT -= h;
        if (Math.ceil(state.countdownT) !== before && state.countdownT > 0) {
          state.events.push('countBeep');
        }
        if (state.countdownT <= 0) {
          state.mode = 'racing';
          state.message = 'GO! RIDE THE TIDE!';
          state.messageT = 1.6;
          state.events.push('go');
        }
        continue;
      }
      if (state.mode !== 'racing' && state.mode !== 'finished') continue;
      state.time += h;
      if (state.messageT > 0) state.messageT -= h;
      state.karts.forEach(function (kart) {
        var input = kart.isPlayer && state.mode === 'racing'
          ? playerInput : aiInput(state, kart, h);
        stepKart(state, kart, input, h);
      });
      collideKarts(state);
      stepPickupsAndSlicks(state, h);
      refreshPlaces(state);
    }
    return state;
  }

  function skipCountdown(state) {
    state.countdownT = 0;
    if (state.mode === 'countdown') state.mode = 'racing';
    return state;
  }

  return {
    TOTAL_LAPS: TOTAL_LAPS, TIDE_PERIOD: TIDE_PERIOD, RACERS: RACERS,
    newRace: newRace, stepRace: stepRace, useItem: useItem,
    standings: standings, refreshPlaces: refreshPlaces, player: player,
    tideLevelAt: tideLevelAt, tideIsHigh: tideIsHigh,
    secondsToTideFlip: secondsToTideFlip, autopilotInput: autopilotInput,
    skipCountdown: skipCountdown, grantItem: grantItem
  };
})();
