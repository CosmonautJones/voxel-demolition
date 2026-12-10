// ───────────────────────── the armies: placement, the battle AI, weapons, projectiles, blasts and deaths
import * as THREE from 'three';
import { VS, NS, STEEL, GLASS, hash3 } from '../constants.js';
import { fuelQ } from '../state.js';
import { scene, camera } from '../render.js';
import { W, idx, addVox, delVox, raycast, damageSphere, solidW } from '../world.js';
import { fx, burst, puff, emit, fires, VOXM } from '../fx.js';
import { boom, tone, sample } from '../audio.js';
import { TEAMS, TYPES, WPN, ZONES, ZZ, GRID } from './config.js';
import { soldierGeo, legGeo, headlessGeo, gibParts, makeTank, makeGun, SS } from './models.js';
import { flowDir, groundAt, canWalk, navAround, buildField, coverToward, rough, cellOf } from './nav.js';
import { dig } from './terrain.js';
import { scorch, blood } from './map.js';
import { findCover, claimCell, releaseCell, clearClaims, poseFor } from './cover.js';
import { stepPlans, routeDir, clearPlans, planOf, walkable } from './routes.js';
import { shake, hotspot, cam } from './camera.js';

export const units = [];
export const stats = { lost: [0, 0], value: [0, 0], shots: 0, kills: [0, 0], feed: [] };
let clock = 0, nextId = 1, nextGrp = 1;
const tmp = { x: 0, z: 0, d: 0 };

// ───────────────────────── instanced infantry: one mesh per side and weapon for bodies, one per side for legs
const MAXI = 700;
const bodyIM = {}, legIM = [];
for (let t = 0; t < 2; t++) {
  for (const k of ['rifle', 'rocket', 'sniper']) for (const h of ['', 'h']) { const m = new THREE.InstancedMesh(h ? headlessGeo(t, k) : soldierGeo(t, k), VOXM, h ? MAXI / 2 : MAXI); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); bodyIM[t + k + h] = m; }
  const l = new THREE.InstancedMesh(legGeo(t), VOXM, MAXI * 2); l.count = 0; l.castShadow = true; l.frustumCulled = false; scene.add(l); legIM.push(l);
}
// rings under every unit, so the sides read at a glance from high up; health bars over the hurt
const ringIM = new THREE.InstancedMesh(new THREE.RingGeometry(.78, 1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: .6, depthWrite: false, toneMapped: false }), 900);
ringIM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(900 * 3), 3); ringIM.count = 0; ringIM.frustumCulled = false; ringIM.renderOrder = 2; scene.add(ringIM);
const barGeo = new THREE.PlaneGeometry(1, .14);
const barBack = new THREE.InstancedMesh(barGeo, new THREE.MeshBasicMaterial({ color: 0x15181c, transparent: true, opacity: .7, depthWrite: false, toneMapped: false }), 400);
const barFill = new THREE.InstancedMesh(barGeo, new THREE.MeshBasicMaterial({ toneMapped: false, depthWrite: false, transparent: true }), 400);
barFill.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(400 * 3), 3);
for (const b of [barBack, barFill]) { b.count = 0; b.frustumCulled = false; b.renderOrder = 3; scene.add(b); }
barFill.renderOrder = 4;
// a ghost of the squad about to be placed
const ghostIM = new THREE.InstancedMesh(new THREE.RingGeometry(.55, 1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: .85, depthWrite: false, toneMapped: false }), 16);
ghostIM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(16 * 3), 3); ghostIM.count = 0; ghostIM.frustumCulled = false; ghostIM.renderOrder = 5; scene.add(ghostIM);

// projectiles: glowing tracers for bullets and tank rounds, small solid bodies for rockets and shells
const MAXT = 600, tracerIM = new THREE.InstancedMesh(new THREE.BoxGeometry(.06, .06, 1).translate(0, 0, -.5), new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }), MAXT);
tracerIM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXT * 3), 3); tracerIM.count = 0; tracerIM.frustumCulled = false; scene.add(tracerIM);
const slugIM = new THREE.InstancedMesh(new THREE.BoxGeometry(.14, .14, .55), new THREE.MeshStandardMaterial({ color: 0x3d4234, roughness: .6, metalness: .3 }), 200);
slugIM.count = 0; slugIM.frustumCulled = false; slugIM.castShadow = true; scene.add(slugIM);

const M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), M3 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), S1 = new THREE.Vector3(), C1 = new THREE.Color(), YAX = new THREE.Vector3(0, 1, 0), ZAX = new THREE.Vector3(0, 0, 1);

// ───────────────────────── physics hooks: falling buildings land on soldiers and vehicles
const nP = new Float32Array(MAXI * 2 * NS), infList = [], vehicles = [];
export function combat() { return { npcN: infList.length, nP, vehicles, flares: [] }; }
export function npcKill(i, tx, tz, pw) { const u = infList[i]; if (u && u.alive) { const l = Math.hypot(tx, tz) || 1; kill(u, tx / l * pw * 3, 2 + pw, tz / l * pw * 3, 'debris'); } }

// ───────────────────────── placement
export function formation(type, team, x, z) {
  const T = TYPES[type], f = TEAMS[team].face, out = [];
  if (type === 'rifle') for (let i = 0; i < 6; i++) out.push([x + ((i / 3) | 0) * 1.5 * f - .75 * f, z + (i % 3 - 1) * 1.6]);
  else if (type === 'rocket') for (let i = 0; i < 3; i++) out.push([x, z + (i - 1) * 1.8]);
  else if (type === 'sniper') for (let i = 0; i < 2; i++) out.push([x, z + (i - .5) * 2]);
  else out.push([x, z]);
  return out.slice(0, T.squad);
}
export function canPlace(type, team, x, z) {
  const [a, b] = ZONES[team], m = TYPES[type].kind === 'inf' ? .5 : 2;
  for (const [px, pz] of formation(type, team, x, z)) {
    if (px < a + m || px > b - m || pz < ZZ[0] + m || pz > ZZ[1] - m || !canWalk(px, pz)) return false;
    for (const u of units) if (u.alive && Math.hypot(u.x - px, u.z - pz) < (u.T.r + TYPES[type].r) * .9 + .3) return false;
  }
  return true;
}
export function ghost(type, team, x, z, ok) {
  if (!type) { ghostIM.count = 0; return; }
  const F = formation(type, team, x, z), r = TYPES[type].r * 1.2 + .25;
  C1.set(ok ? TEAMS[team].ring : 0xff3030);
  F.forEach(([px, pz], i) => { ghostIM.setMatrixAt(i, M1.compose(V1.set(px, groundAt(px, pz) + .06, pz), Q.identity(), S1.set(r, 1, r))); ghostIM.setColorAt(i, C1); });
  ghostIM.count = F.length; ghostIM.instanceMatrix.needsUpdate = true; ghostIM.instanceColor.needsUpdate = true;
}

