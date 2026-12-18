// ───────────────────────── mission lifecycle, waves, tower defence, turrets, vehicles, soldiers, flow field
import * as THREE from 'three';
import {
  VS, INV, NY, CONC, GLASS, RUB, STEEL, FUEL, LAVA, G, NX0, NZ0, WAVES, ZWAVES, WSP, BUILDS, SBUILDS, NPC, NS, SOLP, T_DEAD,
  clampv, wrapA,
} from './constants.js';
import { S, touchUI, pl, mission, hero, build, later, save, hooks } from './state.js';
import { scene, camera } from './render.js';
import { tone, boom, sample, voice, cue } from './audio.js';
import { W, LS, idx, solidW, raycast, damageSphere, matter, tintVox } from './world.js';
import { emit, puff, fx, fires, tracer, splat, VOXM, WRECKM, voxGeo, vox, voxBurst, hotMat, chargeGeo } from './fx.js';
import { B, put, SCENES, CAMP, SKI, SKDIFF, PREFAB, GARR, SBOX, sandDo, sandFits, sandKeep, sandCode } from './buildings.js';
import { explode, aimP, aimD, aim, shots, shoot, charges, detQueue, manRay } from './weapons.js';
import { jet, jetModel, boardJet, jetCrash, bruteToggle, tankToggle, bruteCarve, tankGeo, tankParts, blocked } from './vehicles.js';
import { titan, titanSpawn } from './ai.js';

const crossEl = document.getElementById('cross');
const feedEl = document.getElementById('feed');
const radioEl = document.getElementById('radio'), RQ = []; let radT = 0;
export function radio(ev) { const C = mission.c; if (C && C.radio) for (const r of C.radio) if (r[0] === ev && !r.done) { r.done = true; RQ.push(r); } }   // the story's line for something that has just happened, said once
function stepRadio(dt) {
  const M = mission, C = M.c;
  if (C && C.radio && M.begun && !M.over) { for (const r of C.radio) if (typeof r[0] === 'number' && !r.done && r[0] <= M.t) { r.done = true; RQ.push(r); } if (M.limit && M.t > M.limit / 2) radio('half'); if (M.hull && hero.hp < 30) radio('low'); }
  if ((radT -= dt) > 0) return;
  const r = RQ.shift(); if (!r) { radioEl.classList.remove('on'); return; }
  radioEl.innerHTML = '<b>' + r[1] + '</b>' + r[2]; radioEl.classList.add('on'); radT = 2.4 + r[2].length * .05;   // long enough to read
}
const dirEl = document.getElementById('dir');
const resEl = document.getElementById('res');
const lockEl = document.getElementById('lock');
const hitEl = document.getElementById('hit');
const hullEl = document.getElementById('hHull');
const hullFillEl = hullEl.querySelector('s');
const startEl = document.getElementById('start');

// ───────────────────────── turret, tank, truck geometries
const TURG = (() => {
  const P = [0x4a5636, 0x23272b, 0x39432a, 0xb8442f, 0x6a7550, 0x4a4f55], Gv = (L, ox = 0) => voxGeo(.1, P, L, ox);
  return [Gv([[-5, 0, -5, 10, 2, 10, 2], [-4, 2, -4, 8, 1, 8, 3], [-3, 3, -3, 6, 2, 6, 2]]),
    Gv([[-4, 0, -4, 8, 5, 8, 1], [-4, 4, -4, 1, 1, 8, 0, 1], [-4, 0, -5, 8, 3, 1, 5], [-2, 5, 0, 4, 1, 3, 2], [2, 5, -3, 1, 2, 1, 2]]),
    Gv([[-3, -1, -6, 6, 3, 2, 2], [-2, 0, -19, 1, 1, 13, 2, 1], [-2, 0, -20, 1, 1, 2, 6, 1], [-6, -1, -3, 2, 3, 4, 3, 1]]),
    Gv([[-4, -1, -10, 8, 5, 15, 1], [-4, -1, -4, 8, 5, 1, 3], [-4, -1, 2, 8, 5, 1, 3], [-4, -1, 4, 8, 5, 1, 2], [-3, 0, -10, 2, 3, 1, 0, 1], [-3, 0, -9, 2, 3, 1, 2, 1], [-3, 1, -9, 2, 1, 1, 4, 1]])];
})();
const ETANK = tankGeo(0x4a5636, 0x39432a);
const TRUCKG = (() => {
  const L = [[-5, 2, -14, 10, 2, 28, 2], [-6, 4, -14, 12, 7, 8, 1], [-6, 10, -14, 12, 1, 1, 0], [-5, 8, -14, 10, 2, 1, 5], [-6, 8, -12, 1, 2, 4, 5, 1],
    [-3, 5, -14, 6, 2, 1, 2], [-5, 5, -14, 1, 1, 1, 6, 1], [-6, 4, -15, 12, 1, 1, 2], [-6, 4, -6, 12, 1, 20, 2], [-6, 5, -6, 12, 6, 20, 3]];
  for (let k = 1; k < 4; k++) L.push([-6, 5, -6 + k * 5, 12, 6, 1, 4]);
  L.push([-6, 10, -6, 1, 1, 20, 0, 1], [-6, 5, 13, 12, 2, 1, 1], [-5, 7, 13, 10, 3, 1, 2]);
  for (const z of [-12, 2, 8]) L.push([4, 0, z, 2, 4, 4, 7, 1], [5, 1, z + 1, 1, 2, 2, 8, 1]);
  return voxGeo(.15, [0x4a5636, 0x23272b, 0x7d7250, 0x655c40, 0x9fc4d6, 0xe8e0b0, 0x15171a, 0x4d5257], L);
})();

export const turrets = [], vehicles = [], flares = [], hq = new THREE.Vector3();
export const sapM = [], mines = [];
export const ghost = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0x5dff7a, transparent: true, opacity: .38, depthWrite: false, fog: false }));
ghost.visible = false; scene.add(ghost);

// ───────────────────────── soldiers & flow field
export const nP = new Float32Array(NPC * NS), nS = new Uint8Array(NPC), nK = new Uint8Array(NPC);   // nK: he is kneeling
let npcN = 0;
export const getNpcN = () => npcN;
export const getNpcArray = () => Array.from({ length: npcN }, (_, i) => ({
  x: nP[i * NS], y: nP[i * NS + 1], z: nP[i * NS + 2], st: nS[i],
  sq: nP[i * NS + 10], ph: nP[i * NS + 13], saw: nP[i * NS + 15], role: nP[i * NS + 16], arr: nP[i * NS + 17], hits: nP[i * NS + 11], lit: nP[i * NS + 12], w: nP[i * NS + 14],
}));

export const SQ = Array.from({ length: 16 }, () => ({ alert: 0, lx: 0, lz: 0, seen: 99, gren: 0, rout: 0, run: 0, n: 0, n0: 0, m: 0, ax: 0, az: 0, cx: 0, cz: 0 }));

const initFX = Math.ceil(NX0 * VS), initFZ = Math.ceil(NZ0 * VS);
export const nav = {
  FX: initFX, FZ: initFZ,
  fld: new Uint16Array(initFX * initFZ),
  fldH: new Uint16Array(initFX * initFZ),
  fwalk: new Uint8Array(initFX * initFZ),
  fque: new Int32Array(initFX * initFZ),
  fldT: 0, fldC: -1, fhT: 0, losI: 0, callT: 0, fsx: 0, fsz: 0, cvx: 0, cvz: 0, wx: 0, wz: 0, vx: 0, vz: 0,
};

export function resizeNav(nx) {
  nav.FX = Math.ceil(nx * VS); nav.FZ = Math.ceil(nx * VS);
  const sz = nav.FX * nav.FZ;
  if (nav.fld.length < sz) { nav.fld = new Uint16Array(sz); nav.fldH = new Uint16Array(sz); nav.fwalk = new Uint8Array(sz); nav.fque = new Int32Array(sz); }
}

export function getFldH(x, z) {
  return nav.fldH[clampv(z | 0, 0, nav.FZ - 1) * nav.FX + clampv(x | 0, 0, nav.FX - 1)];
}

const SOLB = [[-2, 8, -1, 4, 6, 3, 1], [-2, 8, -1, 4, 1, 3, 7], [-2, 10, -1, 4, 4, 3, 2], [-2, 10, -2, 4, 2, 1, 7], [-2, 10, 2, 4, 3, 1, 7],
  [-3, 12, -1, 1, 2, 3, 1, 1], [-2, 14, -1, 4, 3, 3, 3], [-2, 16, -2, 4, 2, 5, 6], [-2, 15, -1, 1, 1, 1, 4, 1],
  [2, 11, -4, 1, 1, 4, 1], [2, 11, -5, 1, 1, 1, 3], [-3, 11, -4, 1, 1, 4, 1], [-2, 11, -5, 3, 1, 1, 1], [0, 11, -5, 1, 1, 1, 3],
  [1, 12, -9, 1, 1, 8, 4], [1, 11, -1, 1, 2, 1, 4], [1, 11, -6, 1, 1, 1, 4]];
const SOLG = voxGeo(.1, SOLP, SOLB, 0, 0, .5);
const LEGG = voxGeo(.1, SOLP, [[-1, -8, -1, 2, 8, 3, 1], [-1, -5, -2, 2, 1, 1, 2], [-1, -8, -2, 2, 2, 4, 5]], 0, 0, .5);
const [npcM, npcL, npcR] = [SOLG, LEGG, LEGG].map(g => {
  const m = new THREE.InstancedMesh(g, VOXM, NPC);
  m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(NPC * 3).fill(1), 3);
  m.instanceColor.setUsage(THREE.DynamicDrawUsage);
  m.count = 0; m.frustumCulled = false; m.castShadow = true; scene.add(m); return m;
});
const NPCM = [npcM, npcL, npcR];

// A soldier who is shot, or caught at the edge of a blast, does not simply burst. A shot wounds him where it lands:
// the head comes off, or an arm, or the leg on that side, or it leaves a hole through the chest or the gut; the body
// drops its rifle and goes over away from the shot. A blast underneath takes one leg or both. What comes off flies as
// what it is, tumbles and lies where it lands. Bodies and parts lie for a few seconds and are gone, so nothing builds up.
const SOLR = [...SOLP, 0x7a0d0d], TRUNK = SOLB.slice(0, 5), HEAD = SOLB.slice(6, 9), ARM = s => [[s < 0 ? -3 : 2, 9, -1, 1, 5, 3, 1], [s < 0 ? -3 : 2, 8, 0, 1, 1, 1, 3]];   // 8 in this palette is blood; arms hang at his sides once the rifle is dropped
const GBODY = [SOLG,                                                                                                                             // 0 whole, rifle and all (he has lost a leg or two)
  [...TRUNK, ...HEAD, ...ARM(-1), ...ARM(1), [-2, 10, -1, 4, 4, 3, 8], [-2, 10, -2, 4, 2, 1, 8], [-2, 10, 2, 4, 3, 1, 8], [-1, 11, -2, 2, 2, 5, 0]],   // 1 a hole through the chest
  [...TRUNK, ...HEAD, ...ARM(-1), ...ARM(1), [-2, 8, -1, 4, 3, 3, 8], [-2, 10, -2, 4, 1, 1, 8], [-2, 10, 2, 4, 1, 1, 8], [-1, 9, -2, 2, 2, 5, 0]],     // 2 a hole through the gut
  [...TRUNK, ...ARM(-1), ...ARM(1), [-2, 13, -1, 4, 1, 3, 8], [-1, 14, 0, 2, 1, 1, 8]],                                                           // 3 no head
  [...TRUNK, ...HEAD, ...ARM(1), [-2, 12, -1, 1, 2, 3, 8]],                                                                                      // 4 no left arm
  [...TRUNK, ...HEAD, ...ARM(-1), [1, 12, -1, 1, 2, 3, 8]],                                                                                      // 5 no right arm
].map(g => Array.isArray(g) ? voxGeo(.1, SOLR, g, 0, 0, .5) : g);
const GPART = [LEGG, voxGeo(.1, SOLR, [[0, -5, -1, 1, 5, 3, 1], [0, -6, 0, 1, 1, 1, 3], [0, -1, -1, 1, 1, 3, 8]], .5, 0, .5),                           // 0 a leg, 1 an arm from the shoulder,
  voxGeo(.1, SOLR, [...HEAD.map(b => [b[0], b[1] - 14, ...b.slice(2)]), [-1, -1, 0, 2, 1, 1, 8]], 0, 0, .5)];                                          // 2 a head in its helmet
const GIBN = 48, GIB_T = 7, bodies = [], limbs = [], nBody = [0, 0, 0, 0, 0, 0], nPart = [0, 0, 0];
const gibMesh = (g, n) => { const m = new THREE.InstancedMesh(g, VOXM, n); m.count = 0; m.frustumCulled = false; m.castShadow = true; scene.add(m); return m; };
const gB = GBODY.map(g => gibMesh(g, GIBN)), gP = GPART.map((g, k) => gibMesh(g, k ? GIBN : GIBN * 2));
const _gm = new THREE.Matrix4(), _gl = new THREE.Matrix4(), _gq = new THREE.Quaternion(), _gy = new THREE.Quaternion(), _ga = new THREE.Vector3(), _gp = new THREE.Vector3(), _gs = new THREE.Vector3(), UPV = new THREE.Vector3(0, 1, 0);
const thud = (x, y, z) => sample('land', .3, { x, y: y + .3, z }, .1, 1.25, 110);   // a body reaching the ground
const wet = (n, x, y, z, rate = 1) => sample(n, .5, { x, y: y + 1, z }, .12, rate, 50);   // 'flesh' for a shot that goes in, 'gore' for something coming off
const blood = (x, y, z, vx, vy, vz, n) => { stain(x, y, z, vx, vz, n >> 1); for (let k = 0; k < n; k++) emit(x + (Math.random() - .5) * .25, y + (Math.random() - .5) * .25, z + (Math.random() - .5) * .25, vx * (.4 + Math.random()) + Math.random() * 2 - 1, vy + Math.random() * 3, vz * (.4 + Math.random()) + Math.random() * 2 - 1, .5 + Math.random() * .2, .015, .015, .25 + Math.random() * .25, false); };

function red(px, py, pz) {   // the block at this point goes red, if it is one that takes a stain
  const vx = Math.floor(px * INV), vy = Math.floor(py * INV), vz = Math.floor(pz * INV); if (vx < 0 || vy < 0 || vz < 0 || vx >= W.NX || vz >= W.NZ || vy >= W.yUse) return;
  const i = idx(vx, vy, vz), m = W.mat[i]; if (m && m < FUEL && m !== GLASS) tintVox(i, .3 + Math.random() * .16, .02, .02);
}

function pool(b, gy, dt) {   // what has gone down bleeds out where it lies: the patch under it spreads for a couple of seconds
  if (b.pn >= 7 || b.ang < 1.5 || (b.pt = (b.pt || 0) - dt) > 0) return;
  b.pt = .3; b.pn = (b.pn || 0) + 1; const r = .25 + .14 * b.pn, cx = b.x - b.az * .8, cz = b.z + b.ax * .8;   // under the trunk: it fell the way the blow was going
  if (gy < .05) splat(cx, cz, 3, r);
  else for (let k = 0; k < 3; k++) red(cx + (Math.random() - .5) * r * 2, gy - .05, cz + (Math.random() - .5) * r * 2);
}

function stain(x, y, z, dx, dz, n) {   // what a wound leaves behind: on the floor under it and down range, and on the first wall behind
  const l = Math.hypot(dx, dz) + .01, ux = dx / l, uz = dz / l;
  const down = raycast(x, y, z, 0, -1, 0, 2.4);
  if (down < 0 || y - down < .03) { if (y < 2.4) splat(x, z, n, .8, ux, uz); }   // open ground: squares of it on the sand or the paving
  else for (let k = 0; k < n; k++) red(x + ux * Math.random() * .8 + (Math.random() - .5) * .5, y - down - .05, z + uz * Math.random() * .8 + (Math.random() - .5) * .5);
  const t = raycast(x, y, z, ux, -.08, uz, 3.2);
  if (t >= 0) for (let k = 0; k < n + 2; k++) {
    const px = x + ux * (t + .06) + (Math.random() - .5) * .5, py = y - .08 * t + (Math.random() - .5) * .7, pz = z + uz * (t + .06) + (Math.random() - .5) * .5; red(px, py, pz);
    if (Math.random() < .4) { red(px, py - .2, pz); if (Math.random() < .4) red(px, py - .4, pz); }   // some of it runs down the wall
  }
}

// how: 1 a blast takes a leg, 2 both, 3 he is shot; (dx, dz) is the way the blow was going; (hx, hy, hz) is where a shot landed, from his feet
function gib(x, y, z, yaw, dx, dz, pw, how, hx, hy, hz) {
  const c = Math.cos(yaw), sn = Math.sin(yaw);
  const body = (v, hip, legs) => bodies.push({ x, z, gy: y, yaw, ax: dz, az: -dx, ang: 0, w: 2 + pw, hip, hy: hip ? .8 : 0, vy: hip ? 1 + pw : 0, legs, v, t: GIB_T });   // hip: with a leg gone he pivots there and drops
  const part = (k, lx, ly, rest) => limbs.push({ k, x: x + lx * c, y: y + ly, z: z - lx * sn, vx: dx * (2 + pw * 2) + Math.random() * 3 - 1.5, vy: 3.5 + pw * 1.5 + Math.random() * 2, vz: dz * (2 + pw * 2) + Math.random() * 3 - 1.5, yaw, ang: 0, sp: (Math.random() < .5 ? -1 : 1) * (6 + Math.random() * 8), gy: y, rest, t: GIB_T });
  wet(how === 3 && hy >= .8 && hy < 1.42 && Math.abs(hx * c - hz * sn) <= .19 ? 'flesh' : 'gore', x, y, z);
  if (how === 3) {
    const side = hx * c - hz * sn, s = side < 0 ? -1 : 1;   // across his body: his own left is negative
    if (hy >= 1.42) { body(3, 0, 3); part(2, 0, 1.4, .2); blood(x, y + 1.45, z, dx * 3, 3, dz * 3, 9); }
    else if (hy < .8) { body(0, 1, s < 0 ? 2 : 1); part(0, s * .1, .8, .12); blood(x + s * .1 * c, y + .7, z - s * .1 * sn, dx * 3, 1.5, dz * 3, 8); }
    else if (Math.abs(side) > .19) { body(s < 0 ? 4 : 5, 0, 3); part(1, s * .25, 1.4, .08); blood(x + s * .25 * c, y + 1.3, z - s * .25 * sn, dx * 3, 2, dz * 3, 8); }
    else { const gut = hy < 1.02; body(gut ? 2 : 1, 0, 3); blood(x + dx * .25, y + (gut ? .95 : 1.15), z + dz * .25, dx * 7, 1, dz * 7, 10); }
    return;
  }
  const keep = how === 2 ? 0 : Math.random() < .5 ? 1 : 2; body(0, 1, keep);
  for (let s = -1; s < 2; s += 2) if (!(keep & (s < 0 ? 1 : 2))) part(0, s * .1, .8, .12);
  blood(x, y + .8, z, dx * 3, 2, dz * 3, 9);
}

export const getGibs = () => ({ zdead: zdead.length, bodies: bodies.length, whole: gB[0].count, holed: gB[1].count + gB[2].count, chest: gB[1].count, gut: gB[2].count, headless: gB[3].count, armless: gB[4].count + gB[5].count, legs: gP[0].count, arms: gP[1].count, heads: gP[2].count, loose: limbs.length });

