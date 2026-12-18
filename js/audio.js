// ───────────────────────── audio (synthesised Web Audio)
import { CONC, BRICK, WOOD, GLASS, RUB, STEEL, clampv } from './constants.js';
import { S, settings, hooks } from './state.js';
import { camera } from './render.js';

let AC = null, OUT = null, masterG = null, noiseBuf = null, lastBoom = 0, engG = null, humG = null, groanG = null, revIn = null, roomG = null, echoG = null;

// ───────────────────────── the ear
// Everything placed in the world is heard from here: where the picture is being taken from (half way out to it when
// that is not your own eyes), facing the way it faces. `in` is how closed in that spot is, from 0 on open ground to 1
// in a room: indoors a sound gets a short room behind it, outdoors a slap that comes back off whatever is out there.
const ear = { on: false, x: 0, y: 0, z: 0, rx: 1, ry: 0, rz: 0, in: 0 };
export function setEar(p, q, indoor) {
  ear.on = true; ear.x = p.x; ear.y = p.y; ear.z = p.z;
  ear.rx = 1 - 2 * (q.y * q.y + q.z * q.z); ear.ry = 2 * (q.x * q.y + q.z * q.w); ear.rz = 2 * (q.x * q.z - q.y * q.w);
  if (AC && roomG && Math.abs(indoor - ear.in) > .02) { ear.in = indoor; roomG.gain.setTargetAtTime(indoor * .55, AC.currentTime, .3); echoG.gain.setTargetAtTime((1 - indoor) * .2, AC.currentTime, .3); }
}
function hidden(pos, dist) {   // is something solid between the ear and this place?
  return !!hooks.rayLong && dist > 3 && dist < 90 && hooks.rayLong(ear.x, ear.y, ear.z, (pos.x - ear.x) / dist, (pos.y - ear.y) / dist, (pos.z - ear.z) / dist, dist - 1.2) >= 0;
}

// Read-only telemetry & per-material-family cooldowns
let lastPan = 0, lastDist = 0, lastMat = null, groanCount = 0;
const matEvents = { glass: 0, steel: 0, wood: 0, masonry: 0 };
const matCool = { glass: 0, steel: 0, wood: 0, masonry: 0 };
const MAT_CD = { glass: 55, steel: 65, wood: 65, masonry: 75 };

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
    groanG = AC.createGain(); groanG.gain.value = 1; groanG.connect(OUT);
    revIn = AC.createGain(); roomG = AC.createGain(); roomG.gain.value = 0; echoG = AC.createGain(); echoG.gain.value = .2;
    {   // the room: half a second of dying noise to convolve with. The open ground: one delay that feeds itself, dulled each time round
      const cv = AC.createConvolver(), ir = AC.createBuffer(2, AC.sampleRate >> 1, AC.sampleRate);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-7 * i / d.length); }
      cv.buffer = ir; revIn.connect(roomG); roomG.connect(cv); cv.connect(OUT);
      const dl = AC.createDelay(1), fb = AC.createGain(), lpf = AC.createBiquadFilter(); dl.delayTime.value = .27; fb.gain.value = .36; lpf.type = 'lowpass'; lpf.frequency.value = 1500;
      revIn.connect(echoG); echoG.connect(dl); dl.connect(lpf); lpf.connect(fb); fb.connect(dl); lpf.connect(OUT);
    }
    engG = noiseLoop(240, .6); humG = noiseLoop(1500, 8);
    loadSamples();
    if (AC.state === 'suspended') AC.resume().catch(() => {});
  } catch (e) { AC = OUT = masterG = engG = humG = groanG = revIn = roomG = echoG = null; }
}