export function placeSquad(type, team, x, z) {
  const grp = nextGrp++;
  for (const [px, pz] of formation(type, team, x, z)) spawn(type, team, px, pz, grp);
  return grp;
}
function spawn(type, team, x, z, grp) {
  const T = TYPES[type], h = TEAMS[team].face > 0 ? Math.PI / 2 : -Math.PI / 2;
  const u = { id: nextId++, grp, team, type, T, kind: T.kind, x, z, y: groundAt(x, z), h, aim: h, pitch: 0, hp: T.hp, alive: true, deadT: 0,
    tgt: null, los: false, think: Math.random() * .4, cd: .5 + Math.random() * T.rof, walkT: Math.random() * 6, moving: 0, spotT: -99, recoil: 0,
    vx: 0, vz: 0, fall: 0, fx: 0, fy: 0, fz: 0, spin: 0, stuck: 0, mgCd: 0, mgN: 0, burst: 0, hold: 0, model: null, V: null, dmgT: 0 };
  if (u.kind === 'tank') { u.model = makeTank(team); scene.add(u.model.g); u.V = { g: u.model.g, hp: 20, hitT: 0, parked: true, u }; vehicles.push(u.V); }
  if (u.kind === 'gun') { u.model = makeGun(team); scene.add(u.model.g); u.V = { g: u.model.g, hp: 20, hitT: 0, parked: false, u }; vehicles.push(u.V); }
  units.push(u); syncModel(u); return u;
}
export function groupAt(x, z, team) {   // the squad with a man under the point, or null
  let best = null, bd = 1e9;
  for (const u of units) if (u.team === team && u.alive) { const d = Math.hypot(u.x - x, u.z - z) - u.T.r; if (d < bd) { bd = d; best = u; } }
  return best && bd <= 1.2 ? best.grp : null;
}
export function removeGroupAt(x, z, team) {   // the squad nearest the point, if the point is on one of its men
  let best = null, bd = 1e9;
  for (const u of units) if (u.team === team && u.alive) { const d = Math.hypot(u.x - x, u.z - z) - u.T.r; if (d < bd) { bd = d; best = u; } }
  if (!best || bd > 1.2) return null;
  const g = best.grp, type = best.type; for (let i = units.length - 1; i >= 0; i--) if (units[i].grp === g) dropUnit(i);
  return type;
}
function dropUnit(i) {
  const u = units[i]; if (u.model) { scene.remove(u.model.g); if (u.turretLoose) scene.remove(u.turretLoose); }
  if (u.V) { const k = vehicles.indexOf(u.V); if (k >= 0) vehicles.splice(k, 1); }
  units.splice(i, 1);
}
export function clearUnits(team) { clearPlans(); for (let i = units.length - 1; i >= 0; i--) if (team == null || units[i].team === team) { releaseCell(units[i]); dropUnit(i); } if (team == null) clearClaims(); for (let i = gibs.length - 1; i >= 0; i--) if (team == null || gibs[i].team === team) gibs.splice(i, 1); if (team == null) { shots.length = 0; stats.feed.length = 0; } }
export function resetStats() { stats.lost = [0, 0]; stats.value = [0, 0]; stats.shots = 0; stats.kills = [0, 0]; stats.feed.length = 0; clock = 0; }
export const alive = t => units.reduce((n, u) => n + (u.alive && u.team === t ? 1 : 0), 0);
export const strength = t => units.reduce((n, u) => n + (u.alive && u.team === t ? u.T.cost / u.T.squad * (u.hp / u.T.hp) : 0), 0);
export function armyCost(t) { const g = new Set(); let c = 0; for (const u of units) if (u.team === t && !g.has(u.grp)) { g.add(u.grp); c += u.T.cost; } return c; }

// ───────────────────────── sight
const eyeH = u => u.kind === 'inf' ? (u.inCover ? u.cv.eye : 1.45) : u.kind === 'tank' ? 1.6 : 1.1;
const pit = u => u.inCover && u.y < -.3;   // down in a crater
const midH = u => u.kind === 'inf' ? (u.alive ? (u.inCover ? (u.duck && pit(u) ? .3 : u.cv.aim) : u.slot ? (u.duck ? .5 : 1) : .95) : .2) : u.kind === 'tank' ? 1.0 : .7;
function los(a, b) {
  const ox = a.x, oy = a.y + eyeH(a), oz = a.z, dx = b.x - ox, dy = b.y + midH(b) - oy, dz = b.z - oz, d = Math.hypot(dx, dy, dz);
  if (d < .5) return true;
  const t = raycast(ox + dx / d * .45, oy + dy / d * .45, oz + dz / d * .45, dx / d, dy / d, dz / d, d - .45, 1600, GLASS);   // you can see through a window
  return t < 0 || t > d - .45 - (b.T.r + .2);
}

const PRIO = { rocket: -20, sniper: -15, rifle: -10 };   // a sniper's marks: the men who can hurt most first
// could a man standing at (x, z) see e? (a window he might move to)
export function seesFrom(x, z, e) {
  const oy = groundAt(x, z) + 1.45, dx = e.x - x, dy = e.y + midH(e) - oy, dz = e.z - z, d = Math.hypot(dx, dy, dz); if (d < .5) return true;
  const t = raycast(x + dx / d * .45, oy + dy / d * .45, z + dz / d * .45, dx / d, dy / d, dz / d, d - .45, 1600, GLASS);
  return t < 0 || t > d - .45 - (e.T.r + .2);
}
function acquire(u) {
  const T = u.T; let best = null, bd = 1e9, blind = null, bbd = 1e9;
  const cand = [];
  for (const e of units) {
    if (!e.alive || e.team === u.team) continue;
    const d = Math.hypot(e.x - u.x, e.z - u.z);
    if (u.kind === 'gun') {   // the howitzer fires on whatever anyone on its side has seen lately
      if (d < T.min || d > T.range || clock - e.spotT > 5) continue;
      const s = d * (.85 + .3 * hash3(e.id, u.id, (clock * 2) | 0)) - (e.kind === 'tank' ? 12 : e.kind === 'gun' ? 8 : 0);
      if (s < bd) { bd = s; best = e; }
      continue;
    }
    if (u.slot && Math.abs(wrap(Math.atan2(e.x - u.x, e.z - u.z) - Math.atan2(u.slot.dx, u.slot.dz))) > 1.4) continue;   // at a window he sees only out of it
    if (d > T.sight) continue;
    if (u.type === 'sniper') { if (e.kind !== 'tank') cand.push([d + (PRIO[e.type] ?? 0), e, d]); continue; }   // a sniper picks his mark, and leaves tanks alone
    cand.push([d - (u.type === 'rocket' && e.kind !== 'inf' ? 10 : 0), e, d]);
  }
  if (u.kind === 'gun') { u.tgt = best; u.los = !!best; return; }
  cand.sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < cand.length && i < 4; i++) {
    const e = cand[i][1];
    if (los(u, e)) { e.spotT = clock; best = e; break; }
    if (!blind && cand[i][2] <= T.range && clock - e.spotT < 3) { blind = e; bbd = cand[i][2]; }
  }
  if (best) { u.tgt = best; u.los = true; }
  else if (blind && u.kind !== 'inf' || blind && u.type === 'rocket' && bbd < T.range * .8) { u.tgt = blind; u.los = false; }   // a tank, or a rocket man, will fire into the wall a seen enemy is behind
  else { u.tgt = null; u.los = false; }
}

// ───────────────────────── projectiles
export const shots = [];
const PCOL = [[1.6, 2.2, 3.2], [3.4, 1.7, .6]];
function fire(kind, team, ox, oy, oz, tx, ty, tz, spread, src) {
  const w = WPN[kind], dx = tx - ox, dy = ty - oy, dz = tz - oz, d = Math.hypot(dx, dy, dz) || 1;
  let vx, vy, vz;
  if (kind === 'arty') {
    const T = Math.max(1.6, Math.min(4.2, Math.hypot(dx, dz) / 26));
    vx = dx / T; vz = dz / T; vy = (dy + .5 * w.grav * T * T) / T;
  } else {
    const ax = (Math.random() - .5) * 2 * spread, ay = (Math.random() - .5) * 2 * spread * .6, fl = d / w.speed;
    let ux = dx / d, uy = dy / d + .5 * w.grav * fl * fl / d, uz = dz / d;   // aim a little high for the drop
    const c = Math.cos(ax), s = Math.sin(ax); const rx = ux * c - uz * s, rz = ux * s + uz * c; ux = rx; uz = rz; uy += ay;
    const l = Math.hypot(ux, uy, uz); vx = ux / l * w.speed; vy = uy / l * w.speed; vz = uz / l * w.speed;
  }
  shots.push({ kind, team, x: ox, y: oy, z: oz, vx, vy, vz, t: 0, src, w });
  stats.shots++;
}