function stepGibs(dt) {
  if (!bodies.length && !limbs.length) { for (const m of gB) m.count = 0; for (const m of gP) m.count = 0; return; }
  nBody.fill(0); nPart.fill(0);
  for (let i = bodies.length - 1; i >= 0; i--) {
    const b = bodies[i]; if ((b.t -= dt) <= 0) { bodies.splice(i, 1); continue; }
    if (b.ang < 1.5708) { b.ang = Math.min(1.5708, b.ang + (b.w *= 1 + 2.2 * dt) * dt); if (b.ang >= 1.5708) { b.bt = .25; thud(b.x, b.gy, b.z); } }   // it goes over, faster as it goes, and lands with its weight
    const lift = b.bt > 0 ? .08 * Math.sin((b.bt -= dt) > 0 ? b.bt * 12.566 : 0) : 0;
    if (b.hip) { b.vy -= G * dt; b.hy = Math.max(.17, b.hy + b.vy * dt); }
    pool(b, b.gy, dt);
    _gq.setFromAxisAngle(_ga.set(b.ax, 0, b.az), b.ang - lift).multiply(_gy.setFromAxisAngle(UPV, b.yaw));
    _gm.compose(_gp.set(b.x, b.gy + (b.hip ? b.hy : .18 * Math.sin(b.ang)), b.z), _gq, _gs.setScalar(Math.min(1, b.t / .5)));
    if (b.hip) _gm.multiply(_gl.makeTranslation(0, -.8, 0));
    gB[b.v].setMatrixAt(nBody[b.v]++, _gm);
    for (let s = -1; s < 2; s += 2) if (b.legs & (s < 0 ? 1 : 2)) gP[0].setMatrixAt(nPart[0]++, _gl.makeTranslation(s * .1, .8, 0).premultiply(_gm));
  }
  for (let i = limbs.length - 1; i >= 0; i--) {
    const p = limbs[i]; if ((p.t -= dt) <= 0) { limbs.splice(i, 1); continue; }
    if (p.sp) {   // in the air: it tumbles, stops dead against a wall, and lies flat where it lands
      p.vy -= G * dt; if (solidW(p.x + p.vx * dt, p.y, p.z + p.vz * dt)) p.vx = p.vz = 0;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.ang += p.sp * dt;
      if (p.vy < 0 && p.y < p.gy + p.rest) { p.y = p.gy + p.rest; p.sp = 0; p.ang = 1.5708; }
    }
    _gq.setFromAxisAngle(UPV, p.yaw).multiply(_gy.setFromAxisAngle(_ga.set(1, 0, 0), p.ang));
    gP[p.k].setMatrixAt(nPart[p.k]++, _gm.compose(_gp.set(p.x, p.y, p.z), _gq, _gs.setScalar(Math.min(1, p.t / .5))));
  }
  gB.forEach((m, k) => { m.count = nBody[k]; m.instanceMatrix.needsUpdate = true; }); gP.forEach((m, k) => { m.count = nPart[k]; m.instanceMatrix.needsUpdate = true; }); S.shadowDirty = true;
}

// ───────────────────────── the dead
// On a site that asks for them the waves are the dead, not soldiers. They carry nothing and fear nothing: each walks at
// you by the path map, and where the way round is long or shut it comes straight on and claws through what stands
// between. A wound stays on the one that took it and seldom stops it: a leg gone and it drags itself, an arm gone and it
// comes on with the other, a shot through the body leaves a hole and it takes three to put it down. The head finishes it
// at once; so does a blast close by, and so does fire given a few seconds. They live in the soldiers' store (nP), so
// every weapon, gun post and mine finds them, and use its spare slots: 11 body hits taken, 12 seconds left alight,
// 13 pace (-1 clawing or biting), 14 wounds (1 and 2 the legs, 4 and 8 the arms, 16 chest, 32 gut), 17 how fast this one is.
const ZP = [0xc8c8c8, 0x9c9c9c, 0xd6d6c6, 0x3a3530, 0x9a1010, 0x2a2420, 0xbcbcbc];    // drawn pale and tinted one by one: shirt, its shadow, skin, hair, blood, dark, trousers
const ZPF = [0x55667a, 0x3f4c5c, 0x8c9a72, 0x2a2622, 0x7a0d0d, 0x1c1714, 0x4a4338];   // the same in fixed colours, for what flies off one and what is left when one bursts
const ZTR = [[-2, 8, -1, 4, 6, 3, 1], [-2, 8, -1, 4, 1, 3, 7], [-2, 12, 0, 1, 2, 2, 2], [0, 9, -1, 2, 2, 1, 5]];
const ZHOLE = [[[-2, 10, -1, 4, 4, 3, 5], [-1, 11, -2, 2, 2, 5, 0]], [[-2, 8, -1, 4, 3, 3, 5], [-1, 9, -2, 2, 1, 5, 0]]];   // through the chest, through the gut
const ZHD = [[-2, 14, -1, 4, 4, 3, 3], [-2, 17, -1, 4, 1, 3, 4], [-2, 16, 1, 4, 1, 1, 4], [-2, 16, -1, 1, 1, 1, 6, 1], [-1, 14, -1, 2, 1, 1, 5]];
const ZAR = s => [[s < 0 ? -3 : 2, 12, -7, 1, 2, 8, 3]];   // a bare arm held out in front
const ZLEG = [[-1, -8, -1, 2, 8, 3, 7], [-1, -8, -2, 2, 2, 4, 6], [-1, -1, -1, 2, 1, 3, 2]];
const zg = L => voxGeo(.1, ZP, L, 0, 0, .5);
const ZTG = [zg(ZTR), zg([...ZTR, ...ZHOLE[0]]), zg([...ZTR, ...ZHOLE[1]]), zg([...ZTR, ...ZHOLE[1], ...ZHOLE[0]])];   // the body: whole, holed in the chest, in the gut, in both
const ZBURST = voxGeo(.1, ZPF, ZTR, 0, 0, .5);
const ZPART = [voxGeo(.1, ZPF, ZLEG, 0, 0, .5), voxGeo(.1, ZPF, [[0, -7, 0, 1, 7, 2, 3], [0, -1, 0, 1, 1, 2, 5]], .5, 0, 1),   // what flies off one of them: a leg, an arm,
  voxGeo(.1, ZPF, [...ZHD.map(b => [b[0], b[1] - 14, ...b.slice(2)]), [-1, -1, 0, 2, 1, 1, 5]], 0, 0, .5)];              // a head
const ZCAP = NPC + 40;
const zMesh = (g, n = ZCAP) => {
  const m = new THREE.InstancedMesh(g, VOXM, n); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
  m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = true; scene.add(m); return m;
};
const ZALL = [...ZTG.map(g => zMesh(g)), zMesh(zg(ZHD)), zMesh(zg(ZAR(-1))), zMesh(zg(ZAR(1))), zMesh(zg(ZLEG), ZCAP * 2)];   // 0 to 3 the bodies, 4 heads, 5 and 6 arms, 7 legs
const zN = new Int32Array(8), zdead = [], _zs = [1, 1, 1], _zk = [1, 1, 1], _zl = [1, 1, 1], _zq = new THREE.Quaternion(), _zq2 = new THREE.Quaternion(), XV = new THREE.Vector3(1, 0, 0), ZV = new THREE.Vector3(0, 0, 1);
let zCell = new Int16Array(0), zGroan = 0, zBite = 0;
const gibSkin = z => GPART.forEach((g, k) => { gP[k].geometry = z ? ZPART[k] : g; });   // the parts that fly are a soldier's or one of theirs
// No two of them need look alike: shirt, trousers, skin and build all come from the one number each is born with.
const ZSHIRT = [[.42, .5, .62], [.6, .22, .2], [.3, .45, .3], [.75, .72, .66], [.7, .58, .25], [.38, .32, .5], [.85, .45, .15], [.3, .32, .36]];
const ZLEGC = [[.3, .28, .25], [.22, .26, .36], [.4, .36, .28], [.16, .16, .18]], ZSKIN = [[.56, .62, .46], [.5, .58, .5], [.62, .6, .5], [.44, .5, .42]], frac = v => v - Math.floor(v);
function zLook(f, lit, burnt) {   // sets the three tints for one of them (shirt, skin, trousers) and gives back its size
  if (burnt) { _zs[0] = _zk[0] = _zl[0] = .2; _zs[1] = _zk[1] = _zl[1] = .18; _zs[2] = _zk[2] = _zl[2] = .16; }
  else if (lit) { const k = .7 + .5 * Math.random(); _zs[0] = _zk[0] = _zl[0] = 2.4 * k; _zs[1] = _zk[1] = _zl[1] = 1.1 * k; _zs[2] = _zk[2] = _zl[2] = .35 * k; }
  else { const a = ZSHIRT[(frac(f * 97.13) * 8) | 0], b = ZLEGC[(frac(f * 411.7) * 4) | 0], c = ZSKIN[(frac(f * 1713.3) * 4) | 0]; for (let k = 0; k < 3; k++) { _zs[k] = a[k]; _zl[k] = b[k]; _zk[k] = c[k]; } }
  return .9 + .22 * frac(f * 53.71);
}

function zomBorn(i) { const o = i * NS; nP[o + 7] = .5; nP[o + 17] = mission.wave > 2 && Math.random() < .12 ? 1.8 + Math.random() * .2 : .75 + Math.random() * .45; }   // from the third wave a few of them run

function fling(k, o, lx, ly, rest, dx, dz, pw) {   // part k comes off the one at o and flies the way the blow was going
  if (limbs.length >= 48) return; const yaw = nP[o + 3], c = Math.cos(yaw), sn = Math.sin(yaw);
  limbs.push({ k, x: nP[o] + lx * c, y: nP[o + 1] + ly, z: nP[o + 2] - lx * sn, vx: dx * (2 + pw * 2) + Math.random() * 3 - 1.5, vy: 3.5 + pw * 1.5 + Math.random() * 2, vz: dz * (2 + pw * 2) + Math.random() * 3 - 1.5, yaw, ang: 0, sp: (Math.random() < .5 ? -1 : 1) * (6 + Math.random() * 8), gy: nP[o + 1], rest, t: GIB_T });
}

function zomDown(o, dx, dz, pw, head, burnt) {   // it is finished: what is left of it goes over where it stood, wounds and all
  if (zdead.length >= 40) zdead.shift();
  // It goes down where there is room for it: the way it was sent if that is clear, or else the nearest way round that is, or
  // failing all of them the way with the most. Laid out it is 1.8 m long and half a metre wide (one that dragged itself: a
  // metre ahead of its hips, most of one behind), and it used to lie through any wall it died beside.
  const y = nP[o + 1], crawl = nP[o + 14] & 3; let x = nP[o], z = nP[o + 2], yaw = nP[o + 3], ty;
  const blk = (px, pz) => solidW(px, y + .3, pz) || solidW(px, y + .7, pz);   // at two heights: a wall clawed out at the foot is still a wall
  { let px = 0, pz = 0; for (let k = 0; k < 8; k++) { const ux = Math.cos(k * .7854), uz = Math.sin(k * .7854); if (blk(x + ux * .35, z + uz * .35)) { px -= ux; pz -= uz; } }   // first it comes off whatever it was up against
    const pn = Math.hypot(px, pz); if (pn > .5 && !blk(x + px / pn * .4, z + pz / pn * .4)) { x += px / pn * .4; z += pz / pn * .4; } }
  const room = (ax, az, n) => { for (let k = .2; k < n + .05; k += .2) for (let w = -.2; w < .25; w += .2) if (blk(x + ax * k - az * w, z + az * k + ax * w)) return (k - .2) / n; return 1; };   // how much of the length is clear, from its hips out, its width across
  let best = -1, ba = 0;
  for (let t = 0; t < 32 && best < 1; t++) {
    const a = (t & 1 ? -1 : 1) * ((t + 1) >> 1) * .19635, c = Math.cos(a), sn = Math.sin(a), fx = -Math.sin(yaw + a), fz = -Math.cos(yaw + a);
    const r = crawl ? Math.min(room(fx, fz, 1), room(-fx, -fz, .75)) : room(dx * c - dz * sn, dx * sn + dz * c, 1.75);
    if (r > best) { best = r; ba = a; }
  }
  if (crawl) yaw += ba;
  else if (ba) {   // turned aside, it twists as it goes over, on to its back or its face, whichever is the less of a turn: its arms end in the air or the ground and not through what it stood at
    const c = Math.cos(ba), sn = Math.sin(ba), ex = dx * c - dz * sn, ez = dx * sn + dz * c, bk = Math.atan2(ex, ez); ty = Math.abs(wrapA(bk - yaw)) < 1.5708 ? bk : bk + Math.PI; dx = ex; dz = ez; }
  zdead.push({ x, y, z, yaw, ty, ax: dz, az: -dx, ang: 0, w: 2 + pw, bits: nP[o + 14], head, t: 8, f: nP[o + 17], burnt: !!burnt });
}

// What a blow does to one of them. 1: it is wounded and comes on. 2: it is down and has left its body. 3: it is blown apart.
function zomHit(i, ex, ez, pw, how, hx, hy, hz) {
  const o = i * NS, x = nP[o], y = nP[o + 1], z = nP[o + 2], yaw = nP[o + 3], c = Math.cos(yaw), sn = Math.sin(yaw), l = Math.hypot(ex, ez) + .01, dx = ex / l, dz = ez / l, bits = nP[o + 14], crawl = bits & 3;
  if (how === 4) { zomDown(o, -sn, -c, 0, 1, true); return 2; }   // burnt through
  if (how === 3) {
    if (crawl && hy > 1.15) return 1;   // the shot went over it
    const side = hx * c - hz * sn, s = side < 0 ? -1 : 1, top = crawl ? .68 : 1.42, arm = s < 0 ? 4 : 8;
    if (hy >= top) { wet('gore', x, y, z); fling(2, o, 0, top, .2, dx, dz, pw); blood(x, y + top, z, dx * 3, 3, dz * 3, 9); zomDown(o, dx, dz, pw, 0); return 2; }
    if (!crawl && hy < .8) { wet('gore', x, y, z); nP[o + 14] = bits | (s < 0 ? 1 : 2); nP[o + 4] = .6; fling(0, o, s * .1, .8, .12, dx, dz, pw); blood(x + s * .1 * c, y + .7, z - s * .1 * sn, dx * 3, 1.5, dz * 3, 8); return 1; }
    if (Math.abs(side) > .19 && !(bits & arm)) { wet('gore', x, y, z); nP[o + 14] = bits | arm; nP[o + 4] = .25; fling(1, o, s * .25, crawl ? .6 : 1.3, .08, dx, dz, pw); blood(x + s * .25 * c, y + (crawl ? .6 : 1.3), z - s * .25 * sn, dx * 3, 2, dz * 3, 8); return 1; }
    const gut = hy < (crawl ? .35 : 1.02); wet('flesh', x, y, z); nP[o + 14] = bits | (gut ? 32 : 16); nP[o + 4] = .35; blood(x + dx * .25, y + (crawl ? .4 : gut ? .95 : 1.15), z + dz * .25, dx * 7, 1, dz * 7, 10);
    if (!solidW(x + dx * .3, y + .5, z + dz * .3)) { nP[o] += dx * .3; nP[o + 2] += dz * .3; }   // it rocks back a step
    if ((nP[o + 11] += pw > 1 ? 2 : 1) < 3) return 1;
    zomDown(o, dx, dz, pw, 1); return 2;
  }
  if (!how) return 3;
  if (crawl) { zomDown(o, dx, dz, pw, 1); return 2; }   // the edge of a blast finishes one already on the ground
  const keep = how === 2 ? 0 : Math.random() < .5 ? 1 : 2; nP[o + 14] = bits | (3 & ~keep); nP[o + 4] = 1;   // and takes a leg, or both, from one still standing
  for (let s = -1; s < 2; s += 2) if (!(keep & (s < 0 ? 1 : 2))) fling(0, o, s * .1, .8, .12, dx, dz, pw);
  wet('gore', x, y, z); blood(x, y + .8, z, dx * 3, 2, dz * 3, 9); return 1;
}

function zomThink(i, q, dt, air) {   // one of them moves; false when the fire has finished it
  const o = i * NS, FX = nav.FX, FZ = nav.FZ, bits = nP[o + 14], crawl = bits & 3, arms = (bits & 4 ? 0 : 1) + (bits & 8 ? 0 : 1), lo = crawl ? .25 : .5, hi = crawl ? .7 : 1.3;
  let x = nP[o], y = nP[o + 1], z = nP[o + 2];
  nP[o + 13] = 0;
  if (nP[o + 12] > 0) {
    if ((nP[o + 12] -= dt) <= 0) return false;
    if (Math.random() < dt * 24) fx(x + (Math.random() - .5) * .4, y + .2 + Math.random() * (crawl ? .6 : 1.4), z + (Math.random() - .5) * .4, 0, 1.6, 0, .5, .45, 1, 1.4);
  } else {
    let lit = W.mat[idx(Math.floor(x * INV), Math.max(0, Math.floor((y - .05) * INV)), Math.floor(z * INV))] === LAVA;
    for (let k = 0; k < fires.length && !lit; k++) { const f = fires[k], r = f[4] * .6 + .3; lit = (f[0] - x) ** 2 + (f[2] - z) ** 2 < r * r && Math.abs(f[1] - y - .8) < 2.2; }
    if (lit) nP[o + 12] = 3.2;
  }
  const cc = clampv(z | 0, 0, FZ - 1) * FX + clampv(x | 0, 0, FX - 1);
  for (let k = 0; k < 5; k++) {   // they do not walk through each other: the last one seen in this square or the next pushes this one off
    const j = zCell[cc + (k === 1 ? 1 : k === 2 ? -1 : k === 3 ? FX : k === 4 ? -FX : 0)]; if (!(j >= 0) || j === i || j >= npcN || (nP[j * NS + 16] === 9 && nP[o + 16] !== 9)) continue;   // nor is one that has woken held back by one still standing where it was: it could be shut in behind it for good, and the last wave never end
    const px = x - nP[j * NS], pz = z - nP[j * NS + 2], p2 = px * px + pz * pz; if (p2 >= .3 || p2 < 1e-4) continue;
    const p = Math.sqrt(p2), m = (.55 - p) * .5 / p; if (!solidW(x + px * m, y + lo, z + pz * m)) { x += px * m; z += pz * m; }
  }
  zCell[cc] = i;
  if (!air) { const ex = x - q.x, ez = z - q.z, e2 = ex * ex + ez * ez; if (e2 < .9 && e2 > 1e-4) { const e = .95 / Math.sqrt(e2); x = q.x + ex * e; z = q.z + ez * e; } }   // nor through you
  nP[o] = x; nP[o + 2] = z; const dx = q.x - x, dz = q.z - z, d = Math.hypot(dx, dz) + .01;
  if (nP[o + 4] > 0) return true;   // rocked by a hit
  if (nP[o + 16] === 9) { if (d > 17 && !bits && !nP[o + 11] && nP[o + 12] <= 0) return true; nP[o + 16] = 0; }   // one that was here before you: it stands until something living is near, or something hurts it
  let prey = null, pd2 = Math.min(30, d * d);   // one of yours nearer than you are, and close: it goes for them
  for (let k = 0; k < mates.length; k++) {
    const m = mates[k]; if (m.st || Math.abs(m.y - y) > 1.3) continue; const mx = m.x - x, mz = m.z - z, m2 = mx * mx + mz * mz; if (m2 < pd2) { pd2 = m2; prey = m; }
    if (m2 > 1.2) continue;
    nP[o + 3] = Math.atan2(-mx, -mz); nP[o + 13] = -1; if (nP[o + 7] <= 0) { nP[o + 7] = 1.1; mateHurt(m, arms ? 11 : 6); } return true;
  }
  if (!air && d < (crawl ? 1 : 1.25) && Math.abs(pl.y - y) < 1.3) {   // close enough to tear at you
    nP[o + 3] = Math.atan2(-dx, -dz); nP[o + 13] = -1;
    if (nP[o + 7] <= 0 && zBite <= 0) { nP[o + 7] = 1.1; zBite = .3; hurt(arms ? 7 : 4, x, z);   // however many have hold of you, only so many bites land in a second
      if (!sample('zom_bite', .6)) tone('sawtooth', 170, 70, .16, .07); }
    return true;
  }
  const f = nav.fld[cc]; let tx = q.x, tz = q.z;
  if (prey) { tx = prey.x; tz = prey.z; }
  else if (!air && f !== 65535 && f > 1 && f <= d * 1.6 + 6 && d > 1.6) { fieldStep(x, z, 0, q.x, q.z); tx = nav.fsx; tz = nav.fsz; }   // by the path map, unless there is no way or it is a long way round; where the map ends (you are beside it, or have walked off the site) it comes straight at you
  const gx = tx - x, gz = tz - z, g = Math.hypot(gx, gz) + .01, ux = gx / g, uz = gz / g;
  const v = (crawl ? (arms ? 1.1 : .55) : 1.7) * nP[o + 17] * (nP[o + 12] > 0 ? 1.4 : 1), sx = ux * v * dt, sz = uz * v * dt;
  const free = (ax, az, up) => !solidW(ax, y + lo + up, az) && !solidW(ax, y + hi + up, az);
  nP[o + 3] += wrapA(Math.atan2(-ux, -uz) - nP[o + 3]) * Math.min(1, 6 * dt); nP[o + 13] = v;
  if (!((nP[o + 5] -= dt) > 0 && nP[o + 5] <= 2)) { nP[o + 6] = nP[o + 5] <= 0 && (x - nP[o + 8]) ** 2 + (z - nP[o + 9]) ** 2 < .09 ? 1 : 0; nP[o + 5] = 2; nP[o + 8] = x; nP[o + 9] = z; }   // every two seconds of walking: one that has got nowhere stops sliding along what is in its way and claws through it
  const dig = nP[o + 6] === 1;
  if (free(x + sx, z + sz, 0)) { x += sx; z += sz; if (crawl && Math.random() < v * dt * 2.4) { if (y < .05) splat(x, z, 1, .12); else red(x, y - .05, z); } }   // one that drags itself leaves a trail
  else if (free(x + sx, z + sz, .4)) { x += sx; z += sz; y += .4; }
  else if (!dig && Math.abs(ux) > .3 && free(x + sx, z, 0)) x += sx;   // it slides along what it cannot pass
  else if (!dig && Math.abs(uz) > .3 && free(x, z + sz, 0)) z += sz;
  else {   // shut in front: it claws at it
    nP[o + 13] = -1;
    if (nP[o + 7] <= 0) { nP[o + 7] = .5 + Math.random() * .4; damageSphere(x + ux * .25, y + (crawl ? .2 + Math.random() * .5 : .4 + Math.random() * 1.1), z + uz * .25, .36, 30 + 38 * arms, ux, 0, uz, .5, true); }
  }
  nP[o] = x; nP[o + 1] = y; nP[o + 2] = z; return true;
}

