// ───────────────────────── HUD, menu, settings UI, objective/threat markers, input & touch controls
import * as THREE from 'three';
import {
  G, TOD, WEAP, WNAME, WICON, SITE_NOTE, BUILDS, SBUILDS, WAVES, NS, T_DEAD, T_NAME, AIM, clampv,
} from './constants.js';
import { S, touchUI, settings, pl, keys, mission, hero, build, cool, save, hooks } from './state.js';
import { camera, cv, setTod, initPost, stressU, R } from './render.js';
import { applyVolume, audioInit, tone, cue, silenceLoops } from './audio.js';
import { LS, LG, matter } from './world.js';
import { getPc } from './fx.js';
import { chunks } from './physics.js';
import { SCENES, CAMP, stressAllowed, SKI, SKMODES, SKDIFF, SKRIDE, ACTV, PREFAB, GARR } from './buildings.js';
import { ACTS } from './story.js';
import { toggleDeck, UB_SITES, UB_BATTLE } from './deck.js';
import { endCine, toggleReplay, VIEWS } from './cinema.js';
import { charges, plantCharge, detonate, fire } from './weapons.js';
import { jet, boardJet, jetRoll, jetNuke, bruteToggle, brutePress, tankToggle } from './vehicles.js';
import { titan, titanSpawn, eng, engineer } from './ai.js';
import { vehicles, sapM, nP, getNpcN, buildToggle, buildPlace, sandNext, sandClear, sandUndo, sandShare, sandFight, dropFlare, mates, squad, squadOrder } from './mission.js';

const hudQ = id => document.getElementById(id);
const startEl = hudQ('start');
const altEl = hudQ('talt'), fireEl = hudQ('tfire'), tactEl = hudQ('tact'), swapEl = hudQ('tswap'), wnameEl = hudQ('wname');
const barEl = hudQ('bar'), msgEl = hudQ('msg');
const pillEl = hudQ('pill'), hSceneEl = hudQ('hScene'), hFillEl = document.querySelector('#hLoad s'), hPctEl = hudQ('hPct'), hStressEl = hudQ('hStress'), hChEl = hudQ('hCh'), hMoreEl = hudQ('hMore');
const markersEl = hudQ('markers'), hudEl = hudQ('hud');
const hullEl = hudQ('hHull'), objEl = hudQ('hObj'), bossEl = hudQ('boss'), bossFillEl = bossEl.querySelector('s'), bossTxtEl = bossEl.querySelector('span'), noteEl = hudQ('note'), oCineEl = hudQ('oCine');
const scenesEl = hudQ('scenes'), ledeEl = hudQ('lede'), storyEl = hudQ('story'), tabEl = hudQ('tabs');
const setsEl = hudQ('sets'), sSensEl = hudQ('sSens'), sSensVEl = hudQ('sSensV'), sInvYEl = hudQ('sInvY'), sVolEl = hudQ('sVol'), sVolVEl = hudQ('sVolV'), sMuteEl = hudQ('sMute');

// ───────────────────────── announcements
export function say(s, t = 2.6) { msgEl.textContent = s; msgEl.style.opacity = 1; S.msgT = t; }

export function setStressView(on, silent = true) {
  const next = !!(on && stressAllowed());
  S.stressView = next;
  stressU.value = next ? 1 : 0;
  if (!silent) say('STRESS VIEW ' + (next ? 'ON' : 'OFF'), 1.4);
  drawHud();
  return next;
}

// ───────────────────────── pause & input helpers
export const active = () => S.freeLook || document.pointerLockElement === cv;
export const isPaused = () => startEl.style.display !== 'none';
export function clearInput() { for (const k in keys) keys[k] = false; S.firing = S.ads = false; S.tF = S.tS = 0; S.tHold = false; S.setsDrag = build.hold = false; build.tap = null; S.clearTouch(); wheelClose(false); }
export function showStart() { startEl.style.display = 'grid'; onPause(); }
export function onPause() { showPage('play'); refreshBrief(); clearInput(); clearTimeout(tabT); tabT = 0; silenceLoops(); if (S.replay) toggleReplay(); }
addEventListener('blur', () => { if (!touchUI) clearInput(); });   // a keyboard loses its key-ups when the window loses focus; on a phone this fired the stick could be dropped mid-drag
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  if (active()) {
    S.freeLook = false;
    if (document.pointerLockElement) document.exitPointerLock();
    startEl.style.display = 'grid'; onPause();
  } else clearInput();
});

export function grab() {
  if (S.setsDrag) return;
  audioInit(); if (active()) return;
  if (mission.over) { hooks.reset(); drawMenu(); }   // Start after a result flies the mission again
  if (touchUI) { S.freeLook = true; startEl.style.display = 'none'; return; }
  const fail = () => { S.freeLook = true; startEl.style.display = 'none'; };
  try { const p = cv.requestPointerLock(); if (p && p.catch) p.catch(fail); } catch (e) { fail(); }
}

hudQ('go').addEventListener('click', grab);
cv.addEventListener('click', grab);
document.addEventListener('pointerlockerror', () => { S.freeLook = true; startEl.style.display = 'none'; });
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement === cv) S.freeLook = false; const on = active(); startEl.style.display = on ? 'none' : 'grid'; if (!on) onPause(); else S.firing = false; });
document.addEventListener('mousemove', e => {
  if (!active() || S.deck) return;
  if (S.wheel) { wheelAim(wh.x + e.movementX, wh.y + e.movementY); return; }
  const k = .0022 * settings.sens * (1 - .45 * S.adsT);
  pl.yaw -= e.movementX * k;
  const p0 = pl.pitch; pl.pitch = clampv(pl.pitch - e.movementY * k * (settings.invY ? -1 : 1), -1.5, 1.5); if (pl.pitch < p0) S.kick = Math.max(0, S.kick - (p0 - pl.pitch));   // pulling down against the climb is not given back twice
});

export function press(btn) {   // primary (0) or secondary (2) fire, from the mouse or the touch buttons
  if (mission.dc) return;
  if (build.on) { if (btn === 0) buildPlace(); else buildToggle(); return; }
  if (S.mode === 'brute') { brutePress(btn); return; }
  if (S.mode === 'tank') { if (btn === 0) S.firing = true; return; }
  if (S.mode === 'jet') { if (btn === 0) S.firing = true; else if (btn === 2) jetNuke(); return; }
  if (S.weapon === 0) {
    if (mission.on && mission.c && !mission.c.w.includes(0)) { say('NOT ON THIS JOB', 1); return; }   // a job that allows no weapon at all leaves the hammer in your hand, but not to swing
    if (S.swing) return;
    if (btn === 0) S.swing = { t: 0, dur: .28, heavy: false, hit: false };
    else if (btn === 2) S.swing = { t: 0, dur: .5, heavy: true, hit: false };
  } else if (btn === 0) { S.firing = true; fire(); }
  else if (btn === 2 && AIM[S.weapon]) S.ads = touchUI ? !S.ads : true;   // what you hold comes up to the eye while the button is held; on a phone the Aim button switches it
  else if (btn === 2 && S.weapon === 9) { S.hoseKind = (S.hoseKind + 1) % 4; say('HOSE: ' + matter.kinds[S.hoseKind].toUpperCase(), 1.1); cue('ui_toggle', .3, () => tone('square', 700 + S.hoseKind * 120, 520, .05, .03), 1 + S.hoseKind * .06); drawBar(); }
}

document.addEventListener('mousedown', e => {
  if (!active() || S.deck || e.target !== cv) return;
  if (S.replay) { toggleReplay(); return; }
  if (S.cine) { endCine(); return; }
  if (e.button === 1) { e.preventDefault(); wheelOpen(); return; }
  if (S.wheel) return;
  press(e.button); if (!e.button && build.on && build.free) build.hold = true;   // in the open builder a held button paints
});
document.addEventListener('mouseup', e => { if (e.button === 1) wheelClose(true); else if (e.button === 2) S.ads = false; else S.firing = build.hold = false; });
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('pointerdown', audioInit, { once: true });   // the first touch of anything starts the sound, so the menu has its music
let wheelT = 0, tabT = 0;
document.addEventListener('wheel', e => {   // the wheel steps through the weapons you may use here (in build mode, the things you can build)
  if (!active() || S.deck || S.mode !== 'foot' || S.cine || S.replay || !e.deltaY) return;
  const now = performance.now(); if (now - wheelT < 70) return; wheelT = now;   // one step a notch, however fast the wheel spins
  cycle(e.deltaY > 0 ? 1 : -1);
}, { passive: true });
const SB11 = SBUILDS.slice(0, 11), KD = d => d > 10 ? 'Equal' : d > 9 ? 'Minus' : 'Digit' + (d + 1) % 10;
const WK = d => d > 10 ? 'W' + d : d > 9 ? 'Minus' : 'Digit' + (d + 1) % 10, WL = d => d > 10 ? '' : d > 9 ? '-' : (d + 1) % 10;   // the key, and its label, that picks weapon d: the powers past the machine gun are picked from the wheel, the row or the deck   // the key that picks the d-th thing
const BL = () => build.free ? (SCENES[S.level].sand ? SBUILDS : SB11) : BUILDS;   // what the builder offers: everything where nothing is at stake, the five paid things in a defence
function cycle(dir) {   // the next weapon you may use here, or in build mode the next thing to build
  const job = mission.on && mission.c;
  if (build.on) { const n = BL().length, d = (build.item + dir + n) % n; command(KD(d)); return; }
  for (let k = 1, n = WEAP.length; k < n; k++) { const d = order[(order.indexOf(S.weapon) + dir * k + n) % n]; if (!job || job.w.includes(d)) { command(WK(d)); return; } }
}
document.addEventListener('keydown', e => {
  if(document.body.classList.contains('inSpace'))return;
  if (e.target && e.target.tagName === 'INPUT') { if (e.code === 'Escape') e.target.blur(); return; }
  if (isPaused()) {
    if (e.repeat) return;
    if (/^Digit/.test(e.code) && !hudQ('play').hidden) command(e.code);
    if (e.code === 'Escape') {
      if (hudQ('play').hidden) showPage('play');
      else if (S.played && !mission.over) grab();
    } else if (e.code === 'Enter' && !e.target.closest?.('button,summary')) grab();
    return;
  }
  keys[e.code] = true;
  if (e.code === 'Space' || e.code === 'Tab') e.preventDefault();
  if (e.code.startsWith('Arrow')) e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'Tab') { if (!tabT) tabT = setTimeout(() => { tabT = -1; wheelOpen(); }, 170); return; }   // a tap is the hammer's strength, a hold is the weapon wheel
  command(e.code);
});
document.addEventListener('keyup', e => { keys[e.code] = false; if (isPaused()) return; if (e.code === 'Tab') { if (tabT > 0) { clearTimeout(tabT); command('Tab'); } else wheelClose(true); tabT = 0; } });