function unitHit(s, x0, y0, z0, x1, y1, z1) {   // the first unit the segment passes through: [t, unit]
  const sx = x1 - x0, sy = y1 - y0, sz = z1 - z0, L2 = sx * sx + sy * sy + sz * sz || 1e-6;
  let bt = 2, bu = null;
  for (const u of units) {
    if (!u.alive || u.team === s.team) continue;   // nothing hits its own side directly: the blast still can
    const ih = u.kind !== 'inf' ? .9 : u.duck && pit(u) ? .3 : u.inCover && u.cv.crouch ? (u.cv.eye + .2) / 2 : u.slot && u.duck ? .5 : .9;   // a kneeling man is a smaller mark
    const r = u.kind === 'inf' ? .36 : u.T.r * .85, cy = u.y + ih, hy = u.kind === 'inf' ? ih : 1;
    const ex = u.x - x0, ez = u.z - z0; if (ex * ex + ez * ez > L2 + 16) continue;
    let t = (ex * sx + (cy - y0) * sy + ez * sz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = x0 + sx * t - u.x, py = y0 + sy * t - cy, pz = z0 + sz * t - u.z;
    if (px * px + pz * pz < r * r && Math.abs(py) < hy && t < bt) { bt = t; bu = u; }
  }
  return bu ? [bt, bu] : null;
}

function stepShots(dt) {
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i], w = s.w;
    s.t += dt; s.vy -= w.grav * dt;
    const x0 = s.x, y0 = s.y, z0 = s.z, x1 = x0 + s.vx * dt, y1 = y0 + s.vy * dt, z1 = z0 + s.vz * dt;
    const L = Math.hypot(x1 - x0, y1 - y0, z1 - z0) || 1e-6;
    let tv = raycast(x0, y0, z0, (x1 - x0) / L, (y1 - y0) / L, (z1 - z0) / L, L, 200); const tvn = tv >= 0 ? tv / L : 2;
    const uh = s.t > .02 ? unitHit(s, x0, y0, z0, x1, y1, z1) : null;
    if (s.kind === 'rocket') { fx(x0, y0, z0, (Math.random() - .5) * .4, .3, (Math.random() - .5) * .4, .5, 1.4, .18, .5); fx(x0, y0, z0, -s.vx * .03, 0, -s.vz * .03, .25, .1, 1, 0); }
    if (s.kind === 'arty' && Math.random() < .5) fx(x0, y0, z0, 0, .2, 0, .25, .5, .08, .3);
    if (s.kind === 'arty' && s.vy < 0 && !s.whistle) { s.whistle = 1; tone('sine', 1500, 380, Math.min(2.5, -y0 / s.vy * 1.2 + .3), .05, { x: s.x, y: 0, z: s.z }, .01); }
    let hit = null;
    if (uh && uh[0] <= tvn) hit = [uh[0], uh[1]]; else if (tv >= 0) hit = [tvn, null];
    if (hit) {
      const t = hit[0], hx = x0 + (x1 - x0) * t, hy = y0 + (y1 - y0) * t, hz = z0 + (z1 - z0) * t;
      impact(s, hx, Math.max(0, hy), hz, hit[1]); shots.splice(i, 1); continue;
    }
    s.x = x1; s.y = y1; s.z = z1;
    if (s.t > 6 || s.y < -1 || s.x < -20 || s.z < -20 || s.x > GRID * VS + 20 || s.z > GRID * VS + 20) shots.splice(i, 1);
  }
  // draw them
  let nt = 0, ns = 0;
  for (const s of shots) {
    const sp = Math.hypot(s.vx, s.vy, s.vz) || 1;
    Q.setFromUnitVectors(ZAX, V2.set(s.vx / sp, s.vy / sp, s.vz / sp));
    if (s.kind === 'bullet' || s.kind === 'mg' || s.kind === 'shell') {
      if (nt >= MAXT) continue;
      const big = s.kind === 'shell', len = Math.min(big ? 4 : 2.4, s.t * sp);
      tracerIM.setMatrixAt(nt, M1.compose(V1.set(s.x, s.y, s.z), Q, S1.set(big ? 2.4 : 1, big ? 2.4 : 1, len)));
      const c = big ? [3.5, 2.6, 1.4] : PCOL[s.team]; C1.setRGB(c[0], c[1], c[2]); tracerIM.setColorAt(nt++, C1);
    } else if (ns < 200) slugIM.setMatrixAt(ns++, M1.compose(V1.set(s.x, s.y, s.z), Q, S1.set(1, 1, s.kind === 'arty' ? 1.3 : 1)));
  }
  tracerIM.count = nt; slugIM.count = ns; tracerIM.instanceMatrix.needsUpdate = true; if (nt) tracerIM.instanceColor.needsUpdate = true; slugIM.instanceMatrix.needsUpdate = true;
}

function impact(s, x, y, z, u) {
  const w = s.w;
  if (s.kind === 'bullet' || s.kind === 'mg') {
    if (u) { hurt(u, w.dmg * (w.vs[u.kind] ?? 1) * (.75 + Math.random() * .5), s.vx * .05, 1.2, s.vz * .05, s.src, 'shot'); if (u.kind !== 'inf') fx(x, y, z, 0, 1, 0, .25, .12, .9, 0); }
    else {
      damageSphere(x, y, z, w.r, w.pw, 0, 0, 0, .5, true);
      if (Math.random() < .35) puff(x, y, z, 1, .15, .35);
      if (y < .08 && Math.random() < .5) emit(x, .05, z, (Math.random() - .5) * 1.5, 1.5 + Math.random() * 1.5, (Math.random() - .5) * 1.5, .42, .36, .22, .1, false);
    }
    return;
  }
  if (u && s.kind !== 'arty') { const l = Math.hypot(s.vx, s.vz) || 1; x -= s.vx / l * .3; z -= s.vz / l * .3; }
  blast(x, y, z, w, s.team, s.src, u);
}

export function blast(x, y, z, w, team, src, direct) {
  const broken = damageSphere(x, y + .1, z, w.r, w.pw, 0, 0, 0, 1, true);
  burst(x, y + .3, z, Math.min(2.2, w.r * .6)); puff(x, y + .3, z, 4 + (w.r * 4 | 0), w.r * 1.2, 2 + w.r);
  for (let k = 0; k < 6 + w.r * 6; k++) { const a = Math.random() * 6.28, v = 3 + Math.random() * 6 * w.r; emit(x, y + .2, z, Math.cos(a) * v * .4, 4 + Math.random() * 6 * w.r, Math.sin(a) * v * .4, .32, .27, .18, .1 + Math.random() * .12, false); }   // thrown earth
  if (y < .7 && !(w.crater && dig(x, z, w.crater[0], w.crater[1]))) scorch(x, z, w.r * 1.7 + .4);   // a crater, or where the ground can't be dug a scorch mark
  if (w.r > 1.4 && Math.random() < .5 || broken > 60) fires.push([x, Math.max(.2, y), z, 5 + Math.random() * 7, .6 + w.r * .3]);
  const pos = { x, y, z }, big = w.r > 2;
  if (!sample(big ? 'blast' : Math.random() < .5 ? 'boom1' : 'boom2', big ? .9 : .65, pos, .012, big ? .85 : 1)) boom(big ? .8 : .55, big ? 900 : 1400, big ? 1.6 : .9, pos, .012);
  const cd = Math.hypot(x - cam.tx, z - cam.tz); shake(Math.max(0, (w.r * .45) * (1 - cd / 60)));
  hotspot(x, z, w.pw / 100);
  navAround(x, z, w.r + 1.5);
  for (const u of units) {
    if (!u.alive && u.kind === 'inf') continue;
    const dx = u.x - x, dy = u.y + midH(u) - y, dz = u.z - z, d = Math.hypot(dx, dy * .7, dz), R = w.splash + (u.kind === 'inf' ? 0 : u.T.r * .5);
    if (d >= R && u !== direct) continue;
    const f = u === direct ? 1 : Math.pow(1 - d / R, 1.2), ff = u.team === team ? .6 : 1;
    const l = d || 1, kick = 4 + 9 * f;
    hurt(u, w.dmg * f * (w.vs[u.kind] ?? 1) * ff, dx / l * kick, 3 + 7 * f, dz / l * kick, src, 'blast', f * w.dmg / 100);
  }
}

function hurt(u, dmg, kx, ky, kz, src, why = 'fire', sev = 0) {
  if (!u.alive || dmg <= 0) return;
  u.hp -= dmg; u.dmgT = 3;
  if (src && src.alive && !u.tgt) { u.tgt = src; u.think = .4; }
  if (u.hp <= 0) { if (src) stats.kills[src.team]++; kill(u, kx, ky, kz, why, sev); }
}