function zParts(bits, head, am = _gm) { zPut((bits & 16 ? 1 : 0) | (bits & 32 ? 2 : 0), _gm); if (head) zPut(4, _gm); if (!(bits & 4)) zPut(5, am); if (!(bits & 8)) zPut(6, am); }
function zPut(k, m) { const Mh = ZALL[k], n = zN[k]++, C = Mh.instanceColor.array, c = k < 4 ? _zs : k < 7 ? _zk : _zl; Mh.setMatrixAt(n, m); C[n * 3] = c[0]; C[n * 3 + 1] = c[1]; C[n * 3 + 2] = c[2]; }

function zomDraw(dt) {   // the walking and the fallen, each drawn from the parts it still has
  const now = performance.now() * .001; zN.fill(0);
  for (let i = 0; i < npcN; i++) {
    const o = i * NS, x = nP[o], y = nP[o + 1], z = nP[o + 2], yaw = nP[o + 3], bits = nP[o + 14], crawl = bits & 3, pace = nP[o + 13], mv = pace > 0 ? 1 : 0, busy = pace < 0 ? 1 : 0;
    const ph = now * (crawl ? 5 : 3.2 + pace * 2) + i * 1.7, c = Math.cos(yaw), sn = Math.sin(yaw), sc = zLook(nP[o + 17], nP[o + 12] > 0, 0);
    _gy.setFromAxisAngle(UPV, yaw); _gs.setScalar(sc);
    // Where it stands is one point at its hips, and that is all a wall stops. Its arms are held most of a metre out in front,
    // and one on the ground props itself up on them, so at a wall arms and head were drawn through to the far side. Now it
    // rears back from what is in front of it, as far as it has to, with its arms raised up the face of the wall.
    let up = 0; const L0 = crawl ? .5 : .16, dL = crawl ? .65 : .26, A = crawl ? 1.5 : 1.7;
    { const hb = y + (crawl ? .16 : .8 * sc), arm = (bits & 12) !== 12, met = u => { const t = L0 + .1 - dL * u, st = Math.sin(t) * sc, ct = Math.cos(t) * sc, a = A * u - t, ca = Math.cos(a) * sc, sa = Math.sin(a) * sc;
        if (arm) for (let j = 0; j <= 7; j++) { const f = (7 - j) * .1, d = .5 * st + f * ca, h = hb + .5 * ct + f * sa, ax = x - sn * d, az = z - c * d, lx = c * .25 * sc, lz = sn * .25 * sc; if ((!(bits & 8) && solidW(ax + lx, h, az - lz)) || (!(bits & 4) && solidW(ax - lx, h, az + lz))) return true; }
        for (let k = .125; k < 1.05; k += .125) { const d = .12 * ct + k * st; if (solidW(x - sn * d, hb + k * ct - .12 * st, z - c * d)) return true; }
        return false; };
      while (up < .99 && met(up)) up += .1; }
    _gq.copy(_gy).multiply(_zq.setFromAxisAngle(XV, dL * up - L0 - .07 * Math.sin(ph * (crawl ? 1 : 2)) * mv - .14 * Math.sin(now * 13 + i) * busy)).multiply(_zq.setFromAxisAngle(ZV, .09 * Math.sin(ph) * (mv || busy ? 1 : .3)));
    _gm.compose(_gp.set(x, y + (crawl ? .16 : .8 * sc + Math.abs(Math.cos(ph)) * .03 * mv), z), _gq, _gs).multiply(_gl.makeTranslation(0, -.8, 0));
    zParts(bits, 1, up ? _gl.makeRotationX(A * up).setPosition(0, 1.3 * (1 - Math.cos(A * up)), -1.3 * Math.sin(A * up)).premultiply(_gm) : _gm);   // the arms turn up at the shoulder
    const tuck = crawl && !up && (solidW(x + sn * .7, y + .3, z + c * .7) || solidW(x + sn * .4, y + .3, z + c * .4));   // no room behind it: the leg is drawn folded under it and not through the wall
    for (let s = -1; s < 2; s += 2) if (!(bits & (s < 0 ? 1 : 2)))   // a leg it still has walks, or trails behind one that drags itself
      zPut(7, _gl.compose(_gp.set(x + s * .1 * sc * c, y + (crawl ? .14 : .8 * sc), z - s * .1 * sc * sn), _zq2.copy(_gy).multiply(_zq.setFromAxisAngle(XV, crawl ? (tuck ? 1.45 : -1.45) : s * Math.sin(ph) * .55 * mv * (1 - up))), _gs));
  }
  for (let i = zdead.length - 1; i >= 0; i--) {
    const b = zdead[i]; if ((b.t -= dt) <= 0) { zdead.splice(i, 1); continue; }
    if (b.ty !== undefined) b.yaw += wrapA(b.ty - b.yaw) * Math.min(1, 12 * dt);
    const crawl = b.bits & 3, c = Math.cos(b.yaw), sn = Math.sin(b.yaw), sc = zLook(b.f, 0, b.burnt);
    if (b.ang < 1.5708) b.ang = Math.min(1.5708, b.ang + (b.w *= 1 + 2.2 * dt) * dt);
    if (!b.burnt) pool(b, b.y, dt);
    _gy.setFromAxisAngle(UPV, b.yaw); _gs.setScalar(sc * Math.min(1, b.t / .5));
    if (crawl) _gm.compose(_gp.set(b.x, b.y + .16, b.z), _gq.copy(_gy).multiply(_zq.setFromAxisAngle(XV, -.5 - .6 * b.ang)), _gs).multiply(_gl.makeTranslation(0, -.8, 0));   // one that dragged itself goes down on its face
    else _gm.compose(_gp.set(b.x, b.y + .18 * Math.sin(b.ang), b.z), _gq.setFromAxisAngle(_ga.set(b.ax, 0, b.az), b.ang).multiply(_gy), _gs);
    zParts(b.bits, b.head);
    for (let s = -1; s < 2; s += 2) if (!(b.bits & (s < 0 ? 1 : 2))) {
      if (crawl) zPut(7, _gl.compose(_gp.set(b.x + s * .1 * c, b.y + .14, b.z - s * .1 * sn), _zq2.copy(_gy).multiply(_zq.setFromAxisAngle(XV, -1.45)), _gs));
      else zPut(7, _gl.makeTranslation(s * .1, .8, 0).premultiply(_gm));
    }
  }
  ZALL.forEach((m, k) => { m.count = zN[k]; m.visible = zN[k] > 0; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; });
  if (npcN || zdead.length) S.shadowDirty = true;
}

// ───────────────────────── the people who fight beside you
// On a site that brings them (hooks.addMate) a few survivors go where you go. Each keeps a place near you, turns on the
// nearest of the dead it can see and fires short bursts; a round wounds what it hits the way yours does. The dead tear
// at whoever is in reach, and one of yours who has taken enough goes down and stays down until you stand over them for
// a moment or the wave is cleared. Y tells them all to hold where they are, and again to come with you. Others wait
// about the site to be found (st 3) and join when you reach them. st: 0 up, 2 down, 3 waiting.
const MATEP = [0x3f6f9e, 0x2c4d70, 0xc99872, 0x1e2124, 0x2a2622, 0x23272e, 0xf2c230];
const MATEG = voxGeo(.1, MATEP, SOLB, 0, 0, .5), MLEG = voxGeo(.1, MATEP, [[-1, -8, -1, 2, 8, 3, 1], [-1, -5, -2, 2, 1, 1, 2], [-1, -8, -2, 2, 2, 4, 5]], 0, 0, .5);
const MATEN = 40, mtM = [MATEG, MLEG, MLEG].map(g => { const m = new THREE.InstancedMesh(g, VOXM, MATEN); m.count = 0; m.frustumCulled = false; m.castShadow = true; scene.add(m); return m; });
const MSLOT = [.75, -.75, 0, 1.3, -1.3, .38, -.38, 1.6], MNAME = ['Ruiz', 'Okafor', 'Lind', 'Tanaka', 'Bell', 'Moreau', 'Kaya', 'Novak'], _mr = new THREE.Matrix4();
export const mates = [], squad = { hold: false };

export function addMate(x, z, waiting) {
  if (mates.length >= MATEN) return;
  for (let k = 0; k < 24 && (solidW(x, .5, z) || solidW(x, 1.3, z)); k++) { x += Math.cos(k * 2.4) * .4 * (1 + (k >> 2)); z += Math.sin(k * 2.4) * .4 * (1 + (k >> 2)); }
  mates.push({ x, y: 0, z, yaw: Math.PI, hp: 100, st: waiting ? 3 : 0, cd: 1 + Math.random(), n: 0, scan: Math.random() * .3, tx: 0, tz: 0, tg: false, rev: 0, hitT: 9, stuck: 0, go: false, front: 0, hx: x, hz: z, name: MNAME[mates.length % 8] });
}

export function squadOrder() {
  if (!mates.some(m => m.st < 3)) return;
  squad.hold = !squad.hold; for (const m of mates) { m.hx = m.x; m.hz = m.z; }
  hooks.say(mission.war ? (squad.hold ? 'YOUR SIDE HOLDS' : 'YOUR SIDE ADVANCES') : squad.hold ? 'SQUAD: HOLD HERE' : 'SQUAD: ON ME', 1.4); cue('radio', .4, () => tone('square', squad.hold ? 520 : 700, squad.hold ? 420 : 900, .07, .04));
}

function mateHurt(m, d) {
  if (m.st) return; m.hp -= d; m.hitT = 0;
  if (mission.war) { blood(m.x, m.y + 1.1, m.z, 0, 1, 0, 5); if (m.hp <= 0) { m.hp = 0; m.st = 4; m.rev = 0; m.dn = 0; m.tg = false; wet('gore', m.x, m.y, m.z, .8); hooks.drawHud(); } return; }   // in a war nobody is helped up
  if (m.hp <= 0) { m.hp = 0; m.st = 2; m.rev = 0; m.dn = 0; m.tg = false; hooks.say(m.name.toUpperCase() + ' IS DOWN', 1.8); cue('alert', .4, () => tone('sawtooth', 300, 140, .3, .06), .9); hooks.drawHud(); }
}

// ───────────────────────── all-out war: two sides, the same health, the same rifle
const warAcc = a => a < 10 ? .16 : a < 22 ? .07 : .035;      // the chance that a round lands, by range
const warDmg = () => { const r = Math.random(); return r < .1 ? 100 : r < .32 ? 34 : 50; };   // what one round does: two to the body put anyone down, three to an arm or a leg, and one in ten is to the head
const warBlast = f => 40 + 160 * (1 - f);                   // a blast, by how far out in it you stood
const WAR_SEE = () => .4 + Math.random() * .6;                  // how long anyone takes to fire on someone just seen
const WAR_CD = () => 1.4 + Math.random() * 1.4;                  // and between one burst and the next
let warSnd = .3, byMate = false;

// ───────────────────────── friendly fire: a round stops in whoever stands in its way, whichever side they are on
let ffM = null, own = false; const ownQ = [];
export function mateRay(ox, oy, oz, dx, dy, dz, maxT) {   // a round of yours against your own side: how far along it one of them stands, or -1
  let t = -1; ffM = null;
  for (const m of mates) if (!m.st) { const u = manRay(m.x, m.y, m.z, 0, ox, oy, oz, dx, dy, dz, t < 0 ? maxT : t); if (u > .05) { t = u; ffM = m; } }   // u > .05: not one you are standing inside
  return t;
}
export function mateShot(d, dx, dz) { const m = ffM; if (!m) return; if (!mission.war) blood(m.x, m.y + 1.1, m.z, dx, 1, dz, 5); wet('flesh', m.x, m.y, m.z); mateHurt(m, d); }
// A soldier's or a gun post's round, on its way to its mark. One of the shooter's own side standing in the line is as
// likely to stop it as anyone at that range would be. side 0: one of theirs fired it; 1: one of yours, and you count as
// one of yours. True when it stopped in somebody. One of theirs who is hit goes down once every soldier has had his
// turn (ownSettle), because a death moves another soldier into the dead one's place in the list.
function ownHit(side, x, y, z, dx, dy, dz, len, acc) {
  let t = len - .8, hit = -2; if (t < .7) return false;
  if (!side) { if (mission.zom) return false; for (let i = 0; i < npcN; i++) { const o = i * NS, u = manRay(nP[o], nP[o + 1], nP[o + 2], nK[i], x, y, z, dx, dy, dz, t); if (u > .6) { t = u; hit = i; } } }   // u > .6: not the one firing, whom the round starts inside
  else {
    for (let k = 0; k < mates.length; k++) { const m = mates[k]; if (m.st) continue; const u = manRay(m.x, m.y, m.z, 0, x, y, z, dx, dy, dz, t); if (u > .6) { t = u; hit = k; } }
    if (S.mode !== 'jet' && !mission.dc) { const u = manRay(pl.x, pl.y, pl.z, 0, x, y, z, dx, dy, dz, t); if (u > .6) { t = u; hit = -1; } }
  }
  if (hit === -2 || Math.random() >= Math.max(acc, warAcc(t))) return false;
  mission.ff = (mission.ff || 0) + 1;   // how many rounds have stopped in the shooter's own side (read by the tests)
  if (!side) ownQ.push(nP[hit * NS], nP[hit * NS + 2], dx, dz);
  else if (hit < 0) hurt(mission.war ? warDmg() : 3, x, z);
  else { const m = mates[hit]; if (!mission.war) blood(m.x, m.y + 1.1, m.z, dx, 1, dz, 5); mateHurt(m, mission.war ? warDmg() : 25); }
  return true;
}
function ownSettle() {
  for (let k = 0; k < ownQ.length; k += 4) {
    let b = -1, bd = .5; for (let i = 0; i < npcN; i++) { const o = i * NS, d2 = (nP[o] - ownQ[k]) ** 2 + (nP[o + 2] - ownQ[k + 1]) ** 2; if (d2 < bd) { bd = d2; b = i; } }
    if (b >= 0) { own = true; npcKill(b, ownQ[k + 2], ownQ[k + 3], 1, 3, 0, .85 + Math.random() * .5, 0); own = false; }
  }
  ownQ.length = 0;
}
function warSpot(P) { for (let t = 0; t < 8; t++) { const p = P[(Math.random() * P.length) | 0]; if (p && !solidW(p[0], .5, p[1]) && !solidW(p[0], 1.3, p[1])) return p; } return null; }   // somewhere at a side's own end that is still open ground

function warField() {   // where each side is headed: the one of the other side nearest its own middle
  let cx = pl.x, cz = pl.z, n = 1, b = -1, bd = 1e9, rx = 0, rz = 0; for (const m of mates) if (!m.st) { cx += m.x; cz += m.z; n++; }
  cx /= n; cz /= n; for (let i = 0; i < npcN; i++) { const x = nP[i * NS], z = nP[i * NS + 2], d = (x - cx) ** 2 + (z - cz) ** 2; rx += x; rz += z; if (d < bd) { bd = d; b = i; } }
  if (b < 0) return; nav.wx = nP[b * NS]; nav.wz = nP[b * NS + 2]; fieldBuild(nav.wx, nav.wz, nav.fldH);
  rx /= npcN; rz /= npcN; let T = pl, td = (pl.x - rx) ** 2 + (pl.z - rz) ** 2; for (const m of mates) if (!m.st) { const d = (m.x - rx) ** 2 + (m.z - rz) ** 2; if (d < td) { td = d; T = m; } }
  nav.vx = T.x; nav.vz = T.z; fieldBuild(T.x, T.z);
}

function warFoe(i, dt) {   // one of theirs: it shoots the nearest of yours it can see and closes in when it sees none. Gives back its speed, or -1 to kneel
  const o = i * NS, x = nP[o], y = nP[o + 1], z = nP[o + 2];
  if (nP[o + 4] <= 0) {
    const had = nP[o + 11]; nP[o + 4] = .3 + Math.random() * .2; nP[o + 11] = 0; let b = -2, c = -2, bd = (pl.x - x) ** 2 + (pl.z - z) ** 2, cd = 1600;
    if (bd < 1600 && !mission.dc) b = -1; else bd = 1600;
    for (let k = 0; k < mates.length; k++) { const m = mates[k]; if (m.st) continue; const d2 = (m.x - x) ** 2 + (m.z - z) ** 2; if (d2 >= cd) continue; if (d2 < bd) { c = b; cd = bd; b = k; bd = d2; } else { c = k; cd = d2; } }
    for (const t of [b, c]) if (t > -2 && !nP[o + 11]) {
      const T = t < 0 ? pl : mates[t], ex = T.x - x, ey = T.y - y, ez = T.z - z, e = Math.hypot(ex, ey, ez) + .01, r = raycast(x, y + 1.3, z, ex / e, ey / e, ez / e, e);
      if (r < 0 || r > e - .6) nP[o + 11] = t + 2;
    }
    if (nP[o + 11] && !had) nP[o + 7] = WAR_SEE();
  }
  const t = nP[o + 11], T = t === 1 ? pl : t > 1 ? mates[t - 2] : null;
  if (T && (t === 1 ? !mission.dc : !T.st)) {
    const ex = T.x - x, ey = T.y - y, ez = T.z - z, a = Math.hypot(ex, ey, ez) + .01; nP[o + 3] += wrapA(Math.atan2(-ex, -ez) - nP[o + 3]) * Math.min(1, 12 * dt);
    if (nP[o + 7] <= 0) {
      tracer(x, y + 1.3, z, ex / a, ey / a, ez / a, a, .05, 170, 9);
      const far = Math.hypot(x - pl.x, z - pl.z); if (!nP[o + 14] && Math.random() < warSnd) nP[o + 14] = .5;   // a burst is heard whole or not at all, and always from a rifle close by
      if (far < 15 || nP[o + 14] % 1) { if (!sample('mg', Math.min(.3, 4 / (8 + far)), { x, y: y + 1.3, z }, 0, .96 + (i % 6) * .012, 80, true)) boom(Math.min(.18, 3 / (6 + far)), 2600, .05, { x, y: y + 1.3, z }, 0); }
      if (!ownHit(0, x, y + 1.3, z, ex / a, ey / a, ez / a, a, 0) && Math.random() < warAcc(a)) { if (t === 1) hurt(warDmg(), x, z); else mateHurt(T, warDmg()); }
      if (++nP[o + 14] >= 3 + (i & 1)) { nP[o + 14] = 0; nP[o + 7] = WAR_CD(); nP[o + 4] = 0; } else nP[o + 7] = .13;
    }
    if (a < 20) return -1;
  } else nP[o + 11] = 0;
  if (nP[o + 17] > 0) { nP[o + 17] -= dt; return 3.6; }   // it walked into something: a moment going round it
  fieldStep(x, z, mission.t < 10 ? nP[o + 16] % 3 - 1 : 0, nav.vx, nav.vz); nP[o + 5] = nav.fsx; nP[o + 6] = nav.fsz; return 3.6;   // they fan out at the start, a third round each side, then close
}