function spatialParams(pos, rolloff = 0.06) {
  if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z)) {
    return { pan: 0, gain: 1, dist: 0 };
  }
  if (!ear.on) setEar(camera.position, camera.quaternion, 0);
  if (!Number.isFinite(ear.x + ear.y + ear.z + ear.rx + ear.ry + ear.rz)) return { pan: 0, gain: 1, dist: 0 };
  const dx = pos.x - ear.x, dy = pos.y - ear.y, dz = pos.z - ear.z;
  const dist = Math.hypot(dx, dy, dz);
  if (!Number.isFinite(dist)) return { pan: 0, gain: 1, dist: 0 };
  const rawPan = dist > 0.25 ? (dx * ear.rx + dy * ear.ry + dz * ear.rz) / dist : 0;
  const pan = Number.isFinite(rawPan) ? clampv(rawPan, -1, 1) : 0;
  const rawGain = Number.isFinite(rolloff) && rolloff > 0 ? 1 / (1 + dist * rolloff) : 1;
  const gain = Number.isFinite(rawGain) ? clampv(rawGain, 0, 1) : 1;
  lastPan = pan;
  lastDist = dist;
  return { pan, gain, dist };
}

function destFor(pos, pan, bus = OUT) {
  if (!pos || typeof AC.createStereoPanner !== 'function') return bus;
  const p = AC.createStereoPanner();
  p.pan.setValueAtTime(Number.isFinite(pan) ? clampv(pan, -1, 1) : 0, AC.currentTime);
  p.connect(bus);
  return p;
}

export function noiseLoop(freq, q) {   // a filtered noise bed whose gain the game drives (jet engine, beam)
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
  s.connect(f); f.connect(g); g.connect(OUT); s.start(); return g.gain;
}

function ensureRunning() {
  if (AC && AC.state === 'suspended') AC.resume().catch(() => {});
}

