// TIDAL KART browser shell: paints scene primitives on canvas, reads
// keyboard + mouse, runs the fixed-step race loop.
(function () {
  'use strict';
  var canvas = document.getElementById('race');
  var ctx = canvas.getContext('2d');
  var state = TideRace.newRace();
  var keys = {};
  var last = performance.now();

  function paintPrim(p) {
    var a = p.a == null ? 1 : p.a;
    if (a <= 0) return;
    ctx.globalAlpha = a;
    if (p.k === 'g') {
      var grad = ctx.createLinearGradient(0, p.y, 0, p.y + p.h);
      grad.addColorStop(0, p.c); grad.addColorStop(1, p.c2);
      ctx.fillStyle = grad; ctx.fillRect(p.x, p.y, p.w, p.h);
    } else if (p.k === 'r') {
      ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, p.w, p.h);
    } else if (p.k === 'rr') {
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.roundRect(p.x, p.y, p.w, p.h, Math.min(p.rad, p.w / 2, p.h / 2));
      ctx.fill();
    } else if (p.k === 'c' || p.k === 'e') {
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.k === 'c' ? p.r : p.rx, p.k === 'c' ? p.r : p.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.k === 'co' || p.k === 'eo') {
      ctx.strokeStyle = p.c; ctx.lineWidth = p.w;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.k === 'co' ? p.r : p.rx, p.k === 'co' ? p.r : p.ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (p.k === 'p') {
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.moveTo(p.pts[0], p.pts[1]);
      for (var i = 2; i < p.pts.length; i += 2) ctx.lineTo(p.pts[i], p.pts[i + 1]);
      ctx.closePath(); ctx.fill();
    } else if (p.k === 'l') {
      ctx.strokeStyle = p.c; ctx.lineWidth = p.w; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(p.x1, p.y1); ctx.lineTo(p.x2, p.y2); ctx.stroke();
    } else if (p.k === 'tx') {
      ctx.font = 'bold ' + p.size + 'px Verdana, Geneva, sans-serif';
      ctx.textAlign = p.align || 'center';
      ctx.textBaseline = 'middle';
      if (p.shadow) { ctx.fillStyle = p.shadow; ctx.fillText(p.s, p.x + 2, p.y + 2); }
      ctx.fillStyle = p.c;
      ctx.fillText(p.s, p.x, p.y);
    }
    ctx.globalAlpha = 1;
  }

  function playerInput() {
    var steer = 0;
    if (keys.ArrowLeft || keys.KeyA) steer -= 1;
    if (keys.ArrowRight || keys.KeyD) steer += 1;
    return {
      throttle: (keys.ArrowUp || keys.KeyW) ? 1 : 0,
      brake: (keys.ArrowDown || keys.KeyS) ? 1 : 0,
      steer: steer,
      drift: !!(keys.ShiftLeft || keys.ShiftRight)
    };
  }

  function restartRace() { state = TideRace.newRace(); }

  function pressButton(id) {
    TideAudio.ensureContext();
    if (id === 'item') TideRace.useItem(state, TideRace.player(state));
    else if (id === 'pause') {
      if (state.mode === 'racing' || state.mode === 'countdown') {
        state.pausedFrom = state.mode; state.mode = 'paused';
      } else if (state.mode === 'paused') state.mode = state.pausedFrom || 'racing';
    }
    else if (id === 'restart' || id === 'again') restartRace();
  }

  window.addEventListener('keydown', function (ev) {
    keys[ev.code] = true;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(ev.code) >= 0) {
      ev.preventDefault();
    }
    TideAudio.ensureContext();
    if (ev.code === 'Space') TideRace.useItem(state, TideRace.player(state));
    else if (ev.code === 'KeyP' || ev.code === 'Escape') pressButton('pause');
    else if (ev.code === 'KeyR') restartRace();
    else if (ev.code === 'KeyM') TideAudio.toggleMute();
    else if (ev.code === 'Enter' && state.mode === 'finished') restartRace();
  });
  window.addEventListener('keyup', function (ev) { keys[ev.code] = false; });

  canvas.addEventListener('mousedown', function (ev) {
    var box = canvas.getBoundingClientRect();
    var x = (ev.clientX - box.left) * 1280 / box.width;
    var y = (ev.clientY - box.top) * 800 / box.height;
    var hit = TideScene.buttons(state).filter(function (b) {
      return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    })[0];
    if (hit) pressButton(hit.id);
    else if (state.mode === 'racing') TideRace.useItem(state, TideRace.player(state));
  });

  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    TideRace.stepRace(state, dt, playerInput());
    state.events.forEach(function (name) { TideAudio.playEvent(name); });
    state.events.length = 0;
    TideScene.buildFrame(state).forEach(paintPrim);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
