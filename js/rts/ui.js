// ───────────────────────── the war table's interface: army panel, placement, battle bar, feed and the result card
import * as THREE from 'three';
import { renderer, camera } from '../render.js';
import { raycast } from '../world.js';
import { VOXM } from '../fx.js';
import { TEAMS, TYPES, ORDER, BUDGETS } from './config.js';
import { soldierGeo, legGeo, makeTank, makeGun, SS } from './models.js';
import { MAPS } from './map.js';
import { cam, groundPick } from './camera.js';
import { TS } from './post.js';
import { units, ghost, canPlace, removeGroupAt, armyCost, stats, alive, strength } from './units.js';

const $ = id => document.getElementById(id);
export const ui = { team: 0, tool: 'rifle', budget: 1, hover: null, msgT: 0, sel: null };   // sel: the squad whose route is being drawn
let A = null;   // the actions main.js hands over

// ───────────────────────── unit portraits, drawn once by the game's own renderer
const thumbs = {};
export function makeThumbs() {
  const sc = new THREE.Scene(), cm = new THREE.PerspectiveCamera(26, 1, .1, 50);
  sc.background = new THREE.Color(0x1d242c);
  sc.add(new THREE.HemisphereLight(0xdfe8ff, 0x4a4036, 1.6));
  const dl = new THREE.DirectionalLight(0xffeedd, 3.2); dl.position.set(3, 5, 4); sc.add(dl);
  const S = 96, dpr = renderer.getPixelRatio(), cv = renderer.domElement, sz = new THREE.Vector2(); renderer.getSize(sz);
  for (let t = 0; t < 2; t++) for (const type of ORDER) {
    while (sc.children.length > 3) sc.remove(sc.children[3]);
    const g = new THREE.Group();
    if (TYPES[type].kind === 'inf') {
      const n = type === 'rifle' ? 2 : 1;
      for (let k = 0; k < n; k++) { const m = new THREE.Group(); m.add(new THREE.Mesh(soldierGeo(t, type), VOXM)); for (const s of [-1, 1]) { const l = new THREE.Mesh(legGeo(t), VOXM); l.position.set(s * .105, 10 * SS, 0); l.rotation.x = s * .25; m.add(l); } m.position.set(n > 1 ? (k ? .45 : -.4) : 0, 0, k ? -.6 : 0); g.add(m); }
      g.rotation.y = .7; cm.position.set(0, 1.5, 4.4); cm.lookAt(0, .85, 0);
    } else if (type === 'tank') { const T = makeTank(t); T.turret.rotation.y = .35; g.add(T.g); g.rotation.y = 2.4; cm.position.set(0, 4.2, 8.4); cm.lookAt(0, .7, 0); }
    else { const G = makeGun(t); G.pivot.rotation.x = -.35; g.add(G.g); g.rotation.y = 2.5; cm.position.set(0, 3.6, 7.4); cm.lookAt(0, .5, -.6); }
    sc.add(g);
    renderer.setScissorTest(true); renderer.setViewport(0, 0, S / dpr, S / dpr); renderer.setScissor(0, 0, S / dpr, S / dpr);
    renderer.clear(); renderer.render(sc, cm);
    const c = document.createElement('canvas'); c.width = c.height = S; c.getContext('2d').drawImage(cv, 0, cv.height - S, S, S, 0, 0, S, S);
    thumbs[t + type] = c.toDataURL();
  }
  renderer.setScissorTest(false); renderer.setViewport(0, 0, sz.x, sz.y);
}

