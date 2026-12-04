// Small WebAudio synth: no asset files, everything generated on the fly.
let ctx = null;
let master = null;
let noiseBuf = null;

export function initAudio() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.85;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.ratio.value = 4;
  master.connect(comp);
  comp.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}

export function unlockAudio() {
  initAudio();
  if (ctx && ctx.state === 'suspended') ctx.resume();
}

function noise(dur, gain, filterType, freq, q = 1, sweepTo = null) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = filterType;
  f.frequency.value = freq;
  f.Q.value = q;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, ctx.currentTime + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start();
  src.stop(ctx.currentTime + dur + 0.02);
  return { f, g };
}

function tone(freq, dur, gain, type = 'sine', slideTo = null, delay = 0) {
  const t0 = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(master);
  o.start(t0); o.stop(t0 + dur + 0.02);
}

let ambienceOn = false;
export function startAmbience() {
  if (!ctx || ambienceOn) return;
  ambienceOn = true;
  // night wind through the grove
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 460; f.Q.value = 0.55;
  const g = ctx.createGain(); g.gain.value = 0.040;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.085;
  const lg = ctx.createGain(); lg.gain.value = 0.020;
  lfo.connect(lg); lg.connect(g.gain);
  const f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 180;
  const g2 = ctx.createGain(); g2.gain.value = 0.025;
  src.connect(f); f.connect(g); g.connect(master);
  src.connect(f2); f2.connect(g2); g2.connect(master);
  src.start(); lfo.start();
}

export const sfx = {
  tap() { if (!ctx) return; tone(880, 0.05, 0.15, 'triangle'); },
  ui() { if (!ctx) return; tone(1320, 0.07, 0.12, 'sine'); },

  breath() {
    if (!ctx) return;
    noise(0.9, 0.05, 'bandpass', 700, 1.2, 300);
  },

  // the cue: sharp metallic "kiin!"
  cue() {
    if (!ctx) return;
    noise(0.5, 0.35, 'highpass', 1800, 0.8, 6500);
    tone(2400, 0.28, 0.22, 'square', 5200);
    tone(1200, 0.5, 0.12, 'sine', 3400);
    setTimeout(() => tone(3100, 0.6, 0.05, 'sine', 2600), 40);
  },

  // blade leaving the scabbard
  draw() {
    if (!ctx) return;
    const n = noise(0.26, 0.24, 'bandpass', 900, 2.0, 4200);
    tone(1800, 0.16, 0.06, 'sawtooth', 3200);
    setTimeout(() => noise(0.08, 0.28, 'highpass', 3000, 0.6, 8000), 190);
  },

  swing() {
    if (!ctx) return;
    noise(0.22, 0.3, 'bandpass', 2600, 1.4, 700);
  },

  cut() {
    if (!ctx) return;
    tone(2100, 0.9, 0.22, 'sine', 900);
    tone(2900, 0.7, 0.12, 'triangle', 1200);
    noise(0.18, 0.4, 'highpass', 2500, 0.7, 9000);
  },

  hit() {
    if (!ctx) return;
    noise(0.3, 0.5, 'lowpass', 900, 0.8, 120);
    tone(90, 0.4, 0.4, 'sine', 40);
  },

  fall() {
    if (!ctx) return;
    noise(0.5, 0.35, 'lowpass', 400, 0.7, 80);
    tone(70, 0.7, 0.35, 'sine', 32);
  },

  sheathe() {
    if (!ctx) return;
    noise(0.09, 0.18, 'highpass', 2400, 0.9);
    setTimeout(() => { noise(0.12, 0.14, 'bandpass', 1500, 1.5); tone(1500, 0.09, 0.1, 'triangle', 900); }, 130);
  },

  win() {
    if (!ctx) return;
    tone(523, 0.5, 0.12, 'triangle', 523);
    tone(784, 0.5, 0.1, 'triangle', 784, 60);
    tone(1046, 0.7, 0.08, 'sine', 1046, 120);
  },

  lose() {
    if (!ctx) return;
    tone(220, 0.7, 0.14, 'sine', 110);
    tone(165, 0.9, 0.1, 'triangle', 82);
  },
};
