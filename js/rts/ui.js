// ───────────────────────── the war table's interface: army panel, placement, battle bar, feed and the result card
import * as THREE from 'three';
import { renderer, camera } from '../render.js';
import { raycast } from '../world.js';
import { VOXM } from '../fx.js';
import { TEAMS, TYPES, ORDER, BUDGETS, MAP_M, ZONES, ZZ } from './config.js';
import { soldierGeo, legGeo, makeTank, makeGun, SS } from './models.js';
import { MAPS } from './map.js';
import { cam, groundPick } from './camera.js';
import { TS } from './post.js';
import { boxSelect } from './select.js';
import { units, ghost, canPlace, removeGroupAt, armyCost, stats, alive, strength } from './units.js';

const $ = id => document.getElementById(id);
// team: the side Auto-fill and Clear act on; group: the selected squads (one, from a click, or several, from a dragged
// box); sel: the selected squad when there is exactly one; form: how a group is sent, 'line' or 'column'
export const ui = {
  team: 0, tool: 'rifle', budget: 1, hover: null, msgT: 0, group: [], form: 'line',
  get sel() { return this.group.length === 1 ? this.group[0] : null; }, set sel(g) { this.group = g == null ? [] : [g]; },
};
export const sideAt = x => x < MAP_M / 2 ? 0 : 1;   // a unit dropped in the west is blue's, in the east red's
const shown = () => ui.hover ? sideAt(ui.hover[0]) : ui.team;   // the side the cards show: the zone under the pointer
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
    const g = new THREE.Group();
    if (TYPES[type].kind === 'inf') {
      const n = TYPES[type].squad > 1 && type !== 'rocket' ? 2 : 1;
      for (let k = 0; k < n; k++) { const m = new THREE.Group(); m.add(new THREE.Mesh(soldierGeo(t, type), VOXM)); for (const s of [-1, 1]) { const l = new THREE.Mesh(legGeo(t), VOXM); l.position.set(s * .105, 10 * SS, 0); l.rotation.x = s * .25; m.add(l); } m.position.set(n > 1 ? (k ? .45 : -.4) : 0, 0, k ? -.6 : 0); g.add(m); }
      g.rotation.y = .7; cm.position.set(0, 1.5, 4.4); cm.lookAt(0, .85, 0);
    } else if (type === 'tank') { const T = makeTank(t); T.turret.rotation.y = .35; g.add(T.g); g.rotation.y = 2.4; cm.position.set(0, 4.2, 8.4); cm.lookAt(0, .7, 0); }
    else { const G = makeGun(t); G.pivot.rotation.x = -.35; g.add(G.g); g.rotation.y = 2.5; cm.position.set(0, 3.6, 7.4); cm.lookAt(0, .5, -.6); }
    sc.add(g);
    renderer.setScissorTest(true); renderer.setViewport(0, 0, S / dpr, S / dpr); renderer.setScissor(0, 0, S / dpr, S / dpr);
    renderer.clear(); renderer.render(sc, cm);
    const c = document.createElement('canvas'); c.width = c.height = S; c.getContext('2d').drawImage(cv, 0, cv.height - S, S, S, 0, 0, S, S);
    thumbs[t + type] = c.toDataURL();
    sc.remove(g);   // each portrait is its model alone
  }
  renderer.setScissorTest(false); renderer.setViewport(0, 0, sz.x, sz.y);
}