export function tone(type, f0, f1, dur, vol, pos = null, rolloff = 0.05) {
  if (!AC) return;
  ensureRunning();
  const sp = spatialParams(pos, rolloff), v = vol * sp.gain;
  if (!Number.isFinite(v) || v < 0.002 || !Number.isFinite(dur) || dur <= 0 || !Number.isFinite(f0) || f0 <= 0 || !Number.isFinite(f1) || f1 <= 0) return;
  // A raw square or saw is the sound of an old console. These are rounded off: two voices a few cents apart through a
  // lowpass that sits a few harmonics up and closes as the note dies, with a soft start instead of a click.
  const t = AC.currentTime, buzzy = type === 'square' || type === 'sawtooth', g = AC.createGain(), lv = v * (buzzy ? .55 : .9);
  const at = Math.min(.008, dur * .25);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(lv, t + at); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
  let to = destFor(pos, sp.pan);
  if (buzzy) {
    const f = AC.createBiquadFilter(), fc = Math.min(7000, Math.max(f0, f1) * 3.2); f.type = 'lowpass'; f.Q.value = .7;
    f.frequency.setValueAtTime(fc, t); f.frequency.exponentialRampToValueAtTime(Math.max(200, fc * .35), t + dur); f.connect(to); to = f;
  }
  g.connect(to); if (pos) g.connect(revIn);
  for (const dt of buzzy ? [-7, 7] : [0]) {
    const o = AC.createOscillator(), k = buzzy ? .5 : 1, og = AC.createGain(); og.gain.value = k;
    o.type = type; o.detune.value = dt; o.frequency.setValueAtTime(Math.max(1, f0), t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    o.connect(og); og.connect(g); o.start(t); o.stop(t + dur + .02);
  }
}

export function boom(vol, cutoff, dur, pos = null, rolloff = 0.06) {
  if (!AC) return;
  ensureRunning();
  const sp = spatialParams(pos, rolloff), v = vol * sp.gain;
  if (!Number.isFinite(v) || v < 0.002 || !Number.isFinite(dur) || dur <= 0 || !Number.isFinite(cutoff) || cutoff <= 0) return;
  const t = AC.currentTime + Math.min(1.5,sp.dist/343), s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  const cf = pos && Number.isFinite(rolloff) && rolloff > 0 ? Math.max(80, cutoff * (0.45 + 0.55 * sp.gain)) : cutoff;
  s.buffer = noiseBuf; s.loop = true; f.type = 'lowpass';
  f.frequency.setValueAtTime(cf, t); f.frequency.exponentialRampToValueAtTime(Math.max(50, cf * .15), t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .004); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  const to = destFor(pos, sp.pan); s.connect(f); f.connect(g); g.connect(to); s.start(t, Math.random(), dur);
  if (cutoff <= 1600 && dur >= .25) {   // the weight a blast has in the chest: a falling sine beneath the noise
    const o = AC.createOscillator(), og = AC.createGain(), sd = Math.min(dur, .55);
    o.type = 'sine'; o.frequency.setValueAtTime(cutoff < 400 ? 62 : 85, t); o.frequency.exponentialRampToValueAtTime(34, t + sd);
    og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(v * .5, t + .006); og.gain.exponentialRampToValueAtTime(.001, t + sd);
    o.connect(og); og.connect(to); o.start(t); o.stop(t + sd + .02);
  }
}

export function boomThrottled(vol, cutoff, dur, ms = 70, pos = null, rolloff = 0.06) {
  const now = performance.now();
  if (now - lastBoom > ms) { lastBoom = now; boom(vol, cutoff, dur, pos, rolloff); }
}

// ───────────────────────── recorded sounds
// Made with ElevenLabs sound effects and kept in snd/. They load once the audio starts. Until one has arrived, and if it
// never does, the synthesis in this file plays in its place: sample() says whether it took the sound.
const SND = ['boom1', 'boom2', 'blast', 'shotgun', 'rocket', 'hit_conc', 'hit_steel', 'hit_wood', 'glass', 'rubble', 'collapse', 'creak', 'zom1', 'zom2', 'zom3', 'zom_bite', 'flesh', 'gore', 'mg', 'mg2', 'ric', 'step_d1', 'step_d2', 'step_c1', 'step_c2', 'land', 'horn', 'nuke', 'place', 'slam_a', 'slam_b', 'chunk_a', 'chunk_b', 'clatter_a', 'clatter_b', 'clang', 'crunch', 'ui_tick', 'ui_open', 'ui_toggle', 'ui_deny', 'confirm', 'beep', 'equip', 'radio', 'alert', 'chain', 'pump', 'lock_warn', 'thunder', 'rail_fall', 'quake', 'plasma', 'slicer', 'launch', 'implode'];
// One gain per clip, measured, not guessed: the loudness an ear would report (K-weighted, as in ITU-R BS.1770) of a
// single sound's loudest eighth of a second, or of a bed's or a track's whole length, brought to one figure for each of
// the three kinds and held back where that would push the clip past full scale. A clip not listed is matched by its peak.
const GAIN = { slam_a: .91, slam_b: .65, chunk_a: .84, chunk_b: .74, clatter_a: 1.95, clatter_b: .82, clang: .48, crunch: .54, beam: 1.28, blast: 2.81, bomb_whistle: 1.08, boom1: 1.45, boom2: 1.96, brute_punch: 1.49, charge_plant: 1.19, collapse: .89, creak: 7.93, death: .51, dread: 1.39, fire: 4.9, flare: 7.61, flesh: .88, flyby: 1.42, fuel_boom: .84, glass: .96, gore: 1.89, hit_conc: 4.77, hit_steel: 1.29, hit_wood: .75, hole_open: 1.17, horn: 2.65, hose: 6.69, jet: 13.01, land: 1.48, lose: 1.35, meteor: .86, mg: 7.1, mg2: 10.91, missile: .61, music: .72, music_calm: .79, music_fight: .93, music_menu: .79, nuke: .89, nuke_siren: .44, orbital_charge: 1.83, place: .91, ric: 1.21, rifle: 13.57, rocket: .67, rubble: .89, shotgun: 3.06, step_c1: 3.72, step_c2: 2.82, step_d1: 3.23, step_d2: 4.94, tank_loop: .67, tank_shot: 2.02, titan_roar: .7, wave_clear: 1.49, win: .86, wind: 27.08, zom1: .61, zom2: .84, zom3: .64, zom_bite: .57, ui_tick: 1.34, ui_open: 0.47, ui_toggle: 1.36, ui_deny: 0.62, confirm: 0.55, radio: 0.77, alert: 0.62, beep: 0.25, lock_warn: 0.33, equip: 1.17, thunder: 0.46, rail_fall: 0.48, quake: 0.58, plasma: 0.76, slicer: 0.62, titan_step: 0.86, titan_beam: 0.67, bomb_release: 0.46, dive: 0.71, pump: 0.95, launch: 0.54, implode: 0.76, chain: 0.72 };
const LATE = new Set(['flyby', 'bomb_whistle', 'meteor', 'orbital_charge', 'hole_open', 'charge_plant', 'tank_shot', 'fuel_boom', 'death', 'wave_clear', 'win', 'lose', 'brute_punch', 'titan_roar', 'missile', 'flare', 'nuke_siren', 'titan_step', 'titan_beam', 'bomb_release', 'dive']);   // these are fetched the first time each is asked for; until one arrives, whatever played before it does
const LOOP = ['wind', 'fire', 'jet', 'beam', 'dread'];   // beds that play round and round, silent until the game raises them
const smp = {}, smpAt = {}, lp = {}, asked = {};
function loadSamples() { for (const n of SND) loadOne(n); for (const n of LOOP) loadLoop(n); }
function want(n) { if (LATE.has(n) && !asked[n]) loadOne(n); }
function loadOne(n) {
  asked[n] = 1;
  fetch(new URL(`../snd/${n}.mp3`, import.meta.url)).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status)).then(b => AC.decodeAudioData(b)).then(b => {
    const d = b.getChannelData(0); let pk = 0, i0 = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > pk) pk = a; }
    while (i0 < d.length && Math.abs(d[i0]) < pk * .03) i0++;   // the silence in front is skipped, and every clip is brought to the same peak
    smp[n] = { b, t0: Math.max(0, i0 / b.sampleRate - .004), k: GAIN[n] || (pk > .01 ? .9 / pk : 1) };
  }).catch(() => {});
}
function loadLoop(n) {   // a bed that is not in LOOP is fetched the first time something raises it
  asked[n] = 1;
  fetch(new URL(`../snd/${n}.mp3`, import.meta.url)).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status)).then(b => AC.decodeAudioData(b)).then(b => {
    const d = b.getChannelData(0); let pk = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > pk) pk = a; }
    const s = AC.createBufferSource(), g = AC.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(OUT); s.start();
    lp[n] = { g: g.gain, r: s.playbackRate, k: GAIN[n] || (pk > .002 ? .9 / pk : 1), v: 0, q: 1 };
  }).catch(() => {});
}
export function loop(n, v, tc = .4, rate = 1) {   // sets a bed's level (0 to 1) and speed; false until its recording has arrived
  const L = lp[n]; if (!AC) return false;
  if (!L) { if (v > 0 && !asked[n]) loadLoop(n); return false; }
  if (Math.abs(v - L.v) > .004 || (!v && L.v)) L.g.setTargetAtTime((L.v = v) * L.k, AC.currentTime, tc);
  if (Math.abs(rate - L.q) > .01) L.r.setTargetAtTime(L.q = rate, AC.currentTime, .2);
  return true;
}
const DRY = new Set(['ui_tick', 'ui_open', 'ui_toggle', 'ui_deny', 'confirm', 'beep', 'chain', 'equip', 'radio', 'alert', 'lock_warn']);
// An interface cue: dry, at its own pitch every time. Until its recording has arrived the synthesis given plays instead.
export function cue(n, vol = 1, fallback = null, rate = 1, gap = 40) { if (!sample(n, vol, null, 0, rate, gap, true) && fallback) fallback(); }
export const sampled = n => { if (AC && !smp[n]) want(n); return !!smp[n]; };
export function sample(n, vol = 1, pos = null, rolloff = 0.05, rate = 1, gap = 0, steady = false, len = 0) {   // gap: milliseconds before the same clip may start again. steady: at exactly this rate, as the rounds of one burst are. len: seconds of the clip to play, fading out over the second half
  const m = smp[n]; if (!AC) return false; if (!m) { want(n); return false; }
  const now = performance.now(); if (now - (smpAt[n] || 0) < gap) return true;
  ensureRunning();
  const sp = spatialParams(pos, rolloff); let v = vol * sp.gain, cut = pos && sp.dist > 8 ? Math.max(900, 14000 / (1 + sp.dist * .05)) : 0;   // far off, a sound loses its top end
  if (!Number.isFinite(v) || v < .004) return true;
  if (pos && hidden(pos, sp.dist)) { const shot = n === 'mg' || n === 'mg2'; v *= shot ? .7 : .5; cut = Math.min(cut || 20000, shot ? 2800 : 1100); }   // and behind a wall it is dull and half as loud, though a gunshot carries round a corner better than a voice does
  smpAt[n] = now;
  const s = AC.createBufferSource(), g = AC.createGain(); s.buffer = m.b; s.playbackRate.value = steady ? rate : rate * (.93 + Math.random() * .14); g.gain.value = Math.min(1.5, v) * m.k;
  let to = destFor(pos, sp.pan); if (cut) { const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; f.connect(to); to = f; }
  s.connect(g); g.connect(to); if (pos || !DRY.has(n)) g.connect(revIn);   // the interface's own sounds are heard in your ear, not in the room
  s.start(pos && sp.dist > 4 ? AC.currentTime + Math.min(1.5, sp.dist / 343) : 0, m.t0);   // a blast a long way off arrives after the sight of it
  if (len) { const t = AC.currentTime; g.gain.setValueAtTime(g.gain.value, t + len * .5); g.gain.linearRampToValueAtTime(0, t + len); s.stop(t + len + .02); }
  return true;
}
// A voice out in the world. It falls away with distance far faster than a blast does and loses its top end as it goes,
// and only so many may sound at once: a crowd is then a few voices near you and a murmur beyond, not a wall of them.
const voices = [];
export function voice(n, vol, pos, rate = 1, most = 2) {
  const m = smp[n]; if (!AC) return false; if (!m) { want(n); return false; }
  ensureRunning();
  const now = AC.currentTime; for (let i = voices.length - 1; i >= 0; i--) if (voices[i] <= now) voices.splice(i, 1);
  const sp = spatialParams(pos, 0), d = sp.dist, wall = hidden(pos, d), v = vol / (1 + (d / 7) ** 2) * (wall ? .45 : 1);
  if (voices.length >= most || v < .012) return true;
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = m.b; s.playbackRate.value = rate;
  f.type = 'lowpass'; f.frequency.value = Math.min(wall ? 900 : 20000, Math.max(600, 9000 / (1 + d / 9))); g.gain.value = Math.min(1.2, v) * m.k;
  s.connect(f); f.connect(g); g.connect(destFor(pos, sp.pan)); g.connect(revIn); s.start(0, m.t0); voices.push(now + (m.b.duration - m.t0) / rate * .8); return true;
}

