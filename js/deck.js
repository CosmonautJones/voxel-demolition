// ───────────────────────── the Unbound deck: every power, ride, rule set and site, switched mid-game
// M opens it over the running game (the world goes on at a crawl behind it). Picking a power or a ride closes it
// and puts you back in the fight; the world settings (hour, gravity, speed, view) change in place; a game style or
// a site rebuilds the scene. Anything picked from the deck puts you in Unbound, where no job keeps a weapon or a
// machine from you.
import { TOD, WEAP, WNAME, WICON } from './constants.js';
import { S, touchUI, mission, save, hooks } from './state.js';
import { cv, setTod } from './render.js';
import { SCENES, SKI, SKMODES, SKDIFF } from './buildings.js';
import { VIEWS } from './cinema.js';
import { command, say, drawBar, drawMenu, clearInput, iconSvg, showStart } from './ui.js';

export const UB_SITES = [4, 5, 0, 1, 2, 3, 9, 12, 13, 14, 15, 17, 18, 19, 20, 21];   // free play: the cities first, then the blocks and the challenge sites with no job on them
export const UB_BATTLE = [6, 7, 8, 10, 11, 16];   // sites that bring their own fight
const SPEEDS = [[1, 'Full'], [.5, 'Half'], [.25, 'Quarter'], [.1, 'Bullet time']];
const GRAV = ['Site', 'Earth', 'Mars', 'Moon'];
const RIDES = [['foot', 'On foot', 'brute'], ['jet', 'Jet', 'jet'], ['tank', 'Tank', 'tank'], ['brute', 'Brute', 'brute']];
const RIDE_KEY = { jet: 'KeyF', tank: 'KeyZ', brute: 'KeyH' };
const CALLS = [['KeyG', 'Titan', 'titan', 'Summon a titan'], ['KeyT', 'Engineer', 'ai', 'Let the AI find the weak points'], ['KeyB', 'Builder', 'build', 'Build walls, posts and traps'], ['KeyR', 'Rebuild', 'undo', 'Stand the site back up'], ['KeyV', 'Replay', 'replay', 'Watch the last collapse again']];

const el = document.getElementById('deck');
export const unbound = () => S.menuTab === 'ub';
export const baseSite = () => S.level === SKI ? S.sk.site : S.level;

export function openDeck() {
  if (S.deck || !el) return;
  S.deck = true; clearInput();
  if (!touchUI && document.pointerLockElement) { S.freeLook = true; document.exitPointerLock(); }   // the cursor comes back without the pause menu
  drawDeck(); el.hidden = false;
}
export function closeDeck(relock = true) {
  if (!S.deck) return;
  S.deck = false; el.hidden = true; clearInput();
  if (touchUI) return;
  const pause = () => { S.freeLook = false; showStart(); };   // the lock was refused (Escape is no gesture): the pause menu, one click from the game
  if (!relock) { pause(); return; }
  try { const p = cv.requestPointerLock(); if (p && p.catch) p.catch(pause); } catch (e) { pause(); }
}
export const toggleDeck = () => S.deck ? closeDeck() : openDeck();

function enterUnbound() { if (!unbound()) { S.menuTab = 'ub'; save(); } }
function lift() {   // a game style keeps its enemies and its clock, but in Unbound nothing it hands you is taken away
  const c = mission.on && mission.c; if (!c || !c.sk) return;
  c.w = WEAP.map((_, i) => i); c.can = 'EQTGFHZ'; drawBar();
}
export function unboundReset() { if (unbound()) lift(); }   // called after every rebuild

function playStyle(m) {   // -1 is free destruction; anything else is a skirmish rule set, on this site if it can be played here
  enterUnbound();
  const here = baseSite();
  if (m < 0) { hooks.setLevel(UB_SITES.includes(here) || UB_BATTLE.includes(here) ? here : 4); return; }
  const M = SKMODES[m]; S.sk.mode = m;
  if (M.sites.includes(here)) S.sk.site = here; else { S.sk.site = M.sites[0]; say(M.name.toUpperCase() + ' MOVES TO ' + SCENES[S.sk.site].name.toUpperCase(), 2.4); }
  save(); hooks.setSkirmish();
}
function playSite(i) {
  enterUnbound();
  const m = S.level === SKI ? SKMODES[S.sk.mode] : null;
  if (m && m.sites.includes(i)) { S.sk.site = i; save(); hooks.setSkirmish(); } else hooks.setLevel(i);
}
function ride(mode) {
  if (S.mode === mode) return;
  if (S.mode !== 'foot') command(RIDE_KEY[S.mode]);   // out of what you are in first
  if (mode !== 'foot' && S.mode !== mode) command(RIDE_KEY[mode]);
}