const FNAME = { rifle: 'rifleman', rocket: 'rocket trooper', tank: 'tank', arty: 'howitzer', sniper: 'sniper' };
function kill(u, kx, ky, kz, why, sev = 0) {
  if (!u.alive) return;
  u.alive = false; u.hp = 0; u.deadT = 0; u.tgt = null; releaseCell(u); u.cv = null; u.inCover = false;
  if (u.slotQ) u.slotQ.by = null; if (u.slot) u.slot.by = null; u.slot = u.slotQ = null;   // his window is free for the next man
  stats.lost[u.team]++; stats.value[u.team] += u.T.cost / u.T.squad;
  if (u.kind === 'inf') {   // how a toy soldier dies depends on what hit him: blown to his blocks, legs taken off, a head shot away, or just knocked flat
    u.fx = kx; u.fy = ky; u.fz = kz; u.spin = (Math.random() - .5) * 10; u.fall = 0; u.fdir = Math.random() < .5 ? -1 : 1;
    u.rx = 0; u.wx = 0; u.rxT = null; u.legs = 3; u.head = true; u.piv = 0; u.landed = false;
    const P = TEAMS[u.team].pal, pos = { x: u.x, y: u.y + 1, z: u.z }, r = Math.random();
    if (why === 'crush' || sev > .75 + r * .5) {   // in pieces
      const soft = why === 'crush' ? .35 : 1;
      u.gibbed = true; spawnGibs(u, kx, ky, kz, soft, ['head', 'torso', 'armL', 'armR', 'legL', 'legR', 'gun']);
      bleed(u.x, u.y + 1, u.z, why === 'crush' ? 12 : 26, kx, ky, kz, soft);
      blood(u.x + (Math.random() - .5) * .6, groundAt(u.x, u.z), u.z + (Math.random() - .5) * .6, .5 + Math.random() * .3 + (why === 'crush' ? .25 : 0));
      sample('gore', .55, pos, .03, .85 + Math.random() * .3, 30);
    } else if (sev > .35 + r * .4 || why === 'debris' && Math.random() < .5) {   // the legs go one way, the rest cartwheels the other
      const lose = Math.random() < .55 ? 3 : Math.random() < .5 ? 1 : 2;
      spawnGibs(u, kx * .7, ky * .6, kz * .7, .8, [lose & 1 ? 'legL' : '', lose & 2 ? 'legR' : '']);
      u.legs = 3 & ~lose;
      if (!u.legs) { u.piv = 1.05; u.y += 1.05; }   // without legs he turns about his middle
      u.fy = ky * 1.1 + 2.5; u.fx *= .8; u.fz *= .8; u.wx = u.fdir * (8 + Math.random() * 9);
      bleed(u.x, u.y + (u.piv ? 0 : .7), u.z, 14, kx, ky, kz, .8);
      sample('gore', .5, pos, .03, 1 + Math.random() * .2, 30);
    } else if (why === 'shot' && Math.random() < .35) {   // a head shot: off comes the helmet, and what is in it
      u.head = false; spawnGibs(u, kx * .35, 2.5, kz * .35, 1, ['head']);
      bleed(u.x, u.y + 1.35, u.z, 8, kx, 2, kz, .5);
      sample('flesh', .45, pos, .04, 1.1, 40);
    } else {
      if (why === 'blast') u.wx = u.fdir * (2.5 + sev * 9);   // a near miss still sends him head over heels
      bleed(u.x, u.y + 1.1, u.z, why === 'shot' ? 3 : 6, kx, ky, kz, .4);
      if (why === 'debris') sample('flesh', .25, pos, .03, 1, 80);
    }
    for (let k = 0; k < 3; k++) { C1.setHex(k ? P.uni : P.top); emit(u.x, u.y + 1, u.z, kx * .3 + (Math.random() - .5) * 2, 2 + Math.random() * 2, kz * .3 + (Math.random() - .5) * 2, C1.r, C1.g, C1.b, .25, false); }
    return;
  }
  // a vehicle or gun goes up
  feed(`${TEAMS[u.team].name} ${FNAME[u.type]} destroyed`, u.team);
  const x = u.x, y = u.y, z = u.z;
  burst(x, y + 1.2, z, 1.8); puff(x, y + 1, z, 14, 2.5, 3); fires.push([x, y + 1, z, 30 + Math.random() * 20, u.kind === 'tank' ? 1.4 : .9]);
  if (!sample('blast', 1, { x, y, z }, .01, .8)) boom(.9, 700, 2, { x, y, z }, .01);
  shake(.5); hotspot(x, z, 4);
  damageSphere(x, y + .8, z, 1.4, 120, 0, 0, 0, 1.2, true);
  if (u.V) { const k = vehicles.indexOf(u.V); if (k >= 0) vehicles.splice(k, 1); }
  const dark = c => c.traverse(m => { if (m.isMesh) { m.material = WRECK; } });
  if (u.kind === 'tank') {   // the turret is thrown, the hull becomes a burnt-out shell of steel blocks that can be shot apart
    const T = u.model.turret, wp = new THREE.Vector3(); T.getWorldPosition(wp);
    u.model.g.remove(T); T.position.copy(wp); T.rotation.set(0, u.aim, 0); scene.add(T); dark(T);
    u.turretLoose = T; u.tv = [(Math.random() - .5) * 4, 9 + Math.random() * 4, (Math.random() - .5) * 4]; u.tw = [(Math.random() - .5) * 6, (Math.random() - .5) * 6];
    stampWreck(u); scene.remove(u.model.g);
  } else { dark(u.model.g); for (const c of u.model.crew) { c.rotation.x = -Math.PI / 2; c.position.y = .15; } u.model.pivot.rotation.x = .3; }
  navAround(x, z, 3.5);
}
const WRECK = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x2e2b28, roughness: 1 });

function stampWreck(u) {   // the hull's box, turned to its heading, written into the grid as charred steel
  const c = Math.cos(u.h), s = Math.sin(u.h), x0 = Math.floor((u.x - 2.2) / VS), x1 = Math.ceil((u.x + 2.2) / VS), z0 = Math.floor((u.z - 2.2) / VS), z1 = Math.ceil((u.z + 2.2) / VS), yb = Math.max(0, Math.round(u.y / VS));
  for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) {
    if (gx < 2 || gz < 2 || gx >= W.NX - 2 || gz >= W.NZ - 2) continue;
    const px = (gx + .5) * VS - u.x, pz = (gz + .5) * VS - u.z, lx = px * c - pz * s, lz = px * s + pz * c;
    if (Math.abs(lx) > 1.12 || Math.abs(lz) > 1.6) continue;
    const top = Math.abs(lx) > .92 ? 3 : 5;
    for (let y = yb; y < yb + top; y++) {
      const i = idx(gx, y, gz); if (W.mat[i]) continue;
      const v = .05 + .06 * hash3(gx, y, gz), r = Math.abs(lx) > .92 ? .025 : v * 1.2;
      addVox(i, STEEL, 45, r, r * .95, r * .9);
    }
  }
}

function feed(s, t) { stats.feed.push({ s, t, at: clock }); if (stats.feed.length > 6) stats.feed.shift(); }

// ───────────────────────── one step of the battle
let fieldT = 0, fieldSide = 0; const screen = [0, 0];
export function stepBattle(dt) {
  clock += dt;
  stepPlans(dt, units, clock);
  if ((fieldT -= dt) <= 0) {   // re-plan each side's routes in turn
    fieldT = .35; const t = fieldSide, src = [];
    for (const e of units) if (e.alive && e.team !== t) src.push(e.x, e.z);
    buildField(t, src); fieldSide ^= 1;
  }
  screen[0] = screen[1] = 0; for (const u of units) if (u.alive && u.kind !== 'gun') screen[u.team]++;
  for (const u of units) if (u.alive) stepUnit(u, dt);
  separate(dt);
  stepShots(dt);
  for (let i = fuelQ.length - 1; i >= 0; i--) { const f = fuelQ[i]; if ((f.t -= dt) <= 0) { fuelQ.splice(i, 1); blast(f.x, f.y, f.z, WPN.shell, -1, null); burst(f.x, f.y + .5, f.z, 2.4); } }
}