// Automatic fire. Each round starts on the audio clock a steady `per` seconds after the one before, whatever the frames
// did, at one pitch. The beat is counted from the burst's first round, so a late frame makes one round late and not
// every round after it. The round before is eased down a little as the next starts, never cut off.
let autoAt = 0, autoG = null;
export function auto(n, vol, per) {
  const m = smp[n]; if (!AC || !m) return false;
  ensureRunning();
  const now = AC.currentTime; let due = autoAt + per; if (due < now - per || due > now + per) due = now;   // too far off the beat: a new burst begins
  const t = Math.max(now, due);
  if (autoG) autoG.setTargetAtTime(vol * m.k * .6, t, .04);
  const s = AC.createBufferSource(), g = AC.createGain(); s.buffer = m.b; s.playbackRate.value = .985 + Math.random() * .03; g.gain.value = vol * m.k;
  s.connect(g); g.connect(OUT); g.connect(revIn); s.start(t, m.t0); autoAt = due; autoG = g.gain; return true;
}

// ───────────────────────── music
// One track at a time, fetched when it is first wanted and let go when another takes over, so only one is ever held
// decoded. It goes straight to the master level and not through the limiter, so a blast does not pump it. A track is
// played in passes, each beginning under the last three seconds of the one before, so there is no seam and a track
// that fades out at its end never reaches the fade. PART says which stretch of each goes round (the rest is its intro).
const PART = { music: [0, 90], music_menu: [21, 84], music_calm: [0, 84], music_fight: [0, 89.9] };
const mus = { name: '', b: null, g: null, v: 0, k: 1, tm: 0, busy: false, bad: {} };
function musPass(b, g, from, to, first) {
  const s = AC.createBufferSource(), e = AC.createGain(), t = AC.currentTime, len = to - from;
  s.buffer = b; e.gain.setValueAtTime(first ? 1 : 0, t); e.gain.linearRampToValueAtTime(1, t + 3); e.gain.setValueAtTime(1, t + len - 3); e.gain.linearRampToValueAtTime(0, t + len);
  s.connect(e); e.connect(g); s.start(t, from, len); s.onended = () => { s.disconnect(); e.disconnect(); };
  mus.tm = setTimeout(() => { if (mus.g === g) musPass(b, g, (PART[mus.name] || [0])[0], to, false); }, (len - 3) * 1000);
}
export function music(name, vol = .2) {   // '' for none
  if (!AC) return;
  if (mus.bad[name]) name = '';
  if (mus.busy) { mus.next={name,vol}; return; }
  if (name === mus.name) { if (mus.g && Math.abs(vol - mus.v) > .01) mus.g.gain.setTargetAtTime((mus.v = vol) * mus.k, AC.currentTime, 1); return; }
  if (mus.g) { const g = mus.g; clearTimeout(mus.tm); g.gain.setTargetAtTime(0, AC.currentTime, .5); setTimeout(() => g.disconnect(), 2500); mus.g = mus.b = null; }
  mus.name = name; mus.v = 0; if (!name) return;
  mus.busy = true;
  fetch(new URL(`../snd/${name}.mp3`, import.meta.url)).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status)).then(b => AC.decodeAudioData(b)).then(b => {
    const d = b.getChannelData(0); let pk = 0; for (let i = 0; i < d.length; i += 5) { const a = Math.abs(d[i]); if (a > pk) pk = a; }
    const g = AC.createGain(); g.gain.value = 0; g.connect(masterG);
    mus.b = b; mus.g = g; mus.k = GAIN[name] || (pk > .01 ? .9 / pk : 1); mus.busy = false; musPass(b, g, 0, Math.min(b.duration, (PART[name] || [0, 1e9])[1]), true);
    g.gain.setTargetAtTime((mus.v=vol)*mus.k,AC.currentTime,.3);
  }).catch(() => { mus.busy = false; mus.bad[name] = 1; mus.name = ''; }).finally(()=>{
    const next=mus.next;mus.next=null;
    if(next)music(next.name,next.vol);
  });
}

