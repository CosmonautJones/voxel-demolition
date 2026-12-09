// ───────────────────────── audio (synthesised Web Audio)
import { clampv } from './constants.js';
import { settings } from './state.js';

let AC = null, OUT = null, masterG = null, noiseBuf = null, lastBoom = 0, engG = null, humG = null;

export function applyVolume() {
  if (!AC || !masterG) return;
  const v = settings.mute ? 0 : clampv(settings.vol, 0, 1);
  masterG.gain.cancelScheduledValues(AC.currentTime);
  masterG.gain.setValueAtTime(v, AC.currentTime);
  masterG.gain.value = v;
}

export function audioInit() {
  if (AC) { if (AC.state === 'suspended') AC.resume().catch(() => {}); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    OUT = AC.createDynamicsCompressor();
    masterG = AC.createGain();
    applyVolume();
    OUT.connect(masterG); masterG.connect(AC.destination);
    engG = noiseLoop(240, .6); humG = noiseLoop(1500, 8);
    if (AC.state === 'suspended') AC.resume().catch(() => {});
  } catch (e) { AC = OUT = masterG = engG = humG = null; }
}

export function noiseLoop(freq, q) {   // a filtered noise bed whose gain the game drives (jet engine, beam)
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
  s.connect(f); f.connect(g); g.connect(OUT); s.start(); return g.gain;
}

export function tone(type, f0, f1, dur, vol) {
  if (!AC) return;
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g); g.connect(OUT); o.start(t); o.stop(t + dur);
}

export function boom(vol, cutoff, dur) {
  if (!AC) return;
  const t = AC.currentTime, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = 'lowpass';
  f.frequency.setValueAtTime(cutoff, t); f.frequency.exponentialRampToValueAtTime(Math.max(50, cutoff * .15), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  s.connect(f); f.connect(g); g.connect(OUT); s.start(t, Math.random(), dur);
}

export function boomThrottled(vol, cutoff, dur, ms = 70) {
  const now = performance.now();
  if (now - lastBoom > ms) { lastBoom = now; boom(vol, cutoff, dur); }
}

export function silenceLoops() {
  if (!AC) return;
  const t = AC.currentTime;
  engG.setTargetAtTime(0, t, .05);
  humG.setTargetAtTime(0, t, .05);
}

export function setEngGain(v, tc = .15) {
  if (AC && engG) engG.setTargetAtTime(v, AC.currentTime, tc);
}

export function setHumGain(v, tc = .05) {
  if (AC && humG) humG.setTargetAtTime(v, AC.currentTime, tc);
}

export function getAudioInfo() {
  return { ready: !!AC, state: AC ? AC.state : null, gain: masterG ? masterG.gain.value : null };
}