// cover: when he is fighting, or being shot at, a man goes to ground behind the nearest cover that faces his enemy.
// Not while his squad is pushing along its route. He keeps it while the enemy is that way, for a while after he loses sight.
function thinkCover(u) {
  const e = u.tgt, pm = planOf(u)?.mode, pushing = pm === 'move' || pm === 'occupy';
  if (pushing || u.slot) { if (u.cv) { releaseCell(u); u.cv = null; u.inCover = false; } return; }
  if (u.cv) {   // he holds it while the enemy he took it against is alive and near, even when the hedge hides him for a moment
    const f = e || (u.cvFoe && u.cvFoe.alive && Math.hypot(u.cvFoe.x - u.x, u.cvFoe.z - u.z) < u.T.range + 5 ? u.cvFoe : null);
    const top = f ? coverToward(u.cv.x, u.cv.z, f.x, f.z) : 0;
    if (!canWalk(u.cv.x, u.cv.z) || top < .5) { releaseCell(u); u.cv = null; u.inCover = false; u.cvFoe = null; }
    else { if (e) u.cvFoe = e; if (top !== u.cv.top) Object.assign(u.cv, { top }, poseFor(top)); return; }
  }
  if (!e || !u.los && u.dmgT <= 0) return;
  if (Math.hypot(e.x - u.x, e.z - u.z) > u.T.range && u.dmgT <= 0) return;
  const c = findCover(u, e.x, e.z); if (!c) return;
  claimCell(u, c.x, c.z); u.cv = { ...c, ...poseFor(c.top) }; u.cvFoe = e;
}
export const __test = { los: (a, b) => los(a, b), fire: (...a) => fire(...a), stepShots: dt => stepShots(dt), midH: u => midH(u), kill: u => kill(u, 0, 1, 0) };

function rifleShot(u, e, d, spread) {
  const T = u.T;
  u.cd = T.rof * (.75 + Math.random() * .5);
  const ox = u.x + Math.sin(u.h) * .55, oz = u.z + Math.cos(u.h) * .55, oy = u.y + 1.02;
  fire('bullet', u.team, ox, oy, oz, e.x, e.y + midH(e), e.z, (.028 + d * .0006) * spread, u);
  fx(ox, oy, oz, 0, .2, 0, .35, .05, 1, 0);
  sample('rifle', .3, { x: ox, y: oy, z: oz }, .02, 1.05 + Math.random() * .2, 30);
}
function sniperShot(u, e, d) {
  u.cd = u.T.rof * (.85 + Math.random() * .3);
  const ox = u.x + Math.sin(u.h) * .75, oz = u.z + Math.cos(u.h) * .75, oy = u.y + 1.02;
  fire('snipe', u.team, ox, oy, oz, e.x, e.y + midH(e), e.z, .004 + d * .00005, u);
  fx(ox, oy, oz, 0, .2, 0, .5, .08, 1, 0);
  sample('rifle', .55, { x: ox, y: oy, z: oz }, .012, .72 + Math.random() * .08, 60);   // a heavier crack, heard further off
}
const shotAt = (u, e, d, spread) => u.type === 'rocket' ? rocketShot(u, e) : u.type === 'sniper' ? sniperShot(u, e, d) : rifleShot(u, e, d, spread);
function rocketShot(u, e) {
  const T = u.T;
  u.cd = T.rof * (.85 + Math.random() * .3); u.recoil = 1;
  const ox = u.x + Math.sin(u.h) * .4 + Math.cos(u.h) * .2, oz = u.z + Math.cos(u.h) * .4 - Math.sin(u.h) * .2, oy = u.y + 1.55;
  fire('rocket', u.team, ox, oy, oz, e.x, e.y + midH(e) * .7, e.z, .02, u);
  fx(u.x - Math.sin(u.h) * .7, oy, u.z - Math.cos(u.h) * .7, -Math.sin(u.h) * 3, .3, -Math.cos(u.h) * 3, .9, .5, .5, .3);   // back-blast
  if (!sample('rocket', .45, { x: ox, y: oy, z: oz }, .02)) tone('sawtooth', 300, 90, .4, .2, { x: ox, y: oy, z: oz }, .02);
}

function stepUnit(u, dt) {
  const T = u.T;
  u.cd -= dt; u.recoil = Math.max(0, u.recoil - dt * 3); if (u.dmgT > 0) u.dmgT -= dt;
  if ((u.think -= dt) <= 0 || (u.tgt && !u.tgt.alive)) { u.think = .3 + Math.random() * .25; acquire(u); if (u.kind === 'inf') thinkCover(u); }
  const e = u.tgt;
  const dx = e ? e.x - u.x : 0, dz = e ? e.z - u.z : 0, d = Math.hypot(dx, dz);
  const inRange = e && d <= T.range;
  let move = true;
  if (u.kind === 'inf') {
    if (u.cv) { u.inCover = Math.hypot(u.cv.x - u.x, u.cv.z - u.z) < .35; move = !u.inCover; }
    const pm = planOf(u)?.mode, push = (pm === 'move' || pm === 'occupy') && !u.slot, shoot = (!u.cv || u.inCover) && inRange && (u.los || u.type === 'rocket');
    const bear = Math.atan2(dx, dz);
    if (push && u.type === 'rifle') {   // on the march: he fires as he walks, less steadily
      if (shoot && u.los && u.cd <= 0 && Math.abs(wrap(bear - u.h)) < 1.6) rifleShot(u, e, d, 2.2);
    } else if (push) {   // a rocket man, or a sniper, stops for a moment to fire, then goes on
      if (u.halt > 0) { u.halt -= dt; move = false; turnTo(u, bear, 9, dt); if (shoot && u.cd <= 0 && Math.abs(wrap(bear - u.h)) < .25) shotAt(u, e, d, 1); }
      else if (shoot && u.los && u.cd <= 0) { u.halt = .4; move = false; }
    }
    // at a window he is up while he has a mark and is about to fire, and for half of every 1.2 s to look; the rest of the time below the sill
    if (u.slot || pit(u)) u.duck = !(shoot && u.cd < .6) && (clock + u.id * .37) % 1.2 >= .5;   // the same, lying in a crater
    if (push) {} else if (u.slot && !shoot) { move = false; turnTo(u, Math.atan2(u.slot.dx, u.slot.dz), 4, dt); }   // at his window, watching out of it
    else if (shoot) {
      move = false; turnTo(u, bear, 9, dt);
      if (u.cd <= 0 && Math.abs(wrap(bear - u.h)) < .25) shotAt(u, e, d, 1);
    }
  } else if (u.kind === 'tank') {
    const want = e ? Math.atan2(dx, dz) : u.h;
    u.aim += clampA(wrap(want - u.aim), 1.5 * dt);
    if (inRange && u.los && d < T.range * .75 && planOf(u)?.mode !== 'move' && planOf(u)?.mode !== 'occupy') move = false;   // on the march it fires on the move
    if (inRange && u.cd <= 0 && Math.abs(wrap(want - u.aim)) < .05) {
      u.cd = T.rof * (.85 + Math.random() * .3); u.recoil = 1;
      const ox = u.x + Math.sin(u.aim) * 3.2, oz = u.z + Math.cos(u.aim) * 3.2, oy = u.y + 1.22;
      fire('shell', u.team, ox, oy, oz, e.x, e.y + midH(e), e.z, u.los ? .008 : .02, u);
      burst(ox, oy, oz, .35); puff(ox, oy, oz, 4, .8, 1.5); puff(u.x, u.y + .2, u.z, 5, 2.5, 1.8);
      if (!sample('boom2', .75, { x: ox, y: oy, z: oz }, .015, 1.25)) boom(.7, 1800, .6, { x: ox, y: oy, z: oz }, .015);
      hotspot(u.x, u.z, 1);
    }
    // the coaxial machine gun, in bursts, at infantry it can see
    if ((u.mgCd -= dt) <= 0 && e && e.kind === 'inf' && u.los && d < 30 && Math.abs(wrap(want - u.aim)) < .3) {
      if (u.mgN <= 0) { u.mgN = 6 + (Math.random() * 6 | 0); }
      u.mgN--; u.mgCd = u.mgN > 0 ? .11 : .9 + Math.random() * .6;
      const ox = u.x + Math.sin(u.aim) * 1.1 + Math.cos(u.aim) * .3, oz = u.z + Math.cos(u.aim) * 1.1 - Math.sin(u.aim) * .3, oy = u.y + 1.25;
      fire('mg', u.team, ox, oy, oz, e.x, e.y + midH(e), e.z, .05, u); fx(ox, oy, oz, 0, 0, 0, .25, .04, 1, 0);
      sample('rifle', .22, { x: ox, y: oy, z: oz }, .02, 1.5, 45);
    }
  } else {   // the howitzer: limbered up while its route leads on, otherwise it fires on whatever its side has seen
    if (planOf(u)?.mode === 'move') { if (u.pitch > .05) u.pitch -= dt * .3; }
    else if (e) {
      move = false; turnTo(u, Math.atan2(dx, dz), .9, dt);
      const T2 = Math.max(1.6, Math.min(4.2, d / 26)), el = Math.atan2(.5 * 9.81 * T2 * T2, d);
      u.pitch += (el - u.pitch) * Math.min(1, dt * 2);
      if (u.cd <= 0 && Math.abs(wrap(Math.atan2(dx, dz) - u.h)) < .06) {
        u.cd = T.rof * (.85 + Math.random() * .3); u.recoil = 1;
        const sc = 1.2 + d * .045, a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * sc;
        const ca = Math.cos(u.pitch), ox = u.x + Math.sin(u.h) * 2.4 * ca, oz = u.z + Math.cos(u.h) * 2.4 * ca, oy = u.y + .72 + Math.sin(u.pitch) * 2.4;
        fire('arty', u.team, ox, oy, oz, e.x + Math.cos(a) * r, e.y, e.z + Math.sin(a) * r, 0, u);
        burst(ox, oy, oz, .5); puff(ox, oy, oz, 8, 1.4, 2.4); puff(u.x, u.y + .2, u.z, 6, 3, 2);
        if (!sample('blast', .7, { x: ox, y: oy, z: oz }, .012, 1.3)) boom(.8, 900, 1, { x: ox, y: oy, z: oz }, .012);
        hotspot(u.x, u.z, 1.5);
      }
    } else if (u.pitch > .05) u.pitch -= dt * .3;
    if (move && screen[u.team] && planOf(u)?.mode !== 'move') { flowDir(u.team, u.x, u.z, tmp); if (tmp.d < T.range * .55 && !(e && d < T.min)) move = false; }   // guns stay back behind a screen of troops; alone, they go looking
  }
  if (move) moveUnit(u, dt, e); else u.moving = Math.max(0, u.moving - dt * 4);
  if (u.kind === 'inf') u.walkT += dt * u.moving * T.speed * 2.2;
  // tanks run down enemy infantry in their way
  if (u.kind === 'tank' && u.moving > .3) for (const o of units) if (o.alive && o.kind === 'inf' && o.team !== u.team && Math.hypot(o.x - u.x, o.z - u.z) < 1.5) kill(o, Math.sin(u.h) * 4, 2, Math.cos(u.h) * 4, 'crush');
}