// ───────────────────────── panel
export function initUI(actions) {
  A = actions;
  $('maps').innerHTML = MAPS.map((m, i) => `<button data-map="${i}" title="${m.blurb}">${m.name}</button>`).join('');
  $('budgets').innerHTML = BUDGETS.map((b, i) => `<button data-bud="${i}">${b.n}</button>`).join('');
  $('cards').innerHTML = ORDER.map((k, i) => `<button class="card" data-tool="${k}"><img alt=""><span class="nm">${TYPES[k].name}</span><span class="ct">${TYPES[k].cost}</span><span class="bl">${TYPES[k].blurb}</span><kbd>${i + 1}</kbd></button>`).join('')
    + `<button class="card wide" data-tool="route"><img alt="" src="${ROUTE_ICON}"><span class="nm">Route</span><span class="bl">Click a squad, then the map. Click a building to hold it.</span><kbd>5</kbd></button>`;
  $('maps').onclick = e => { const b = e.target.closest('button'); if (b) A.setMap(+b.dataset.map); };
  $('budgets').onclick = e => { const b = e.target.closest('button'); if (b) { ui.budget = +b.dataset.bud; refresh(); } };
  $('cards').onclick = e => { const b = e.target.closest('button'); if (b) pickTool(b.dataset.tool); };
  $('undo').onclick = () => { if (ui.sel != null && !A.undoPoint(ui.sel)) ui.sel = null; refresh(); };
  $('plans').onclick = () => A.togglePlans();
  $('sides').onclick = e => { const b = e.target.closest('button'); if (b) { ui.team = +b.dataset.team; ui.sel = null; refresh(); } };
  $('auto').onclick = () => { A.autofill(ui.team); refresh(); };
  $('clear').onclick = () => { A.clearSide(ui.team); refresh(); };
  $('fight').onclick = () => A.fight();
  $('speed').onclick = e => { const b = e.target.closest('button'); if (b) A.setSpeed(+b.dataset.s); };
  $('again').onclick = () => A.rematch();
  $('edit').onclick = () => A.edit();
  $('tilt').oninput = e => { TS.amount = +e.target.value; };
  $('tod').onclick = () => A.cycleTod();
  $('dir').onclick = () => { cam.director = !cam.director; refresh(); };
  $('help').onclick = () => { $('keys').hidden = !$('keys').hidden; };
  for (const el of document.querySelectorAll('.panel, #bar, #view, #endc')) for (const ev of ['pointerdown', 'wheel', 'contextmenu']) el.addEventListener(ev, e => e.stopPropagation(), { passive: ev !== 'contextmenu' });
  refresh();
}

export function budgetLeft(t) { return BUDGETS[ui.budget].v - armyCost(t); }

export function refresh() {
  const ph = A.phase();
  document.body.dataset.phase = ph;
  document.querySelectorAll('#maps button').forEach(b => b.classList.toggle('on', +b.dataset.map === A.map()));
  document.querySelectorAll('#budgets button').forEach(b => b.classList.toggle('on', +b.dataset.bud === ui.budget));
  document.querySelectorAll('#cards .card').forEach(b => {
    const k = b.dataset.tool; b.classList.toggle('on', k === ui.tool); if (k === 'route') return;
    b.querySelector('img').src = thumbs[ui.team + k] || '';
    b.classList.toggle('poor', TYPES[k].cost > budgetLeft(ui.team));
  });
  $('sides').innerHTML = TEAMS.map((T, t) => {
    const B = BUDGETS[ui.budget].v, c = armyCost(t), n = units.filter(u => u.team === t).length;
    return `<button data-team="${t}" class="side ${t ? 'red' : 'blue'} ${ui.team === t ? 'on' : ''}"><b>${T.name}</b><span>${n} unit${n === 1 ? '' : 's'}</span><i><s style="width:${B > 1e8 ? 0 : Math.min(100, c / B * 100)}%"></s></i><em>${c.toLocaleString()}${B > 1e8 ? '' : ' / ' + B.toLocaleString()}</em></button>`;
  }).join('');
  document.body.classList.toggle('red', ui.team === 1);
  if (ui.sel != null && !A.placementOf(ui.sel)) ui.sel = null;
  document.body.toggleAttribute('data-sel', ui.sel != null);
  $('plans').classList.toggle('on', A.plansOn());
  $('dir').classList.toggle('on', cam.director);
  $('fight').disabled = !(alive(0) && alive(1));
  $('fightHint').textContent = alive(0) && alive(1) ? 'Both armies are ready' : !alive(0) && !alive(1) ? 'Place both armies, or press Auto-fill for each side' : `${TEAMS[alive(0) ? 1 : 0].name} has no army yet`;
}

export function say(s, t = 2.2) { const m = $('msg'); m.textContent = s; m.style.opacity = 1; ui.msgT = t; }