// ───────────────────────── panel
export function initUI(actions) {
  A = actions;
  $('maps').innerHTML = MAPS.map((m, i) => `<button data-map="${i}" title="${m.blurb}">${m.name}</button>`).join('');
  $('budgets').innerHTML = BUDGETS.map((b, i) => `<button data-bud="${i}">${b.n}</button>`).join('');
  $('cards').innerHTML = ORDER.map((k, i) => `<button class="card${ORDER.length % 2 && i === ORDER.length - 1 ? ' wide' : ''}" data-tool="${k}"><img alt=""><span class="nm">${TYPES[k].name}</span><span class="ct">${TYPES[k].cost}</span><span class="bl">${TYPES[k].blurb}</span><kbd>${i + 1}</kbd></button>`).join('');
  $('maps').onclick = e => { const b = e.target.closest('button'); if (b) A.setMap(+b.dataset.map); };
  $('budgets').onclick = e => { const b = e.target.closest('button'); if (b) { ui.budget = +b.dataset.bud; refresh(); } };
  $('cards').onclick = e => { const b = e.target.closest('button'); if (b) pickTool(b.dataset.tool); };
  $('undo').onclick = () => { undo(); refresh(); };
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
  cards();
  $('sides').innerHTML = TEAMS.map((T, t) => {
    const B = BUDGETS[ui.budget].v, c = armyCost(t), n = units.filter(u => u.team === t).length;
    return `<button data-team="${t}" class="side ${t ? 'red' : 'blue'} ${ui.team === t ? 'on' : ''}"><b>${T.name}</b><span>${n} unit${n === 1 ? '' : 's'}</span><i><s style="width:${B > 1e8 ? 0 : Math.min(100, c / B * 100)}%"></s></i><em>${c.toLocaleString()}${B > 1e8 ? '' : ' / ' + B.toLocaleString()}</em></button>`;
  }).join('');
  document.body.classList.toggle('red', ui.team === 1);
  if (ui.group.some(g => !A.placementOf(g))) ui.group = ui.group.filter(g => A.placementOf(g));
  document.body.toggleAttribute('data-sel', ui.group.length > 0);
  $('plans').classList.toggle('on', A.plansOn());
  $('dir').classList.toggle('on', cam.director);
  $('fight').disabled = !(alive(0) && alive(1));
  $('fightHint').textContent = alive(0) && alive(1) ? 'Both armies are ready' : !alive(0) && !alive(1) ? 'Place both armies, or press Auto-fill for each side' : `${TEAMS[alive(0) ? 1 : 0].name} has no army yet`;
}

function cards() {   // the unit cards, in the colours of the side the next drop would go to
  const sd = shown();
  document.querySelectorAll('#cards .card').forEach(b => {
    const k = b.dataset.tool, src = thumbs[sd + k] || ''; b.classList.toggle('on', k === ui.tool);
    const im = b.querySelector('img'); if (im.getAttribute('src') !== src) im.src = src;
    b.classList.toggle('poor', TYPES[k].cost > budgetLeft(sd));
  });
}

export function say(s, t = 2.2) { const m = $('msg'); m.textContent = s; m.style.opacity = 1; ui.msgT = t; }