// ───────────────────────── weapon wheel
// Held open (Tab, the middle mouse button, or a finger kept on the swap button) the game slows to a crawl and the
// pointer steers a ring instead of the view; letting go takes whatever is lit. The heavy weapons share two places on
// the ring, and pushing on out through one of those fans its weapons out to choose from. In build mode the ring holds
// the things you can build.
const wheelEl = hudQ('wheel'), wbodyEl = hudQ('wbody'), wdotEl = hudQ('wdot');
const groups = [['Tools',0,9],['Firearms',8,10],['Heavy',1,2],['Energy',7,4],['Cataclysm',3,5,6],['Powers',11,12,13,14,15]];
const order = groups.flatMap(([, ...ids]) => ids);
const WSLOT = [0,9,8,10,1,2,[7,4],[3,5,6],[11,15,14],[12,13]], wsub = {}, wh = { on: false, x: 0, y: 0, slot: 0, list: WSLOT, n: 8, span: .7854 };
const arc = (r0, r1, a0, a1) => { const p = (r, a) => (r * Math.cos(a)).toFixed(1) + ' ' + (r * Math.sin(a)).toFixed(1); return `M${p(r0, a0)}L${p(r1, a0)}A${r1} ${r1} 0 0 1 ${p(r1, a1)}L${p(r0, a1)}A${r0} ${r0} 0 0 0 ${p(r0, a0)}Z`; };
const wAt = (r, a) => `left:${(50 + r * Math.cos(a) / 4).toFixed(2)}%;top:${(50 + r * Math.sin(a) / 4).toFixed(2)}%`;
const wOff = it => build.on ? !build.free && mission.cash < BUILDS[it].cost : !!(mission.on && mission.c) && !mission.c.w.includes(it);
function wheelDraw() {
  const n = wh.n, sp = wh.span, far = Math.hypot(wh.x, wh.y) > 134; let h = '<svg viewBox="-200 -200 400 400">', ic = '', name = '', note = '';
  for (let k = 0; k < n; k++) {
    const s = wh.list[k], grp = s.length, a = -1.5708 + k * sp, it = grp ? s[wsub[k] || 0] : s, on = k === wh.slot, off = wOff(it), cd = build.on ? 0 : cool[it];
    h += `<path class="seg${on ? ' on' : ''}${off ? ' off' : ''}" d="${arc(60, 130, a - sp / 2 + .025, a + sp / 2 - .025)}"/>`;
    ic += `<span class="wi${on ? ' on' : ''}${off ? ' off' : ''}" style="${wAt(96, a)}">${ICON[build.on ? BL()[it].icon : WICON[it]]}${grp ? `<u>${grp}</u>` : ''}${cd > .5 ? `<em>${Math.ceil(cd)}</em>` : build.on && !build.free ? `<em>${BUILDS[it].cost}</em>` : ''}</span>`;
    if (on) {
      name = build.on ? BL()[it].name : WNAME[it];
      note = off ? (build.on ? 'Not enough cash' : 'Not on this job') : cd > .5 ? 'Ready in ' + Math.ceil(cd) + ' s' : grp && !far ? 'Push out for more' : build.on ? (build.free ? 'Pick it again for the next size' : 'Costs ' + BUILDS[it].cost) : it > 10 ? 'From the wheel or the row' : it > 9 ? 'Key -' : 'Key ' + (it + 1) % 10;
      if (grp) s.forEach((w, j) => {
        const b = a + (j - (grp - 1) / 2) * .46, o2 = w === it;
        h += `<path class="seg${o2 ? ' on' : ''}${wOff(w) ? ' off' : ''}" d="${arc(136, 196, b - .215, b + .215)}"/>`; ic += `<span class="wi${o2 ? ' on' : ''}${wOff(w) ? ' off' : ''}" style="${wAt(166, b)}">${ICON[WICON[w]]}${cool[w] > .5 ? `<em>${Math.ceil(cool[w])}</em>` : ''}</span>`;
      });
    }
  }
  wbodyEl.innerHTML = h + '</svg>' + ic + `<div id="wmid"><b>${name}</b><span>${note}</span></div>`;
}
function wheelOpen() {
  if (wh.on || !active() || S.mode !== 'foot' || S.cine || S.replay) return;
  const cur = build.on ? build.item : S.weapon;
  wh.list = build.on ? BL().map((b, i) => i) : WSLOT; wh.n = wh.list.length; wh.span = 6.2832 / wh.n; wh.x = wh.y = 0; wh.slot = 0;
  wh.list.forEach((s, k) => { if (s === cur) wh.slot = k; else if (s.length && s.includes(cur)) { wh.slot = k; wsub[k] = s.indexOf(cur); } });
  wh.on = S.wheel = true; S.firing = S.ads = false; wdotEl.style.transform = ''; wheelDraw(); wheelEl.hidden = false; document.body.classList.add('wheel'); cue('ui_open', .3, () => tone('sine', 520, 260, .12, .03));
}
function wheelAim(x, y) {   // where the pointer is, in the wheel's own units (it is 400 across)
  let m = Math.hypot(x, y); if (m > 185) { x *= 185 / m; y *= 185 / m; m = 185; }
  const far0 = Math.hypot(wh.x, wh.y) > 134; wh.x = x; wh.y = y; const k = wheelEl.clientWidth / 400; wdotEl.style.transform = `translate(${(x * k).toFixed(1)}px,${(y * k).toFixed(1)}px)`;
  if (m < 30) return;
  const a = Math.atan2(y, x), cur = wh.list[wh.slot]; let slot = wh.slot, sub = wsub[slot] || 0;
  if (m > 134 && cur.length) { const d = a + 1.5708 - slot * wh.span; sub = clampv(Math.round(Math.atan2(Math.sin(d), Math.cos(d)) / .46 + (cur.length - 1) / 2), 0, cur.length - 1); }   // out in the fan: which of its weapons
  else { slot = Math.floor((((a + 1.5708 + wh.span / 2) / 6.2832) % 1 + 1) % 1 * wh.n); sub = wsub[slot] || 0; }
  if (slot === wh.slot && sub === (wsub[slot] || 0) && far0 === m > 134) return;
  if (slot !== wh.slot || sub !== (wsub[slot] || 0)) cue('ui_tick', .22, () => tone('sine', 1500, 1300, .025, .02), 1, 25);
  wh.slot = slot; if (wh.list[slot].length) wsub[slot] = sub; wheelDraw();
}
function wheelClose(take) {
  if (!wh.on) return;
  wh.on = S.wheel = false; wheelEl.hidden = true; document.body.classList.remove('wheel');
  const s = wh.list[wh.slot], it = s.length ? s[wsub[wh.slot] || 0] : s;
  if (take && it !== (build.on ? build.item : S.weapon)) command(build.on ? KD(it) : WK(it));
}