// ───────────────────────── placing and removing on the board
export function bindBoard(el) {
  let down = null;
  el.addEventListener('pointermove', e => {
    if (A.phase() !== 'setup' || e.pointerType === 'touch') return;
    const p = groundPick(e.clientX, e.clientY); ui.hover = p ? [p.x, p.z] : null;
  });
  el.addEventListener('pointerleave', () => { ui.hover = null; });
  el.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY, e.button, performance.now(), e.shiftKey]; });
  el.addEventListener('pointerup', e => {
    if (!down || A.phase() !== 'setup') { down = null; return; }
    const [x0, y0, btn, t0, sh] = down; down = null;
    if (Math.abs(e.clientX - x0) + Math.abs(e.clientY - y0) > 7 || performance.now() - t0 > 600 || sh) return;
    if (ui.tool === 'route') { routeClick(e.clientX, e.clientY, btn); return; }
    const p = groundPick(e.clientX, e.clientY); if (!p) return;
    if (btn === 2) { const k = removeGroupAt(p.x, p.z, ui.team) ?? removeGroupAt(p.x, p.z, 1 - ui.team); if (k) { A.removed(); refresh(); } return; }
    if (btn !== 0) return;
    if (e.pointerType === 'touch') { const k = removeGroupAt(p.x, p.z, ui.team); if (k) { A.removed(); refresh(); return; } }
    tryPlace(p.x, p.z);
  });
}
// the Route tool: click one of your squads to pick it, then the map to add waypoints; a building sends infantry in
function routeClick(cx, cy, btn) {
  const g0 = groundPick(cx, cy), p = pickWorld(cx, cy) || g0; if (!p) return;
  if (btn === 2) {   // undo the last point; with none left, let go of the squad; with no squad picked, remove as usual
    if (ui.sel != null) { if (!A.undoPoint(ui.sel)) ui.sel = null; refresh(); return; }
    const k = removeGroupAt(p.x, p.z, ui.team) ?? removeGroupAt(p.x, p.z, 1 - ui.team); if (k) { A.removed(); refresh(); } return;
  }
  if (btn !== 0) return;
  const g = g0 && A.groupAt(g0.x, g0.z, ui.team);
  if (g != null) { ui.sel = ui.sel === g ? null : g; refresh(); return; }
  if (ui.sel == null) { say(`Pick one of ${TEAMS[ui.team].name}'s squads first`); return; }
  const r = A.addPoint(ui.sel, p.x, p.z);
  if (r === 'occupy') { say('They will take that building and hold it', 1.8); ui.sel = null; }
  else if (r === 'refused') say("Can't send them there", 1.6);
  refresh();
}
// what is under the pointer: the first block the view ray meets (a roof, a wall), else the ground
const rc = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pickWorld(cx, cy) {
  ndc.set(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1); rc.setFromCamera(ndc, camera);
  const o = rc.ray.origin, d = rc.ray.direction, t = raycast(o.x, o.y, o.z, d.x, d.y, d.z, 600, 4000);
  return t >= 0 ? { x: o.x + d.x * (t + .05), z: o.z + d.z * (t + .05) } : null;
}
function pickTool(k) { ui.tool = k; if (k !== 'route') ui.sel = null; refresh(); }
const ROUTE_ICON = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#1d242c"/><path d="M18 74 C34 70 30 44 48 44 S62 22 78 20" fill="none" stroke="#f4f1e8" stroke-width="5" stroke-dasharray="9 7" stroke-linecap="round"/><circle cx="18" cy="74" r="8" fill="#ffc04a"/><circle cx="48" cy="44" r="9" fill="none" stroke="#f4f1e8" stroke-width="4"/><path d="M66 10 h22 v18 h-22 z M66 10 v28" fill="#ffc04a" stroke="#ffc04a" stroke-width="3"/></svg>');

function tryPlace(x, z) {
  const T = TYPES[ui.tool];
  if (T.cost > budgetLeft(ui.team)) { say(`Not enough left in ${TEAMS[ui.team].name}'s budget`); return; }
  if (!canPlace(ui.tool, ui.team, x, z)) { say(`${TEAMS[ui.team].name} deploys inside the ${ui.team ? 'red, east' : 'blue, west'} zone, on open ground`); return; }
  A.place(ui.tool, ui.team, x, z); refresh();
}
export function stepGhost() {
  if (A.phase() !== 'setup' || !ui.hover || !ui.tool || ui.tool === 'route') { ghost(null); return; }
  const [x, z] = ui.hover; ghost(ui.tool, ui.team, x, z, canPlace(ui.tool, ui.team, x, z) && TYPES[ui.tool].cost <= budgetLeft(ui.team));
}

