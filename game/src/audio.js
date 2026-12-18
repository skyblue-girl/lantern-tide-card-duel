// audio.js — every sound in Lantern Tide is synthesized with WebAudio:
// card snaps, ink plucks, lane chimes, a win arpeggio and a loss toll.
// No audio files, no network. Starts lazily on the first user gesture.

let ctx = null;
let master = null;
let muted = false;
let ambientNodes = null;

function ensureContext() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  return ctx;
}

export function setMuted(value) {
  muted = value;
  if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.5, ctx.currentTime, 0.03);
}
export function isMuted() { return muted; }

/** One enveloped oscillator note. */
function tone(freq, { type = 'sine', dur = 0.25, gain = 0.2, delay = 0, slideTo = null } = {}) {
  const ac = ensureContext();
  if (!ac || muted) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const env = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  env.gain.setValueAtTime(0, t0);
  env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(env).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

/** Filtered noise burst: the papery snap of a card hitting the table. */
function noiseBurst({ dur = 0.09, gain = 0.16, delay = 0, freq = 1800 } = {}) {
  const ac = ensureContext();
  if (!ac || muted) return;
  const t0 = ac.currentTime + delay;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = 0.8;
  const env = ac.createGain();
  env.gain.value = gain;
  src.connect(filter).connect(env).connect(master);
  src.start(t0);
}

const PENTA = [392, 440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5];

export const sfx = {
  /** Hover/select: a soft ink pluck, higher for stronger cards. */
  select(rank = 5) { tone(PENTA[Math.min(7, Math.max(0, rank - 2))], { type: 'triangle', dur: 0.16, gain: 0.12 }); },
  /** A card leaves the hand: whoosh + snap. */
  playCard() { noiseBurst({ dur: 0.13, gain: 0.2, freq: 1200 }); tone(220, { type: 'triangle', dur: 0.12, gain: 0.1, slideTo: 330 }); },
  /** The Moonkeeper commits a card: lower, glassier. */
  oppCard() { noiseBurst({ dur: 0.13, gain: 0.16, freq: 900 }); tone(174.61, { type: 'sine', dur: 0.2, gain: 0.12, slideTo: 261.63 }); },
  draw() { noiseBurst({ dur: 0.08, gain: 0.1, freq: 2400 }); },
  pass() { tone(329.63, { type: 'sine', dur: 0.3, gain: 0.1 }); tone(246.94, { type: 'sine', dur: 0.4, gain: 0.08, delay: 0.09 }); },
  denied() { tone(146.83, { type: 'square', dur: 0.14, gain: 0.05 }); },
  laneWin() { [523.25, 659.25, 783.99].forEach((f, i) => tone(f, { type: 'triangle', dur: 0.35, gain: 0.14, delay: i * 0.07 })); },
  laneLose() { [392, 311.13, 261.63].forEach((f, i) => tone(f, { type: 'triangle', dur: 0.35, gain: 0.12, delay: i * 0.08 })); },
  hurt(big = false) { tone(big ? 82.41 : 110, { type: 'sawtooth', dur: 0.3, gain: 0.1, slideTo: 55 }); noiseBurst({ dur: 0.18, gain: 0.12, freq: 400 }); },
  heal() { [659.25, 783.99].forEach((f, i) => tone(f, { type: 'sine', dur: 0.4, gain: 0.1, delay: i * 0.09 })); },
  shield() { tone(880, { type: 'sine', dur: 0.3, gain: 0.08 }); tone(1318.5, { type: 'sine', dur: 0.35, gain: 0.05, delay: 0.05 }); },
  tideBell() { tone(1046.5, { type: 'sine', dur: 0.9, gain: 0.1 }); tone(1567.98, { type: 'sine', dur: 0.7, gain: 0.04 }); },
  winFanfare() {
    [392, 523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
      tone(f, { type: 'triangle', dur: 0.7, gain: 0.16, delay: i * 0.13 }));
    [261.63, 329.63, 392].forEach((f) => tone(f, { type: 'sine', dur: 1.6, gain: 0.08, delay: 0.65 }));
  },
  lossToll() {
    [220, 207.65, 174.61, 146.83].forEach((f, i) =>
      tone(f, { type: 'sine', dur: 1.1, gain: 0.16, delay: i * 0.34 }));
    tone(73.42, { type: 'sine', dur: 2.2, gain: 0.14, delay: 0.1 });
  },
};

/** A barely-there sea pad under the duel; toggled with the sound button. */
export function startAmbient() {
  const ac = ensureContext();
  if (!ac || ambientNodes) return;
  const gain = ac.createGain();
  gain.gain.value = 0;
  gain.gain.setTargetAtTime(0.035, ac.currentTime, 2.5);
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 520;
  const oscs = [130.81, 196, 261.63].map((freq, i) => {
    const osc = ac.createOscillator();
    osc.type = i === 2 ? 'triangle' : 'sine';
    osc.frequency.value = freq;
    osc.detune.value = i * 4 - 4;
    osc.connect(filter);
    osc.start();
    return osc;
  });
  // Slow swell, like breathing surf.
  const lfo = ac.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = ac.createGain();
  lfoGain.gain.value = 160;
  lfo.connect(lfoGain).connect(filter.frequency);
  lfo.start();
  filter.connect(gain).connect(master);
  ambientNodes = { oscs, lfo, gain };
}

export function stopAmbient() {
  if (!ambientNodes || !ctx) return;
  const { oscs, lfo, gain } = ambientNodes;
  gain.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
  const stopAt = ctx.currentTime + 1.6;
  oscs.forEach((o) => o.stop(stopAt));
  lfo.stop(stopAt);
  ambientNodes = null;
}