export function command(c) {   // one key press, from the keyboard or a touch button
  if (S.replay) { toggleReplay(); return; }
  if (S.cine) endCine();
  const on = active(), job = mission.on && mission.c;
  if (mission.dc && c !== 'Escape') return;
  if (job && on && /^Key[EQTGFHZ]$/.test(c) && !job.can.includes(c[3])) { say('NOT ON THIS JOB', 1); return; }
  if (c === 'Escape' && on) { S.freeLook = false; if (document.pointerLockElement) document.exitPointerLock(); startEl.style.display = 'grid'; onPause(); }
  else if (c === 'KeyR' && on) hooks.reset();
  else if (c === 'Tab') { if (on && S.mode === 'foot' && !S.weapon && !build.on) { S.power = S.power >= 4 ? .5 : S.power * 2; cue('ui_toggle', .3, () => tone('square', 500 + S.power * 120, 420, .05, .03), .9 + S.power * .05); } else if (on && build.on && build.free) sandNext(); }   // the hammer's strength: half, one, two, four times
  else if (c === 'KeyC') { S.autoCine = !S.autoCine; save(); say('CINEMATIC CAMERA ' + (S.autoCine ? 'ON' : 'OFF'), 1.4); }
  else if (c === 'Backquote') S.statsOn = !S.statsOn;
  else if (c === 'KeyM' && on) toggleDeck();
  else if (c === 'KeyL') { setTod(S.tod + 1); S.torch = S.tod === 2; save(); say(TOD[S.tod].name.toUpperCase(), 1.4); }   // the torch comes on with the night
  else if (c === 'KeyP' && on) { S.view = (S.view + 1) % VIEWS.length; say('VIEW: ' + VIEWS[S.view].toUpperCase(), 1.4); cue('ui_toggle', .3, () => tone('square', 700, 900, .05, .03)); drawBar(); }
  else if (c === 'KeyN' && on) { S.torch = !S.torch; say(S.torch ? 'TORCH ON' : 'TORCH OFF', 1); cue('ui_toggle', .3, () => tone('square', S.torch ? 900 : 500, 700, .04, .03), S.torch ? 1.08 : .92); }
  else if ((c === 'BracketLeft' || c === 'BracketRight') && on) hooks.setLevel((S.level % SKI + (c === 'BracketRight' ? 1 : SKI - 1)) % SKI);
  else if (/^W1[1-5]$/.test(c) && on && !build.on) {   // one of the five powers, from the wheel, the row or the deck
    const d = +c.slice(1);
    if (job && !job.w.includes(d)) say('NOT ON THIS JOB', 1);
    else { if (S.weapon !== d) { cue('equip', .45, () => tone('square', 950, 700, .04, .025)); S.drawT = .2; } S.weapon = d; S.firing = false; hooks.prefetch?.(d); }
  }
  else if (/^Digit\d$/.test(c) || c === 'Minus' || c === 'Equal' && build.on) {   // scenes while the menu is up, weapons in play (0 is the tenth, the minus key the eleventh)
    const d = c === 'Equal' ? 11 : c === 'Minus' ? 10 : (+c[5] + 9) % 10;
    if (!on) { const b = scenesEl.querySelectorAll('button')[d]; if (b && !b.disabled) b.click(); }
    else if (build.on) { if (d < BL().length) { if (build.free && build.item === d) sandNext(); else { build.item = d; cue('ui_tick', .32, () => tone('square', 950, 700, .04, .025)); } } }   // in the open builder, picking the same thing again is the next size of it
    else if (job && !job.w.includes(d)) say('NOT ON THIS JOB', 1);
    else if (d < WEAP.length) { if (touchUI && !d && !S.weapon) S.power = S.power >= 4 ? .5 : S.power * 2; if (S.weapon !== d) { cue('equip', .45, () => tone('square', 950, 700, .04, .025)); S.drawT = .2; } S.weapon = d; S.firing = false; }
  } else if (on) {
    if (c === 'KeyE') { if (S.mode === 'foot') plantCharge(); } else if (c === 'KeyQ') detonate();
    else if (c === 'KeyF') boardJet(); else if (c === 'KeyZ') tankToggle(); else if (c === 'KeyH') bruteToggle(); else if (c === 'KeyG') titanSpawn(); else if (c === 'KeyT') engineer(); else if (c === 'KeyV') toggleReplay();
    else if (c === 'KeyX') dropFlare();
    else if (c === 'KeyB' && S.mode === 'foot' && (!mission.on || mission.waves)) buildToggle();
    else if (c === 'KeyK' && build.on && build.free) sandClear();
    else if (c === 'Backspace' && build.on && build.free) sandUndo();
    else if (c === 'KeyO' && build.on && build.free) sandShare();
    else if (c === 'Enter' && S.mode === 'foot') sandFight();
    else if (c === 'KeyY') squadOrder();
    else if (c === 'KeyU') {
      if (stressAllowed()) setStressView(!S.stressView, false);
      else if (job) say('NOT ON THIS JOB', 1);
    }
    else if ((c === 'ShiftLeft' || c === 'ShiftRight') && S.mode === 'jet') jetRoll();
    else if (c === 'Space' && S.mode === 'jet') jetNuke();
  }
  drawHud();
}

// ───────────────────────── weapon dock & icons
export const iconSvg = n => ICON[n] || '';
const svg = (d, f) => `<svg viewBox="0 0 24 24"><path d="${d}"/>${f ? `<path class="f" d="${f}"/>` : ''}</svg>`;
const ICON = {
  hammer: svg('M4 20l8.5-8.5M10.5 6.5l3.5-3.5 7 7-3.5 3.5z'),
  rocket: svg('M6 18l3-8c2-4 6-6 11-6 0 5-2 9-6 11zM9 10H5.5L4 13.5M14 15v3.5L10.5 20M6 18l-3 3', 'M15 7.5a1.5 1.5 0 1 1 0 3a1.5 1.5 0 0 1 0-3z'),
  strike: svg('M12 3l1.6 6.4L21 13v2l-7-1.6-.8 4.6 2 1.2v.8H8.8v-.8l2-1.2-.8-4.6L3 15v-2l7.4-3.6z'),
  meteor: svg('M4 4l6.5 6.5M10 3l4 5M3 10l5 4', 'M15.5 11a4.5 4.5 0 1 1 0 9a4.5 4.5 0 0 1 0-9z'),
  orbit: svg('M12 2v14M8 3v7M16 3v7M6 19.5a6 2 0 1 0 12 0a6 2 0 1 0-12 0'),
  nuke: svg('M7.5 10.5a4.5 4.5 0 0 1 9 0c2 0 3.5 1 3.5 2.5S18.5 15 16.5 15h-9C5.5 15 4 14.5 4 13s1.5-2.5 3.5-2.5zM10 15v2.5c0 1.2-1 2.5-3 3.5h10c-2-1-3-2.3-3-3.5V15'),
  hole: svg('M12 3a9 9 0 0 1 9 9M12 21a9 9 0 0 1-9-9M12 6.5a5.5 5.5 0 0 1 5.5 5.5M12 17.5a5.5 5.5 0 0 1-5.5-5.5', 'M12 9.2a2.8 2.8 0 1 1 0 5.6a2.8 2.8 0 0 1 0-5.6z'),
  beams: svg('M3 8.5h3.5v7H3zM9 12h12M9 9l11-3M9 15l11 3'),
  charge: svg('M14.5 9.5L17 7M18.5 3v2M20.5 5.5h-2', 'M10 9a6 6 0 1 1 0 12a6 6 0 0 1 0-12z'),
  blow: svg('M13 2L5 13.5h5.5L9.5 22 18 10h-5.5z'),
  ai: svg('M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4', 'M10.2 10.2h3.6v3.6h-3.6z'),
  titan: svg('M6 4h12v9l-2 2.5V20H8v-4.5L6 13zM10.5 20v-2M13.5 20v-2', 'M9.5 8.3a1.4 1.4 0 1 1 0 2.8a1.4 1.4 0 0 1 0-2.8zM14.5 8.3a1.4 1.4 0 1 1 0 2.8a1.4 1.4 0 0 1 0-2.8z'),
  jet: svg('M21 3L3 10.5l6.5 2.5L12 20zM9.5 13L21 3'),
  brute: svg('M3.5 21v-5.5C3.5 12 7 10 12 10s8.5 2 8.5 5.5V21M9 21v-4M15 21v-4', 'M12 2.5a3 3 0 1 1 0 6a3 3 0 0 1 0-6z'),
  replay: svg('M11 6.5L4 12l7 5.5zM20 6.5L13 12l7 5.5z'),
  menu: svg('M4 7h16M4 12h16M4 17h16'),
  tank: svg('M2.5 14.5h19v4h-19zM6.5 14.5v-4h7.5l2 4M13 11.5h8.5'),
  build: svg('M4 20l9-9M14 4l6 6-3 3-6-6zM3 21h7'),
  block: svg('M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9'),
  grain: svg('M3 19h18l-6.5-10-3 4-2-2.5z'),
  drop: svg('M12 3c3 4.5 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 3-6.5 6-11z'),
  flame: svg('M12 3c.8 3.4 4.8 5.6 4.8 10a4.8 4.8 0 0 1-9.6 0c0-2.1 1-3.4 2.2-4.6.3 1.6 1 2.4 1.8 2.6-.4-3 .1-5.6.8-8z'),
  house: svg('M3 11.5L12 4l9 7.5M5.5 10v10h13V10M10 20v-6h4v6'),
  erase: svg('M4 4h16v16H4zM8.5 8.5l7 7M15.5 8.5l-7 7'),
  clear: svg('M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v6M14 11v6'),
  undo: svg('M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3'),
  link: svg('M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'),
  post: svg('M9.5 21V11h5v10M6 21h12M7 11h10V7H7zM15 8.5h6M12 7V3.5'),
  wall: svg('M3 7h18v11H3zM3 12.5h18M9 7v5.5M15 7v5.5M6 12.5V18M12 12.5V18M18 12.5V18'),
  mine: svg('M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2', 'M12 7.5a4.5 4.5 0 1 1 0 9a4.5 4.5 0 0 1 0-9z'),
  drum: svg('M7 4.5h10v15H7zM7 9.5h10M7 14.5h10M10.5 4.5V3h3v1.5'),
  pit: svg('M3 20h18M5.5 20v-2.5h13V20', 'M12 4c.6 2.6 3.6 4.2 3.6 7.6a3.6 3.6 0 0 1-7.2 0c0-1.6.8-2.6 1.7-3.5c.1 1.5.7 2.3 1.5 2.5c.3-2.2-.5-4.3.4-6.6z'),
  shotgun: svg('M2 9.5h13.5v3H10l-1.2 2.2H5.6l.7-2.2H2zM15.5 9.5H22M15.5 12H21M6 14.7l-1.5 4.8'),
  mg: svg('M2 9h11v3.5H2zM13 10h9M13 11.6h7M4.5 12.5l-1.2 4.5M8.5 12.5v5.5h3.2v-5.5M17 11.6l-1.5 5M17 11.6l1.5 5'),
  hose: svg('M3 16c4 0 4-7 8-7h4M15 6.5v5h4v-5z', 'M20.5 14c1 1.4 1.5 2.3 1.5 3a1.5 1.5 0 0 1-3 0c0-.7.5-1.6 1.5-3z'),
  stress: svg('M4 18h16M5 14l4.5-4.5 4 3 5-6.5', 'M18.5 5a1.5 1.5 0 1 1 0 3a1.5 1.5 0 0 1 0-3z'),
  view: svg('M3 8h3.5l1.8-2.5h7.4L17.5 8H21v11H3zM12 10.5a3 3 0 100 6 3 3 0 000-6z'),
  squad: svg('M8 11.5a3 3 0 1 0 0-6a3 3 0 0 0 0 6zM2.5 19.5v-1.2c0-2.4 2.4-3.8 5.5-3.8s5.5 1.4 5.5 3.8v1.2M16 11.5a2.7 2.7 0 1 0 0-5.4M16.5 14.6c2.9.2 5 1.5 5 3.7v1.2'),
  torch: svg('M3 9.5h9l5-3.5v12l-5-3.5H3zM19.5 9l2-1.5M19.5 12H22M19.5 15l2 1.5'),
  bolt: svg('M13.5 2L5 13h6l-1.5 9L19 10h-6.2z'),
  lance: svg('M12 2v15M9 5l3-3 3 3M8.5 21h7M10 17.5h4l1 3.5H9z'),
  quake: svg('M2 14h3l2-5 3 9 3-12 3 10 2-4h4M5 20h14'),
  plasma: svg('M12 4.5a7.5 7.5 0 1 0 .01 0M4.5 12h15M12 4.5c-2.5 2-2.5 13 0 15M12 4.5c2.5 2 2.5 13 0 15', 'M12 9.5a2.5 2.5 0 1 1 0 5a2.5 2.5 0 0 1 0-5z'),
  slice: svg('M3 17L21 7M5 9l4 9M15 4l4 9'),
  more: svg('M4 12h0', 'M5 10.4a1.6 1.6 0 1 1 0 3.2a1.6 1.6 0 0 1 0-3.2zM12 10.4a1.6 1.6 0 1 1 0 3.2a1.6 1.6 0 0 1 0-3.2zM19 10.4a1.6 1.6 0 1 1 0 3.2a1.6 1.6 0 0 1 0-3.2z'),
};
tactEl.innerHTML = [['KeyM', 'more', 'Deck'], ['KeyU', 'stress', 'Stress'], ['KeyT', 'ai', 'Engineer'], ['KeyG', 'titan', 'Titan'], ['KeyF', 'jet', 'Jet'], ['KeyH', 'brute', 'Brute'], ['KeyZ', 'tank', 'Tank'], ['KeyV', 'replay', 'Replay'], ['KeyN', 'torch', 'Torch'], ['KeyP', 'view', 'View'], ['KeyE', 'charge', 'Charge'], ['KeyQ', 'blow', 'Blow'], ['KeyY', 'squad', 'Squad'], ['KeyB', 'build', 'Build'], ['More', 'more', 'More'], ['Escape', 'menu', 'Menu']]
  .map(([k, i, t]) => `<button data-k="${k}">${ICON[i]}<span>${t}</span>${k === 'KeyQ' ? '<em></em>' : ''}</button>`).join('');
