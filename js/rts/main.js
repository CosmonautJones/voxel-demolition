// ───────────────────────── Voxel Front: a tilt-shift battle simulator on the demolition engine
import * as THREE from 'three';
import { STEP, TOD } from '../constants.js';
import { S, hooks, fuelQ, timers, runTimers } from '../state.js';
import { renderer, scene, camera, sun, setTod, placeSun, R } from '../render.js';
import { audioInit } from '../audio.js';
import { W, ihReset, LS, LG, LAYERS, tX0, tX1, tZ0, tZ1, setGrid, resizeLayer, anyDirty, bakeAO, uploadLayers, matter } from '../world.js';
import { getPc, resetParticles, stepParticles, shed, dustMat, resetDust, stepDust, fx, resetFx, stepFx, stepFires } from '../fx.js';
import { solve, solveAll, chunks, stepChunks } from '../physics.js';
import { GRID, MAP_M, TYPES, ORDER, ZONES, ZZ, BUDGETS } from './config.js';
import { groundSetup, buildMap, zoneMeshes, MAPS } from './map.js';
import { navAll, navRows } from './nav.js';
import { scanSites } from './sites.js';
import { startPlans } from './routes.js';
import { sites, siteAt } from './sites.js';
import { canWalk } from './nav.js';
import { drawRoutes } from './routedraw.js';
import { formation } from './select.js';
import { cam, stepCam, bindCam, frameMap, zoomK, shake, hotspot } from './camera.js';
import { TS, initTilt, resizeTilt, renderFrame } from './post.js';
import { units, combat, npcKill, placeSquad, canPlace, groupAt, clearUnits, resetStats, stepBattle, afterPhysics, stepDead, draw, setRings, alive, strength, armyCost, stats } from './units.js';
import { ui, makeThumbs, initUI, refresh, bindBoard, bindKeys, stepGhost, drawBattle, showEnd, hideEnd, say, stepMsg, budgetLeft } from './ui.js';

const G = { gidN: 0, phase: 'setup', map: 0, speed: 1, time: 0, endT: 0, blocks0: 0, slowT: 0, placements: [], battleMs: 0, battleN: 0, plansOn: false };   // battleMs/N: time spent in the battle step, read by the tests

// ───────────────────────── hooks the engine calls upward
Object.assign(hooks, {
  getSceneExt: () => 52,
  resize, shed, fx,
  getCombat: combat, npcKill,
  bigFall: (c, m) => { shake(Math.min(1, m / 20000)); hotspot(c.mesh.position.x, c.mesh.position.z, 5); },
  onGridResize: () => {}, npcBlast: () => {}, npcScare: () => {}, npcHear: () => {}, vehDie: () => {}, say: () => {}, hurt: () => {}, blastHero: () => {},
});

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  dustMat.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
  resizeTilt();
}

// ───────────────────────── a fresh board: empty the grid, build the map, settle it
function resetWorld() {
  for (const c of chunks) { scene.remove(c.mesh); c.mesh.dispose(); }
  chunks.length = 0; resetParticles();
  for (const L of LAYERS) for (let c = 0, n = L.m.count; c < n; c++) W.mat[L.cell[c]] = 0;
  W.sup.fill(0, 0, W.yUse * W.NXZ); W.yUse = 0; ihReset();
  if (W.NX !== GRID) setGrid(GRID);
  for (const L of LAYERS) { L.m.count = 0; if (L.stress) L.stress.fill(0); resizeLayer(L, 65536); }
  resetDust(); tX0.fill(W.NX); tX1.fill(-1); tZ0.fill(W.NZ); tZ1.fill(-1); resetFx(); matter.reset(); fuelQ.length = 0; timers.length = 0;
  S.structDirty = false; S.solveWait = 0; S.peakLoad = 0; S.blast = null;
  buildMap(G.map);
  bakeAO();
  for (const L of LAYERS) resizeLayer(L, L.m.count + (L.m.count >> 2) + 8192);
  solveAll(); navAll(); scanSites();
  G.blocks0 = LS.m.count + LG.m.count;
  const sc = sun.shadow.camera, ext = 52; placeSun(); sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.far = 260; sc.updateProjectionMatrix();
  S.shadowDirty = true;
}