function matFamily(m) {
  if (m === GLASS) return 'glass';
  if (m === STEEL) return 'steel';
  if (m === WOOD) return 'wood';
  if (m === CONC || m === BRICK || m === RUB) return 'masonry';
  return null;
}

export function playMatImpact(matId, count = 1, pos = null, intensity = 1) {
  if (!AC || !Number.isFinite(count) || count <= 0 || !Number.isFinite(intensity)) return;
  ensureRunning();
  const fam = matFamily(matId);
  if (!fam) return;
  const now = performance.now();
  if (now - matCool[fam] < MAT_CD[fam]) return;
  const sp = spatialParams(pos, 0.055);
  const scale = clampv(intensity * (0.45 + Math.min(1, Math.log10(count + 1) * 0.55)), 0.15, 1.2) * sp.gain;
  if (!Number.isFinite(scale) || scale < 0.015) return;
  matCool[fam] = now;
  lastMat = fam;
  matEvents[fam]++;
  if (sample(fam === 'glass' ? 'glass' : fam === 'steel' ? 'hit_steel' : fam === 'wood' ? 'hit_wood' : 'hit_conc', scale * .55, pos, 0, 1, 120)) return;

  const t = AC.currentTime, dest = destFor(pos, sp.pan);
  if (fam === 'glass') {
    const dur = 0.16 + Math.min(0.16, count * 0.004);
    const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = 'highpass';
    f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(1800, t + dur);
    g.gain.setValueAtTime(0.22 * scale, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random(), dur);
    const pings = count > 6 ? 3 : 2;
    for (let k = 0; k < pings; k++) {
      const st = t + k * (0.022 + Math.random() * 0.018), pd = 0.07 + Math.random() * 0.07;
      const o = AC.createOscillator(), og = AC.createGain();
      const f0 = 2300 + Math.random() * 3200;
      o.type = k & 1 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(f0, st); o.frequency.exponentialRampToValueAtTime(f0 * 0.88, st + pd);
      og.gain.setValueAtTime(0.06 * scale, st); og.gain.exponentialRampToValueAtTime(0.001, st + pd);
      o.connect(og); og.connect(dest); o.start(st); o.stop(st + pd);
    }
  } else if (fam === 'steel') {
    const jitter = 0.9 + Math.random() * 0.2;
    const freqs = [420 * jitter, 1180 * jitter, 2310 * jitter];
    const amps = [0.09, 0.07, 0.045];
    const durs = [0.34, 0.26, 0.19];
    for (let k = 0; k < 3; k++) {
      const o = AC.createOscillator(), og = AC.createGain();
      o.type = k === 1 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(freqs[k], t); o.frequency.exponentialRampToValueAtTime(freqs[k] * 0.96, t + durs[k]);
      og.gain.setValueAtTime(amps[k] * scale, t); og.gain.exponentialRampToValueAtTime(0.001, t + durs[k]);
      o.connect(og); og.connect(dest); o.start(t); o.stop(t + durs[k]);
    }
    const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.value = 1600 * jitter; f.Q.value = 3;
    g.gain.setValueAtTime(0.16 * scale, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random(), 0.065);
  } else if (fam === 'wood') {
    const o = AC.createOscillator(), og = AC.createGain(), wd = 0.09 + Math.random() * 0.05;
    const f0 = 240 + Math.random() * 60;
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(105 + Math.random() * 25, t + wd);
    og.gain.setValueAtTime(0.18 * scale, t); og.gain.exponentialRampToValueAtTime(0.001, t + wd);
    o.connect(og); og.connect(dest); o.start(t); o.stop(t + wd);
    const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(), nd = 0.11 + Math.random() * 0.07;
    s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.value = 600 + Math.random() * 140; f.Q.value = 2.2;
    g.gain.setValueAtTime(0.18 * scale, t); g.gain.exponentialRampToValueAtTime(0.001, t + nd);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random(), nd);
  } else {
    const nd = 0.14 + Math.min(0.14, count * 0.004);
    const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = 'lowpass';
    f.frequency.setValueAtTime(920, t); f.frequency.exponentialRampToValueAtTime(180, t + nd);
    g.gain.setValueAtTime(0.22 * scale, t); g.gain.exponentialRampToValueAtTime(0.001, t + nd);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random(), nd);
    const o = AC.createOscillator(), og = AC.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(122 + Math.random() * 20, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.11);
    og.gain.setValueAtTime(0.14 * scale, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    o.connect(og); og.connect(dest); o.start(t); o.stop(t + 0.11);
  }
}