const hint = (k, t) => touchUI ? '' : `<span><kbd>${k}</kbd>${t}</span>`;
const sandName = () => { const b = SBUILDS[build.item]; return b.gar ? GARR[build.gar].name : b.pre ? PREFAB[build.kind].name : b.name + (build.size > 1 ? ' ×' + build.size : ''); };
const sandBar = () => BL().map((b, i) => `<span class="slot${i === build.item ? ' on' : ''}" data-k="${KD(i)}"><span style="display:contents${b.c && i !== build.item ? ';color:' + b.c : ''}">${ICON[b.icon]}</span><u>${i > 10 ? '=' : i > 9 ? '-' : (i + 1) % 10}</u>${i === build.item && !b.pre && !b.gar && build.size > 1 ? `<i>×${build.size}</i>` : ''}</span>`).join('')
  + (SCENES[S.level].sand ? `<span class="slot" data-k="Backspace">${ICON.undo}</span><span class="slot" data-k="KeyK">${ICON.clear}</span><span class="slot" data-k="KeyO">${ICON.link}</span><span class="slot" data-k="Enter">${ICON.blow}</span>` : '') + (touchUI ? '' : `<div class="chips">${hint('Tab', SBUILDS[build.item].pre || SBUILDS[build.item].gar ? 'Next' : 'Size')}${hint('B', 'Done')}${SCENES[S.level].sand ? hint('Bksp', 'Undo') + hint('K', 'Empty') + hint('O', 'Share') + hint('Enter', 'Fight') : ''}</div>`);

export function drawBar() {
  const jetOn = S.mode === 'jet', big = S.mode === 'brute', drv = S.mode === 'tank', cl = document.body.classList, job = mission.on && mission.c;
  cl.toggle('jet', jetOn || drv); cl.toggle('brute', big); cl.toggle('mis', mission.on && jetOn);
  altEl.textContent = build.on ? 'Done' : jetOn ? (mission.on ? 'Bomb' : 'Nuke') : big ? 'Slam' : S.weapon === 9 ? 'Next' : AIM[S.weapon] ? 'Aim' : 'Smash'; altEl.style.display = !drv && (build.on || jetOn || big || S.weapon === 0 || S.weapon === 9 || AIM[S.weapon]) ? '' : 'none'; fireEl.textContent = build.on ? 'Place' : big ? 'Punch' : 'Fire';
  { const ic = build.on ? BL()[build.item].icon : WICON[S.weapon]; if (swapEl.dataset.ic !== ic) { swapEl.dataset.ic = ic; swapEl.innerHTML = ICON[ic]; } }
  const nm = jetOn || big || drv ? '' : build.on ? (build.free ? sandName() : BUILDS[build.item].name) : S.weapon === 9 ? 'Hose: ' + matter.kinds[S.hoseKind] : WNAME[S.weapon];
  if (nm !== wnameEl.textContent) { wnameEl.textContent = nm; wnameEl.style.animation = 'none'; wnameEl.offsetWidth; wnameEl.style.animation = ''; }
  barEl.hidden = (big || drv) && touchUI;
  barEl.innerHTML = jetOn ? `<div class="chips"><b>Jet</b><span>${jet.spd | 0} m/s</span><span>Alt ${jet.pos.y | 0} m</span>${mission.on ? `<span>Flares ${hero.flares}</span>` : `<span${jet.nukeT > 0 ? '' : ' class="ok"'}>Nuke ${jet.nukeT > 0 ? 'in ' + Math.ceil(jet.nukeT) + ' s' : 'ready'}</span>`}${hint('LMB', 'Missiles')}${hint('RMB', mission.on ? 'Bomb' : 'Nuke')}${mission.on ? hint('X', 'Flare') : ''}${hint('Shift', 'Roll')}${hint('F', 'Eject')}</div>`
    : drv ? `<div class="chips"><b>Tank</b>${hint('W A S D', 'Drive')}${hint('LMB', 'Fire')}${hint('Z', 'Get out')}</div>`
    : big ? `<div class="chips"><b>Brute</b>${hint('LMB', 'Punch')}${hint('RMB', 'Slam')}${hint('B', 'Beams')}${hint('Space', 'Leap')}${hint('H', 'Turn back')}</div>`
    : build.on && build.free ? sandBar()
    : build.on ? BUILDS.map((b, i) => `<span class="slot${i === build.item ? ' on' : ''}${mission.cash < b.cost ? ' off' : ''}" style="width:64px;padding-right:22px;box-sizing:border-box" data-k="Digit${i + 1}">${ICON[b.icon]}<u>${i + 1}</u><i>${b.cost}</i></span>`).join('') + (touchUI ? '' : `<div class="chips">${hint('LMB', 'Place')}${hint('B', 'Done')}</div>`)
    : order.map(i => `<span title="${WNAME[i]}" class="slot${i === S.weapon ? ' on' : ''}${job && !job.w.includes(i) ? ' off' : ''}" data-k="${WK(i)}">${ICON[WICON[i]]}<u>${WL(i)}</u>${!i && S.power !== 1 ? `<i>×${+S.power.toFixed(1)}</i>` : ''}${cool[i] > .5 ? `<em>${Math.ceil(cool[i])}</em>` : ''}</span>`).join('');
  const open = tactEl.classList.contains('open'); let tray = 0, more = null;
  for (const b of tactEl.children) {
    const k = b.dataset.k, on = k === 'KeyU' ? S.stressView : k === 'KeyG' ? titan.on : k === 'KeyF' ? jetOn : k === 'KeyZ' ? drv : k === 'KeyB' ? build.on : k === 'KeyN' ? S.torch : k === 'KeyP' ? S.view > 0 : k === 'KeyY' ? squad.hold : k === 'More' ? open : k === 'KeyH' && big; b.classList.toggle('on', !!on);
    let hid = !!job && /^Key[EQTGFHZ]$/.test(k) && !job.can.includes(k[3]) || k === 'KeyQ' && !charges.length || k === 'KeyB' && mission.on && !mission.waves || k === 'KeyY' && !mates.some(m => m.st < 3) || k === 'KeyU' && !stressAllowed();
    if (!hid && /^Key[UTGFHZVNP]$/.test(k)) { tray++; hid = !open && (!on || k === 'KeyN'); }   // these wait behind More, unless one is switched on: that one stays out so it can be switched off
    if (k === 'More') more = b; b.hidden = hid;
    if (k === 'KeyQ') b.lastChild.textContent = charges.length;
  }
  if (more) more.hidden = !tray;
}