// When you fall in a war the view stays where you fell for a moment, sinking to the ground; then it turns to whoever of
// your side you are to be next, closes in on them and goes to them, and from there you carry on. The fight does not wait.
const DC_HOLD = 1, DC_AIM = .6, DC_FLY = .7, _dq = new THREE.Quaternion(), _dq2 = new THREE.Quaternion(), _de = new THREE.Euler(0, 0, 0, 'YXZ'), _dm = new THREE.Matrix4(), _dv = new THREE.Vector3(), _dv2 = new THREE.Vector3();
const ease = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
let nextSeen = false;
function warNext(x, y, z) {   // who you are next: the nearest of your side still standing that can be seen from where you fell, or failing that the nearest
  let b = null, bd = 1e9, c = null, cd = 1e9;
  for (const m of mates) if (!m.st) { const ex = m.x - x, ey = m.y + 1.2 - y, ez = m.z - z, d = Math.hypot(ex, ey, ez) + .01; if (d < cd) { cd = d; c = m; } if (d < bd && d < 60 && raycast(x, y, z, ex / d, ey / d, ez / d, d) < 0) { bd = d; b = m; } }
  nextSeen = !!b; return b || c;
}
function standAt(x, y, z) {   // you are wider than a soldier is: where one stood against a wall you take the nearest clear place beside it, not the roof above
  for (const r of [0, .35, .7, 1.1, 1.6]) for (let k = 0; k < (r ? 8 : 1); k++) for (const up of [0, .4]) { const px = x + Math.cos(k * .7854) * r, pz = z + Math.sin(k * .7854) * r; if (!blocked(px, y + up, pz)) { pl.x = px; pl.y = y + up; pl.z = pz; return; } }
  pl.x = x; pl.y = y; pl.z = z;
}
function fovTo(f) { if (Math.abs(camera.fov - f) > .01) { camera.fov = f; camera.updateProjectionMatrix(); } }
function warFall() {   // you are dead. False when there is nobody left to be
  const b = warNext(pl.x, pl.camY - .5, pl.z); if (!b && !(mission.resB > 0)) return false;
  wet('gore', pl.x, pl.y, pl.z, .8); blood(pl.x, pl.y + .4, pl.z, 0, .2, 0, 6); if (!sample('death', .4)) tone('sawtooth', 300, 140, .3, .06);
  hero.hp = 0; hero.hitT = .7; mission.fell++; S.firing = false;
  mission.dc = { t: 0, x: pl.x, y: pl.camY, z: pl.z, x0: pl.x, y0: pl.y, z0: pl.z, yaw: pl.yaw, pitch: pl.pitch, roll: Math.random() < .5 ? -.2 : .2, b, p: null, q0: null, cx: pl.x, cy: pl.camY, cz: pl.z, cq: new THREE.Quaternion(), los: nextSeen };
  hooks.say('YOU FELL', 1.4); hooks.drawHud(); return true;
}
function stepFall(dt) {
  const D = mission.dc, P = SCENES[S.level].warB; D.t += dt;
  if (D.b && D.b.st) D.b = null;   // whoever you were going to be has fallen too
  if (!D.b && !D.p) {
    D.b = warNext(D.cx, D.cy, D.cz); D.los = nextSeen; if (!D.b && mission.resB > 0) D.p = warSpot(P) || P.find(p => !blocked(p[0], 0, p[1])) || P[0];
    if (!D.b && !D.p) { mission.dc = null; fovTo(72); missionEnd(false, 'YOUR SIDE IS WIPED OUT'); return; }
    if (D.t > DC_HOLD) { D.t = DC_HOLD; D.x = D.cx; D.y = D.cy; D.z = D.cz; D.q0 = D.cq.clone(); }   // the view turns again from wherever it had got to
  }
  if (D.t < DC_HOLD + DC_AIM + DC_FLY) return;
  const b = D.b;
  if (b) {
    standAt(b.x, b.y, b.z); pl.yaw = b.yaw; hero.hp = b.hp;
    b.x = D.x0; b.y = D.y0; b.z = D.z0; b.yaw = D.yaw; b.hp = 0; b.st = 4; b.rev = 0; b.dn = 1.25; b.tg = false; hooks.say('YOU ARE ' + b.name.toUpperCase() + ' NOW', 1.8);
  } else { mission.resB--; standAt(D.p[0], 0, D.p[1]); pl.yaw = Math.atan2(pl.x - nav.wx, pl.z - nav.wz); hero.hp = 100; hooks.say('YOU COME IN WITH THE RESERVES', 1.8); }
  pl.pitch = 0; pl.vx = pl.vy = pl.vz = 0; pl.camY = pl.y + 1.6; hero.hitT = .25; mission.dc = null; fovTo(72);
  camera.position.set(pl.x, pl.camY, pl.z); camera.rotation.set(0, pl.yaw, 0); hooks.drawHud();
}
export function deathCam() {   // called as each frame is drawn: true while the view is the death camera's
  const D = mission.dc; if (!D) return false;
  const T = D.b, tx = T ? T.x : D.p ? D.p[0] : D.x, ty = (T ? T.y : D.p ? 0 : D.y0) + 1.6, tz = T ? T.z : D.p ? D.p[1] : D.z, tyaw = T ? T.yaw : Math.atan2(tx - nav.wx, tz - nav.wz);
  const f = ease(D.t / .5), u = ease((D.t - DC_HOLD) / DC_AIM), v = ease((D.t - DC_HOLD - DC_AIM) / DC_FLY);
  let x = D.x, y = D.q0 ? D.y : D.y - .5 * f, z = D.z;   // you drop to your knees and the view stays on what you were looking at, a little askew
  if (D.q0) _dq.copy(D.q0); else _dq.setFromEuler(_de.set(D.pitch + (.05 - D.pitch) * .6 * f, D.yaw, D.roll * f));
  const far = Math.hypot(tx - x, ty - y, tz - z), seen = D.los && !D.p;
  if (!seen) y += Math.min(6, 2 + far * .15) * u;   // they cannot be seen from down here: the view climbs as it turns, to look over what is between
  if (u > 0 && far > .5) { _dq2.setFromRotationMatrix(_dm.lookAt(_dv.set(x, y, z), _dv2.set(tx, ty - .3, tz), UPV)); _dq.slerp(_dq2, u); }
  if (v > 0) {
    const up = Math.sin(Math.PI * v) * (seen ? Math.min(1.5, far * .06) : Math.min(8, far * .25));
    x += (tx - x) * v; y += (ty - y) * v + up; z += (tz - z) * v;
    _dq.slerp(_dq2.setFromEuler(_de.set(0, tyaw, 0)), ease((v - .5) / .5));   // and comes round to face the way they face
  }
  fovTo(72 - (72 - (seen ? clampv(2 * Math.atan(2.2 / far) * 57.3, 30, 66) : 64)) * u * (1 - v));   // closes in until they fill about half the height of the view
  camera.position.set(x, y, z); camera.quaternion.copy(_dq);
  D.cx = x; D.cy = y; D.cz = z; D.cq.copy(_dq); return true;
}

function mateUp(m, hp) { m.st = 0; m.hp = hp; m.rev = 0; m.hitT = 0; m.hx = m.x; m.hz = m.z; hooks.drawHud(); }

function stepMates(dt, live, q, air) {
  const now = performance.now() * .001; let n = 0;
  for (let k = 0; k < mates.length; k++) {
    const m = mates[k]; let sp = 0, kn = 0;
    if (live) {
      const px = pl.x - m.x, pz = pl.z - m.z, pd = Math.hypot(px, pz) + .01;
      if (m.st === 3) { kn = 1; if (!air && pd < 3 && Math.abs(pl.y - m.y) < 2.5) { mateUp(m, 100); mission.score += 250; hooks.say(m.name.toUpperCase() + ' JOINS YOU', 2); cue('confirm', .4, () => tone('square', 620, 930, .18, .06)); } }
      else if (m.st === 2) { if (!air && pd < 2 && Math.abs(pl.y - m.y) < 2) { if ((m.rev += dt) > 2.2) { mateUp(m, 50); hooks.say(m.name.toUpperCase() + ' IS BACK UP', 1.6); cue('confirm', .35, () => tone('square', 520, 780, .12, .05), .94); } } else m.rev = 0; }
      else if (m.st === 4) {
        if (m.y > 0 && !solidW(m.x, m.y - .05, m.z)) m.y = Math.max(0, m.y - 7 * dt);
        if (mission.resB > 0 && (m.rev += dt) > 6) { const p = warSpot(SCENES[S.level].warB); if (p) { mission.resB--; m.x = m.hx = p[0]; m.z = m.hz = p[1]; m.y = 0; m.hp = 100; m.st = 0; m.rev = m.det = m.n = 0; m.cd = 1; } else m.rev = 5; }   // one of the reserves comes in at your end
      }
      else {
        if ((m.hitT += dt) > 4 && m.hp < 100 && !mission.war) m.hp = Math.min(100, m.hp + 4 * dt);
        if ((m.scan -= dt) <= 0) {   // what to shoot: the nearest of the dead it has a clear line to, looked for a few times a second
          const had = m.tg; m.scan = .3; m.tg = false; let b = -1, c = -1, bd = mission.war ? 1600 : 676, cd = bd;
          for (let i = 0; i < npcN; i++) {
            const o = i * NS, d2 = (nP[o] - m.x) ** 2 + (nP[o + 2] - m.z) ** 2; if (d2 >= cd || (nP[o + 16] === 9 && d2 > 196)) continue;   // the ones standing still are left alone until they are close
            if (d2 < bd) { c = b; cd = bd; b = i; bd = d2; } else { c = i; cd = d2; }
          }
          for (const i of [b, c]) if (i >= 0 && !m.tg) {
            const o = i * NS, ex = nP[o] - m.x, ey = nP[o + 1] + .9 - m.y - 1.3, ez = nP[o + 2] - m.z, e = Math.hypot(ex, ey, ez) + .01, r = raycast(m.x, m.y + 1.3, m.z, ex / e, ey / e, ez / e, e);
            if (r < 0 || r > e - .6) { m.tg = true; m.tx = nP[o]; m.tz = nP[o + 2]; }
          }
          if (mission.war && m.tg && !had) m.cd = WAR_SEE();
        }
        const ex = m.tx - m.x, ez = m.tz - m.z, ed = Math.hypot(ex, ez) + .01;
        if (m.tg) {
          m.yaw += wrapA(Math.atan2(-ex, -ez) - m.yaw) * Math.min(1, 12 * dt);
          if ((m.cd -= dt) <= 0) {
            let b = -1, bd = 2.5; for (let i = 0; i < npcN; i++) { const o = i * NS, d2 = (nP[o] - m.tx) ** 2 + (nP[o + 2] - m.tz) ** 2; if (d2 < bd) { bd = d2; b = i; } }   // the one it picked may have moved or gone: whichever is nearest that place now
            if (b < 0) { m.tg = false; m.scan = 0; }
            else {
              const o = b * NS, ax = nP[o] - m.x, ay = nP[o + 1] + 1 - m.y - 1.3, az = nP[o + 2] - m.z, a = Math.hypot(ax, ay, az) + .01, far = Math.hypot(m.x - q.x, m.z - q.z);
              m.tx = nP[o]; m.tz = nP[o + 2]; tracer(m.x, m.y + 1.3, m.z, ax / a, ay / a, az / a, a, .05, 170, 9);
              if (mission.war && !m.n) m.loud = Math.random() < warSnd;
              if ((mission.war ? far < 15 || m.loud : Math.random() < .4) && !sample('mg', Math.min(.3, 4 / (8 + far)), { x: m.x, y: m.y + 1.3, z: m.z }, 0, mission.war ? 1.02 + (k % 6) * .012 : 1.05, 80, mission.war)) boom(Math.min(.18, 3 / (6 + far)), 2400, .05, m, 0);
              const acc = mission.war ? warAcc(a) : a < 10 ? .32 : .2;
              if (!ownHit(1, m.x, m.y + 1.3, m.z, ax / a, ay / a, az / a, a, acc) && Math.random() < acc) { const r = Math.random(); byMate = true; npcKill(b, ax, az, 1, 3, (Math.random() - .5) * .3, r < .1 ? 1.5 : r < .32 ? .5 : .85 + Math.random() * .5, (Math.random() - .5) * .3); byMate = false; }
              if (++m.n >= 3 + (k & 1)) { m.n = 0; m.cd = mission.war ? WAR_CD() : 1 + Math.random() * .8; m.scan = 0; } else m.cd = .13;
            }
          }
        }
        // where to stand: back from anything about to bite, where it was told to hold, or in its place beside you
        let gx = m.x, gz = m.z, want = 0;
        if (mission.war) { if (m.det > 0) { m.det -= dt; gx = m.dx; gz = m.dz; want = 3.6; } else if (!squad.hold && (!m.tg || ed > 20)) { fieldStep(m.x, m.z, mission.t < 10 ? k % 3 - 1 : 0, nav.wx, nav.wz, nav.fldH); gx = nav.fsx; gz = nav.fsz; want = 3.6; } }   // in a war it goes for them, not for you
        else if (m.tg && ed < 2.6) { gx = m.x - ex / ed * 3; gz = m.z - ez / ed * 3; want = 2.2; }
        else if (squad.hold || air) { if (Math.hypot(m.hx - m.x, m.hz - m.z) > .6) { gx = m.hx; gz = m.hz; want = 4.6; } }
        else {
          const sa = pl.yaw + MSLOT[k], sx = pl.x + Math.sin(sa) * 2.7, sz = pl.z + Math.cos(sa) * 2.7;   // its place: behind you and to a side, so it is never what you are looking at
          if (pd < 4 && (px * Math.sin(pl.yaw) + pz * Math.cos(pl.yaw)) / pd > .55) m.front += dt; else m.front = 0;
          if (pd > 4.4 || m.front > .5) m.go = true; else if (Math.hypot(sx - m.x, sz - m.z) < .6) m.go = false;
          if (m.go) { want = pd > 9 ? 7.9 : 5; if (pd > 5) { fieldStep(m.x, m.z, 0, pl.x, pl.z); gx = nav.fsx; gz = nav.fsz; } else { gx = sx; gz = sz; } }
          else if (pd < 1) { gx = m.x - px / pd; gz = m.z - pz / pd; want = 2; }
        }
        if (want) {
          const ux0 = gx - m.x, uz0 = gz - m.z, g = Math.hypot(ux0, uz0);
          if (g > .15) {
            const ux = ux0 / g, uz = uz0 / g, nx = m.x + ux * want * dt, nz = m.z + uz * want * dt, ok = (ax, az, up) => !solidW(ax, m.y + .5 + up, az) && !solidW(ax, m.y + 1.3 + up, az);
            if (ok(nx, nz, 0)) { m.x = nx; m.z = nz; sp = want; }
            else if (ok(nx, nz, .4)) { m.x = nx; m.z = nz; m.y += .4; sp = want; }
            else if (Math.abs(ux) > .3 && ok(nx, m.z, 0)) { m.x = nx; sp = want; }
            else if (Math.abs(uz) > .3 && ok(m.x, nz, 0)) { m.z = nz; sp = want; }
            if (sp && !m.tg) m.yaw += wrapA(Math.atan2(-ux, -uz) - m.yaw) * Math.min(1, 10 * dt);
          }
        }
        if (mission.war && want && !sp && !(m.det > 0)) { m.det = .5 + Math.random(); m.dx = m.x + (Math.random() - .5) * 10; m.dz = m.z + (Math.random() - .5) * 10; }   // it walked into something: a moment going round it
        if (!mission.war && !squad.hold && !air && (pd > 28 || (m.go && !sp && pd > 6))) m.stuck += dt; else m.stuck = Math.max(0, m.stuck - dt);
        if (m.stuck > 4) {   // left behind and getting nowhere: it turns up behind you
          const bx = pl.x + Math.sin(pl.yaw) * 2.4 + Math.cos(k * 2.4) * .8, bz = pl.z + Math.cos(pl.yaw) * 2.4 + Math.sin(k * 2.4) * .8;
          if (!solidW(bx, pl.y + .5, bz) && !solidW(bx, pl.y + 1.3, bz)) { m.x = bx; m.z = bz; m.y = pl.y; m.go = false; } m.stuck = 0;
        }
        if (m.y > 0 && !solidW(m.x, m.y - .05, m.z)) m.y = Math.max(0, m.y - 7 * dt); else if (solidW(m.x, m.y + .1, m.z)) m.y += .2;
        if (!sp && (mission.war ? m.tg : !m.tg && squad.hold)) kn = 1;
      }
    }
    const down = m.st === 2 || m.st === 4, ph = sp ? now * (sp > 4 ? 11 : 7) + k : 0, sw = Math.sin(ph) * (sp > 4 ? .85 : .5);
    let dn = 0; if (down) { const was = m.dn || 0; m.dn = Math.min(1.25, was + dt * 2.4); if (was < 1 && m.dn >= 1) thud(m.x, m.y, m.z); dn = m.dn < 1 ? m.dn * m.dn : 1 - .07 * Math.sin((m.dn - 1) * 12.566); }   // he goes over backwards, faster as he goes, and settles
    _gy.setFromAxisAngle(UPV, m.yaw); if (down) _gy.multiply(_zq.setFromAxisAngle(XV, -1.5 * dn));
    _gm.compose(_gp.set(m.x, m.y + (down ? .22 * dn : sp ? Math.abs(Math.cos(ph)) * .04 : kn ? -.32 : 0), m.z), _gy, _gs.setScalar(1)); mtM[0].setMatrixAt(n, _gm);
    for (let s = -1; s < 2; s += 2) {
      const ang = down ? 0 : sp ? s * sw : kn ? (s < 0 ? 1.25 : .7) : 0; _gl.makeTranslation(s * .1, .8, 0).premultiply(_gm); if (ang) _gl.multiply(_mr.makeRotationX(ang));
      mtM[s < 0 ? 1 : 2].setMatrixAt(n, _gl);
    }
    n++;
  }
  for (const Mh of mtM) { Mh.count = n; Mh.instanceMatrix.needsUpdate = true; }
  if (n) S.shadowDirty = true;
}

export function resetMissionEntities() {
  ownQ.length = 0;
  for (const t of turrets) scene.remove(t.g);
  for (const V of vehicles) scene.remove(V.g);
  for (const m of sapM) scene.remove(m); sapM.length = 0;
  for (const m of mines) scene.remove(m); mines.length = 0;
  for (const m of marks) scene.remove(m.g); marks.length = 0;
  build.on = false; ghost.visible = false; mates.length = 0; squad.hold = false; for (const m of mtM) m.count = 0;
  turrets.length = vehicles.length = flares.length = mission.targets.length = 0;
  npcN = npcM.count = npcL.count = npcR.count = 0;
  bodies.length = limbs.length = zdead.length = 0; for (const m of gB) m.count = 0; for (const m of gP) m.count = 0; for (const m of ZALL) { m.count = 0; m.visible = false; }
  mission.on = mission.over = mission.win = mission.begun = false;
  mission.c = mission.dc = null;
}

export function scored(what, pts) {
  mission.score += pts; crossEl.classList.add('hit'); hero.markT = .22;
  S.feedN = what === S.feedS && S.feedT > 0 ? S.feedN + 1 : 1; S.feedS = what; S.feedT = 1.8;
  feedEl.textContent = S.feedN > 1 ? what + ' ×' + S.feedN : what; feedEl.style.opacity = 1;
  const now = performance.now(); if (now - S.tickT > 60) { S.tickT = now; cue('beep', .3, () => tone('sine', 1900, 1300, .05, .04)); }
}

export function heroPos(out) {
  return S.mode === 'jet' ? out.copy(jet.pos) : out.set(pl.x, pl.y + (S.mode === 'brute' ? 5 : 1.4), pl.z);
}