// A falling piece coming down on the ground, on what stands or on another piece. e is how heavy the blow is (0 to 1):
// a clatter of fragments, a block, or a slab, two takes of each played turn about; steel rings; and two big pieces
// meeting in the air crunch. The more there is of it the lower it sounds. False if there is no recording for it (glass,
// wood, or the clip has not arrived), when the caller plays what it did before.
let slamAt = 0, slamAB = 0;
export function playSlam(matId, e, pos, mass, crunch) {
  if (!AC) return false;
  const fam = matFamily(matId); if (fam !== 'masonry' && fam !== 'steel') return false;
  const ab = (slamAB ^= 1) ? '_a' : '_b', n = crunch ? 'crunch' : fam === 'steel' ? 'clang' : e > .55 ? 'slam' + ab : e > .2 ? 'chunk' + ab : 'clatter' + ab;
  if (!smp[n]) return false;
  const now = performance.now(); if (now - slamAt < 150) return true;   // a building coming down is a run of these, not all of them at once
  slamAt = now;
  return sample(n, .3 + .6 * e, pos, .04, clampv(1.3 - .11 * Math.log10(mass + 10), .78, 1.1), crunch ? 900 : e > .55 ? 400 : 0);
}

export function playMatBatch(counts, pos = null, intensity = 1) {
  if (!AC || !counts) return;
  const g = counts[GLASS], st = counts[STEEL], w = counts[WOOD], ma = counts[CONC] + counts[BRICK] + counts[RUB];
  if (g > 0) playMatImpact(GLASS, g, pos, intensity);
  if (st > 0) playMatImpact(STEEL, st, pos, intensity);
  if (w > 0) playMatImpact(WOOD, w, pos, intensity);
  if (ma > 0) playMatImpact(CONC, ma, pos, intensity);
}

