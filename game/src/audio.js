// Sound: everything is synthesised with WebAudio, no audio files.
// A little two-stroke engine that follows your speed, harbour gulls on the
// title screen, and short musical stings for pickups, boosts and the flag.

let ctx = null;
let master = null;
let engineOsc = null;
let engineGain = null;
let muted = false;

export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);

  engineOsc = ctx.createOscillator();
  engineOsc.type = 'sawtooth';
  engineOsc.frequency.value = 62;
  const engineFilter = ctx.createBiquadFilter();
  engineFilter.type = 'lowpass';
  engineFilter.frequency.value = 640;
  engineGain = ctx.createGain();
  engineGain.gain.value = 0;
  engineOsc.connect(engineFilter).connect(engineGain).connect(master);
  engineOsc.start();
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

export function isMuted() { return muted; }

// Engine note: idle putter on the grid, rising with speed and boost.
export function engineSound(speedFrac, boosting, racing) {
  if (!ctx || !engineOsc) return;
  const t = ctx.currentTime;
  const freq = 58 + Math.abs(speedFrac) * 190 + (boosting ? 46 : 0);
  engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
  engineGain.gain.setTargetAtTime(racing ? 0.055 : 0.018, t, 0.12);
}

function tone(freq, start, dur, type = 'triangle', vol = 0.16, slideTo = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(vol, t + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(master);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

function noiseBurst(start, dur, vol, filterFreq) {
  if (!ctx) return;
  const t = ctx.currentTime + start;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = filterFreq;
  const gain = ctx.createGain();
  gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(master);
  src.start(t);
}

export const sfx = {
  countdown(final) {
    tone(final ? 880 : 440, 0, final ? 0.5 : 0.22, 'square', 0.12);
    if (final) tone(1320, 0.02, 0.5, 'triangle', 0.1);
  },
  pickup() {
    tone(660, 0, 0.1, 'triangle', 0.14);
    tone(990, 0.07, 0.14, 'triangle', 0.14);
  },
  boost() {
    noiseBurst(0, 0.5, 0.2, 900);
    tone(220, 0, 0.45, 'sawtooth', 0.05, 660);
  },
  pad() {
    tone(520, 0, 0.28, 'triangle', 0.13, 1040);
  },
  shield() {
    tone(740, 0, 0.3, 'sine', 0.15, 1180);
  },
  shieldPop() {
    noiseBurst(0, 0.22, 0.18, 2200);
    tone(1180, 0, 0.2, 'sine', 0.12, 520);
  },
  spark() {
    tone(1560, 0, 0.32, 'square', 0.06, 780);
  },
  jam() {
    tone(300, 0, 0.24, 'sine', 0.13, 140);
  },
  spin() {
    tone(720, 0, 0.55, 'triangle', 0.15, 160);
    noiseBurst(0.05, 0.3, 0.1, 500);
  },
  bump() {
    noiseBurst(0, 0.12, 0.14, 240);
  },
  lap(finalLap) {
    tone(784, 0, 0.16, 'triangle', 0.15);
    tone(1046, 0.13, 0.22, 'triangle', 0.15);
    if (finalLap) tone(1318, 0.28, 0.34, 'triangle', 0.16);
  },
  fanfare(won) {
    const notes = won ? [523, 659, 784, 1046, 784, 1046] : [392, 440, 523, 440];
    notes.forEach((f, i) => tone(f, i * 0.16, 0.34, 'triangle', 0.16));
    if (won) noiseBurst(0.5, 0.7, 0.06, 3200);
  },
  gull() {
    tone(1350, 0, 0.28, 'sine', 0.035, 980);
    tone(1250, 0.34, 0.22, 'sine', 0.028, 900);
  },
};