// a sniper with no orders picks a perch within 10 m: cover toward the enemy's side and the clearest view of it. He
// stays there until nothing has been in sight for 40 s, then goes looking like anyone else.
function perchDir(u, dt, out) {
  if (u.perch === undefined) u.perch = pickPerch(u);
  if (!u.perch) return false;
  if (u.tgt) u.perchIdle = 0; else if ((u.perchIdle = (u.perchIdle || 0) + dt) > 40) { u.perch = null; return false; }
  const dx = u.perch.x - u.x, dz = u.perch.z - u.z, l = Math.hypot(dx, dz);
  if (l < .3) { out.x = out.z = 0; return true; }
  if (!canWalk(u.perch.x, u.perch.z)) { u.perch = undefined; return false; }   // rubble on it: pick another
  out.x = dx / l; out.z = dz / l; return true;
}
function pickPerch(u) {
  const Z = ZONES[1 - u.team], tx = (Z[0] + Z[1]) / 2, tz = (ZZ[0] + ZZ[1]) / 2;
  let best = { x: u.x, z: u.z }, bs = -1, bd = 0;
  for (let dz = -10; dz <= 10; dz++) for (let dx = -10; dx <= 10; dx++) {
    const x = Math.floor(u.x) + dx + .5, z = Math.floor(u.z) + dz + .5, d = Math.hypot(x - u.x, z - u.z);
    if (d > 10 || !canWalk(x, z) || units.some(o => o !== u && o.perch && Math.hypot(o.perch.x - x, o.perch.z - z) < 1)) continue;
    if (coverToward(x, z, tx, tz) < .5) continue;
    const g = groundAt(x, z) + 1.1, h0 = Math.atan2(tx - x, tz - z); let s = 0;
    for (let k = -2; k <= 2; k++) { const h = h0 + k * .17, vx = Math.sin(h), vz = Math.cos(h); const r = raycast(x + vx * 1.3, g, z + vz * 1.3, vx, 0, vz, 40, 900, GLASS); if (r < 0) s++; }   // over the cover, toward them
    if (s > bs || s === bs && d < bd) { bs = s; bd = d; best = { x, z }; }
  }
  return best;
}

function moveUnit(u, dt, e) {
  const T = u.T;
  if (u.cv && !u.inCover) { const l = Math.hypot(u.cv.x - u.x, u.cv.z - u.z) || 1; tmp.x = (u.cv.x - u.x) / l; tmp.z = (u.cv.z - u.z) / l; if (l < .25) { u.x = u.cv.x; u.z = u.cv.z; } }   // to his cover, straight
  else if (routeDir(u, tmp)) { if (!tmp.x && !tmp.z) { u.moving = Math.max(0, u.moving - dt * 4); return; } }   // on his squad's route, or waiting for it
  else if (u.type === 'sniper' && perchDir(u, dt, tmp)) { if (!tmp.x && !tmp.z) { u.moving = Math.max(0, u.moving - dt * 4); return; } }   // to his perch, or on it
  else flowDir(u.team, u.x, u.z, tmp);
  let dx = tmp.x, dz = tmp.z;
  if (!dx && !dz) {   // no route: walk straight at the enemy, or hold
    if (!e) { u.moving = Math.max(0, u.moving - dt * 4); return; }
    const l = Math.hypot(e.x - u.x, e.z - u.z) || 1; dx = (e.x - u.x) / l; dz = (e.z - u.z) / l;
  }
  const want = Math.atan2(dx, dz), rate = u.kind === 'inf' ? 8 : u.kind === 'tank' ? 1.5 : .9;
  const off = turnTo(u, want, rate, dt);
  let sp = T.speed * (u.kind === 'inf' ? 1 : Math.max(0, 1 - Math.abs(off) * 1.3)) * (1 - (u.kind === 'inf' ? .3 : .5) * rough[cellOf(u.x, u.z)]);   // churned ground is slow going
  u.moving += (Math.min(1, sp / T.speed) - u.moving) * Math.min(1, dt * 6);
  if (sp <= 0) return;
  const hx = Math.sin(u.h), hz = Math.cos(u.h);
  let nx = u.x + hx * sp * dt, nz = u.z + hz * sp * dt;
  if (u.kind === 'tank' || u.kind === 'gun') {   // heavy things push through what is in front of them
    const bx = u.x + hx * 2.1, bz = u.z + hz * 2.1;
    if (solidW(bx, u.y + .6, bz) || solidW(bx, u.y + 1.1, bz)) {
      u.stuck += dt; nx = u.x + hx * sp * dt * .15; nz = u.z + hz * sp * dt * .15;
      if ((u.burst -= dt) <= 0) { u.burst = .3; damageSphere(bx, u.y + .9, bz, 1.25, u.kind === 'tank' ? 75 : 30, hx, 0, hz, .8, true); navAround(bx, bz, 2); }
      if (u.kind === 'tank' && u.stuck > 2.2 && u.cd <= 0 && Math.abs(wrap(u.aim - u.h)) < .1) {   // blast a way through
        u.cd = T.rof; u.recoil = 1; u.stuck = 0;
        blast(bx + hx * .6, u.y + .9, bz + hz * .6, WPN.shell, u.team, u); burst(u.x + hx * 3.2, u.y + 1.22, u.z + hz * 3.2, .35);
      } else if (u.kind === 'tank' && u.stuck > 1.5) u.aim += clampA(wrap(u.h - u.aim), 1.5 * dt);
    } else u.stuck = Math.max(0, u.stuck - dt);
    if (u.kind === 'tank' && Math.random() < dt * 6) puff(u.x - hx * 1.8, u.y + .15, u.z - hz * 1.8, 1, .8, 1.2);
  } else {
    const ok = (x, z) => walkable(u, x, z);
    if (!ok(nx, nz) && ok(u.x, u.z)) {   // slide along walls
      if (ok(nx, u.z)) nz = u.z; else if (ok(u.x, nz)) nx = u.x; else { nx = u.x; nz = u.z; }
    }
  }
  u.x = Math.max(.6, Math.min(GRID * VS - .6, nx)); u.z = Math.max(.6, Math.min(GRID * VS - .6, nz));
  const gy = groundAt(u.x, u.z); u.y += (gy - u.y) * Math.min(1, dt * 10);
}