// ───────────────────────── M2 objective markers & threat warnings
const MAX_MK = 16, mkPool = [], mkData = [];
for (let i = 0; i < MAX_MK; i++) {
  const el = document.createElement('div'); el.className = 'mk';
  const ar = document.createElement('i'); ar.className = 'mk-ar';
  const tx = document.createElement('b'); tx.className = 'mk-tx';
  el.append(ar, tx); markersEl.appendChild(el);
  mkPool.push({ el, ar, tx, on: false, cls: 'mk', txt: '', hw: 80, hh: 17 });
  mkData.push({ kind: '', label: '', x: 0, y: 0, edge: false, behind: false, dist: 0, t: null });
}
let mkCount = 0;
const _mkCam = new THREE.Vector3(), _mkNdc = new THREE.Vector3();
const _sapIdx = new Int32Array(4), _sapD2 = new Float32Array(4);

export function getMarkers() { return mkData.slice(0, mkCount).map(o => ({ ...o })); }

export function hideMarkers() {
  for (let i = 0; i < MAX_MK; i++) { const p = mkPool[i]; if (p.on) { p.el.style.display = 'none'; p.on = false; } }
  mkCount = 0;
}

export function updateMarkers() {
  const M = mission;
  if (!M.on || !M.begun || M.over || isPaused() || !active() || S.cine || S.replay) { hideMarkers(); return; }
  camera.updateMatrixWorld();
  const invM = camera.matrixWorldInverse, projM = camera.projectionMatrix;
  const Ww = innerWidth, Hh = innerHeight, port = Hh > Ww, tLand = touchUI && !port;
  const hudB = hudEl ? hudEl.getBoundingClientRect().bottom : 0;
  let mL = 68;
  let mR = tLand ? 176 : 68;
  let mT = touchUI ? (port ? 256 : 136) : 112;
  let mB = touchUI ? (port ? 268 : 104) : 104;
  if (hudB > 0) mT = Math.max(mT, hudB + 20);
  mL = Math.min(mL, Ww * .30); mR = Math.min(mR, Ww * .34); mT = Math.min(mT, Hh * .42); mB = Math.min(mB, Hh * .36);
  const cx = Ww * .5, cy = Hh * .5;
  let used = 0;
  const emitMk = (kind, cls, label, wx, wy, wz, timer) => {
    if (used >= MAX_MK) return;
    _mkCam.set(wx, wy, wz).applyMatrix4(invM);
    const dist = Math.round(_mkCam.length()), behind = _mkCam.z >= -0.05;
    let sx = cx, sy = cy, onScreen = false;
    if (!behind) {
      _mkNdc.copy(_mkCam).applyMatrix4(projM);
      sx = (_mkNdc.x * .5 + .5) * Ww; sy = (-_mkNdc.y * .5 + .5) * Hh;
      onScreen = sx >= mL && sx <= Ww - mR && sy >= mT && sy <= Hh - mB;
    }
    const edge = behind || !onScreen;
    const p = mkPool[used], fCls = edge ? cls + ' edge' : cls;
    const obj = kind === 'obj', fTxt = label === null ? '' : obj && touchUI ? dist + 'm' : (label + (timer == null ? ' ' + dist + 'm' : ''));   // on a phone an objective's tag is its distance alone: the names are in the list top left
    let dirty = false;
    if (!p.on) { p.el.style.display = 'flex'; p.on = true; dirty = true; }
    if (p.cls !== fCls) { p.el.className = fCls; p.cls = fCls; dirty = true; }
    if (p.txt !== fTxt) { p.tx.textContent = fTxt; p.txt = fTxt; dirty = true; }
    if (dirty) {
      p.hw = (p.el.offsetWidth || 160) * .5 + 6;
      p.hh = (p.el.offsetHeight || 26) * .5 + 4;
    }
    const eL = Math.min(Math.max(mL, p.hw), Ww * .48);
    const eR = Math.min(tLand ? Math.max(mR + p.hw, p.hw) : Math.max(mR, p.hw), Ww * .48);
    const eT = Math.min(Math.max(mT, p.hh), Hh * .48);
    const eB = Math.min(Math.max(mB, p.hh), Hh * .48);
    let ang = 0;
    if (edge) {
      let dx = behind ? _mkCam.x : sx - cx, dy = behind ? -_mkCam.y : sy - cy;
      if (dx * dx + dy * dy < 1e-6) { dx = 0; dy = 1; }
      let tMax = 1e9;
      if (dx > 1e-5) tMax = Math.min(tMax, (Ww - eR - cx) / dx);
      else if (dx < -1e-5) tMax = Math.min(tMax, (eL - cx) / dx);
      if (dy > 1e-5) tMax = Math.min(tMax, (Hh - eB - cy) / dy);
      else if (dy < -1e-5) tMax = Math.min(tMax, (eT - cy) / dy);
      sx = clampv(cx + dx * tMax, eL, Ww - eR);
      sy = clampv(cy + dy * tMax, eT, Hh - eB);
      ang = Math.atan2(dy, dx);
    } else {
      sx = clampv(sx, eL, Ww - eR);
      sy = clampv(sy, eT, Hh - eB);
    }
    if (edge) for (let pass = 0; pass < 4; pass++) {   // edge tags that point the same way would lie on top of each other: step along the edge past those already placed
      let hit = false;
      for (let k = 0; k < used; k++) {
        const q = mkData[k], Q = mkPool[k]; if (!q.edge || Math.abs(sx - q.x) >= p.hw + Q.hw || Math.abs(sy - q.y) >= p.hh + Q.hh) continue;
        if (sx <= eL + 1 || sx >= Ww - eR - 1) sy = q.y + (sy >= q.y ? 1 : -1) * (p.hh + Q.hh); else sx = q.x + (sx >= q.x ? 1 : -1) * (p.hw + Q.hw);
        hit = true;
      }
      if (!hit) break;
      sx = clampv(sx, eL, Ww - eR); sy = clampv(sy, eT, Hh - eB);
    }
    p.el.style.transform = `translate3d(${sx.toFixed(1)}px,${sy.toFixed(1)}px,0) translate(-50%,${obj && !edge ? '-135%' : '-50%'})`;   // an objective's tag sits above the point it marks, which is the top of the thing
    if (edge) p.ar.style.transform = `rotate(${ang.toFixed(3)}rad)`;
    const d = mkData[used];
    d.kind = kind; d.label = fTxt; d.x = sx; d.y = sy; d.edge = edge; d.behind = behind; d.dist = dist; d.t = timer == null ? null : timer;
    used++;
  };
  const npcN = getNpcN();
  if (M.waves) {
    for (let i = 0; i < sapM.length && used < MAX_MK; i++) {
      const m = sapM[i], ft = Math.max(0, m.userData.t || 0);
      emitMk('charge', 'mk crit', 'CHARGE ' + ft.toFixed(1) + 's', m.position.x, m.position.y + .6, m.position.z, ft);
    }
    for (let i = 0; i < npcN && used < MAX_MK; i++) {
      const o = i * NS;
      if (nP[o + 16] === 4 && nP[o + 13] === 5) {
        const pt = Math.max(0, nP[o + 4]);
        emitMk('plant', 'mk crit', 'PLANTING ' + pt.toFixed(1) + 's', nP[o], nP[o + 1] + 1.8, nP[o + 2], pt);
      }
    }
    for (let i = 0; i < vehicles.length && used < MAX_MK; i++) {
      const V = vehicles[i];
      if (V.hp > 0 && V.tank) emitMk('tank', 'mk tank', 'TANK', V.g.position.x, V.g.position.y + 2.2, V.g.position.z, null);
    }
    if (M.hq && used < MAX_MK) {
      let sn = 0; const hx = M.hq.cx, hz = M.hq.cz;
      for (let i = 0; i < npcN; i++) {
        const o = i * NS;
        if (nP[o + 16] !== 4 || nP[o + 13] === 5) continue;
        const ex = nP[o] - hx, ez = nP[o + 2] - hz, d2 = ex * ex + ez * ez;
        if (sn === 4 && d2 >= _sapD2[3]) continue;
        let k = sn < 4 ? sn++ : 3;
        while (k > 0 && d2 < _sapD2[k - 1]) { _sapD2[k] = _sapD2[k - 1]; _sapIdx[k] = _sapIdx[k - 1]; k--; }
        _sapD2[k] = d2; _sapIdx[k] = i;
      }
      for (let k = 0; k < sn && used < MAX_MK; k++) {
        const o = _sapIdx[k] * NS;
        emitMk('sapper', 'mk sap', 'SAPPER', nP[o], nP[o + 1] + 1.8, nP[o + 2], null);
      }
    }
  }
  if (M.war && M.begun && !M.over && getNpcN() < 4 && !M.resR && !M.redQ) for (let i = 0; i < getNpcN() && used < MAX_MK; i++) emitMk('obj', 'mk', 'Last of them', nP[i * NS], nP[i * NS + 1] + 2.3, nP[i * NS + 2], null);   // the last few of theirs are marked, so the end is not a search
  if (!M.waves || M.zom) {
    for (let i = 0; i < M.targets.length && used < MAX_MK; i++) {
      const T = M.targets[i];
      if (T.need > 0 && !T.done) emitMk('obj', 'mk', T.name, T.cx, (T.top || T.cy) + 1.5, T.cz, null);
    }
    for (const m of mates) if (m.st === 3) emitMk('obj', 'mk', 'Survivor', m.x, m.y + 2.3, m.z, null); else if (m.st === 2) emitMk('down', 'mk crit', m.rev > 0 ? 'GETTING ' + m.name.toUpperCase() + ' UP' : m.name.toUpperCase() + ' DOWN', m.x, m.y + 1.2, m.z, null);
  }
  for (let i = used; i < MAX_MK; i++) { const p = mkPool[i]; if (p.on) { p.el.style.display = 'none'; p.on = false; } }
  mkCount = used;
}