// a waypoint at (x, z): the point itself if it is walkable and exact, else the nearest walkable cell centre within 3 m
function snap(x, z, exact) {
  if (exact && canWalk(x, z)) return [x, z];
  let best = null, bd = 3.01;
  for (let cz = Math.floor(z - 3); cz <= z + 3; cz++) for (let cx = Math.floor(x - 3); cx <= x + 3; cx++) {
    const d = Math.hypot(cx + .5 - x, cz + .5 - z); if (d < bd && canWalk(cx + .5, cz + .5)) { bd = d; best = [cx + .5, cz + .5]; }
  }
  return best;
}
function untie(p) { delete p.gid; delete p.g0; delete p.rank; }   // out of its group: its group points are gone
function respawn() { ui.sel = null; clearUnits(); for (const p of G.placements) p.grp = canPlace(p.type, p.team, p.x, p.z) ? placeSquad(p.type, p.team, p.x, p.z) : -1; }
function syncPlacements() {   // keep the list of placements in step with what is on the board (squads can be removed)
  const groups = new Set(units.map(u => u.grp)); G.placements = G.placements.filter(p => groups.has(p.grp));
}

// ───────────────────────── phases
function setPhase(p) {
  G.phase = p; zoneMeshes.forEach(m => { m.visible = p === 'setup'; }); setRings(p === 'setup' ? .7 : .42);
  if (p !== 'setup') ui.hover = null;
  refresh();
}
const actions = {
  phase: () => G.phase, map: () => G.map, speed: () => G.speed,
  setMap(i) {   // squads that fit stay; their routes and building orders were drawn for the old map
    if (G.phase !== 'setup' || i === G.map) return; G.map = i; for (const p of G.placements) { p.route = []; p.occ = -1; untie(p); }
    resetWorld(); respawn(); syncPlacements(); refresh(); say(MAPS[i].name + ': ' + MAPS[i].blurb, 3); },
  place(type, team, x, z) { const grp = placeSquad(type, team, x, z); G.placements.push({ type, team, x, z, grp }); },
  removed() { syncPlacements(); },
  // routes: a squad's waypoints, set in setup. A point on a building, for infantry, sends them in and ends the route.
  groupAt: (x, z, t) => t != null ? groupAt(x, z, t) : groupAt(x, z, 0) ?? groupAt(x, z, 1),   // without a side: either
  selectSquad(g) { ui.sel = g; refresh(); },
  placementOf: g => G.placements.find(p => p.grp === g) || null,
  addPoint(g, x, z) {
    const p = actions.placementOf(g); if (!p || (p.occ ?? -1) >= 0) return 'refused';
    const si = siteAt(x, z), s = sites[si];
    if (s && TYPES[p.type].kind === 'inf') {
      if (G.placements.some(q => q !== p && q.team === p.team && q.occ === si)) return 'refused';   // one squad of a side per building
      (p.route ||= []).push([(s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2]); p.occ = si; return 'occupy';
    }
    const best = snap(x, z); if (!best) return 'refused';
    (p.route ||= []).push(best); return 'ok';
  },
  // a group sent to (x, z): one point each, 4 m apart across the march ('line') or all the same ('column'). On a
  // building, the nearest infantry squad goes in and the rest stop outside it, on the side they come from. The
  // squads share a group id (gid): they keep pace on the way (routes.js).
  addGroupPoint(gs, x, z, form = 'line') {
    let ps = gs.map(actions.placementOf).filter(p => p && (p.occ ?? -1) < 0);
    if (ps.length < 2) return ps.length ? actions.addPoint(ps[0].grp, x, z) : 'refused';
    if (!ps.every(p => p.gid != null && p.gid === ps[0].gid && (p.g0 || 0) <= (p.route || []).length)) { const gid = ++G.gidN; for (const p of ps) { p.gid = gid; p.g0 = (p.route || []).length; } }
    const from = p => p.route?.length ? p.route.at(-1) : [p.x, p.z];
    let occ = false, ok = false;
    const s = sites[siteAt(x, z)];
    if (s) {
      const inf = ps.filter(p => TYPES[p.type].kind === 'inf').sort((a, b) => Math.hypot(from(a)[0] - x, from(a)[1] - z) - Math.hypot(from(b)[0] - x, from(b)[1] - z));
      for (const p of inf) if (actions.addPoint(p.grp, x, z) === 'occupy') { occ = true; ps = ps.filter(q => q !== p); break; }
      if (!ps.length) return 'occupy';
      // outside: 3 m beyond the building's edge, toward the rest of the group's centre
      const mx = (s.x0 + s.x1) / 2, mz = (s.z0 + s.z1) / 2, cx = ps.reduce((a, p) => a + from(p)[0], 0) / ps.length, cz = ps.reduce((a, p) => a + from(p)[1], 0) / ps.length;
      let dx = cx - mx, dz = cz - mz; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      const k = Math.min(Math.abs(dx) > 1e-6 ? ((s.x1 - s.x0) / 2 + 3) / Math.abs(dx) : 1e9, Math.abs(dz) > 1e-6 ? ((s.z1 - s.z0) / 2 + 3) / Math.abs(dz) : 1e9);
      x = mx + dx * k; z = mz + dz * k;
    }
    for (const f of formation(ps.map(from), x, z, form)) {
      const p = ps[f.i], q = snap(f.x, f.z, true); if (!q) continue;
      (p.route ||= []).push(q); p.rank = f.rank; ok = true;
    }
    return occ ? 'occupy' : ok ? 'ok' : 'refused';
  },
  undoPoint(g) { const p = actions.placementOf(g); if (!p || !p.route || !p.route.length) return false; p.route.pop(); p.occ = -1; if (p.route.length <= (p.g0 || 0)) untie(p); return true; },
  togglePlans() { G.plansOn = !G.plansOn; say(G.plansOn ? 'Plans shown' : 'Plans hidden', 1); refresh(); },
  plansOn: () => G.plansOn,
  clearSide(t) { clearUnits(t); syncPlacements(); },
  autofill,
  fight() {
    if (G.phase !== 'setup' || !alive(0) || !alive(1)) { if (G.phase === 'setup') say('Both sides need an army: place units, or press Auto-fill for each side', 2.6); return; }
    resetStats(); G.time = 0; G.endT = 0; ui.sel = null; startPlans(G.placements, units); setPhase('battle'); setSpeed(1);
    say('Battle!', 1.4); hotspot(MAP_M / 2, MAP_M / 2, 1);
  },
  setSpeed,
  rematch() { hideEnd(); resetWorld(); respawn(); syncPlacements(); setPhase('setup'); actions.fight(); },
  edit() { hideEnd(); resetWorld(); respawn(); syncPlacements(); setPhase('setup'); },
  cycleTod() { setTod((S.tod + 1) % TOD.length); fogFit(); say(TOD[S.tod].name, 1.2); },
};
function setSpeed(s) { G.speed = s; }

// an army that spends the budget: a backbone of riflemen, rockets to answer armour, some tanks and a gun or two
function autofill(t) {
  const B = Math.min(BUDGETS[ui.budget].v, 5200), [a, b] = ZONES[t], f = t ? -1 : 1;
  let left = B - armyCost(t), tries = 0; const from = G.placements.length;
  const want = left > 3000 ? ['tank', 'rifle', 'rocket', 'rifle', 'arty', 'tank', 'sniper', 'rocket', 'rifle', 'rifle', 'rocket', 'tank', 'rifle'] : ['rifle', 'rocket', 'tank', 'rifle', 'sniper', 'rocket', 'arty', 'rifle'];
  let snipers = G.placements.filter(p => p.team === t && p.type === 'sniper').length;
  for (let i = 0; tries < 400 && left >= 240; tries++) {
    const type = want[i % want.length], T = TYPES[type];
    if (type === 'sniper' && snipers) { i++; continue; }   // one sniper team an army
    if (T.cost > left) { i++; if (i > want.length * 2) break; continue; }
    const depth = type === 'arty' ? .15 : type === 'sniper' ? .35 : type === 'tank' ? .55 : .8, span = (b - a) - 5;
    const x = (t ? b - 2.5 : a + 2.5) + f * span * (depth * (.6 + Math.random() * .4)) * (t ? 1 : 1), z = ZZ[0] + 5 + Math.random() * (ZZ[1] - ZZ[0] - 10);
    if (!canPlace(type, t, x, z)) continue;
    actions.place(type, t, x, z); left -= T.cost; i++; if (type === 'sniper') snipers++;
  }
  autoPlans(t, from);
  refresh();
}

// plans for the squads auto-fill placed (guns stay put): about a third hold where they stand, 40 % swing round a flank,
// and up to two infantry squads a side take the buildings on their own half nearest the middle
function autoPlans(t, from) {
  const mid = MAP_M / 2, front = ZONES[t][t ? 0 : 1], efront = ZONES[1 - t][t ? 1 : 0];
  let held = G.placements.filter(p => p.team === t && (p.occ ?? -1) >= 0).length;
  const offSite = (x, z) => { for (let k = 0; k < 9 && siteAt(x, z) >= 0; k++) z += z < mid ? -1 : 1; return z; };   // a flank point never lands on a building
  for (const p of G.placements.slice(from)) {
    if (p.type === 'arty' || p.type === 'sniper') continue;   // guns stay put; snipers find their own perch
    const r = Math.random();
    if (r < .35) continue;
    if (r >= .75 && TYPES[p.type].kind === 'inf' && held < 2) {
      let best = -1, bd = 1e9;
      sites.forEach((s, i) => {
        const cx = (s.x0 + s.x1) / 2, d = Math.abs(cx - mid);
        if ((cx < mid) === (t === 0) && s.slots.length && d < bd && !G.placements.some(q => q.team === t && q.occ === i)) { bd = d; best = i; }
      });
      if (best >= 0 && actions.addPoint(p.grp, (sites[best].x0 + sites[best].x1) / 2, (sites[best].z0 + sites[best].z1) / 2) === 'occupy') { held++; continue; }
    }
    const fz = (Math.random() < .5 ? 18 : 78) + Math.random() * 8 - 4;
    for (const [x, z] of [[front, fz], [mid, fz], [efront, p.z]]) actions.addPoint(p.grp, x, offSite(x, z));
  }
}

function fogFit() { scene.fog.near = 170; scene.fog.far = 900; }

// ───────────────────────── loop
let last = performance.now(), acc = 0, fpsT = 0, fpsN = 0, fps = 60, frameN = 0, slowN = 0, pxr = Math.min(devicePixelRatio, 2);
function tick(rdt) {
  let sp = G.phase === 'battle' ? G.speed : 1;
  if (G.slowT > 0) { G.slowT -= rdt; sp *= .3; }
  const dt = rdt * sp;
  if (G.phase === 'battle' && dt > 0) { const t0 = performance.now(); stepBattle(dt); G.battleMs += performance.now() - t0; G.battleN++; G.time += dt; }
  runTimers(dt);
  acc += dt; let steps = 0; const maxS = Math.ceil(4 * Math.max(1, sp));
  while (acc >= STEP && steps < maxS) { stepChunks(STEP); stepParticles(STEP); acc -= STEP; steps++; }
  if (steps === maxS) acc = 0;
  afterPhysics(dt); stepDead(dt);
  matter.step(dt);
  if (S.crushT > 0 && (S.crushT -= dt) <= 0) S.structDirty = true;
  S.solveWait -= rdt;
  if (S.structDirty && S.solveWait <= 0) {
    const t0 = performance.now(); solve(); S.solveMs = performance.now() - t0; S.solveWait = Math.min(.45, S.solveMs * .003);
    S.structDirty = anyDirty(); if (!S.structDirty) S.blast = null;
  }
  stepDust(dt); stepFx(dt); stepFires(dt);
  navRows(G.phase === 'battle' ? 3 : 1);
  if (G.phase === 'battle') {
    const a0 = alive(0), a1 = alive(1);
    if ((!a0 || !a1) && !G.endT) { G.endT = .01; G.slowT = 1.6; G.win = a0 ? 0 : a1 ? 1 : -1; }
    else if (G.time > 300 && !G.endT) { const s0 = strength(0), s1 = strength(1); G.endT = .01; G.win = s0 > s1 * 1.05 ? 0 : s1 > s0 * 1.05 ? 1 : -2; }   // five minutes in, the stronger side has it
    if (G.endT && (G.endT += rdt) > 3.2) { G.phase = 'over'; refresh(); showEnd(G.win, G.time, G.blocks0 - LS.m.count - LG.m.count); }
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const rdt = Math.min(.05, (now - last) / 1000); last = now; frameN++;
  tick(rdt);
  stepCam(rdt * (G.slowT > 0 ? .6 : 1), rdt);
  stepGhost(); draw(); stepMsg(rdt);
  drawRoutes(G.placements, ui.group, G.phase === 'setup' ? 1 : G.plansOn ? .6 : G.phase === 'battle' ? Math.max(0, 1 - G.time / 2) : 0);   // routes fade out as the battle starts
  uploadLayers();
  const moving = G.phase === 'battle' || chunks.length > 0 || getPc() > 0;
  if (S.shadowDirty || (moving && frameN % (fps < 40 ? 3 : 1) === 0)) { renderer.shadowMap.needsUpdate = true; S.shadowDirty = false; }
  renderFrame(zoomK());
  if (G.phase !== 'setup') drawBattle(G.time, G.speed);
  fpsN++; if ((fpsT += rdt) > .5) {
    fps = Math.round(fpsN / fpsT); fpsT = fpsN = 0;
    if (fps < 26 && pxr > .7) { if (++slowN >= 4) { slowN = 0; pxr *= .8; renderer.setPixelRatio(pxr); resize(); } } else slowN = 0;
    if (statsOn) document.getElementById('stats').textContent = `${fps} fps · ${(LS.m.count + LG.m.count).toLocaleString()} blocks · ${chunks.length} bodies · ${units.filter(u => u.alive).length} units`;
  }
}
let statsOn = false;
addEventListener('keydown', e => { if (e.code === 'Backquote') { statsOn = !statsOn; document.getElementById('stats').hidden = !statsOn; } });

// ───────────────────────── boot
renderer.shadowMap.autoUpdate = false;
sun.shadow.mapSize.set(4096, 4096); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
addEventListener('resize', resize);
const wake = () => audioInit(); addEventListener('pointerdown', wake, true); addEventListener('keydown', wake, true);
resize();
groundSetup();
S.tod = 0; setTod(0); fogFit();
makeThumbs();
initUI(actions);
bindCam(renderer.domElement); bindBoard(renderer.domElement); bindKeys();
resetWorld(); setPhase('setup'); frameMap();
cam.tx = cam.gx; cam.tz = cam.gz; cam.dist = 160; cam.pitch = 1.2; cam.yaw = -1.4;   // the opening shot sweeps down onto the board
await initTilt();
requestAnimationFrame(frame);
document.getElementById('boot').classList.add('gone');

// ───────────────────────── console and test hooks
window.RTS = {
  G, units, stats, actions, cam, TS, S, ui,
  toScreen: (x, y, z) => { const v = new THREE.Vector3(x, y, z).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
  place: (type, team, x, z) => { if (!canPlace(type, team, x, z)) return false; actions.place(type, team, x, z); refresh(); return true; },
  autofill: t => autofill(t),
  tick: (dt, n = 1) => { for (let i = 0; i < n; i++) tick(dt); draw(); },
  info: () => ({ phase: G.phase, map: MAPS[G.map].name, blue: alive(0), red: alive(1), blocks: LS.m.count + LG.m.count, bodies: chunks.length, shots: stats.shots, time: G.time, fps }),
};