function separate(dt) {   // keep men from standing in each other, and out of the way of tanks
  const n = units.length;
  for (let i = 0; i < n; i++) {
    const a = units[i]; if (!a.alive) continue;
    for (let j = i + 1; j < n; j++) {
      const b = units[j]; if (!b.alive) continue;
      const dx = b.x - a.x, dz = b.z - a.z, R = a.T.r + b.T.r + .25, d2 = dx * dx + dz * dz;
      if (d2 >= R * R || d2 < 1e-6) continue;
      const d = Math.sqrt(d2), push = (R - d) * Math.min(1, dt * 8), wa = a.kind === 'inf' ? (b.kind === 'inf' ? .5 : .95) : (b.kind === 'inf' ? .05 : .5), wb = 1 - wa;
      const nx = dx / d * push, nz = dz / d * push;
      if (a.slot || a.kind === 'inf' && !walkable(a, a.x - nx * wa, a.z - nz * wa)) {} else { a.x -= nx * wa; a.z -= nz * wa; }   // a man at his window stays put
      if (b.slot || b.kind === 'inf' && !walkable(b, b.x + nx * wb, b.z + nz * wb)) {} else { b.x += nx * wb; b.z += nz * wb; }
    }
  }
}

const wrap = a => a - Math.round(a / 6.2832) * 6.2832;
const clampA = (a, m) => a > m ? m : a < -m ? -m : a;
function turnTo(u, want, rate, dt) { const d = wrap(want - u.h); u.h += clampA(d, rate * dt); if (u.kind !== 'tank') u.aim = u.h; return wrap(want - u.h); }

// ───────────────────────── gore: a soldier's own blocks, thrown loose, tumbling, bleeding and settling where they land
const gibs = [], gibIM = new Map(), MAXG = 1400, GIBCAP = 320, BLOOD = [0x8a0f0c, 0x6a0808, 0xa3170f];
const LX = new THREE.Vector3(), UP = new THREE.Vector3();
function gibMesh(key, geo) {
  let m = gibIM.get(key);
  if (!m) { m = new THREE.InstancedMesh(geo, VOXM, GIBCAP); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.visible = false; scene.add(m); gibIM.set(key, m); if (!geo.boundingBox) geo.computeBoundingBox(); }
  return m;
}
function spawnGibs(u, kx, ky, kz, spd, names) {
  const parts = gibParts(u.team, u.type), c = Math.cos(u.h), s = Math.sin(u.h);
  for (const n of names) {
    if (!n) continue;
    const leg = n[0] === 'l' && n[1] === 'e', p = parts[leg ? 'leg' : n], px = leg ? (n === 'legL' ? -.105 : .105) : p[1], py = p[2], pz = p[3];
    const ox = px * c + pz * s, oz = -px * s + pz * c, oy = py - 1, R = () => Math.random() - .5;   // offset from his middle, which way the part flies out
    if (gibs.length >= MAXG) gibs.shift();
    gibs.push({
      key: u.team + u.type + (leg ? 'leg' : n), geo: p[0], team: u.team, r: p[4], t: 0, rest: false, splat: false, drip: 1.2 + Math.random(),
      x: u.x + ox, y: u.y + py, z: u.z + oz,
      vx: (kx * (.25 + Math.random() * .35) + ox * 7 + R() * 2.5) * spd, vy: (ky * (.45 + Math.random() * .45) + oy * 4 + 2 + Math.random() * 3) * spd, vz: (kz * (.25 + Math.random() * .35) + oz * 7 + R() * 2.5) * spd,
      q: new THREE.Quaternion().setFromAxisAngle(YAX, u.h), ax: (R() * 22 + (Math.random() < .5 ? -6 : 6)) * Math.max(.6, spd), ay: R() * 14 * spd, az: (R() * 22 + (Math.random() < .5 ? -6 : 6)) * Math.max(.6, spd),
    });
    gibMesh(u.team + u.type + (leg ? 'leg' : n), p[0]);
  }
}
function bleed(x, y, z, n, kx, ky, kz, spd) {
  for (let k = 0; k < n; k++) {
    C1.setHex(BLOOD[k % 3]);
    emit(x + (Math.random() - .5) * .3, y + (Math.random() - .5) * .4, z + (Math.random() - .5) * .3, (kx * .35 + (Math.random() - .5) * 5) * spd, (1.5 + Math.random() * 4 + ky * .25) * spd, (kz * .35 + (Math.random() - .5) * 5) * spd, C1.r, C1.g, C1.b, .18 + Math.random() * .2, false);
  }
}
function settle(b) {   // come to rest on whichever face is most nearly down, and never on end
  const bb = b.geo.boundingBox, E = [0, 1, 2].map(a => bb.max.getComponent(a) - bb.min.getComponent(a)), long = E.indexOf(Math.max(...E)); let best = -1, ax = 0, sg = 1;
  for (let a = 0; a < 3; a++) {
    if (a === long) continue;
    LX.set(a === 0 ? 1 : 0, a === 1 ? 1 : 0, a === 2 ? 1 : 0).applyQuaternion(b.q);
    const sc = Math.abs(LX.y) / (E[a] || 1);
    if (sc > best) { best = sc; ax = a; sg = LX.y >= 0 ? 1 : -1; UP.copy(LX); }
  }
  Q.setFromUnitVectors(UP, V2.set(0, sg, 0)); b.q.premultiply(Q);
  b.h = sg > 0 ? -bb.min.getComponent(ax) : bb.max.getComponent(ax);
  b.y = groundAt(b.x, b.z) + b.h; b.rest = true;
}
function stepGibs(dt) {
  for (let i = gibs.length - 1; i >= 0; i--) {
    const b = gibs[i]; b.t += dt;
    if (b.t > 42) { b.y -= dt * .25; if (b.t > 45) { gibs.splice(i, 1); continue; } }
    if (b.rest) continue;
    b.vy -= 9.81 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    const w = Math.hypot(b.ax, b.ay, b.az); if (w > .01) { Q.setFromAxisAngle(V1.set(b.ax / w, b.ay / w, b.az / w), w * dt); b.q.premultiply(Q); }
    if (b.drip > 0) { b.drip -= dt; if (Math.random() < dt * 22) { C1.setHex(BLOOD[i % 3]); emit(b.x, b.y, b.z, b.vx * .2, b.vy * .2, b.vz * .2, C1.r, C1.g, C1.b, .14 + Math.random() * .1, false); } }
    const g = groundAt(b.x, b.z);
    if (b.y < g + b.r) {
      b.y = g + b.r;
      if (b.vy < -3 && !b.splat && b.drip > -1) { b.splat = true; blood(b.x, g, b.z, .25 + Math.random() * .25); }
      b.vy = -b.vy * .28; b.vx *= .5; b.vz *= .5; b.ax *= .45; b.ay *= .45; b.az *= .45;
      if (b.vy < 1.2 && b.vx * b.vx + b.vz * b.vz < .5) settle(b);
    }
    if (b.x < .3 || b.z < .3 || b.x > GRID * VS - .3 || b.z > GRID * VS - .3) gibs.splice(i, 1);
  }
}

// ───────────────────────── after physics: debris that hit a vehicle, the dead falling, everything drawn
export function afterPhysics(dt) {
  for (const V of vehicles) { if (V.hitT > 0) V.hitT -= dt; if (V.hp < 20) { const u = V.u; if (u.alive) hurt(u, (20 - V.hp) * 70, 0, 0, 0, null); V.hp = 20; } }
}

