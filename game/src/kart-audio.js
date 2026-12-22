// TIDAL KART sound: every effect synthesized with WebAudio, no assets.
var TideAudio = (function () {
  'use strict';
  var ctx = null, muted = false;
  function ensureContext() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function tone(freqFrom, freqTo, seconds, type, gain) {
    if (muted || !ensureContext()) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator(), amp = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freqFrom, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqTo), t + seconds);
    amp.gain.setValueAtTime(gain || 0.12, t);
    amp.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    osc.connect(amp); amp.connect(ctx.destination);
    osc.start(t); osc.stop(t + seconds + 0.02);
  }
  function noiseBurst(seconds, gain) {
    if (muted || !ensureContext()) return;
    var t = ctx.currentTime;
    var buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    var src = ctx.createBufferSource(); src.buffer = buffer;
    var amp = ctx.createGain(); amp.gain.value = gain || 0.1;
    src.connect(amp); amp.connect(ctx.destination);
    src.start(t);
  }
  function playEvent(name) {
    if (name === 'countBeep') tone(440, 440, 0.14, 'square', 0.07);
    else if (name === 'go') tone(880, 1320, 0.4, 'square', 0.1);
    else if (name === 'pickup') { tone(660, 990, 0.12, 'triangle', 0.12); tone(990, 1320, 0.16, 'triangle', 0.1); }
    else if (name === 'boost') { noiseBurst(0.5, 0.14); tone(220, 880, 0.55, 'sawtooth', 0.06); }
    else if (name === 'shield') tone(520, 780, 0.3, 'sine', 0.12);
    else if (name === 'slick') tone(300, 140, 0.25, 'sine', 0.1);
    else if (name === 'spin') tone(700, 160, 0.7, 'square', 0.08);
    else if (name === 'shieldBlock') tone(900, 900, 0.18, 'triangle', 0.12);
    else if (name === 'bump') noiseBurst(0.12, 0.08);
    else if (name === 'lap') { tone(784, 784, 0.12, 'triangle', 0.11); tone(1046, 1046, 0.2, 'triangle', 0.11); }
    else if (name === 'finish') {
      [523, 659, 784, 1046].forEach(function (f, i) {
        setTimeout(function () { tone(f, f, 0.32, 'triangle', 0.12); }, i * 150);
      });
    }
  }
  function toggleMute() { muted = !muted; return muted; }
  return { playEvent: playEvent, toggleMute: toggleMute, ensureContext: ensureContext };
})();