// ───────────────────────── placing and removing on the board
const undo = () => { if (ui.group.length && !ui.group.map(g => A.undoPoint(g)).some(Boolean)) ui.group = []; };   // each selected squad's last point; with none left, let go
export function bindBoard(el) {
  let down = null; const box = $('box');
  const boxOn = e => down && down[2] === 0 && !down[4] && e.pointerType !== 'touch' && Math.abs(e.clientX - down[0]) + Math.abs(e.clientY - down[1]) > 7;
  el.addEventListener('pointermove', e => {
    if (A.phase() !== 'setup' || e.pointerType === 'touch') { box.hidden = true; return; }
    if (!(e.buttons & 1)) { box.hidden = true; if (down && down[2] === 0) down = null; }   // let go somewhere else (over a panel)
    else if (boxOn(e)) {   // a left drag draws the selection box
      const [x0, y0] = down; Object.assign(box.style, { left: Math.min(x0, e.clientX) + 'px', top: Math.min(y0, e.clientY) + 'px', width: Math.abs(e.clientX - x0) + 'px', height: Math.abs(e.clientY - y0) + 'px' }); box.hidden = false;
    }
    const was = shown(), p = groundPick(e.clientX, e.clientY); ui.hover = p ? [p.x, p.z] : null;
    if (shown() !== was) cards();
  });
  el.addEventListener('pointerleave', () => { const was = shown(); ui.hover = null; if (shown() !== was) cards(); });
  el.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY, e.button, performance.now(), e.shiftKey]; });
  el.addEventListener('pointerup', e => {
    if (!down || A.phase() !== 'setup') { down = null; box.hidden = true; return; }
    const drag = boxOn(e), [x0, y0, btn, t0, sh] = down; down = null; box.hidden = true;
    if (drag) {   // the squads in the box, of the side with more there
      ui.group = boxSelect(x0, y0, e.clientX, e.clientY);
      if (ui.group.length) { ui.team = A.placementOf(ui.group[0])?.team ?? ui.team; say(ui.group.length > 1 ? `${ui.group.length} squads: click the map to send them (G: ${ui.form === 'line' ? 'line' : 'column'})` : 'Squad selected', 1.6); }
      refresh(); return;
    }
    if (Math.abs(e.clientX - x0) + Math.abs(e.clientY - y0) > 7 || sh) return;
    const p = groundPick(e.clientX, e.clientY), long = performance.now() - t0 > 600;
    const remove = () => { if (!p) return; const k = removeGroupAt(p.x, p.z, 0) ?? removeGroupAt(p.x, p.z, 1); if (k) { A.removed(); refresh(); } };
    if (long) { if (e.pointerType === 'touch') remove(); return; }   // on a touch screen, a long press takes a squad back
    if (btn === 2) {   // undo the selected squad's last point (with none left, let go of it); with none selected, take back the squad
      if (ui.group.length) { undo(); refresh(); } else remove();
      return;
    }
    if (btn !== 0) return;
    const g = p && A.groupAt(p.x, p.z);   // a squad, of either side, under the pointer: select it to route it, or let go of it
    if (g != null) { ui.sel = ui.sel === g ? null : g; if (ui.sel != null) ui.team = A.placementOf(g)?.team ?? ui.team; refresh(); return; }
    if (ui.group.length) { routeClick(e.clientX, e.clientY); return; }
    if (p) tryPlace(p.x, p.z);
  });
}
// with squads selected, a click on the map adds a waypoint (for a group, one each, in line or column); a building
// sends infantry in (of a group, the nearest infantry squad; the rest wait outside)
function routeClick(cx, cy) {
  const p = pickWorld(cx, cy) || groundPick(cx, cy); if (!p) return;
  const r = ui.group.length > 1 ? A.addGroupPoint(ui.group, p.x, p.z, ui.form) : A.addPoint(ui.sel, p.x, p.z);
  if (r === 'occupy') { say(ui.group.length > 1 ? 'One squad takes that building; the rest wait outside' : 'They will take that building and hold it', 1.8); ui.group = []; }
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
function pickTool(k) { ui.tool = k; ui.sel = null; refresh(); }

function tryPlace(x, z) {   // the zone the unit is dropped in decides its side
  const T = TYPES[ui.tool], t = sideAt(x), [a, b] = ZONES[t];
  if (x < a || x > b || z < ZZ[0] || z > ZZ[1]) { say(`Drop units in the blue zone (west) or the red zone (east)`); return; }
  if (T.cost > budgetLeft(t)) { say(`Not enough left in ${TEAMS[t].name}'s budget`); return; }
  if (!canPlace(ui.tool, t, x, z)) { say(`Not there: ${TEAMS[t].name}'s units go on open ground inside the zone`); return; }
  A.place(ui.tool, t, x, z); ui.team = t; refresh();
}
export function stepGhost() {
  if (A.phase() !== 'setup' || !ui.hover || !ui.tool || ui.group.length) { ghost(null); return; }
  const [x, z] = ui.hover, t = sideAt(x); ghost(ui.tool, t, x, z, canPlace(ui.tool, t, x, z) && TYPES[ui.tool].cost <= budgetLeft(t));
}

// ───────────────────────── keys
export function bindKeys() {
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.repeat) return;
    const ph = A.phase();
    if (ph === 'setup' && e.code >= 'Digit1' && e.code <= 'Digit' + ORDER.length) pickTool(ORDER[+e.code.slice(5) - 1]);
    else if (ph === 'setup' && e.code === 'Tab') { e.preventDefault(); ui.team ^= 1; ui.sel = null; refresh(); }
    else if (e.code === 'Escape' && ui.group.length) { ui.group = []; refresh(); }
    else if (ph === 'setup' && e.code === 'KeyG') { ui.form = ui.form === 'line' ? 'column' : 'line'; say(ui.form === 'line' ? 'Groups go in a line' : 'Groups go in a column', 1.4); }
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