export function stepDead(dt) {
  stepGibs(dt);
  for (let i = units.length - 1; i >= 0; i--) {
    const u = units[i]; if (u.alive) continue;
    u.deadT += dt;
    if (u.kind === 'inf') {
      if (u.gibbed) { if (u.deadT > 44) units.splice(i, 1); continue; }
      const g = groundAt(u.x, u.z) + (u.piv ? .17 : 0);
      if (u.fy !== 0 || u.y > g + .01) {   // thrown by a blast, then lying where he lands
        u.fy -= 9.81 * dt; u.x += u.fx * dt; u.z += u.fz * dt; u.y += u.fy * dt; u.h += u.spin * dt; u.rx += u.wx * dt;
        if (u.legs < 3 && Math.random() < dt * 24) { C1.setHex(BLOOD[i % 3]); emit(u.x, u.y + (u.piv ? 0 : .7), u.z, u.fx * .2, u.fy * .2, u.fz * .2, C1.r, C1.g, C1.b, .15 + Math.random() * .1, false); }
        if (u.y <= g) {
          if (!u.landed) { u.landed = true; blood(u.x, g - (u.piv ? .17 : 0), u.z, u.legs < 3 || !u.head ? .55 + Math.random() * .3 : .3 + Math.random() * .2); if (u.fy < -5) puff(u.x, g + .1, u.z, 2, .4, .6); }
          u.y = g; u.fy = 0; u.fx *= .3; u.fz *= .3; u.spin = 0; u.wx = 0; if (Math.abs(u.fx) + Math.abs(u.fz) < .2) { u.fx = u.fz = 0; }
        }
      }
      if (!u.wx) {   // tip over, or finish the somersault, flat on his front or back
        if (u.rxT == null) u.rxT = u.rx === 0 ? u.fdir * Math.PI / 2 * .98 : Math.round((u.rx - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2;
        const d = u.rxT - u.rx; u.rx += Math.abs(d) < dt * 5 ? d : Math.sign(d) * dt * 5;
      }
      u.fall = Math.min(1, u.fall + dt * 3.2);
      if (u.deadT > 40) { u.y -= dt * .3; if (u.deadT > 44) units.splice(i, 1); }
    } else if (u.turretLoose) {
      const T = u.turretLoose;
      if (u.tv) { u.tv[1] -= 9.81 * dt; T.position.x += u.tv[0] * dt; T.position.y += u.tv[1] * dt; T.position.z += u.tv[2] * dt; T.rotation.x += u.tw[0] * dt; T.rotation.z += u.tw[1] * dt;
        if (T.position.y < groundAt(T.position.x, T.position.z) + .3 && u.tv[1] < 0) { T.position.y = groundAt(T.position.x, T.position.z) + .3; u.tv = null; T.rotation.x = Math.round(T.rotation.x / Math.PI) * Math.PI; T.rotation.z = 0; puff(T.position.x, .4, T.position.z, 6, 1.5, 2); boom(.4, 400, .5, T.position, .02); } }
    }
  }
}

export function draw() {
  const cnt = {}, lc = [0, 0]; for (const k in bodyIM) cnt[k] = 0;
  let nr = 0, nb = 0; infList.length = 0;
  const camQ = camera.quaternion;
  for (const u of units) {
    if (u.kind === 'inf') {
      if (u.gibbed) continue;
      const key = u.team + u.type + (u.head === false ? 'h' : ''), im = bodyIM[key], k = cnt[key]++;
      if (k >= im.instanceMatrix.count) continue;
      const bob = u.alive ? Math.abs(Math.sin(u.walkT * 2.6)) * .045 * u.moving : 0;
      const kneel = !u.alive ? 0 : u.inCover && u.cv.crouch ? Math.max(0, 1.45 - u.cv.eye) : u.slot && u.duck ? .5 : 0;   // down on one knee behind low cover, or below a sill
      u.kn = (u.kn || 0) + ((kneel ? 1 : 0) - (u.kn || 0)) * .25;
      M1.makeRotationY(u.h).setPosition(u.x, u.y + bob - kneel * u.kn, u.z);
      if (!u.alive) { M2.makeRotationX(u.rx); M1.multiply(M2); if (u.piv) { M2.makeTranslation(0, -u.piv, 0); M1.multiply(M2); } }
      else if (u.type === 'rocket' && u.recoil > 0) { M2.makeRotationX(-u.recoil * .12); M1.multiply(M2); }
      im.setMatrixAt(k, M1);
      const sw = u.alive ? Math.sin(u.walkT * 2.6) * .7 * u.moving * (1 - u.kn) + 1.1 * u.kn : (u.fall * .3);
      for (let s = 0; s < 2; s++) {
        if (!u.alive && !(u.legs & (1 << s))) continue;
        M2.makeRotationX(s ? sw : -sw).setPosition(s ? .105 : -.105, 10 * SS, 0); M3.multiplyMatrices(M1, M2);
        legIM[u.team].setMatrixAt(lc[u.team]++, M3);
      }
      if (u.alive) { const o = infList.length * NS; nP[o] = u.x; nP[o + 1] = u.y; nP[o + 2] = u.z; infList.push(u); }
    } else if (u.alive || !u.turretLoose) {
      const m = u.model; m.g.position.set(u.x, u.y, u.z); m.g.rotation.y = u.h;
      if (u.kind === 'tank') { m.turret.rotation.y = u.aim - u.h; m.barrel.position.z = .9 - u.recoil * .35; m.barrel.rotation.x = 0; }
      else { m.pivot.rotation.x = -u.pitch; m.barrel.position.z = -u.recoil * .35; if (u.alive) m.crew.forEach((c, i) => { c.position.y = Math.abs(Math.sin(clock * 3 + i)) * .03 * (u.recoil > .2 ? 1 : 0); }); }
    }
    if (u.alive && nr < 900) {
      const r = u.T.r + (u.kind === 'inf' ? .12 : .35);
      ringIM.setMatrixAt(nr, M1.compose(V1.set(u.x, u.y + .05, u.z), Q.identity(), S1.set(r, 1, r)));
      C1.set(TEAMS[u.team].ring); ringIM.setColorAt(nr++, C1);
    }
    if (u.alive && u.hp < u.T.hp && nb < 400) {
      const w = u.kind === 'inf' ? .7 : 2.2, f = Math.max(0, u.hp / u.T.hp), hy = u.y + (u.kind === 'inf' ? 2.05 : 2.6);
      V1.set(u.x, hy, u.z); barBack.setMatrixAt(nb, M1.compose(V1, camQ, S1.set(w + .06, 1.4, 1)));
      V2.set(-(1 - f) * w / 2, 0, .01).applyQuaternion(camQ); V1.add(V2);
      barFill.setMatrixAt(nb, M1.compose(V1, camQ, S1.set(w * f, 1, 1)));
      C1.setRGB(f > .5 ? 1.6 - f : 1, f > .5 ? 1 : f * 2, .15); barFill.setColorAt(nb++, C1);
    }
  }
  for (const k in bodyIM) { bodyIM[k].count = cnt[k]; bodyIM[k].instanceMatrix.needsUpdate = true; }
  for (let t = 0; t < 2; t++) { legIM[t].count = lc[t]; legIM[t].instanceMatrix.needsUpdate = true; }
  for (const m of gibIM.values()) m.count = 0;
  for (const b of gibs) { const m = gibIM.get(b.key); if (m.count < GIBCAP) m.setMatrixAt(m.count++, M1.compose(V1.set(b.x, b.y, b.z), b.q, S1.set(1, 1, 1))); }
  for (const m of gibIM.values()) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; }
  ringIM.count = nr; ringIM.instanceMatrix.needsUpdate = true; if (nr) ringIM.instanceColor.needsUpdate = true;
  barBack.count = barFill.count = nb; barBack.instanceMatrix.needsUpdate = barFill.instanceMatrix.needsUpdate = true; if (nb) barFill.instanceColor.needsUpdate = true;
}
export function setRings(o) { ringIM.material.opacity = o; }
function syncModel(u) { if (u.model) { u.model.g.position.set(u.x, u.y, u.z); u.model.g.rotation.y = u.h; } }