export function playGroan(load, pos = null) {
  if (!AC || !groanG || !Number.isFinite(load)) return;
  ensureRunning();
  const sp = spatialParams(pos, 0.04);
  if (sp.gain < 0.03) return;
  const stress = clampv((load - 0.65) / 0.35, 0.15, 1);
  const amp = stress * 0.22 * sp.gain;
  if (!Number.isFinite(amp) || amp < 0.004) return;
  const t = AC.currentTime + Math.min(1.5,sp.dist/343), dur = 0.95 + Math.random() * 0.55;
  groanG.gain.cancelScheduledValues(t);
  groanG.gain.setValueAtTime(1, t);
  groanCount++;

  if (sample('creak', stress * .5, pos, 0.04, .75 + Math.random() * .4, 1200)) return;
  const dest = destFor(pos, sp.pan, groanG);
  const o = AC.createOscillator(), f = AC.createBiquadFilter(), g = AC.createGain();
  const f0 = 62 + Math.random() * 32;
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f0 * (0.72 + Math.random() * 0.1), t + dur);
  f.type = 'bandpass'; f.frequency.setValueAtTime(145 + stress * 105, t); f.Q.value = 4.2;
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(amp, t + 0.09);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(f); f.connect(g); g.connect(dest); o.start(t); o.stop(t + dur);

  const s = AC.createBufferSource(), nf = AC.createBiquadFilter(), ng = AC.createGain();
  s.buffer = noiseBuf; s.loop = true;
  nf.type = 'bandpass'; nf.frequency.value = 210 + stress * 120; nf.Q.value = 3.5;
  ng.gain.setValueAtTime(0.001, t);
  ng.gain.linearRampToValueAtTime(amp * 0.35, t + 0.12);
  ng.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(nf); nf.connect(ng); ng.connect(dest); s.start(t, Math.random(), dur);
}