// ───────────────────────── HUD, Menu, Settings UI
export function drawHud() {
  const ld = Math.round(S.peakLoad * 100), T = titan, n = charges.length;
  hSceneEl.textContent = SCENES[S.level].name + (G < 9 ? '  ·  ' + (G / 9.81).toFixed(2) + ' g' : ''); hFillEl.style.width = Math.min(100, ld) + '%'; hPctEl.textContent = 'Load ' + ld + '%'; pillEl.className = ld >= 100 ? 'hot' : ld >= 75 ? 'warm' : '';
  hStressEl.hidden = !S.stressView;
  hChEl.hidden = !n; hChEl.textContent = n + (n === 1 ? ' charge set' : ' charges set');
  hMoreEl.hidden = !S.statsOn;
  if (S.statsOn) hMoreEl.innerHTML = [S.fps + ' fps', (LS.m.count + LG.m.count).toLocaleString('en-US') + ' blocks', chunks.length + ' falling, ' + getPc() + ' fragments', 'Solver ' + S.solveMs.toFixed(1) + ' ms', 'Hammer ×' + S.power.toFixed(1)].map(t => `<span>${t}</span>`).join('');
  bossEl.hidden = !T.on;
  if (T.on) { bossFillEl.style.width = clampv((T.hp / T.hp0 - .42) / .58 * 100, 0, 100) + '%'; const st = T_NAME[T.state]; bossTxtEl.textContent = T.hunt > 0 && T.state !== T_DEAD ? 'Angry' : st[0] + st.slice(1).toLowerCase(); }
  const nt = eng.msg || (mission.on && mission.c && mission.begun && mission.t < 9 ? mission.c.brief : ''); noteEl.hidden = !nt; noteEl.textContent = nt;
  objEl.hidden = !mission.on; hullEl.hidden = !(mission.on && mission.hull);
  if (mission.on) {
    const M = mission, r = M.limit ? Math.max(0, Math.ceil(M.limit - M.t)) : -1;
    objEl.innerHTML = (M.waves && M.begun ? `<span>Wave ${Math.max(1, M.wave)} of ${M.wn}</span><span>${M.rest > 0 ? 'Next in ' + Math.ceil(M.rest) : M.foe + ' left'}</span><span class="keep">Cash ${M.cash}</span>${mates.some(m => m.st < 3) ? `<span class="keep">Squad ${mates.filter(m => !m.st).length} of ${mates.filter(m => m.st < 3).length}${squad.hold ? ', holding' : ''}</span>` : ''}` : '') + (r < 0 ? '' : `<span${r < 20 ? ' class="warn"' : ''}>${(r / 60) | 0}:${String(r % 60).padStart(2, '0')}</span>`)
      + M.targets.map(T => T.lose ? `<span class="keep">${T.name} ${Math.max(0, Math.round(100 - T.pct / T.lose * 100))}%</span>` : `<span${T.done ? ' class="done"' : ''}>${T.name}${T.done || T.pct < .02 ? '' : ' ' + Math.round(T.pct / T.need * 100) + '%'}</span>`).join('')
      + (M.war ? `<span class="keep">Yours ${(hero.hp > 0 ? 1 : 0) + mates.filter(m => !m.st).length + M.resB}</span><span class="keep">Theirs ${getNpcN() + M.resR + M.redQ}</span>` : '') + (M.c && M.c.titan ? '<span>Titan</span>' : '') + (M.ammo >= 0 ? `<span${M.ammo ? '' : ' class="warn"'}>${M.ammo} left</span>` : '');
  }
  for (const [id,on] of [['oCine',S.autoCine],['oMusic',S.musicOn],['oGlow',S.glowOn]]) hudQ(id).setAttribute('aria-pressed',String(on));
  oCineEl.classList.toggle('on', S.autoCine); hudQ('oGlow').classList.toggle('on', S.glowOn); hudQ('oMusic').classList.toggle('on', S.musicOn); hudQ('oTod').textContent = TOD[S.tod].name;
  drawBar();
}

for (const id of ['opts', 'sets', 'help', 'helpT']) hudQ(id).addEventListener('click', e => e.stopPropagation());
oCineEl.addEventListener('click', () => { S.autoCine = !S.autoCine; save(); drawHud(); });
hudQ('oMusic').addEventListener('click', () => { S.musicOn = !S.musicOn; save(); drawHud(); });
hudQ('oGlow').addEventListener('click', () => { S.glowOn = !S.glowOn; if (S.glowOn && !R.post) initPost(); save(); drawHud(); });
hudQ('oTod').addEventListener('click', () => { setTod(S.tod + 1); S.torch = S.tod === 2; save(); drawHud(); });
hudQ('oReset').addEventListener('click', () => { hooks.reset(); drawMenu(); });

export function syncSettingsUI() {
  sSensEl.value = String(settings.sens); sSensVEl.textContent = settings.sens.toFixed(1) + '×';
  sInvYEl.checked = settings.invY;
  sVolEl.value = String(settings.vol); sVolVEl.textContent = Math.round(settings.vol * 100) + '%';
  sMuteEl.setAttribute('aria-pressed',String(settings.mute));
  sMuteEl.classList.toggle('on', settings.mute); sMuteEl.textContent = settings.mute ? 'Muted' : 'Mute';
  setsEl.classList.toggle('muted', settings.mute);
}
for (const ev of ['mousedown', 'pointerdown', 'touchstart']) setsEl.addEventListener(ev, e => { S.setsDrag = true; e.stopPropagation(); });
for (const ev of ['mouseup', 'pointerup', 'pointercancel', 'touchend', 'touchcancel', 'blur']) addEventListener(ev, () => { if (S.setsDrag) setTimeout(() => { S.setsDrag = false; }, 0); });
sSensEl.addEventListener('input', () => { settings.sens = clampv(+sSensEl.value || 1, .2, 3); syncSettingsUI(); save(); });
sInvYEl.addEventListener('change', () => { settings.invY = !!sInvYEl.checked; syncSettingsUI(); save(); });
sVolEl.addEventListener('input', () => { settings.vol = clampv(+sVolEl.value, 0, 1); applyVolume(); syncSettingsUI(); save(); });
sMuteEl.addEventListener('click', () => { settings.mute = !settings.mute; applyVolume(); syncSettingsUI(); save(); });