// ───────────────────────── waves & tower defence
export function waveStart() {
  const M = mission, ZW = SCENES[S.level].zw || ZWAVES, Wv = M.zom ? [Math.round(ZW[M.wave++] * (1 - .2 * M.thin)), 0] : WAVES[M.wave++], sides = Math.min(4, 1 + (M.wave >> 1)), first = (M.wave * 3) & 3; M.age = 0; M.spT = 1; radio('W' + M.wave);
  for (let k = 0; k < sides; k++) { const s = SQ[((first + k) & 3) + 4 * (M.wave & 3)]; s.n0 = s.n; s.alert = s.rout = 0; s.seen = 99; }
  for (let k = 0; k < Wv[0]; k++) { const side = (first + k % sides) & 3; M.q.push({ side, sq: side + 4 * (M.wave & 3), sap: !M.zom && k % 5 > 2 }); }
  for (let k = 0; k < Wv[1]; k++) {
    const side = (first + k) & 3, sx = WSP[side][0] * nav.FX, sz = WSP[side][1] * nav.FZ, l = Math.hypot(M.hq.cx - sx, M.hq.cz - sz), off = ((k >> 2) + 1) * (k & 4 ? -4 : 4) * (k > 3 ? 1 : 0);
    addVehicle(true, [[sx, sz], [M.hq.cx - (M.hq.cx - sx) / l * 13 + (M.hq.cz - sz) / l * off, M.hq.cz - (M.hq.cz - sz) / l * 13 - (M.hq.cx - sx) / l * off]], 0, false, true);
  }
  if (M.wave === M.wn && SCENES[S.level].boss) { M.boss = 1; later(6, () => { if (M.on && !M.over) { M.boss = 2; radio('titan'); if (!titan.on) titanSpawn(); } }); }
  hooks.say('WAVE ' + M.wave + (M.wave === M.wn ? '. THE LAST ONE' : ''), 2.6); if (!sample('horn', .45)) { tone('sawtooth', 196, 98, .9, .09); later(.25, () => tone('sawtooth', 147, 73, 1.1, .08)); } hooks.drawHud();
}

export function stepWaves(dt) {
  const M = mission;
  if (M.rest > 0) { if ((M.rest -= dt) <= 0) waveStart(); return; }
  M.age += dt;
  if (M.q.length && (M.spT -= dt) <= 0) {
    const e = M.q.pop(), wide = M.zom ? 46 : 7, jx = e.side & 1 ? 7 : wide, jz = e.side & 1 ? wide : 7;   // the dead come in along the whole of a side, not from one point on it
    M.spT = M.zom ? .2 : .3; let x = clampv(WSP[e.side][0] * nav.FX + (Math.random() - .5) * jx, 1.5, nav.FX - 1.5), z = clampv(WSP[e.side][1] * nav.FZ + (Math.random() - .5) * jz, 1.5, nav.FZ - 1.5), ok = true;
    if (SCENES[S.level].near) {   // on a site this size they come in round you: from the side this one belongs to, never close, and out of your sight where that can be had
      ok = false;
      for (let t = 0; t < 8 && !ok; t++) {
        const a = e.side * 1.5708 + (Math.random() - .5) * 2.4, r = 30 + Math.random() * 16; x = clampv(pl.x + Math.cos(a) * r, 1.5, nav.FX - 1.5); z = clampv(pl.z + Math.sin(a) * r, 1.5, nav.FZ - 1.5);
        const dx = x - pl.x, dz = z - pl.z, d = Math.hypot(dx, dz); if (d < 20 || solidW(x, .5, z) || solidW(x, 1.3, z)) continue;
        ok = t > 4 || raycast(pl.x, pl.y + 1.6, pl.z, dx / d, (.9 - pl.y - 1.6) / d, dz / d, d - 1, 900) >= 0;
      }
    }
    if (!ok) M.q.push(e); else if (addSoldier(x, z, e.sq, e.sap ? 4 : (M.q.length & 3))) { SQ[e.sq].n0++; SQ[e.sq].n++; if (M.zom) zomBorn(npcN - 1); } else { M.q.push(e); M.spT = 2; }
  }
  if (!M.zom && !M.q.length && npcN && npcN < 6 && M.age > 30) for (let i = 0; i < npcN; i++) nP[i * NS + 16] = 4;
  let foe = npcN + M.q.length; for (const V of vehicles) if (V.hp > 0) foe++;
  if (M.zom) { for (let i = 0; i < npcN; i++) if (nP[i * NS + 16] === 9) foe--; if (M.boss === 1 || (titan.on && titan.state !== T_DEAD)) foe++; }   // the ones standing about the site are no part of a wave; the titan is
  M.foe = foe;
  if (!foe) {
    if (M.wave >= M.wn) { missionEnd(true); return; }
    for (const m of mates) if (m.st === 2) mateUp(m, 60); else if (!m.st) m.hp = 100;
    M.rest = SCENES[S.level].rest || 14; M.cash += 50 + 10 * M.wave; hero.hp = Math.min(100, hero.hp + 50); M.score += 500; hooks.say('WAVE ' + M.wave + ' CLEARED', 2.4); if (!sample('wave_clear', .45)) tone('square', 520, 780, .4, .06); hooks.drawHud();
  } else if (M.age > (SCENES[S.level].near ? 120 : 80) && M.wave < M.wn && !M.q.length) waveStart();
}

export function sapCharge(x, y, z) {
  const m = new THREE.Mesh(chargeGeo, hotMat); m.position.set(x, y + .25, z); m.scale.setScalar(1.8); m.userData.t = 3; scene.add(m); sapM.push(m);
  const pos = { x, y: y + .25, z };
  for (let k = 0; k < 6; k++) later(k * .5, () => { if (sapM.includes(m)) { if (!sample('beep', .35, pos, .05, 1.3, 0, true)) tone('sine', 1250, 1250, .05, .03, pos, 0.05); m.visible = !m.visible; } });
  later(3, () => { const i = sapM.indexOf(m); if (i < 0) return; sapM.splice(i, 1); scene.remove(m); explode(x, y + .6, z, 1); });
}

export function buildToggle() {
  const free = !mission.on;   // with no mission running it is the open builder: every material, nothing to pay
  if (!build.on && !(S.mode === 'foot' && (free || mission.waves && !mission.over))) return;
  build.on = !build.on; build.free = free; build.hold = false; if (build.item >= (free ? SBUILDS : BUILDS).length) build.item = 0; build.tap = null; ghost.visible = false; S.firing = false; cue('ui_toggle', .3, () => tone('square', build.on ? 620 : 420, build.on ? 880 : 300, .06, .03), build.on ? 1.05 : .9); hooks.drawBar();
  if (build.on && touchUI) hooks.say('TAP THE GROUND TO PLACE', 1.8);
}

export function buildFits(item, vx, vz, ax) {
  const sq = item === 0 ? 3 : item === 3 ? 1 : item === 4 ? 6 : 0, hx = item === 1 ? (ax ? 9 : 0) : sq, hz = item === 1 ? (ax ? 0 : 9) : sq, top = [10, 7, 0, 4, 1][item];
  if (vx - hx < 3 || vz - hz < 3 || vx + hx > W.NX - 5 || vz + hz > W.NZ - 5) return false;
  for (let y = 0; y <= top; y++) for (let z = vz - hz; z <= vz + hz + (item === 1 && ax ? 1 : 0); z++) for (let x = vx - hx; x <= vx + hx + (item === 1 && !ax ? 1 : 0); x++) if (W.mat[idx(x, y, z)]) return false;
  return true;
}

export function buildDo(item, vx, vz, ax) {
  const M = mission, Bd = BUILDS[item]; if (!M.waves || M.cash < Bd.cost || !buildFits(item, vx, vz, ax)) return false;
  M.cash -= Bd.cost; B.PX = B.PZ = 0;
  if (item === 0) {
    B.paint = [.2, .22, .24];
    for (let y = 0; y < 2; y++) for (let z = vz - 3; z <= vz + 3; z++) for (let x = vx - 3; x <= vx + 3; x++) put(x, y, z, CONC);
    for (let y = 2; y <= 10; y++) for (let z = vz - 1; z <= vz + 1; z++) for (let x = vx - 1; x <= vx + 1; x++) put(x, y, z, STEEL);
    addTurret(1, vx, 10, vz, true);
  } else if (item === 1) { for (let y = 0; y < 8; y++) for (let k = -9; k <= 9; k++) for (let w = 0; w < 2; w++) put(ax ? vx + k : vx + w, y, ax ? vz + w : vz + k, CONC, .92); }
  else if (item === 3) {   // a drum of fuel: shoot it, or leave it for something to claw at
    B.paint = [.62, .13, .1]; for (let y = 0; y < 5; y++) for (let z = vz - 1; z <= vz + 1; z++) for (let x = vx - 1; x <= vx + 1; x++) { const lid = y === 0 || y === 4; if (lid || Math.abs(x - vx) + Math.abs(z - vz) < 2) put(x, y, z, lid ? STEEL : FUEL); }
  } else if (item === 4) {   // a tray of lava: whatever walks through it burns
    B.paint = [.2, .2, .22]; for (let z = vz - 6; z <= vz + 6; z++) for (let x = vx - 6; x <= vx + 6; x++) if (Math.max(Math.abs(x - vx), Math.abs(z - vz)) === 6) put(x, 0, z, CONC);
    matter.fill(2, vx - 5, vx + 5, 0, 0, vz - 5, vz + 5);
    if (fires.length < 40) fires.push([(vx + .5) * VS, .35, (vz + .5) * VS, 1e6, 1.3]);   // flames over it, and the sound of them, for as long as the site lasts
  } else { const m = new THREE.Mesh(chargeGeo, hotMat); m.position.set((vx + .5) * VS, .06, (vz + .5) * VS); m.scale.set(2.6, .7, 2.6); scene.add(m); mines.push(m); }
  const bpos = { x: (vx + .5) * VS, y: .4, z: (vz + .5) * VS };
  S.structDirty = true; nav.fhT = nav.fldT = 0; if (!sample('place', .5, bpos, .05)) { boom(.3, 500, .15, bpos, 0.05); tone('square', 300, 520, .08, .05, bpos, 0.05); } puff(bpos.x, bpos.y, bpos.z, 8, 1.2, 1.5); hooks.drawHud(); return true;
}

// ───────────────────────── the open builder: a brush of blocks or loose matter, whole buildings, an eraser
const sb = { x: 0, y: 0, z: 0, key: -1, fit: false, last: -1, grp: false }; let clrT = 0;
const und = [];   // how long the Sandbox's list was before each stroke of this visit (a click, or one held-down run of painting)
export function sandNext() {   // a bigger brush (1, 2, 4, 8 blocks across), or the next building
  const Bd = build; if (SBUILDS[Bd.item].gar) Bd.gar = (Bd.gar + 1) % GARR.length; else if (SBUILDS[Bd.item].pre) Bd.kind = (Bd.kind + 1) % PREFAB.length; else Bd.size = Bd.size >= 8 ? 1 : Bd.size * 2;
  sb.key = -1; cue('ui_tick', .3, () => tone('square', 520 + Bd.size * 40, 700, .05, .03), 1 + Bd.size * .04); hooks.drawBar();
}
export function sandClear() {   // the Sandbox emptied for good. Asked twice, because there is no way back
  if (!SCENES[S.level].sand) return;
  const now = performance.now(); if (now - clrT > 3000) { clrT = now; hooks.say(touchUI ? 'TAP IT AGAIN TO EMPTY THE WHOLE LOT' : 'K AGAIN EMPTIES THE WHOLE LOT', 2.6); return; }
  clrT = 0; SBOX.ops.length = und.length = 0; sandKeep(); hooks.reset();
}
export function sandShare() {   // the lot as a link, on the clipboard. Whoever opens it is asked before it takes the place of their own
  if (!SCENES[S.level].sand || mission.on) return;
  if (!SBOX.ops.length) { hooks.say('NOTHING TO SHARE YET', 1.6); return; }
  sandCode().then(c => {
    const url = location.origin + location.pathname + '#lot=' + c;
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(
      () => hooks.say(url.length > 6000 ? 'LINK COPIED. IT IS A LONG ONE: SOME APPS WILL CUT IT SHORT' : 'LINK TO THIS LOT COPIED', 2.6),
      () => { prompt('Copy this link to share the lot', url); });
  }, () => hooks.say('THIS BROWSER CANNOT MAKE THE LINK', 2.6));
}
export function sandUndo() {   // the last stroke taken back: the list is cut to where it stood and the lot is built from it again, so what was wrecked stands again too
  if (!SCENES[S.level].sand || mission.on) return;
  let len = SBOX.ops.length; while (und.length && len >= SBOX.ops.length) len = und.pop();   // a stroke the eraser has since emptied is passed over
  if (len >= SBOX.ops.length) { hooks.say('NOTHING TO TAKE BACK', 1.4); cue('ui_deny', .35, () => tone('square', 200, 150, .08, .05)); return; }
  SBOX.ops.length = len; sandKeep();
  const x = pl.x, y = pl.y, z = pl.z, yaw = pl.yaw, pitch = pl.pitch, it = build.item, on = build.on;
  hooks.reset(); pl.x = x; pl.y = y; pl.z = z; pl.yaw = yaw; pl.pitch = pitch;   // you stay where you were,
  for (let n = 0; n < NY && (solidW(x, pl.y + .2, z) || solidW(x, pl.y + 1, z) || solidW(x, pl.y + 1.7, z)); n++) pl.y += VS;   // on top of whatever has come back round you
  if (on && !build.on) buildToggle(); build.item = it; hooks.drawBar(); hooks.say('TAKEN BACK', 1); cue('ui_toggle', .3, () => tone('square', 520, 300, .07, .04), .85);
}
// The Sandbox's defenders while you are still building: a figure of each where it will stand, in a box of its side's colour
const marks = [], markGeo = new THREE.BoxGeometry(1, 1, 1), markMat = [0xff4a3a, 0x4a9bff].map(color => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .22, depthWrite: false }));
export function sandMark(n, wx, wz) {
  const G = GARR[n], g = new THREE.Group(), box = new THREE.Mesh(markGeo, markMat[n === 3 ? 1 : 0]); box.scale.set(G.w, G.h, n === 2 ? 5.4 : G.w); box.position.y = G.h / 2 + .02; g.add(box);
  if (n === 2) tankParts(g, ETANK);
  else if (n === 1) { const t = new THREE.Group(), head = new THREE.Group(), gun = new THREE.Group(); vox(t, TURG[0]); head.position.y = .45; t.add(head); vox(head, TURG[1]); gun.position.y = .3; head.add(gun); vox(gun, TURG[2]); t.scale.setScalar(1.3); g.add(t); }
  else for (let k = 0, c = n ? 3 : 6; k < c; k++) { const a = n ? 1.57 : k * 1.05, r = n ? (k - 1) * 1.2 : 1.2; const fx = n ? r : Math.cos(a) * r, fz = n ? 0 : Math.sin(a) * r; vox(g, SOLG, fx, 0, fz); vox(g, LEGG, fx - .15, .8, fz); vox(g, LEGG, fx + .15, .8, fz); }   // a leg hangs from the hip, 0.8 m up
  g.position.set(wx, n === 1 ? 2.2 : 0, wz); scene.add(g); marks.push({ g, vx: Math.floor(wx * INV), vz: Math.floor(wz * INV) });
}
function sandUnmark(x0, x1, z0, z1) {   // the eraser over a mark takes those defenders off the list
  let k = 0; for (let i = marks.length - 1; i >= 0; i--) { const m = marks[i]; if (m.vx >= x0 - 3 && m.vx <= x1 + 3 && m.vz >= z0 - 3 && m.vz <= z1 + 3) { scene.remove(m.g); marks.splice(i, 1); k++; } }
  if (k) for (let a = SBOX.ops, i = a.length - 5; i >= 0; i -= 5) if (a[i] === 11 && a[i + 1] >= x0 - 3 && a[i + 1] <= x1 + 3 && a[i + 3] >= z0 - 3 && a[i + 3] <= z1 + 3) { a.splice(i, 5); for (let u = 0; u < und.length; u++) if (und[u] > i) und[u] -= 5; }
  return k;
}
export function sandFight() {   // the Sandbox as a battle: what was built stands, and the marks come alive
  if (!SCENES[S.level].sand || mission.on) return;
  let n = 0; for (let a = SBOX.ops, k = 0; k < a.length; k += 5) if (a[k] === 11 && a[k + 4] !== 3) n++;
  if (!n) { hooks.say(touchUI ? 'PUT SOME DEFENDERS DOWN FIRST' : 'PUT SOME DEFENDERS DOWN FIRST: THE = KEY IN THE BUILDER', 3); return; }
  S.sandFight = true; hooks.reset();
}
function sandStep() {
  const Bd = build, it = SBUILDS[Bd.item], tap = Bd.tap, t = aim(tap ? 44 : 34, tap); Bd.tap = null; if (!Bd.hold) sb.grp = false;
  if (t < 0) { ghost.visible = false; Bd.ok = false; return; }
  const px = pl.x * INV, py = pl.y * INV, pz = pl.z * INV;
  if (it.gar) {
    if (!SCENES[S.level].sand) { Bd.item = 0; return; }
    const G = GARR[Bd.gar]; sb.x = Math.floor(aimP.x * INV); sb.y = 0; sb.z = Math.floor(aimP.z * INV);
    Bd.ok = aimP.y < .5 && sb.x >= 8 && sb.z >= 8 && sb.x <= W.NX - 9 && sb.z <= W.NZ - 9 && !(Bd.gar === 1 && Math.abs(px - sb.x) < 6 && Math.abs(pz - sb.z) < 6);
    ghost.scale.set(G.w, G.h, Bd.gar === 2 ? 5.4 : G.w); ghost.position.set((sb.x + .5) * VS, G.h / 2 + .02, (sb.z + .5) * VS);
  } else if (it.pre) {
    const p = PREFAB[Bd.kind]; sb.x = Math.floor(aimP.x * INV) - (p.bx >> 1); sb.y = 0; sb.z = Math.floor(aimP.z * INV) - (p.bz >> 1);
    const key = sb.x + sb.z * 4096 + Bd.kind * 16777216; if (key !== sb.key) { sb.key = key; sb.fit = sandFits(p, sb.x, sb.z); }
    Bd.ok = aimP.y < .5 && sb.fit && !(px > sb.x - 3 && px < sb.x + p.bx + 3 && pz > sb.z - 3 && pz < sb.z + p.bz + 3);   // not on top of yourself
    ghost.scale.set(p.bx * VS, p.top * VS, p.bz * VS); ghost.position.set((sb.x + p.bx / 2) * VS, p.top * VS / 2 + .02, (sb.z + p.bz / 2) * VS);
  } else {
    const n = Bd.size, P = [aimP.x * INV, aimP.y * INV, aimP.z * INV], D = [aimD.x, aimD.y, aimD.z], c = [0, 0, 0]; let a = 1, near = 9;
    for (let k = 0; k < 3; k++) { const f = Math.abs(P[k] - Math.round(P[k])); if (f < near) { near = f; a = k; } c[k] = Math.floor(P[k]) - ((n - 1) >> 1); }   // the face that was hit is the one the point lies in
    const b = Math.round(P[a]), out = D[a] < 0;
    c[a] = !!it.del === out ? b - n : b;   // a block goes on the near side of that face; the eraser bites into the far side
    sb.x = c[0]; sb.y = Math.max(0, c[1]); sb.z = c[2];
    Bd.ok = sb.x >= 3 && sb.z >= 3 && sb.x + n <= W.NX - 4 && sb.z + n <= W.NZ - 4 && sb.y + n <= NY - 2
      && (!!it.del || !(px + 2 > sb.x && px - 2 < sb.x + n && pz + 2 > sb.z && pz - 2 < sb.z + n && py + 9 > sb.y && py < sb.y + n));   // and never round your own legs
    ghost.scale.setScalar(n * VS + .02); ghost.position.set((sb.x + n / 2) * VS, (sb.y + n / 2) * VS, (sb.z + n / 2) * VS);
  }
  ghost.visible = true; ghost.material.color.setHex(!Bd.ok ? 0xff4a3a : it.del ? 0xffb03a : 0x5dff7a);
  if (tap) { Bd.cd = 0; buildPlace(); }
  else if (Bd.hold && Bd.cd <= 0 && !it.pre && !it.gar && sb.x + sb.y * 1024 + sb.z * 1048576 !== sb.last) buildPlace();   // held down, it paints: one more wherever the brush has moved to
}
function sandPlace() {
  const Bd = build, it = SBUILDS[Bd.item]; Bd.cd = it.pre || it.gar ? .3 : .06; sb.last = sb.x + sb.y * 1024 + sb.z * 1048576;
  if (!Bd.ok) { cue('ui_deny', .35, () => tone('square', 200, 150, .08, .05)); return; }
  if (!it.del && LS.m.count > LS.max - (it.pre ? 150000 : 1000)) { hooks.say('NO ROOM FOR MORE BLOCKS', 1.4); return; }
  const n = it.gar ? Bd.gar : it.pre ? Bd.kind : Bd.size, um = it.del && SCENES[S.level].sand ? sandUnmark(sb.x, sb.x + n - 1, sb.z, sb.z + n - 1) : 0, k = sandDo(Bd.item, sb.x, sb.y, sb.z, n); if (um) sandKeep(); if (!k && !um) return;
  if (k && SCENES[S.level].sand) { if (SBOX.ops.length < SBOX.max * 5) { if (!sb.grp) { sb.grp = true; if (und.push(SBOX.ops.length) > 400) und.shift(); } SBOX.ops.push(Bd.item, sb.x, sb.y, sb.z, n); sandKeep(); } else hooks.say('THE LIST IS FULL: THIS ONE WILL NOT COME BACK', 2); }
  S.structDirty = true; nav.fhT = nav.fldT = 0; sb.key = -1;
  const s = it.pre ? PREFAB[n] : null; if (it.gar) { const q = { x: (sb.x + .5) * VS, y: 1, z: (sb.z + .5) * VS }; if (!sample('place', .5, q, .05)) tone('square', 300, 520, .06, .04, q, .05); return; }
  const q = { x: (sb.x + (s ? s.bx : n) / 2) * VS, y: (sb.y + (s ? 4 : n / 2)) * VS, z: (sb.z + (s ? s.bz : n) / 2) * VS };
  if (it.del) tone('square', 420, 180, .07, .04, q, .05); else if (!sample('place', s ? .6 : .3, q, .05, s ? .8 : 1.3 - .1 * Math.log2(n), 90)) tone('square', 300, 520, .06, .04, q, .05);
  if (s || n > 2) puff(q.x, q.y, q.z, s ? 14 : 5, 1.2, 1.5);
}