const H = (t, s) => `<h3>${t}${s ? `<small>${s}</small>` : ''}</h3>`;
const btn = (a, on, inner, extra = '') => `<button data-a="${a}"${on ? ' class="on"' : ''}${extra}>${inner}</button>`;
function drawDeck() {
  const job = mission.on && mission.c, game = S.level === SKI ? S.sk.mode : -1, here = baseSite();
  const locked = d => job && !job.sk && !job.w.includes(d);   // a campaign job or a challenge still keeps its rules
  const powers = WEAP.map((_, i) => btn('w:' + i, S.weapon === i && S.mode === 'foot', `${iconSvg(WICON[i])}<b>${WNAME[i]}</b>${i >= 11 ? '<i>new</i>' : ''}`, locked(i) ? ' disabled' : '')).join('');
  const rides = RIDES.map(([m, n, ic]) => btn('r:' + m, S.mode === m, `${iconSvg(m === 'foot' ? 'hammer' : ic)}<b>${n}</b>`)).join('')
    + CALLS.map(([k, n, ic, t]) => btn('k:' + k, false, `${iconSvg(ic)}<b>${n}</b>`, ` title="${t}"`)).join('');
  const styles = btn('g:-1', game < 0, '<b>Free destruction</b><span>No enemies, no clock</span>')
    + SKMODES.map((m, i) => btn('g:' + i, game === i, `<b>${m.name}</b><span>${m.note}</span>`)).join('');
  const seg = (label, key, names, cur) => `<div class="seg"><span>${label}</span>${names.map((n, i) => btn(key + ':' + i, cur === i, n)).join('')}</div>`;
  const sites = UB_SITES.map(i => btn('s:' + i, here === i, `<b>${SCENES[i].name}</b>`)).join('');
  const battles = UB_BATTLE.map(i => btn('s:' + i, S.level === i, `<b>${SCENES[i].name}</b>`)).join('');
  el.innerHTML = `<div class="dk">
    <header><b>Unbound</b><span>${job && !job.sk ? 'This job keeps its own rules. Pick a game style or a site to go Unbound.' : 'Every power, every machine, every site. Switch any time.'}</span><button data-a="x">Back to it <kbd>M</kbd></button></header>
    <section class="pw">${H('Powers', 'Right button aims; aimed powers hit harder')}<div class="grid">${powers}</div></section>
    <section>${H('Play as')}<div class="grid">${rides}</div></section>
    <section>${H('Game style', 'Changing it restarts the site')}<div class="list">${styles}</div>${seg('Difficulty', 'd', SKDIFF, S.sk.diff)}</section>
    <section>${H('Site')}<div class="grid two">${sites}</div>${H('Battle sites')}<div class="grid two">${battles}</div></section>
    <section>${H('World')}
      ${seg('Hour', 't', TOD.map(t => t.name), S.tod)}
      ${seg('Gravity', 'v', GRAV, GRAV.indexOf(S.gravity))}
      ${seg('Speed', 'p', SPEEDS.map(s => s[1]), SPEEDS.findIndex(s => s[0] === (S.speed || 1)))}
      ${seg('Camera', 'c', VIEWS, S.view)}
      <div class="seg"><span>Extras</span>${btn('o:cine', S.autoCine, 'Cinematic')}${btn('o:torch', S.torch, 'Torch')}${btn('o:stress', S.stressView, 'Stress')}</div>
    </section></div>`;
}

el?.addEventListener('click', e => {
  e.stopPropagation();
  if (e.target === el) { closeDeck(); return; }   // a click beside the panel puts it away
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  const [k, v] = (b.dataset.a || '').split(':'), n = +v;
  if (k === 'x') { closeDeck(); return; }
  if (k === 'w') { if (S.mode !== 'foot') ride('foot'); closeDeck(); command(n > 10 ? 'W' + n : n > 9 ? 'Minus' : 'Digit' + (n + 1) % 10); return; }
  if (k === 'r') { closeDeck(); ride(v); return; }
  if (k === 'k') { closeDeck(); command(v); return; }
  if (k === 'g') { closeDeck(); playStyle(n); return; }
  if (k === 's') { closeDeck(); playSite(n); return; }
  if (k === 'd') { S.sk.diff = n; save(); if (S.level === SKI) { closeDeck(); hooks.setSkirmish(); return; } }
  else if (k === 't') { setTod(n); S.torch = n === 2; save(); }
  else if (k === 'v') { S.gravity = GRAV[n]; enterUnbound(); hooks.applyGravity(); say('GRAVITY: ' + (n ? GRAV[n].toUpperCase() : 'SITE'), 1.4); }
  else if (k === 'p') { S.speed = SPEEDS[n][0]; say(n ? SPEEDS[n][1].toUpperCase() + ' SPEED' : 'FULL SPEED', 1.2); }
  else if (k === 'c') { S.view = n; drawBar(); }
  else if (k === 'o') command(v === 'cine' ? 'KeyC' : v === 'torch' ? 'KeyN' : 'KeyU');
  drawDeck(); drawMenu();
});
addEventListener('keydown', e => {   // the deck takes the keyboard while it is up: M or Escape put it away
  if (!S.deck) return;
  e.stopImmediatePropagation(); e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'KeyM') closeDeck(); else if (e.code === 'Escape') closeDeck(false);
}, true);