function showPage(id) {
  for (const b of hudQ('sections').children) {
    const selected = b.dataset.page === id;
    b.classList.toggle('on', selected); b.setAttribute('aria-pressed', String(selected));
    hudQ(b.dataset.page).hidden = !selected;
  }
}
showPage('play');
hudQ('sections').onclick = e => { if (e.target.dataset.page) showPage(e.target.dataset.page); };
hudQ('cascade').onclick = () => {
  showPage('play'); S.menuTab = 'act';
  hooks.setActivity(ACTV.findIndex(a => a.job?.chain)); save();
};
hudQ('moon').onclick = () => {
  showPage('play'); S.menuTab = 'act'; S.gravity = 'Site';
  hooks.setActivity(ACTV.findIndex(a => SCENES[a.site].env === 'moon')); save();
};
function cycleSetting(key, values) {
  S[key] = values[(values.indexOf(S[key]) + 1) % values.length];
  if (key === 'shadows') { hooks.applyShadows(); save(); } else hooks.applyGravity();
  refreshBrief(); drawHud();
}
hudQ('quality').onclick = () => cycleSetting('shadows', ['Auto','Low','High','Off']);
hudQ('gravity').onclick = () => cycleSetting('gravity', ['Site','Earth','Mars','Moon']);
hudQ('kit').onclick = e => {
  const b = e.target.closest('button[data-item]');
  if (!b || b.disabled) return;
  S.weapon = +b.dataset.item; S.firing = false; S.drawT = .2;
  refreshBrief(); drawBar();
};
function refreshBrief() {
  const site = SCENES[S.level], job = mission.on && mission.c;
  const lunar = site.env === 'moon', title = S.camp >= 0 ? CAMP[S.camp].name : site.name;
  const art = job?.chain ? 'cascade' : lunar ? 'lunar' : site.env === 'desert' ? 'ridge' : 'cityscape';
  startEl.dataset.art = art;
  hudQ('missionName').textContent = title;
  hudQ('eyebrow').textContent = S.camp >= 0 ? 'Contract ' + String(S.camp+1).padStart(2,'0') + '   /   ' + site.name :
    ({act:'Activities', sk:'Skirmish', free:'Free play', ub:'Unbound'})[S.menuTab] || 'Free play';
  hudQ('guide').textContent = job?.chain ? 'Three stars under 35 s    /    Two under 70 s' : S.camp === 0 ? (touchUI ? 'Tap Fire to swing. Open More for stress view.' : 'WASD  Move     •     Click  Swing     •     U  Stress view') :
    (G/9.81).toFixed(2) + ' g    /    ' + (build.on ? 'Builder' : WNAME[S.weapon]);
  const go = hudQ('go'); go.disabled = false;
  go.textContent = mission.over ? (mission.win && S.camp >= 0 && mission.c !== CAMP[S.camp] ? 'Next contract' : mission.c?.sand ? 'Build' : 'Retry') : S.played ? 'Resume' : S.camp >= 0 ? 'Start contract' : 'Play';
  hudQ('oReset').hidden = !S.played || mission.over;
  hudQ('progress').textContent = CAMP.filter((_,i) => S.stars[i]>0).length + ' / ' + CAMP.length + ' jobs';
  hudQ('quality').textContent = 'Shadows · ' + S.shadows;
  hudQ('gravity').hidden = S.camp >= 0 || S.level === SKI || !!S.actC || !!site.mission;
  hudQ('gravity').textContent = 'Gravity · ' + (S.gravity === 'Site' ? (lunar ? 'Lunar' : 'Default') : S.gravity);
  hudQ('moon').hidden = lunar;
  hudQ('cascade').hidden = !!job?.chain;
  hudQ('kit').innerHTML = '<p>Choose your starting equipment. Dimmed items are unavailable here.</p>' +
    groups.map(([name,...ids]) => '<h3>'+name+'</h3><div>'+ids.map(i =>
      `<button data-item="${i}" aria-pressed="${S.weapon===i}" ${mission.over || build.on || S.mode!=='foot' || (job && !job.w.includes(i)) ? 'disabled':''}>${ICON[WICON[i]]}${WNAME[i]}<small>${WL(i)}</small></button>`).join('')+'</div>').join('');
}
export function drawMenu() {
  refreshBrief();
  if (isPaused()) requestAnimationFrame(() => {
    const selected = scenesEl.querySelector('button.on');
    if (selected && !hudQ('play').hidden) selected.scrollIntoView({block:'nearest'});
  });
  const free = S.menuTab === 'free';
  for (const b of tabEl.children) { b.classList.toggle('on', b.dataset.t === S.menuTab); b.setAttribute('aria-pressed',String(b.dataset.t === S.menuTab)); }
  scenesEl.classList.toggle('free', free);
  if (S.menuTab === 'act') {
    const mmss = v => `${(v / 60) | 0}:${String(v % 60).padStart(2, '0')}`, on = S.actC || S.camp < 0 && S.level === ACTV[S.act].site ? S.act : -1;
    scenesEl.innerHTML = ACTV.map((a, i) => { const b = S.best['ta.' + a.name], w = S.best[a.site], st = a.job && b ? (b <= a.job.par[0] ? 3 : b <= a.job.par[1] ? 2 : 1) : 0; return `<button class="col${i === on ? ' on' : ''}" data-a="${i}"><b>${a.name}</b><span>${st ? '★'.repeat(st) + '☆'.repeat(3 - st) + ' ' + mmss(b) : w ? 'Best ' + w.toLocaleString('en-US') : a.note}</span></button>`; }).join('');
    ledeEl.textContent = on < 0 ? 'Choose a challenge or try the lunar observatory.' : ACTV[on].job ? ACTV[on].job.brief : ACTV[on].brief; storyEl.hidden = true; return;
  }
  if (S.menuTab === 'ub') {   // Unbound: every site at once, and the deck (M) to change anything once you are in
    const here = S.level === SKI ? S.sk.site : S.level, row = i => `<button class="col${i === here && S.camp < 0 && !S.actC ? ' on' : ''}" data-i="${i}"><b>${SCENES[i].name}</b><span>${SITE_NOTE[i] || (SCENES[i].sand ? 'Build it, then wreck it' : 'Free play')}</span></button>`;
    scenesEl.innerHTML = '<h3>Sites</h3>' + UB_SITES.map(row).join('') + '<h3>Battle sites</h3>' + UB_BATTLE.map(row).join('');
    ledeEl.textContent = (touchUI ? 'The Deck button' : 'M') + ' opens the deck while you play: all sixteen powers, the jet, the tank and the brute, every game style and site, the hour, gravity and speed. No job takes anything away.';
    storyEl.hidden = true; return;
  }
  if (S.menuTab === 'sk') {
    const k = S.sk, m = SKMODES[k.mode], mmss = v => `${(v / 60) | 0}:${String(v % 60).padStart(2, '0')}`;
    const seg = (label, key, names, vals) => `<div class="seg"><span>${label}</span>${names.map((n, i) => { const v = vals ? vals[i] : i; return `<button data-o="${key}:${v}"${k[key] === v ? ' class="on"' : ''}>${n}</button>`; }).join('')}</div>`;
    scenesEl.innerHTML = '<h3>Rules</h3>' + SKMODES.map((o, i) => `<button class="col${i === k.mode ? ' on' : ''}" data-m="${i}"><b>${o.name}</b><span>${o.note}</span></button>`).join('')
      + '<h3>Site</h3>' + m.sites.map(i => { const b = S.best[(m.timed ? 't' : '') + `sk${k.mode}.${i}.${k.diff}${m.war ? '.' + k.army : ''}`]; return `<button class="col${i === k.site ? ' on' : ''}" data-s="${i}"><b>${SCENES[i].name}</b><span>${b ? 'Best ' + (m.timed ? mmss(b) : b.toLocaleString('en-US')) : SITE_NOTE[i]}</span></button>`; }).join('')
      + seg('Difficulty', 'diff', SKDIFF) + (m.opts.includes('squad') && k.site !== 11 ? seg('Squad', 'squad', ['None', 'Three', 'Six'], [0, 3, 6]) : '') + (m.opts.includes('ride') ? seg('Start', 'ride', SKRIDE) : '') + (m.opts.includes('boss') ? seg('Last wave', 'boss', ['No titan', 'Titan'], [0, 1]) : '') + (m.opts.includes('army') ? seg('Each side', 'army', ['Twenty-four', 'Sixty', 'One twenty'], [24, 60, 120]) : '');
    ledeEl.textContent = m.brief; storyEl.hidden = true; return;
  }
  scenesEl.innerHTML = free ? SCENES.slice(0, SKI).map((c, i) => c.act ? '' : `<button data-i="${i}"${S.camp < 0 && i === S.level ? ' class="on"' : ''}><b>${c.name}</b><span>${SITE_NOTE[i]}${S.best[i] ? ', best ' + S.best[i].toLocaleString('en-US') : ''}</span></button>`).join('')
    : CAMP.map((c, i) => { const act = ACTS.find(a => a.from === i), open = !i || S.stars[i - 1] > 0 || S.stars[i] > 0 || c.open, n = S.stars[i] || 0; return (act ? `<h3>${act.name}</h3>` : '') + `<button data-i="${i}"${S.camp === i ? ' class="on"' : ''}${open ? '' : ' disabled'}><b>${i + 1}. ${c.name}</b><span>${open ? '★'.repeat(n) + '☆'.repeat(3 - n) : 'Locked'}</span></button>`; }).join('');
  ledeEl.textContent = free ? 'Every block comes down. Pick a site.' : S.camp >= 0 ? CAMP[S.camp].brief : 'Twelve jobs in four acts. Each one opens the next.';
  const tale = !free && S.camp >= 0 && CAMP[S.camp].story; storyEl.hidden = !tale; storyEl.textContent = tale || '';
}
scenesEl.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
  if (S.menuTab === 'act') { hooks.setActivity(+d.a); save(); }
  else if (S.menuTab === 'sk') { const k = S.sk; if (d.m) k.mode = +d.m; else if (d.s) k.site = +d.s; else if (d.o) { const [key, v] = d.o.split(':'); k[key] = +v; } save(); hooks.setSkirmish(); }
  else if (S.menuTab === 'free' || S.menuTab === 'ub') hooks.setLevel(+d.i); else hooks.setMission(+d.i); });
tabEl.addEventListener('click', e => { e.stopPropagation(); const t = e.target.dataset.t; if (t && t !== S.menuTab) { S.menuTab = t; save(); if (t === 'sk') hooks.setSkirmish(); else if (t === 'act') hooks.setActivity(S.act);
    else if (t === 'ub') { if (S.camp >= 0 || S.actC) hooks.setLevel(UB_SITES.includes(S.level) || UB_BATTLE.includes(S.level) ? S.level : 4); else { hooks.reset(); drawMenu(); } }   // the same site, with nothing held back
    else if (t === 'free' && (S.camp >= 0 || S.actC || S.level >= SKI || SCENES[S.level].act)) hooks.setLevel(S.level < SKI && !SCENES[S.level].act ? S.level : 0);   // every tab loads what it shows, so Start never carries on a game from another tab
    else if (t === 'camp' && S.camp < 0) { const k = CAMP.findIndex((c, i) => !(S.stars[i] > 0) && (!i || S.stars[i - 1] > 0 || c.open)); hooks.setMission(k < 0 ? 0 : k); }   // the first job not yet done
    else drawMenu(); } });