export function stepBuild(dt) {
  const Bd = build, M = mission; Bd.cd -= dt;
  if (Bd.free) { if (M.on || S.mode !== 'foot' || S.cine) { Bd.on = Bd.hold = false; ghost.visible = false; hooks.drawBar(); } else sandStep(); return; }
  if (!(M.on && M.waves && S.mode === 'foot' && !M.over && !S.cine)) { Bd.on = false; ghost.visible = false; hooks.drawBar(); return; }
  const tap = Bd.tap, t = aim(tap ? 26 : 16, tap), it = BUILDS[Bd.item]; Bd.tap = null; Bd.ax = Math.abs(Math.sin(pl.yaw)) < Math.abs(Math.cos(pl.yaw));
  Bd.vx = Math.floor(aimP.x * INV); Bd.vz = Math.floor(aimP.z * INV);
  Bd.ok = t >= 0 && aimP.y < .5 && M.cash >= it.cost && buildFits(Bd.item, Bd.vx, Bd.vz, Bd.ax);
  ghost.visible = t >= 0 && aimP.y < .5; ghost.material.color.setHex(Bd.ok ? 0x5dff7a : 0xff4a3a);
  ghost.scale.set(Bd.item === 1 && !Bd.ax ? .4 : it.w, it.h, Bd.item === 1 && Bd.ax ? .4 : Bd.item === 1 ? it.w : it.w); ghost.position.set((Bd.vx + .5) * VS, it.h / 2 + .02, (Bd.vz + .5) * VS);
  if (tap) { Bd.cd = 0; buildPlace(); }   // a finger tapped the ground there
}

export function buildPlace() {
  const Bd = build; if (Bd.cd > 0) return; if (Bd.free) { sandPlace(); return; } Bd.cd = .22;
  if (!Bd.ok || !buildDo(Bd.item, Bd.vx, Bd.vz, Bd.ax)) { cue('ui_deny', .35, () => tone('square', 200, 150, .08, .05)); if (mission.cash < BUILDS[Bd.item].cost) hooks.say('NOT ENOUGH CASH', 1); return; }
  hooks.drawBar();
}

export function stepMines() {
  for (let k = mines.length - 1; k >= 0; k--) {
    const m = mines[k].position; let go = false;
    for (let i = 0; i < npcN && !go; i++) { const ex = nP[i * NS] - m.x, ez = nP[i * NS + 2] - m.z; if (ex * ex + ez * ez < 4) go = true; }
    for (const V of vehicles) if (V.hp > 0 && (V.g.position.x - m.x) ** 2 + (V.g.position.z - m.z) ** 2 < 6) go = true;
    if (go) { scene.remove(mines[k]); mines.splice(k, 1); explode(m.x, .4, m.z, 1.35); }
  }
}

// ───────────────────────── mission lifecycle
export function missionStart(C) {
  const M = mission; M.c = C || null; M.hull = C ? !!C.hull : true; M.limit = C && C.limit || 0; if (C) S.weapon = C.w.length ? C.w[0] : 0;
  M.chainEnd = 0; M.chainCount = 0;
  M.on = true; M.begun = M.over = M.win = M.told = false; M.t = M.kills = M.guns = M.wrecks = M.chk = M.score = 0; M.men0 = npcN; M.guns0 = turrets.length; M.veh0 = vehicles.length; M.waves = !!SCENES[S.level].waves; M.zom = M.waves && !!SCENES[S.level].zom; gibSkin(M.zom); M.wave = M.age = M.foe = 0; M.rest = 20; M.cash = SCENES[S.level].cash || 200; M.q = []; M.hq = null;
  M.war = !!(C && C.war); M.dc = null; nav.fhT = 0; M.fell = M.resB = M.resR = M.redQ = 0; M.rq = []; M.side0 = mates.length + 1; if (M.war) { const n = SCENES[S.level].warN; M.side0 = n[0]; M.resB = Math.max(0, n[0] - mates.length - 1); M.resR = Math.max(0, n[1] - npcN); }
  if (M.war) for (let i = 0; i < npcN; i++) nP[i * NS + 4] = Math.random() * .5;
  M.dmg = SCENES[S.level].dmg || 1; M.ammo = C && C.ammo || -1; M.dryT = 0; RQ.length = 0; radT = 0; if (C && C.radio) for (const r of C.radio) r.done = false;
  M.wn = M.zom ? (SCENES[S.level].zw || ZWAVES).length : WAVES.length; M.thin = M.boss = 0; M.broke = false; if (M.zom) for (let i = 0; i < npcN; i++) zomBorn(i);
  if (M.waves && !M.zom && M.targets.length) { let x0 = 1e9, x1 = -1, z0 = 1e9, z1 = -1; for (const c of M.targets[0].cells) { const x = c % W.NX, z = ((c / W.NX) | 0) % W.NZ; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; } M.hq = { x0: x0 * VS, x1: (x1 + 1) * VS, z0: z0 * VS, z1: (z1 + 1) * VS, cx: (x0 + x1 + 1) * VS / 2, cz: (z0 + z1 + 1) * VS / 2 }; nav.fhT = 0; }
  for (const s of SQ) { s.alert = s.rout = s.run = s.n0 = 0; s.seen = 99; s.gren = 5; } for (let i = 0; i < npcN; i++) { const s = SQ[nP[i * NS + 10]]; s.n0++; s.cx += (nP[i * NS] - s.cx) / s.n0; s.cz += (nP[i * NS + 2] - s.cz) / s.n0; } for (const s of SQ) s.n = s.n0; nav.fldT = nav.callT = 0; nav.fldC = -1;
  hero.hp = 100; hero.flares = 8; hero.lockT = hero.hitT = hero.debrisT = 0;
}

export function missionEnd(win, why) {
  const M = mission, C = M.c; if (M.over) return;
  if (M.dc) { M.dc = null; fovTo(72); }
  M.over = true; M.win = win; radio(win ? 'win' : 'lose'); hooks.say(win ? (C ? C.war ? 'THE FIELD IS YOURS' : 'JOB DONE' : M.zom ? 'YOU OUTLIVED THEM' : M.waves ? 'THE LINE HELD' : 'BASE DESTROYED') : why || 'MISSION FAILED', 4); if (!sample(win ? 'win' : 'lose', .5)) tone('square', win ? 520 : 220, win ? 1040 : 110, 1.2, .08);
  later(3.6, () => {
    const t = M.t | 0, clock = `${(t / 60) | 0}:${String(t % 60).padStart(2, '0')}`; resEl.hidden = false; resEl.className = win ? '' : 'lost';
    S.freeLook = false; if (document.pointerLockElement) document.exitPointerLock(); startEl.style.display = 'grid'; hooks.onPause();
    if (C && C.sand) { resEl.textContent = (win ? `Every defender down in ${clock}.` : `Lost after ${clock}${why ? ': ' + why.toLowerCase() : ''}.`) + ' Start goes back to building.'; hooks.drawMenu(); return; }
    if (C && (C.sk || C.act)) {   // a skirmish or an activity with a job: the time is the score, and the best is the shortest
      const key = 't' + (C.act ? 'a.' + C.name : S.skKey), was = S.best[key] || 0, rec = win && (!was || t < was), mmss = v => `${(v / 60) | 0}:${String(v % 60).padStart(2, '0')}`; if (rec) { S.best[key] = t; save(); }
      if (C.act) { const st = t <= C.par[0] ? 3 : t <= C.par[1] ? 2 : 1; resEl.textContent = win ? `${'★'.repeat(st)}${'☆'.repeat(3 - st)} ${C.name} done in ${clock}. Three stars under ${C.par[0]} s.${rec ? was ? ' A new best, it was ' + mmss(was) + '.' : '' : ' Best ' + mmss(was) + '.'}` : `${C.name} failed after ${clock}${why ? ': ' + why.toLowerCase() : ''}. Start tries again.`; hooks.drawMenu(); return; }
      resEl.textContent = `${C.name} on ${SCENES[S.level].name}, ${SKDIFF[S.sk.diff].toLowerCase()}: ${win ? 'won in ' + clock : 'lost after ' + clock + (why ? ', ' + why.toLowerCase() : '')}.${win ? rec ? was ? ' A new best, it was ' + mmss(was) + '.' : '' : ' Best ' + mmss(was) + '.' : ''}${C.war ? ` You shot ${M.kills} and fell ${M.fell} ${M.fell === 1 ? 'time' : 'times'}. ${(hero.hp > 0 ? 1 : 0) + mates.filter(m => !m.st).length + M.resB} of your ${M.side0} are left.` : ''} Start goes again.`;
      hooks.drawMenu(); return;
    }
    if (C) {
      if (win) {
        const st = t <= C.par[0] ? 3 : t <= C.par[1] ? 2 : 1, next = CAMP[S.camp + 1]; S.stars[S.camp] = Math.max(S.stars[S.camp] || 0, st); save();
        resEl.textContent = `${'★'.repeat(st)}${'☆'.repeat(3 - st)} ${C.name} done in ${clock}. Three stars under ${C.par[0]} s. ${next ? 'Next: ' + next.name + '.' : 'That was the last job.'}${C.after ? ' ' + C.after : ''}`;
        if (next) { S.camp++; S.level = next.site; }
      } else resEl.textContent = `${C.name} failed after ${clock}${why ? ': ' + why.toLowerCase() : ''}. Start tries again.`;
      hooks.drawMenu(); return;
    }
    if (M.waves) {
      const sc = M.score + (win ? 3000 : 0), bk = S.level === SKI ? S.skKey : S.level, was = S.best[bk] || 0; if (sc > was) { S.best[bk] = sc; save(); hooks.drawMenu(); }
      resEl.textContent = `${win ? 'All ' + M.wn + ' waves beaten' : 'Overrun on wave ' + M.wave + ' of ' + M.wn} in ${clock}. ${M.zom ? 'Zombies ' + M.kills : 'Soldiers ' + M.kills + ', tanks ' + M.wrecks}. Score ${sc.toLocaleString('en-US')}${sc > was ? (was ? ', a new best' : '') : ', best ' + was.toLocaleString('en-US')}. Start tries again.`; return;
    }
    resEl.textContent = `${win ? 'Base destroyed' : 'Mission failed'} in ${(t / 60) | 0}:${String(t % 60).padStart(2, '0')}. Soldiers ${M.kills} of ${M.men0}, guns ${M.guns} of ${M.guns0}, vehicles ${M.wrecks} of ${M.veh0}. Score ${(M.score + (win ? Math.max(0, 3000 - t * 10) : 0)).toLocaleString('en-US')}. Start flies it again.`;
  });
}

export function hurt(d, sx, sz) {
  const M = mission; if (!M.on || !M.begun || M.over || !M.hull || M.dc) return; d *= M.dmg || 1;   // a skirmish can make every hit count for less, or more
  hero.hp -= S.mode === 'brute' ? d * .15 : S.mode === 'tank' ? d * .35 : d; hero.hitT = .4; S.shake = Math.min(.1, S.shake + .03);
  if (sx !== undefined) {
    const q = heroPos(hq), vx = sx - q.x, vz = sz - q.z, cs = Math.cos(pl.yaw), sn = Math.sin(pl.yaw);
    dirEl.style.transform = `rotate(${Math.atan2(cs * vx - sn * vz, -sn * vx - cs * vz)}rad)`; hero.dirT = 1;
  }
  if (hero.hp > 0) return;
  if (S.mode === 'jet') { hero.hp = 100; S.stopT = .22; jetCrash(); if (!mission.c || mission.c.w.includes(8)) { S.weapon = 8; hooks.drawBar(); } hooks.say('JET DOWN. FINISH IT ON FOOT', 3); } else if (M.war && warFall()) return; else { hero.hp = 0; sample('death', .5); missionEnd(false, M.war ? 'YOUR SIDE IS WIPED OUT' : mission.zom && !mission.c ? 'THEY GOT YOU' : undefined); }
}

export function blastHero(x, y, z, s) {
  npcScare(x, z, 9 * s);
  if (mission.war) { const R = 2.2 * s + .6, d2 = (x - pl.x) ** 2 + (y - pl.y - .9) ** 2 + (z - pl.z) ** 2; if (d2 < R * R) hurt(warBlast(d2 / (R * R)), x, z); }   // a blast does to you what it does to anyone
  else if (S.mode !== 'jet') { const d = Math.hypot(x - pl.x, y - pl.y - 1, z - pl.z); if (d < 3 * s) hurt(30 * s * (1 - d / (3 * s)), x, z); }
}

export function addTurret(kind, vx, vy, vz, mine) {
  const g = new THREE.Group(), head = new THREE.Group(), gun = new THREE.Group();
  vox(g, TURG[0]); head.position.y = .45; g.add(head); vox(head, TURG[1]); gun.position.y = .3; head.add(gun); vox(gun, TURG[kind ? 2 : 3]);
  g.position.set((vx + .5) * VS, (vy + 1) * VS, (vz + .5) * VS); g.scale.setScalar(kind ? 1.3 : 1.5); scene.add(g);
  turrets.push({ kind, g, head, gun, anchor: idx(vx, vy, vz), cd: 3 + Math.random() * 4, n: 0, bt: 0, mine, ammo: 4 });
}

export function addVehicle(tank, path, k, parked, once) {
  const g = parked ? jetModel() : new THREE.Group(); let tur = null;
  if (parked) g.rotation.y = Math.PI; else if (tank) tur = tankParts(g, ETANK); else vox(g, TRUCKG);
  g.position.set(path[k][0], parked ? .75 : 0, path[k][1]); scene.add(g);
  vehicles.push({ g, tank, tur, path, k: (k + 1) % path.length, hp: tank ? 6 : 2, hitT: 0, cd: 3, parked, once, n: 0 });
}

export function vehDie(V) {
  const p = V.g.position; V.hp = 0; mission.wrecks++; if (mission.waves) mission.cash += 40; S.stopT = .08; scored(V.tank ? 'Tank' : V.parked ? 'Aircraft' : 'Truck', 200); voxBurst(V.g, V.tank ? 12 : 30, 11, .75); explode(p.x, 1, p.z, 1.6); if (fires.length < 40) fires.push([p.x, .8, p.z, 14, 1.6]);
  V.g.traverse(o => { if (o.isMesh) o.material = WRECKM; }); V.g.rotation.z = .12; if (V.tur) { V.tur.rotation.z = .3; V.tur.position.x += .35; }
}

// ───────────────────────── flow field & soldier AI
export function fieldBuild(px, pz, F = nav.fld, box) {
  const NX = W.NX, NZ = W.NZ, NXZ = W.NXZ, mat = W.mat, FX = nav.FX, FZ = nav.FZ, fwalk = nav.fwalk, fque = nav.fque;
  const K = Math.round(INV), open = (vx, vz) => { const a = (2 * NZ + vz) * NX + vx, b = a + 4 * NXZ; return (!mat[a] && !mat[b]) || (!mat[a + 2 * NXZ] && !mat[b + 2 * NXZ]); };
  for (let z = 0; z < FZ; z++) for (let x = 0; x < FX; x++) {
    const vx = Math.min(NX - 1, x * K + (K >> 1)), vz = Math.min(NZ - 1, z * K + (K >> 1)); let w = open(vx, vz) ? 1 : 0, k;
    if (w && x < FX - 1) { for (k = 1; k <= K && vx + k < NX && open(vx + k, vz); k++); if (k > K) w |= 2; }
    if (w && z < FZ - 1) { for (k = 1; k <= K && vz + k < NZ && open(vx, vz + k); k++); if (k > K) w |= 4; }
    fwalk[z * FX + x] = w;
  }
  F.fill(65535); let h = 0, t = 0;
  if (box) { for (let z = Math.max(0, (box.z0 - 1.6) | 0); z <= Math.min(FZ - 1, (box.z1 + 1.6) | 0); z++) for (let x = Math.max(0, (box.x0 - 1.6) | 0); x <= Math.min(FX - 1, (box.x1 + 1.6) | 0); x++) if ((x + .5 < box.x0 || x + .5 > box.x1 || z + .5 < box.z0 || z + .5 > box.z1) && (fwalk[z * FX + x] & 1)) { F[z * FX + x] = 0; fque[t++] = z * FX + x; } }
  else {
    const sx = clampv(px | 0, 0, FX - 1), sz = clampv(pz | 0, 0, FZ - 1), s0 = sz * FX + sx; F[s0] = 0; fque[t++] = s0;
    if (!(fwalk[s0] & 1)) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const x = sx + dx, z = sz + dz; if (x >= 0 && z >= 0 && x < FX && z < FZ && (fwalk[z * FX + x] & 1) && F[z * FX + x]) { F[z * FX + x] = 1; fque[t++] = z * FX + x; } }
  }
  while (h < t) {
    const c = fque[h++], x = c % FX, d = F[c] + 1;
    if (x > 0 && (fwalk[c - 1] & 2) && F[c - 1] > d) { F[c - 1] = d; fque[t++] = c - 1; }
    if ((fwalk[c] & 2) && F[c + 1] > d) { F[c + 1] = d; fque[t++] = c + 1; }
    if (c >= FX && (fwalk[c - FX] & 4) && F[c - FX] > d) { F[c - FX] = d; fque[t++] = c - FX; }
    if ((fwalk[c] & 4) && F[c + FX] > d) { F[c + FX] = d; fque[t++] = c + FX; }
  }
}

const wayX = (c, d) => nav.fwalk[d > 0 ? c : c - 1] & 2;
const wayZ = (c, d) => nav.fwalk[d > 0 ? c : c - nav.FX] & 4;

function fieldStep(x, z, side, px, pz, F = nav.fld) {
  const FX = nav.FX, FZ = nav.FZ;
  const cx = clampv(x | 0, 0, FX - 1), cz = clampv(z | 0, 0, FZ - 1), c = cz * FX + cx, f0 = F[c];
  nav.fsx = px; nav.fsz = pz; if (f0 === 65535) return;
  const tx = px - x, tz = pz - z, tl = Math.hypot(tx, tz) + .01, circ = side && f0 > 14; let best = 1e9;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const nx = cx + dx, nz = cz + dz; if ((!dx && !dz) || nx < 0 || nz < 0 || nx >= FX || nz >= FZ) continue;
    const f = F[nz * FX + nx]; if (f === 65535 || !(dx && dz ? wayX(c, dx) && wayZ(c + dx, dz) && wayZ(c, dz) && wayX(c + dz * FX, dx) : dx ? wayX(c, dx) : wayZ(c, dz))) continue;
    let sc = f - f0; if (circ) { if (f > f0 + 1) continue; sc = sc * .35 - side * (tx * dz - tz * dx) / (tl * Math.hypot(dx, dz)); }
    if (sc < best) { best = sc; nav.fsx = nx + .5; nav.fsz = nz + .5; }
  }
  if (best > 1e8) return;
  const ux = nav.fsx - cx - .5, uz = nav.fsz - cz - .5, ul = Math.hypot(ux, uz), ox = x - cx - .5, oz = z - cz - .5;
  if (Math.abs(ox * uz - oz * ux) / ul > .28 || (ox * ux + oz * uz) / ul < -.3) { const ol = Math.hypot(ox, oz); nav.fsx = cx + .5 - ox / ol * .5; nav.fsz = cz + .5 - oz / ol * .5; }
}