// ───────────────────────── keys
export function bindKeys() {
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.repeat) return;
    const ph = A.phase();
    if (ph === 'setup' && e.code >= 'Digit1' && e.code <= 'Digit4') pickTool(ORDER[+e.code.slice(5) - 1]);
    else if (ph === 'setup' && e.code === 'Digit5') pickTool('route');
    else if (ph === 'setup' && e.code === 'Tab') { e.preventDefault(); ui.team ^= 1; ui.sel = null; refresh(); }
    else if (e.code === 'Escape' && ui.sel != null) { ui.sel = null; refresh(); }
    else if (ph !== 'setup' && e.code === 'KeyP') A.togglePlans();
    else if (e.code === 'Space') { e.preventDefault(); if (ph === 'setup') A.fight(); else if (ph === 'battle') A.setSpeed(A.speed() ? 0 : 1); }
    else if (e.code === 'KeyC') { cam.director = !cam.director; refresh(); }
    else if (e.code === 'KeyL') A.cycleTod();
    else if (e.code === 'KeyT') { TS.on = !TS.on; say(TS.on ? 'Tilt-shift on' : 'Tilt-shift off', 1.2); }
    else if (e.code === 'Escape') { if (ph === 'over') A.edit(); }
    else if (ph === 'battle' && e.code === 'Digit1') A.setSpeed(.5);
    else if (ph === 'battle' && e.code === 'Digit2') A.setSpeed(1);
    else if (ph === 'battle' && e.code === 'Digit3') A.setSpeed(2);
    else if (ph === 'battle' && e.code === 'Digit4') A.setSpeed(4);
  });
}

// ───────────────────────── the battle bar, the feed, the result
let lastFeed = 0;
export function drawBattle(time, speed) {
  const s0 = strength(0), s1 = strength(1), tot = s0 + s1 || 1;
  $('sb0').style.width = (s0 / tot * 100) + '%'; $('sb1').style.width = (s1 / tot * 100) + '%';
  $('n0').textContent = alive(0); $('n1').textContent = alive(1);
  const m = Math.floor(time / 60), s = Math.floor(time % 60); $('clock').textContent = `${m}:${String(s).padStart(2, '0')}`;
  document.querySelectorAll('#speed button').forEach(b => b.classList.toggle('on', +b.dataset.s === speed));
  if (stats.feed.length !== lastFeed || stats.feed.length && stats.feed[stats.feed.length - 1].at !== lastFeed) {
    lastFeed = stats.feed.length;
    $('feed').innerHTML = stats.feed.slice(-5).map(f => `<div class="${f.t ? 'red' : 'blue'}">${f.s}</div>`).join('');
  }
}
export function showEnd(win, time, blocks) {
  const T = win < 0 ? null : TEAMS[win];
  $('endT').textContent = T ? `${T.name} holds the field` : win === -2 ? 'Stalemate' : 'Nobody is left standing';
  $('endT').className = T ? (win ? 'red' : 'blue') : '';
  const m = Math.floor(time / 60), s = Math.floor(time % 60);
  $('endS').innerHTML = `
    <div><span>Battle lasted</span><b>${m}:${String(s).padStart(2, '0')}</b></div>
    <div><span>Blue losses</span><b>${stats.lost[0]} <small>(${Math.round(stats.value[0]).toLocaleString()})</small></b></div>
    <div><span>Red losses</span><b>${stats.lost[1]} <small>(${Math.round(stats.value[1]).toLocaleString()})</small></b></div>
    <div><span>Blocks destroyed</span><b>${Math.max(0, blocks).toLocaleString()}</b></div>
    <div><span>Rounds fired</span><b>${stats.shots.toLocaleString()}</b></div>`;
  $('end').hidden = false;
}
export function hideEnd() { $('end').hidden = true; $('feed').innerHTML = ''; lastFeed = 0; }
export function stepMsg(dt) { if (ui.msgT > 0 && (ui.msgT -= dt) <= 0) $('msg').style.opacity = 0; }