export function silenceLoops() {
  if (!AC) return;
  const t = AC.currentTime;
  engG.setTargetAtTime(0, t, .05);
  humG.setTargetAtTime(0, t, .05);
  for (const n in lp) loop(n, 0, .05);
  if (groanG) {
    groanG.gain.cancelScheduledValues(t);
    groanG.gain.setTargetAtTime(0, t, .04);
  }
}

export function setEngGain(v, tc = .15) {   // the jet: its recording, turning faster with the speed, or the noise bed until that has arrived
  if (AC && engG) engG.setTargetAtTime(loop('jet', Math.min(.8, v), tc, .8 + v * .45) ? 0 : v, AC.currentTime, tc);
}

export function setHumGain(v, tc = .05) {
  if (AC && humG) humG.setTargetAtTime(loop('beam', v * .7, tc) ? 0 : v, AC.currentTime, tc);
}

export function getAudioInfo() {
  return {
    ready: !!AC,
    state: AC ? AC.state : null,
    gain: masterG ? masterG.gain.value : null,
    lastPan,
    lastDist,
    voices: voices.length,
    ear: [+ear.x.toFixed(1), +ear.y.toFixed(1), +ear.z.toFixed(1), +ear.in.toFixed(2)],
    music: [mus.name, +mus.v.toFixed(2), !!mus.g],
    lastMat,
    samples: Object.fromEntries(Object.entries(smp).map(([n, m]) => [n, [+m.b.duration.toFixed(2), +m.t0.toFixed(3), +m.k.toFixed(2)]])),
    loops: Object.fromEntries(Object.entries(lp).map(([n, L]) => [n, [+L.v.toFixed(3), +L.k.toFixed(1), +L.q.toFixed(2)]])),
    matEvents: { ...matEvents },
    groanCount,
    groanPos: { load: S.peakLoad, x: S.groanX, y: S.groanY, z: S.groanZ },
  };
}

export function captureAudio(){
  if(!masterG || !AC?.createMediaStreamDestination)return null;
  const dest=AC.createMediaStreamDestination();
  masterG.connect(dest);
  return {track:dest.stream.getAudioTracks()[0],stop:()=>masterG.disconnect(dest)};
}