// ───────────────────────── controller
// A gamepad sits on the same hooks as the keyboard and the touch buttons, read once a frame. Nothing here does
// anything until one is plugged in. Left stick moves (pushed right over, you run), right stick looks, RT fires and
// LT is the second button. A tap on a bumper is the next or the last weapon, and RB held opens the weapon wheel for
// the right stick to steer. On the menu the d-pad walks the buttons and A presses the lit one.
const PADK = { 0: 'Space', 1: 'KeyB', 2: 'KeyE', 3: 'KeyQ', 8: 'KeyP', 10: 'ShiftLeft', 11: 'KeyN', 12: 'KeyF', 13: 'KeyZ', 14: 'KeyH', 15: 'KeyX' }, padWas = [];
let padT = 0, padStick = false, padFocus = null, padRb = 0, padNo = false;
const padMenu = d => {
  const list = [...startEl.querySelectorAll('button:not([disabled])')].filter(b => b.offsetWidth);
  if (!list.length) return;
  if (padFocus) padFocus.style.outline = '';
  const index = list.indexOf(padFocus);
  padFocus = list[index<0 ? (d<0 ? list.length-1 : 0) : (index + d + list.length) % list.length]; padFocus.style.outline = '2px solid #ffb020'; padFocus.scrollIntoView({ block: 'nearest' });
};
const padBusy = () => { if (S.replay) { toggleReplay(); return true; } if (S.cine) { endCine(); return true; } return S.wheel; };
addEventListener('gamepadconnected', () => say('CONTROLLER CONNECTED', 1.6));
export function padPoll(now) {
  const dt = Math.min(.05, (now - padT) / 1000); padT = now;
  let gp = null; if (padNo) return;
  try { for (const g of navigator.getGamepads ? navigator.getGamepads() : []) if (g && g.connected && g.mapping === 'standard') { gp = g; break; } } catch (e) { padNo = true; }   // a frame the page is embedded in may refuse controllers outright
  if (!gp) return;
  const down = i => !!(gp.buttons[i] && gp.buttons[i].pressed), hit = i => down(i) && !padWas[i], rel = i => !down(i) && padWas[i];
  const dz = v => Math.abs(v) < .16 ? 0 : (v - Math.sign(v) * .16) / .84;
  if (isPaused()) {
    if (hit(12) || hit(14)) padMenu(-1); else if (hit(13) || hit(15)) padMenu(1);
    else if (hit(0) && padFocus && padFocus.offsetWidth && !padFocus.disabled) padFocus.click();
    else if (hit(0) || hit(9)) grab();
  } else {
    const mx = dz(gp.axes[0]), my = dz(gp.axes[1]), lx = dz(gp.axes[2]), ly = dz(gp.axes[3]);
    if (mx || my || padStick) { S.tS = mx; S.tF = -my; padStick = !!(mx || my); }
    if (S.wheel) wheelAim(lx * 185, ly * 185);
    else if (lx || ly) {   // squared, so a small push is a fine aim
      const k = 3.2 * settings.sens * (1 - .45 * S.adsT) * dt, p0 = pl.pitch;
      pl.yaw -= lx * Math.abs(lx) * k; pl.pitch = clampv(pl.pitch - ly * Math.abs(ly) * k * .7 * (settings.invY ? -1 : 1), -1.5, 1.5);
      if (pl.pitch < p0) S.kick = Math.max(0, S.kick - (p0 - pl.pitch));
    }
    if (hit(7) && !padBusy()) press(0); if (rel(7)) S.firing = false;
    if (hit(6) && !padBusy()) press(2); if (rel(6)) S.ads = false;
    if (hit(4) && S.mode === 'foot' && !S.wheel) cycle(-1);
    if (hit(5)) padRb = now; else if (down(5) && padRb && now - padRb > 230) { padRb = 0; wheelOpen(); }
    if (rel(5)) { if (S.wheel) wheelClose(true); else if (padRb && S.mode === 'foot') cycle(1); padRb = 0; }
    for (const i in PADK) { const c = PADK[i]; if (hit(+i)) { keys[c] = true; command(c); } else if (rel(+i)) keys[c] = false; }
    if (hit(9)) command('Escape');
  }
  for (let i = 0; i < 16; i++) padWas[i] = down(i);
}

// ───────────────────────── touch controls
if (touchUI) {
  document.body.classList.add('touch');
  const stickEl = document.getElementById('tstick'), knobEl = document.getElementById('tknob'), SR = 52;
  let moveId = null, lookId = null, fireId = null, mx = 0, my = 0, lx = 0, ly = 0, tapId = null, tapX = 0, tapY = 0, tapT = 0;   // which finger is doing what. null means none: a phone may number its touches with any integer, negative ones included
  const down = e => {
    e.preventDefault();
    if (S.replay) { toggleReplay(); return; }
    if (S.cine) { endCine(); return; }
    for (const t of e.changedTouches) {
      const onFire = t.target === fireEl;
      if (onFire) { fireId = t.identifier; S.tHold = true; press(0); }
      else if (build.on) { tapId = t.identifier; tapX = t.clientX; tapY = t.clientY; tapT = performance.now(); }
      if (!onFire && moveId === null && t.clientX < innerWidth * .42) {
        moveId = t.identifier; mx = t.clientX; my = t.clientY;
        stickEl.style.display = 'block'; stickEl.style.left = mx + 'px'; stickEl.style.top = my + 'px'; knobEl.style.transform = '';
      } else if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; }
    }
  };
  const moved = e => {
    if (moveId === null && lookId === null) return;
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === moveId) {
        let dx = t.clientX - mx, dy = t.clientY - my; const l = Math.hypot(dx, dy);
        if (l > SR) { dx *= SR / l; dy *= SR / l; }
        S.tS = dx / SR; S.tF = -dy / SR; knobEl.style.transform = `translate(${dx}px,${dy}px)`;
      } else if (t.identifier === lookId) {
        const k = .0052 * settings.sens;
        const p0 = pl.pitch; pl.yaw -= (t.clientX - lx) * k; pl.pitch = clampv(pl.pitch - (t.clientY - ly) * k * (settings.invY ? -1 : 1), -1.5, 1.5); lx = t.clientX; ly = t.clientY; if (pl.pitch < p0) S.kick = Math.max(0, S.kick - (p0 - pl.pitch));
      }
    }
  };
  const up = e => {
    for (const t of e.changedTouches) {
      if (t.identifier === moveId) { moveId = null; S.tF = S.tS = 0; stickEl.style.display = 'none'; }
      if (t.identifier === lookId) lookId = null;
      if (t.identifier === fireId) { fireId = null; S.tHold = S.firing = false; }
      if (t.identifier === tapId) {   // in build mode a short tap on the ground builds there
        tapId = null;
        if (e.type === 'touchend' && build.on && performance.now() - tapT < 320 && Math.hypot(t.clientX - tapX, t.clientY - tapY) < 14) build.tap = [t.clientX / innerWidth * 2 - 1, 1 - t.clientY / innerHeight * 2];
      }
    }
  };
  S.clearTouch = () => { clearTimeout(swT); swT = 0; swId = tapId = null; moveId = lookId = fireId = null; S.tF = S.tS = 0; S.tHold = false; stickEl.style.display = 'none'; };
  cv.addEventListener('touchstart', down, { passive: false }); fireEl.addEventListener('touchstart', down, { passive: false });
  document.addEventListener('touchmove', moved, { passive: false });
  document.addEventListener('touchend', up); document.addEventListener('touchcancel', up);
  const tc = document.getElementById('touch'), holdUp = e => { const h = e.target.dataset && e.target.dataset.h; if (h) keys[h] = false; };
  tc.addEventListener('touchend', holdUp); tc.addEventListener('touchcancel', holdUp);
  tc.addEventListener('touchstart', e => {
    const b = e.target;
    if (b === fireEl || b.tagName !== 'BUTTON') return;
    e.preventDefault();
    const k = b.dataset.k;
    if (k === 'Swap') { const t = e.changedTouches[0]; swId = t.identifier; swX = t.clientX; swY = t.clientY; swT = setTimeout(() => { swT = 0; wheelOpen(); }, 230); } else if (k === 'More') { tactEl.classList.toggle('open'); drawBar(); }
    else if (k) { command(k); if (tactEl.classList.contains('open') && k !== 'KeyE' && k !== 'KeyQ') { tactEl.classList.remove('open'); drawBar(); } }   // the tray shuts once something is picked from it
    else if (b.dataset.h) keys[b.dataset.h] = true; else press(2);
  }, { passive: false });
  let swId = null, swX = 0, swY = 0, swT = 0;   // the swap button: a tap is the next weapon, a hold opens the wheel and the finger then steers it
  document.addEventListener('touchmove', e => { if (swId !== null && wh.on) for (const t of e.changedTouches) if (t.identifier === swId) { const k = 680 / wheelEl.clientWidth; wheelAim((t.clientX - swX) * k, (t.clientY - swY) * k); } }, { passive: true });
  const swUp = e => { for (const t of e.changedTouches) if (t.identifier === swId) { swId = null; if (swT) { clearTimeout(swT); swT = 0; if(e.type==='touchend')cycle(1); } else wheelClose(e.type === 'touchend'); } };
  document.addEventListener('touchend', swUp); document.addEventListener('touchcancel', swUp);
  let barK = '';
  const barPick = e => {   // the slot under the finger is chosen, on a tap or as the finger slides along the row
    e.preventDefault(); const x = e.changedTouches[0].clientX;
    for (const s of barEl.children) { const r = s.getBoundingClientRect(), k = s.dataset.k; if (k && x >= r.left && x < r.right) { if (k !== barK) { barK = k; command(k); } return; } }
  };
  barEl.addEventListener('touchstart', e => { barK = ''; barPick(e); }, { passive: false }); barEl.addEventListener('touchmove', barPick, { passive: false });
  pillEl.addEventListener('touchstart', e => { e.preventDefault(); command('Backquote'); }, { passive: false });
}