function findCover(x, y, z, px, pz) {
  const FX = nav.FX, FZ = nav.FZ, fwalk = nav.fwalk;
  let best = 1e9;
  for (let k = 0; k < 12; k++) {
    const a = Math.random() * 6.283, r = 1.5 + Math.random() * 6, cx = x + Math.cos(a) * r, cz = z + Math.sin(a) * r;
    if (cx < 1 || cz < 1 || cx > FX - 1 || cz > FZ - 1 || !fwalk[(cz | 0) * FX + (cx | 0)]) continue;
    const dx = px - cx, dz = pz - cz, d = Math.hypot(dx, dz); if (d < 7 || d > 50) continue;
    const t = raycast(cx, y + .9, cz, dx / d, 0, dz / d, 3); if (t < .3) continue;
    const w = raycast(x, y + .9, z, Math.cos(a), 0, Math.sin(a), r); if (w >= 0) continue;
    const sc = r + Math.abs(d - 20) * .3; if (sc < best) { best = sc; nav.cvx = cx; nav.cvz = cz; }
  }
  return best < 1e8;
}

function peekSpot(x, y, z, q) {
  const FX = nav.FX, FZ = nav.FZ, fwalk = nav.fwalk;
  const ux = q.x - x, uz = q.z - z, l = Math.hypot(ux, uz) + .01;
  for (const m of [0, 1.3, -1.3, 2.5, -2.5]) {
    const px = x - uz / l * m, pz = z + ux / l * m; if (px < 1 || pz < 1 || px > FX - 1 || pz > FZ - 1 || !fwalk[(pz | 0) * FX + (px | 0)]) continue;
    const dx = q.x - px, dy = q.y - y - 1.5, dz = q.z - pz, d = Math.hypot(dx, dy, dz), t = raycast(px, y + 1.5, pz, dx / d, dy / d, dz / d, d, 700);
    if (t < 0 || t > d - 1.5) { nav.cvx = px; nav.cvz = pz; return true; }
  }
  return false;
}

export function npcHear(x, z, Rr) {
  if (S.mode !== 'foot') return;
  for (const s of SQ) if (s.n && s.rout <= 0 && Math.hypot(s.cx - x, s.cz - z) < Rr) { s.alert = 1; s.lx = x; s.lz = z; s.seen = Math.min(s.seen, 2.5); }
}

export function addSoldier(x, z, sq, role) {
  if (npcN >= NPC) return false;
  const o = npcN * NS;
  nP[o] = nP[o + 5] = nP[o + 8] = x; nP[o + 1] = 0; nP[o + 2] = nP[o + 6] = nP[o + 9] = z;
  nP[o + 3] = Math.random() * 6.28; nP[o + 4] = Math.random() * 4; nP[o + 7] = 1 + Math.random() * 3;
  { const k = W.NX > 320 ? 4 : 3; nP[o + 10] = clampv((x * k / nav.FX) | 0, 0, k - 1) + k * clampv((z * k / nav.FZ) | 0, 0, k - 1); }
  nP[o + 11] = nP[o + 12] = nP[o + 13] = nP[o + 14] = nP[o + 17] = 0; nP[o + 15] = 99; nP[o + 16] = role || npcN & 3;
  if (sq !== undefined) nP[o + 10] = sq;
  nK[npcN] = 0; nS[npcN++] = 1; return true;
}

export function npcKill(i, ex, ez, pw = 1, how = 0, hx = 0, hy = 1.2, hz = 0) {   // how: 0 bursts apart, 1 loses a leg, 2 loses both, 3 is shot at (hx, hy, hz) from his feet, 4 burns
  const zb = mission.zom ? zomHit(i, ex, ez, pw, how, hx, hy, hz) : 0; if (zb === 1) return;   // one of the dead: wounded, and still coming
  if (mission.war && how === 3 && (nP[i * NS + 12] += hy >= 1.42 || pw > 1 ? 100 : hy >= .8 && Math.abs(hx * ez - hz * ex) <= .19 * Math.hypot(ex, ez) + 1e-4 ? 50 : 34) < 100) { const q = i * NS; blood(nP[q] + hx, nP[q + 1] + hy, nP[q + 2] + hz, ex, 1, ez, 5); wet('flesh', nP[q], nP[q + 1], nP[q + 2]); return; }   // a war: one round to the body wounds and the second kills; the head takes one, and a leg, or an arm (a round passing more than 19 cm off his middle), three
  const o = i * NS, x = nP[o], y = nP[o + 1], z = nP[o + 2], l = Math.hypot(ex, ez) + .01, last = --npcN, c = (zb ? ZBURST : SOLG).userData.cells, cs = Math.cos(nP[o + 3]), sn = Math.sin(nP[o + 3]), v = 3.5 + 3.5 * pw, ux = ex / l * v, uz = ez / l * v;
  if (zb === 2) { /* it has left its own body */ } else if (!zb && how && bodies.length < GIBN) gib(x, y, z, nP[o + 3], ex / l, ez / l, pw, how, hx, hy, hz);
  else {
  wet('gore', x, y, z, .8); stain(x, y + .9, z, ux, uz, 6);
  for (let k = 0; k < 12; k++) { const j = ((Math.random() * c.length / 6) | 0) * 6; emit(x + c[j] * cs + c[j + 2] * sn, y + c[j + 1], z - c[j] * sn + c[j + 2] * cs, ux * (.6 + Math.random() * .8) + Math.random() * 2 - 1, 2.5 + pw * 2 + Math.random() * 3, uz * (.6 + Math.random() * .8) + Math.random() * 2 - 1, c[j + 3], c[j + 4], c[j + 5], .5, false); }
  for (let k = 0; k < 8; k++) emit(x + (Math.random() - .5) * .3, y + .5 + Math.random() * .9, z + (Math.random() - .5) * .3, ux * (.3 + Math.random()) + Math.random() * 3 - 1.5, 1.5 + Math.random() * 4.5, uz * (.3 + Math.random()) + Math.random() * 3 - 1.5, .5 + Math.random() * .2, .015, .015, .3 + Math.random() * .25, false);
  }
  if (i !== last) { nP.copyWithin(o, last * NS, last * NS + NS); nS[i] = nS[last]; nK[i] = nK[last]; }
  if (mission.war && mission.resR > 0) { mission.resR--; mission.redQ++; mission.rq.push(6); }   // one of their reserves is on the way: six seconds, the same as yours
  if (!own && (!byMate || !mission.war)) { mission.kills++; if (mission.on) scored(mission.zom ? 'Zombie' : 'Soldier', 10); } if (mission.waves) mission.cash += 5;   // in a war the ones your side shot are not yours
}

export function npcBlast(x, y, z, Rr) {
  for (const m of mates) if (!m.st) { const r = mission.war ? Rr : Rr * .7, d2 = (m.x - x) ** 2 + (m.y + .9 - y) ** 2 + (m.z - z) ** 2; if (d2 < r * r) mateHurt(m, mission.war ? warBlast(d2 / (r * r)) : 15 + 70 * (1 - d2 / (r * r))); }   // a blast puts your own people down too
  for (let i = npcN - 1, R2 = Rr * Rr; i >= 0; i--) { const o = i * NS, ex = nP[o] - x, ey = nP[o + 1] + .9 - y, ez = nP[o + 2] - z, d2 = ex * ex + ey * ey + ez * ez; if (d2 < R2) { const f = d2 / R2; if (mission.war && (nP[o + 12] += warBlast(f)) < 100) continue; npcKill(i, ex, ez, 2 - f, f < .25 || ey < .3 ? 0 : f < .6 ? 2 : 1); } }
  for (const V of vehicles) if (V.hp > 0 && V.hitT <= 0) { const q = V.g.position; if ((q.x - x) ** 2 + (q.y + 1 - y) ** 2 + (q.z - z) ** 2 < (Rr + 1.5) ** 2) { V.hitT = .25; if (--V.hp <= 0) vehDie(V); } }
}

export function npcScare(x, z, Rr) {
  for (let i = 0; i < npcN; i++) { const o = i * NS, ex = nP[o] - x, ez = nP[o + 2] - z, d = Math.hypot(ex, ez) + .1; if (d < Rr) { nS[i] = 2; nP[o + 4] = 2 + Math.random() * 2; nP[o + 5] = nP[o] + ex / d * 12; nP[o + 6] = nP[o + 2] + ez / d * 12; } }
}

export function bullet(x, y, z, q, dmg, acc) {
  const dx = q.x - x, dy = q.y - y, dz = q.z - z, d = Math.hypot(dx, dy, dz), t = raycast(x, y, z, dx / d, dy / d, dz / d, d);
  if (t >= 0 && t < d - 1.5) return;
  tracer(x, y, z, dx / d, dy / d, dz / d, d, .05, 170, 9);
  if (Math.random() < .3 && !sample(dmg > 2 ? 'mg2' : 'mg', Math.min(.45, 5 / (6 + d)), { x, y, z }, 0, dmg > 2 ? .9 : 1, 80)) boom(Math.min(.2, 3 / (4 + d)), 2600, .05, { x, y, z }, 0);   // a gun post is the heavier gun
  if (!ownHit(0, x, y, z, dx / d, dy / d, dz / d, d, acc) && Math.random() < acc) hurt(dmg, x, z);
}

export function dropFlare() {
  if (S.mode !== 'jet' || !mission.on) return;
  if (hero.flares <= 0) { hooks.say('NO FLARES LEFT', 1); return; }
  const J = jet, c = Math.cos(J.pitch); hero.flares--; if (!sample('flare', .4)) tone('sine', 1200, 500, .25, .05);
  for (const s of [-1, 1]) flares.push({ p: J.pos.clone(), v: new THREE.Vector3(-Math.sin(J.yaw) * c * J.spd * .5 + Math.cos(J.yaw) * 14 * s, -6, -Math.cos(J.yaw) * c * J.spd * .5 - Math.sin(J.yaw) * 14 * s), t: 0 });
}

export function stepMission(dt, manual = false) {
  ownSettle();
  const M = mission, FX = nav.FX, FZ = nav.FZ, fld = nav.fld, fldH = nav.fldH;
  for (let i = flares.length - 1; i >= 0; i--) { const f = flares[i]; f.v.y -= 9 * dt; f.p.addScaledVector(f.v, dt); fx(f.p.x, f.p.y, f.p.z, 0, 1, 0, 1.6, .22, 1, 0); if ((f.t += dt) > 3.5 || f.p.y < 0) flares.splice(i, 1); }
  if (hero.dirT > 0) { hero.dirT -= dt * 1.3; dirEl.style.opacity = Math.max(0, hero.dirT); }
  if (hero.markT > 0 && (hero.markT -= dt) <= 0) crossEl.classList.remove('hit');
  if (S.feedT > 0 && (S.feedT -= dt) <= 0) feedEl.style.opacity = 0;
  stepGibs(dt); stepRadio(dt);
  if (!M.on) return;
  const act = manual || hooks.active();
  if (!M.begun && act) {
    const C = M.c, st = C ? C.start : M.waves ? 'foot' : 'jet'; M.begun = true; radio('start');
    if (S.mode === 'foot') { if (st === 'jet') boardJet(); else if (st === 'brute') bruteToggle(); else if (st === 'tank') tankToggle(); }
    if (C && C.titan) titanSpawn();
    if (mates.length && !touchUI) later(4.5, () => hooks.say(M.war ? 'Y TELLS YOUR SIDE TO HOLD OR ADVANCE' : 'Y ORDERS THE SQUAD. B BUILDS', 3));
    hooks.say(C ? C.name.toUpperCase() : SCENES[S.level].near ? 'TEN WAVES. HOLD OUT, OR SILENCE THE SIRENS' : M.zom ? (touchUI ? 'THEY ARE COMING. TAP BUILD FOR TRAPS' : 'THEY ARE COMING. B FOR TRAPS') : M.waves ? (touchUI ? 'HOLD THE HEADQUARTERS. TAP BUILD' : 'HOLD THE HEADQUARTERS. B TO BUILD') : S.level === 7 ? 'DESTROY THE STRONGHOLD' : 'DESTROY THE BASE', 3);
  }
  const live = M.begun && !M.over && act, q = heroPos(hq), air = S.mode === 'jet';
  if (live) { M.t += dt; for (let i = 0; i < sapM.length; i++) if (sapM[i].userData.t > 0) sapM[i].userData.t = Math.max(0, sapM[i].userData.t - dt); if (M.waves) { stepWaves(dt); if (M.hq && (nav.fhT -= dt) <= 0) { nav.fhT = 1; fieldBuild(0, 0, fldH, M.hq); } } if (M.war && (nav.fhT -= dt) <= 0) { nav.fhT = 1; warField(); } if (M.war) for (let i = M.rq.length - 1; i >= 0; i--) if ((M.rq[i] -= dt) <= 0) { const p = warSpot(SCENES[S.level].warR); if (p && addSoldier(p[0], p[1])) { M.rq.splice(i, 1); M.redQ--; nP[(npcN - 1) * NS + 4] = Math.random() * .5; } else M.rq[i] = 1; } }   // their reserves come in at their end
  if (M.dc && live) stepFall(dt);
  if (hero.lockT > 0) hero.lockT -= dt; hero.hitT -= dt; if (hero.debrisT > 0) hero.debrisT -= dt;
  if (live && !air && !M.war && hero.hitT < -4 && hero.hp < 100) hero.hp = Math.min(100, hero.hp + 5 * dt);   // nobody mends in a war
  warSnd = Math.min(.35, 5 / (npcN + mates.length + 1));
  const low = live && hero.hp < 30;
  lockEl.hidden = hero.lockT <= 0 || !air; hitEl.style.opacity = Math.max(0, hero.hitT * 2, low ? .28 + .14 * Math.sin(performance.now() * .008) : 0);
  if (low && (hero.beepT -= dt) <= 0) { hero.beepT = .9; cue('beep', .3, () => tone('sine', 880, 880, .09, .04), .8); }

  if ((M.chk -= dt) <= 0) {
    M.chk = M.c?.chain ? (M.chainEnd ? 0 : .1) : .4; let left = 0, lost = null;
    for (const T of M.targets) {
      if (T.done) continue;
      let n = 0; const c = T.cells; for (let k = 0; k < c.length; k++) { const m = W.mat[c[k]]; if (m && m !== RUB) n++; }
      T.pct = 1 - n / c.length;
      if (T.lose) { if (T.pct >= T.lose) lost = T; }
      else if (T.pct >= T.need) { T.done = true; radio('T' + M.targets.filter(t => t.done).length); S.stopT = .16; M.score += 1000; if (M.zom) { M.thin++; M.cash += 150; } hooks.say(T.name.toUpperCase() + (M.zom ? ' SILENCED. FEWER WILL COME' : ' DESTROYED'), 2.4); cue('confirm', .5, () => tone('square', 520, 780, .5, .07)); } else left++;
    }
    if (M.begun && !M.over) {
      if (M.zom && M.targets.length && !left && !M.broke) {   // every siren is down: whatever waves were left are called off but the last
        M.broke = true; const more = M.wave < M.wn; if (M.wave < M.wn - 1) M.wave = M.wn - 1; later(2.8, () => hooks.say(more ? 'THE SIRENS ARE SILENT. ONE LAST WAVE' : 'THE SIRENS ARE SILENT', 3));
      }
      if (M.c?.chain) {
        const count = M.targets.length - left;
        if (count > M.chainCount) {
          M.chainCount = count;
          if (!M.chainEnd) M.chainEnd = Math.min(M.limit,M.t+M.c.chain);
          cue('chain', .4, () => tone('sine',360+count*120,540+count*180,.28,.08), Math.min(2, 1 + (count - 1) * .09), 0);
          hooks.drawHud();
        }
        if (M.chainEnd && M.t > M.chainEnd + 1e-6) { missionEnd(false,'CHAIN EXPIRED'); return; }
      }
      if (lost) missionEnd(false, lost.name.toUpperCase() + ' LOST');
      else if (M.limit && M.t > M.limit) missionEnd(false, 'OUT OF TIME');
      else if (!M.ammo && !charges.length && !detQueue.length && !shots.length && M.t - (M.dryT = M.dryT || M.t) > 12) missionEnd(false, 'NOTHING LEFT TO FIRE');   // the ration is spent and the dust has had time to settle
      else if (M.c && M.c.sand ? M.t > 1 && !npcN && M.guns >= M.guns0 && M.wrecks >= M.veh0 : M.war ? !npcN && !M.resR && !M.redQ : M.c && M.c.titan ? M.t > 6 && (!titan.on || titan.state === T_DEAD) : !M.waves && !left) missionEnd(true);
    }
  }
  for (let i = turrets.length - 1; i >= 0; i--) {
    const t = turrets[i], p = t.g.position;
    if (W.mat[t.anchor] !== STEEL) { voxBurst(t.g, 12, 10, .7); scene.remove(t.g); turrets.splice(i, 1); if (t.mine) hooks.say('GUN POST LOST', 1.6); else { M.guns++; S.stopT = .06; scored(t.kind ? 'Gun tower' : 'Launcher', 150); } explode(p.x, p.y, p.z, 1.1); continue; }
    if (!live) continue;
    const wild = !t.mine && M.zom && t.kind && !air;   // fortress guns on a zombie site fire at anything that moves: the dead if they are nearer, or you
    if (t.mine || wild) {
      if ((t.cd -= dt) > 0) continue; t.cd = .5;
      const pd = wild ? Math.hypot(q.x - p.x, q.z - p.z) : 0;
      let b = -1, ex = 0, ey = 0, ez = 0, e = 0;
      for (let tries = 0, lo = -1; tries < 4 && b < 0; tries++) {
        let c = -1, bd = wild ? Math.min(1156, pd * pd) : 400; for (let k = 0; k < npcN; k++) { if (wild && nP[k * NS + 16] === 9) continue; const ux = nP[k * NS] - p.x, uz = nP[k * NS + 2] - p.z, d2 = ux * ux + uz * uz; if (d2 < bd && d2 > lo) { bd = d2; c = k; } }
        if (c < 0) break; lo = bd;
        ex = nP[c * NS] - p.x; ey = nP[c * NS + 1] + 1 - p.y - .7; ez = nP[c * NS + 2] - p.z; e = Math.hypot(ex, ey, ez);
        const r = raycast(p.x, p.y + .7, p.z, ex / e, ey / e, ez / e, e); if (r < 0 || r > e - .6) b = c;
      }
      if (b < 0) {
        if (wild && pd < 34) { t.head.rotation.y = Math.atan2(p.x - q.x, p.z - q.z); t.gun.rotation.x = Math.atan2(q.y - p.y, pd); t.cd = .3 + Math.random() * .3; bullet(p.x, p.y + .7, p.z, q, 3, .13); if (!M.told) { M.told = true; hooks.say('FORTRESS GUNS. THEY FIRE AT ANYTHING THAT MOVES', 3); } }
        continue;
      }
      t.head.rotation.y = Math.atan2(-ex, -ez); t.gun.rotation.x = Math.atan2(ey, Math.hypot(ex, ez));
      tracer(p.x, p.y + .7, p.z, ex / e, ey / e, ez / e, e, .05); if (!sample('mg2', Math.min(.4, 5 / (8 + Math.hypot(p.x - q.x, p.z - q.z))), p, 0, .9, 80)) boom(Math.min(.22, 3 / (6 + Math.hypot(p.x - q.x, p.z - q.z))), 1700, .06, p, 0);
      if (!(t.mine && ownHit(1, p.x, p.y + .7, p.z, ex / e, ey / e, ez / e, e, .12)) && Math.random() < .12) npcKill(b, ex, ez, 1, 3, (Math.random() - .5) * .5, .4 + Math.random() * 1.3, (Math.random() - .5) * .5);
      continue;
    }
    const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, d = Math.hypot(dx, dy, dz);
    t.head.rotation.y = Math.atan2(-dx, -dz); t.gun.rotation.x = Math.atan2(dy, Math.hypot(dx, dz)); t.cd -= dt;
    if (!t.kind) {
      if (air && d < 330 && t.cd <= 0 && t.ammo > 0) { t.ammo--; t.cd = 12 + Math.random() * 6; shoot(5, p.x, p.y + 1.6, p.z, dx / d * 30, 26, dz / d * 30, .8); hero.lockT = 2.5; cue('lock_warn', .45, () => { for (let k = 0; k < 3; k++) later(k * .16, () => tone('square', 1500, 1500, .09, .05)); }); if (!M.told) { M.told = true; hooks.say(touchUI ? 'MISSILE. TAP FLARE OR ROLL' : 'MISSILE. X FOR A FLARE, SHIFT TO ROLL', 3); } }
    } else if (air) {
      if (t.n > 0) {
        if ((t.bt -= dt) <= 0) {
          t.bt = .11; t.n--; const J = jet, c = Math.cos(J.pitch), tg = d / 130, sp = 7 + d * .05;
          const ax = q.x - Math.sin(J.yaw) * c * J.spd * tg + (Math.random() - .5) * sp - p.x, ay = q.y + Math.sin(J.pitch) * J.spd * tg + (Math.random() - .5) * sp - p.y - .8, az = q.z - Math.cos(J.yaw) * c * J.spd * tg + (Math.random() - .5) * sp - p.z, l = Math.hypot(ax, ay, az);
          shoot(6, p.x, p.y + .8, p.z, ax / l * 130, ay / l * 130, az / l * 130, .5); shots[shots.length - 1].fuse = l / 130; boom(Math.min(.3, 12 / (20 + d)), 1400, .08, p, 0);
        }
      } else if (d < 260 && t.cd <= 0) { t.cd = 3.5 + Math.random() * 3; t.n = 3; }
    } else if (d < 70 && t.cd <= 0) { t.cd = .3 + Math.random() * .3; bullet(p.x, p.y + .7, p.z, q, 3, .13); }
  }
  for (const V of vehicles) {
    if (V.hitT > 0) V.hitT -= dt;
    if (V.hp <= 0 || !live) continue;
    const g = V.g, w = V.path[V.k], dx = w[0] - g.position.x, dz = w[1] - g.position.z, d = Math.hypot(dx, dz), sp = V.tank ? 3 : 6;
    if (d < .6) { if (!V.once || V.k < V.path.length - 1) V.k = (V.k + 1) % V.path.length; }
    else { g.rotation.y += wrapA(Math.atan2(-dx, -dz) - g.rotation.y) * (1 - Math.exp(-4 * dt)); g.position.x -= Math.sin(g.rotation.y) * sp * dt; g.position.z -= Math.cos(g.rotation.y) * sp * dt; if (V.once && bruteCarve(g.position.x, 0, g.position.z, -Math.sin(g.rotation.y), -Math.cos(g.rotation.y), true) > 30 && Math.random() < .2) boom(.3, 500, .2, g.position, 0.04); }
    const pd = Math.hypot(q.x - g.position.x, q.z - g.position.z);
    if (V.once && M.hq && (air || pd > 22 || pd < 5.5 || V.n % 3)) {
      let post = null; if (V.n % 4 === 3) for (const t of turrets) if (t.mine && Math.hypot(t.g.position.x - g.position.x, t.g.position.z - g.position.z) < 30) post = t;
      let ex = (post ? post.g.position.x : M.hq.cx) - g.position.x, ez = (post ? post.g.position.z : M.hq.cz) - g.position.z; const e = Math.hypot(ex, ez);
      V.tur.rotation.y = Math.atan2(-ex, -ez) - g.rotation.y;
      if ((V.cd -= dt) <= 0 && e < 34) { V.cd = 6.5; V.n++; const ey = post ? 1.4 : 4 + Math.random() * 11, sc = post ? 1.2 : 5; ex += (Math.random() - .5) * sc; ez += (Math.random() - .5) * sc; shoot(7, g.position.x + ex / e * 2.6, 1.3, g.position.z + ez / e * 2.6, ex / e * 55, (ey - 1.3) / e * 55 + e * .09, ez / e * 55, 1); boom(.6, 300, .5, { x: g.position.x, y: 1.3, z: g.position.z }, 0.03); }
    } else if (V.tank && !air) {
      let ex = q.x - g.position.x, ez = q.z - g.position.z; const e = Math.hypot(ex, ez);
      V.tur.rotation.y = Math.atan2(-ex, -ez) - g.rotation.y;
      if ((V.cd -= dt) <= 0 && e < 70 && e > 5) { V.cd = 4.5; V.n++; const ey = q.y - 1.6; ex += (Math.random() - .5) * 5; ez += (Math.random() - .5) * 5; shoot(7, g.position.x + ex / e * 2.6, 1.3, g.position.z + ez / e * 2.6, ex / e * 55, (ey - 1.3) / e * 55 + e * .09, ez / e * 55, 1); boom(.6, 300, .5, { x: g.position.x, y: 1.3, z: g.position.z }, 0.03); }
    }
  }
  const big = S.mode === 'brute' || S.mode === 'tank', A = npcM.instanceMatrix.array, AL = npcL.instanceMatrix.array, AR = npcR.instanceMatrix.array, now = performance.now() * .001;
  let cb = 2;
  for (const s of SQ) {
    s.seen += dt; s.gren -= dt; s.rout -= dt; if (s.alert && s.seen > 14) s.alert = 0;
    s.run = live && s.alert && s.n0 > 3 && s.n <= s.n0 * .34 ? 1 : 0; if (s.run) { s.alert = 0; s.rout = 14; }
    s.m = s.ax = s.az = 0;
  }
  if (live && !air) {
    const c = (q.z | 0) * FX + (q.x | 0); nav.fldT -= dt;
    if (!M.war && nav.fldT <= 0 && (c !== nav.fldC || nav.fldT < -1.5)) { nav.fldC = c; nav.fldT = .5; fieldBuild(q.x, q.z); }   // in a war the field is the one their side marches by
    for (let k = 0; k < 8 && npcN; k++) {
      nav.losI = (nav.losI + 1) % npcN; const o = nav.losI * NS, dx = q.x - nP[o], dy = q.y - nP[o + 1] - 1.5, dz = q.z - nP[o + 2], d = Math.hypot(dx, dy, dz);
      if (d < 60) { const t = raycast(nP[o], nP[o + 1] + 1.5, nP[o + 2], dx / d, dy / d, dz / d, d, 700); if (t < 0 || t > d - 1.5) nP[o + 15] = 0; }
    }
  }
  if (M.zom) { if (zCell.length !== FX * FZ) zCell = new Int16Array(FX * FZ); zCell.fill(-1); zBite -= dt; }
  for (let i = npcN - 1; i >= 0; i--) {
    const o = i * NS; let x = nP[o], y = nP[o + 1], z = nP[o + 2], yaw = nP[o + 3], sp = 0, kn = 0;
    if (live) {
      const dx = q.x - x, dz = q.z - z, d = Math.hypot(dx, dz) + .01, s = SQ[nP[o + 10]], see = !air && nP[o + 15] < .6; let pat = false;
      nP[o + 4] -= dt; nP[o + 7] -= dt; nP[o + 15] += dt; s.m++; s.ax += x; s.az += z;
      if (M.zom) { if (!zomThink(i, q, dt, air)) { npcKill(i, 0, 0, 0, 4); continue; } x = nP[o]; y = nP[o + 1]; z = nP[o + 2]; yaw = nP[o + 3]; } else if (M.war) { sp = warFoe(i, dt); yaw = nP[o + 3]; if (sp < 0) { sp = 0; kn = 1; } } else {
      if (see && s.rout <= 0) {
        if (!s.alert) { s.alert = 1; cue('alert', .3, () => tone('square', 760, 980, .07, .03), 1, 1500); }
        s.seen = 0; for (const t of SQ) if (t.alert) { t.lx = q.x; t.lz = q.z; t.seen = Math.min(t.seen, 4.5); }
      }
      if (s.run) { nS[i] = 2; nP[o + 4] = 5 + Math.random() * 3; nP[o + 5] = nP[o + 8]; nP[o + 6] = nP[o + 9]; nP[o + 13] = nP[o + 17] = 0; }
      if (nS[i] === 2) { if (nP[o + 13] === 5) nP[o + 13] = 0; if (nP[o + 4] <= 0) nS[i] = 1; sp = 4.4; }
      else if (big && d < 13) { nS[i] = 2; nP[o + 4] = 2; nP[o + 5] = x - dx / d * 14; nP[o + 6] = z - dz / d * 14; sp = 4.4; }
      else if (nP[o + 16] === 4 && M.hq) {
        const hx = M.hq.cx - x, hz = M.hq.cz - z, hl = Math.hypot(hx, hz) + .01, ux = hx / hl, uz = hz / hl;
        if (nP[o + 13] === 5) {
          kn = 1; yaw = Math.atan2(-hx, -hz);
          if (nP[o + 4] <= 0) {
            const wt = raycast(x, y + .5, z, ux, 0, uz, .85), wt2 = wt >= 0 ? wt : raycast(x, y + 1.1, z, ux, 0, uz, .85);
            const pd = wt2 >= 0 ? Math.max(.1, wt2 - .05) : .35;
            sapCharge(x + ux * pd, y, z + uz * pd);
            nP[o + 13] = 0; nS[i] = 2; nP[o + 4] = 3.5 + Math.random() * 2; nP[o + 5] = x - ux * 13; nP[o + 6] = z - uz * 13;
          }
        } else if (((fldH[clampv(z | 0, 0, FZ - 1) * FX + clampv(x | 0, 0, FX - 1)] + 1) & 65535) < 2 || hl < 7) {
          if (hl < 1.5 || raycast(x, y + .5, z, ux, 0, uz, .75) >= 0 || raycast(x, y + 1.1, z, ux, 0, uz, .75) >= 0) { nP[o + 13] = 5; nP[o + 4] = 2.2; }
          else { nP[o + 5] = M.hq.cx; nP[o + 6] = M.hq.cz; sp = 3; }
        } else { fieldStep(x, z, 0, M.hq.cx, M.hq.cz, fldH); nP[o + 5] = nav.fsx; nP[o + 6] = nav.fsz; sp = 3.6; }
      } else if (air) {
        if (d < 190) { yaw = Math.atan2(-dx, -dz); if (nP[o + 7] <= 0) { nP[o + 7] = 1.4 + Math.random() * 2.4; bullet(x, y + 1.25, z, q, 1, .05); } } else pat = true;
      } else if (!s.alert || (M.hq && d > 13)) { nP[o + 13] = nP[o + 17] = 0; pat = true; }
      else {
        const ld = Math.hypot(s.lx - x, s.lz - z), contact = s.seen < 4, role = nP[o + 16]; let ph = nP[o + 13];
        if (role > 1 && !nP[o + 17]) {
          const f = fld[clampv(z | 0, 0, FZ - 1) * FX + clampv(x | 0, 0, FX - 1)];
          if ((see && d < 16) || f < 10 || ld < 7) nP[o + 17] = 1;
          else { fieldStep(x, z, role === 2 ? 1 : -1, s.lx, s.lz); nP[o + 5] = nav.fsx; nP[o + 6] = nav.fsz; sp = 4.4; if (see && nP[o + 7] <= 0) { nP[o + 7] = 1.2 + Math.random(); bullet(x, y + 1.25, z, q, 2, .1); } }
        } else if (!ph) {
          if (contact && (nP[o + 15] < 3 || ld < 22)) {
            if (nP[o + 4] <= 0 && cb > 0) { cb--; if (findCover(x, y, z, s.lx, s.lz)) { nP[o + 11] = nav.cvx; nP[o + 12] = nav.cvz; ph = 1; nP[o + 4] = 4; } else nP[o + 4] = .7 + Math.random(); }
            if (!ph && see) { yaw = Math.atan2(-dx, -dz); if (nP[o + 7] <= 0) { nP[o + 7] = 1 + Math.random() * 1.6; bullet(x, y + 1.25, z, q, 2, .16); } }
          } else if (ld > 5 && ((role + ((M.t / 2.5) | 0)) & 1)) { fieldStep(x, z, 0, s.lx, s.lz); nP[o + 5] = nav.fsx; nP[o + 6] = nav.fsz; sp = 3.2; }
          else { kn = 1; yaw = Math.atan2(x - s.lx, z - s.lz); if (see && nP[o + 7] <= 0) { nP[o + 7] = 1 + Math.random() * 1.6; bullet(x, y + 1.25, z, q, 2, .16); } }
        } else if (!contact && s.seen > 5) ph = 0;
        else if (ph === 1) {
          nP[o + 5] = nP[o + 11]; nP[o + 6] = nP[o + 12]; sp = 4.4;
          if (Math.hypot(nP[o + 11] - x, nP[o + 12] - z) < .5) { ph = 2; nP[o + 4] = 1 + Math.random() * 1.8; } else if (nP[o + 4] <= 0) ph = 0;
        } else if (ph === 2) {
          kn = 1; yaw = Math.atan2(x - s.lx, z - s.lz);
          if (s.gren <= 0 && s.seen > 3 && ld > 9 && ld < 28) {
            const T = clampv(ld / 13, .9, 1.9), vx = (s.lx - x) / T, vy = (.3 - y - 1.5) / T + G * T / 2, vz = (s.lz - z) / T, l = Math.hypot(vx, vy, vz);
            if (raycast(x, y + 1.5, z, vx / l, vy / l, vz / l, 5) < 0) { s.gren = 7 + Math.random() * 5; shoot(8, x, y + 1.5, z, vx, vy, vz, .7); cue('alert', .35, () => tone('square', 300, 200, .08, .06), 1.15, 600); hooks.say('GRENADE', 1); } else s.gren = .5;
          } else if (nP[o + 4] <= 0) {
            if (peekSpot(x, y, z, q)) { nP[o + 5] = nav.cvx; nP[o + 6] = nav.cvz; ph = 3; nP[o + 4] = 1.6; } else { ph = 0; nP[o + 4] = .4; }
          }
        } else if (ph === 3) {
          sp = 3.4; if (Math.hypot(nP[o + 5] - x, nP[o + 6] - z) < .45 || nP[o + 4] <= 0) { ph = 4; nP[o + 14] = 2 + ((Math.random() * 3) | 0); nP[o + 7] = .2; }
        } else {
          yaw = Math.atan2(-dx, -dz);
          if (nP[o + 7] <= 0) { nP[o + 7] = .3; bullet(x, y + 1.25, z, q, 2, .18); if (--nP[o + 14] <= 0) { ph = 1; nP[o + 4] = 4; } }
        }
        nP[o + 13] = ph;
      }
      if (pat && M.hq) {
        pat = false; const f = fldH[clampv(z | 0, 0, FZ - 1) * FX + clampv(x | 0, 0, FX - 1)];
        if (f > 6 + (nP[o + 16] & 3)) { fieldStep(x, z, 0, M.hq.cx, M.hq.cz, fldH); nP[o + 5] = nav.fsx; nP[o + 6] = nav.fsz; sp = 2.8; } else { kn = 1; yaw = Math.atan2(x - M.hq.cx, z - M.hq.cz); }
      }
      if (pat) {
        if (nP[o + 4] <= 0) { nP[o + 4] = 3 + Math.random() * 5; nP[o + 5] = nP[o + 8] + (Math.random() - .5) * 12; nP[o + 6] = nP[o + 9] + (Math.random() - .5) * 12; }
        sp = 1.5;
      }
      }
      if (sp) {
        const gx = nP[o + 5] - x, gz = nP[o + 6] - z, g = Math.hypot(gx, gz);
        if (g < .4) sp = 0;
        else {
          const ux = gx / g, uz = gz / g, nx = x + ux * sp * dt, nz = z + uz * sp * dt;
          if (!solidW(nx, y + .5, nz) && !solidW(nx, y + 1.3, nz)) { x = nx; z = nz; yaw = Math.atan2(-ux, -uz); }
          else if (!solidW(nx, y + .9, nz) && !solidW(nx, y + 1.7, nz)) { x = nx; z = nz; y += .4; }
          else { nP[o + 5] = x + (Math.random() - .5) * 10; nP[o + 6] = z + (Math.random() - .5) * 10; sp = 0; if (M.war) nP[o + 17] = .5 + Math.random(); }
        }
      }
      if (y > 0 && !solidW(x, y - .05, z)) y = Math.max(0, y - 7 * dt); else if (solidW(x, y + .1, z)) y += .2;
      nP[o] = x; nP[o + 1] = y; nP[o + 2] = z; nP[o + 3] = yaw;
    }
    if (M.zom) continue;   // the dead are drawn below, from their parts
    nK[i] = kn && !sp ? 1 : 0;
    const a = i * 16, c = Math.cos(yaw), sn = Math.sin(yaw), ph = sp ? now * (sp > 3 ? 11 : 6.5) + i : 0, sw = Math.sin(ph) * (sp > 3 ? .85 : .5), by = y + (sp ? Math.abs(Math.cos(ph)) * .04 : kn ? -.32 : 0);
    A[a] = c; A[a + 1] = 0; A[a + 2] = -sn; A[a + 3] = 0; A[a + 4] = 0; A[a + 5] = 1; A[a + 6] = 0; A[a + 7] = 0; A[a + 8] = sn; A[a + 9] = 0; A[a + 10] = c; A[a + 11] = 0;
    A[a + 12] = x; A[a + 13] = by; A[a + 14] = z; A[a + 15] = 1;
    { const t3 = i * 3, sap = nP[o + 16] === 4, r = sap ? 2.1 : 1, g = sap ? 1.6 : 1, b = sap ? .85 : 1; for (const m of NPCM) { const C = m.instanceColor.array; C[t3] = r; C[t3 + 1] = g; C[t3 + 2] = b; } }
    for (let s = -1; s < 2; s += 2) {
      const LM = s < 0 ? AL : AR, ang = sp ? s * sw : kn ? (s < 0 ? 1.25 : .7) : 0, cg = Math.cos(ang), sg = Math.sin(ang);
      LM[a] = c; LM[a + 1] = 0; LM[a + 2] = -sn; LM[a + 3] = 0; LM[a + 4] = sg * sn; LM[a + 5] = cg; LM[a + 6] = sg * c; LM[a + 7] = 0; LM[a + 8] = cg * sn; LM[a + 9] = -sg; LM[a + 10] = cg * c; LM[a + 11] = 0;
      LM[a + 12] = x + s * .1 * c; LM[a + 13] = by + .8; LM[a + 14] = z - s * .1 * sn; LM[a + 15] = 1;
    }
  }
  npcM.count = npcL.count = npcR.count = M.zom ? 0 : npcN; npcM.instanceMatrix.needsUpdate = npcL.instanceMatrix.needsUpdate = npcR.instanceMatrix.needsUpdate = true; for (const m of NPCM) m.instanceColor.needsUpdate = true; S.shadowDirty = true;
  let hot = null; for (const s of SQ) { s.n = s.m; if (s.m) { s.cx = s.ax / s.m; s.cz = s.az / s.m; } if (s.alert && s.seen < 2) hot = s; }
  if (!hot || air || !live) nav.callT = 0;
  else if ((nav.callT += dt) > 6) {
    nav.callT = 0; let bs = null, bd = 1e9, out = 0; for (const s of SQ) out += s.alert; if (out < 4) for (const s of SQ) if (!s.alert && s.n && s.rout <= 0) { const d = Math.hypot(s.cx - hot.lx, s.cz - hot.lz); if (d < bd) { bd = d; bs = s; } }
    if (bs) { bs.alert = 1; bs.lx = hot.lx; bs.lz = hot.lz; bs.seen = 4.5; cue('alert', .3, () => tone('square', 620, 480, .12, .03), 1, 1500); }
  }
  if (mates.length) stepMates(dt, live, q, air);
  if (M.zom) {
    zomDraw(dt);
    if (live && npcN && (zGroan -= dt) <= 0) { zGroan = 2 + Math.random() * 3; let o = 0, bd = 1e9; for (let k = 0; k < 4; k++) { const c = ((Math.random() * npcN) | 0) * NS, d = (nP[c] - q.x) ** 2 + (nP[c + 2] - q.z) ** 2; if (d < bd) { bd = d; o = c; } }   // one of the nearer ones speaks, every few seconds, and two at most at a time
      const at = { x: nP[o], y: nP[o + 1] + 1.4, z: nP[o + 2] }; if (!voice('zom' + (1 + ((Math.random() * 3) | 0)), .4, at, .85 + Math.random() * .3)) tone('sawtooth', 70 + Math.random() * 50, 42 + Math.random() * 20, .5 + Math.random() * .6, .05, at, .05); }
  }
  const hw = Math.max(0, hero.hp) + '%'; if (hullFillEl.style.width !== hw) { hullFillEl.style.width = hw; hullEl.classList.toggle('low', hero.hp < 35); }
}
