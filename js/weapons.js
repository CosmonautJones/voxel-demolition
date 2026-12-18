// ───────────────────────── viewmodels, charges, explosions, aim, projectiles, weapons, superweapons
import * as THREE from 'three';
import {
  VS, INV, HALF, NY, GLASS, STEEL, FUEL, G, MAX_CHUNKS, CD, NS,
  HOLE_T, HOLE_W, NKR, NKB, NKW, AIM, clampv, hash3, ease, lerp,
} from './constants.js';
import { S, pl, mission, hero, build, cool, fuelQ, hole, later, hooks } from './state.js';
import { scene, camera, vmScene, hemi, skyHit, R } from './render.js';
import { tone, boom, setHumGain, playMatImpact, sample, sampled, auto } from './audio.js';
import {
  W, idx, seenHas, seenSet, seenClr, LS, LG, LW, LAYERS, NB, delVox, matter,
  raycast, rayLong, damageSphere, scorch,
} from './world.js';
import {
  PA, STR, getPc, emit, shed, puff, fx, burst, fires, VOXM, voxGeo, tracer,
  hotMat, chargeGeo, rayMesh,
} from './fx.js';
import { chunks, releaseBody, removeChunk, kick, fracture } from './physics.js';
import { shot } from './cinema.js';
import { firePower, POWERS } from './arsenal.js';

const flashEl = document.getElementById('flash');
const tv = new THREE.Vector3(), tv2 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), _hq = new THREE.Vector3();

// ───────────────────────── hammer strike
export function strike(heavy) {
  camera.getWorldDirection(tv);
  const o = camera.position, t = raycast(o.x, o.y, o.z, tv.x, tv.y, tv.z, heavy ? 3.7 : 3.2);
  if (t < 0) { boom(.06, 1200, .12); return; }
  const hx = o.x + tv.x * t, hy = o.y + tv.y * t, hz = o.z + tv.z * t;
  const hitPos = { x: hx, y: hy, z: hz };
  const Rr = (heavy ? .85 : .5) * Math.pow(S.power, .4), Pw = (heavy ? 260 : 150) * S.power;
  const n = damageSphere(hx + tv.x * HALF, hy + tv.y * HALF, hz + tv.z * HALF, Rr, Pw, tv.x, tv.y, tv.z);
  if (n === 0) {
    const vx = Math.floor((hx + tv.x * HALF) * INV), vy = Math.floor((hy + tv.y * HALF) * INV), vz = Math.floor((hz + tv.z * HALF) * INV);
    if (vx >= 0 && vx < W.NX && vy >= 0 && vy < W.yUse && vz >= 0 && vz < W.NZ) {
      const m = W.mat[idx(vx, vy, vz)];
      if (m) playMatImpact(m, 1, hitPos, heavy ? 0.9 : 0.6);
    }
  }
  puff(hx - tv.x * .1, hy - tv.y * .1, hz - tv.z * .1, 5 + Math.min(24, n >> 1), Rr * .9, .8 + Rr);
  S.shake = Math.min(.07, S.shake + .012 + Rr * .02);
  if (!sampled('hit_conc')) boom(.45, 2200, .12, hitPos, 0.04);   // what it struck is heard from its own recording; the thud under it stays
  boom(.55 + Rr * .2, 320, .22 + Rr * .25, hitPos, 0.04);
}

// ───────────────────────── demolition charges & explosions
export const charges = [], detQueue = [];
const chargeMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, emissive: 0xff2a00, emissiveIntensity: 1, roughness: .6 });
const flash = new THREE.PointLight(0xffa040, 0, 30, 2); scene.add(flash);
const fireballs = [], rings = [];
for (let k = 0; k < 5; k++) {
  const r = new THREE.Mesh(new THREE.RingGeometry(.93, 1, 56).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd8a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide }));
  r.visible = false; r.renderOrder = 2; scene.add(r); rings.push(r);
}
{
  const g = new THREE.SphereGeometry(1, 16, 10);
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffb648, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false }));
    m.visible = false; m.userData.t = 1; m.userData.s = 1; scene.add(m); fireballs.push(m);
  }
}

export function plantChargeAt(x, y, z) {
  if (charges.length + detQueue.length >= 90) return;
  if (mission.on && mission.ammo >= 0) { if (!mission.ammo) { hooks.say('NONE LEFT', 1); return; } mission.ammo--; }   // a job that rations them
  const m = new THREE.Mesh(chargeGeo, chargeMat); m.position.set(x, y, z); m.rotation.y = pl.yaw;
  scene.add(m); charges.push(m); if (!sample('charge_plant', .4, { x, y, z }, .05)) boom(.12, 4000, .04, { x, y, z }, 0.05);
}

export function plantCharge() {
  camera.getWorldDirection(tv);
  const o = camera.position, t = raycast(o.x, o.y, o.z, tv.x, tv.y, tv.z, 4.5);
  if (t >= 0) plantChargeAt(o.x + tv.x * (t - .08), o.y + tv.y * (t - .08), o.z + tv.z * (t - .08));
}

export function detonate() { detQueue.push(...charges.splice(0)); }

export function explode(x, y, z, s = 1) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(s) || s <= 0) return;
  damageSphere(x, y, z, 1.5 * s, 900 * s, 0, .3, 0, 3);
  if (s >= .7) scorch(x, y, z, 1.5 * s, 1.5 * s + Math.min(2.2, 1.1 * s));
  const combat = hooks.getCombat();
  if (combat.any) hooks.npcBlast(x, y, z, 2.2 * s + .6);
  if (mission.on) hooks.blastHero(x, y, z, s);
  hooks.titanHit(x, y, z, 1.8 * s);
  puff(x, y, z, 36, 2.4 * s, 3.2 * s); burst(x, y, z, s);
  if (s > 1.3 && fires.length < 40 && Math.random() < .6) fires.push([x, Math.max(.3, y), z, 5 + Math.random() * 9, s]);
  if (s >= 1.3) matter.igniteNear(x, y, z, 1.2 * s, .3);   // a big enough blast sets light to timber
  S.blast = new THREE.Vector3(x, y, z); S.blast.s = s; for (const c of chunks) if (!c.dead) kick(c);
  flash.position.set(x, y, z); flash.intensity = 900 * s; flash.distance = 30 * s;
  const fb = fireballs.find(f => !f.visible) || fireballs[0]; fb.position.set(x, y, z); fb.userData.t = 0; fb.userData.s = s; fb.visible = true;
  const rg = rings.find(r => !r.visible) || rings[0]; rg.position.set(x, y < 2.2 * s ? .14 : y, z); rg.userData.t = 0; rg.userData.s = s; rg.visible = true;
  for (let k = 0, n = 8 + 7 * s; k < n; k++) {
    const a = Math.random() * 6.283, e = Math.random() * 1.35, v = (9 + Math.random() * 13) * Math.sqrt(s), c = Math.cos(e);
    fx(x, y, z, Math.cos(a) * c * v, Math.sin(e) * v + 2, Math.sin(a) * c * v, .2 + Math.random() * .16, .7 + Math.random() * .9, 1, -12);
  }
  const cp = camera.position, d = Math.hypot(x - cp.x, y - cp.y, z - cp.z), pos = { x, y, z };
  S.shake = Math.min(.12, S.shake + .25 * s / (1 + d * .35));
  if (!sample(s >= 1.3 ? (Math.random() < .5 ? 'boom1' : 'boom2') : 'blast', Math.min(1, 1.8 * s / (1 + d * .08)), pos, 0, s < .8 ? 1.3 : s > 2.5 ? .8 : 1, 60)) {
    boom(Math.min(1, 2.2 * s / (1 + d * .12)), 1100, .7, pos, 0); boom(Math.min(1, 2 * s / (1 + d * .08)), 160, 1.4 + .4 * s, pos, 0);
  }
  if (S.mode === 'foot') {
    const pd = Math.hypot(x - pl.x, z - pl.z) + .5;
    if (pd < 4 * s && Math.abs(y - pl.y) < 4 * s) { const j = 7 * s / (1 + pd); pl.vx += (pl.x - x) / pd * j; pl.vz += (pl.z - z) / pd * j; pl.vy += j * .6; pl.ground = false; }
  }
}

export function wreck(x, y, z) {   // the steel still attached around a blown tank is torn loose, scorched, and thrown
  const NX = W.NX, NZ = W.NZ, mat = W.mat;
  const cx = Math.floor(x * INV), cy = Math.floor(y * INV), cz = Math.floor(z * INV), Rr = 8;
  for (let yy = Math.max(0, cy - 4); yy <= cy + 5; yy++) for (let zz = Math.max(1, cz - Rr); zz <= Math.min(NZ - 2, cz + Rr); zz++) for (let xx = Math.max(1, cx - Rr); xx <= Math.min(NX - 2, cx + Rr); xx++) {
    const i0 = idx(xx, yy, zz); if (mat[i0] !== STEEL) continue;
    const comp = [i0]; seenSet(i0);
    for (let h = 0; h < comp.length && comp.length < 4000; h++) for (let k = 0; k < 6; k++) {
      const n = comp[h] + NB[k], mn = mat[n];
      if (mn === GLASS) { shed(n, 3, 0, 2, 0, 1); delVox(n); } else if ((mn === STEEL || mn === FUEL) && !seenHas(n)) { seenSet(n); comp.push(n); }
    }
    for (const v of comp) seenClr(v);
    if (comp.length > 4) releaseBody(comp, .4); else for (const v of comp) { shed(v, 2, 0, 1, 0, .8); delVox(v); }
  }
}

export function updateCharges(dt) {
  chargeMat.emissiveIntensity = (performance.now() % 500) < 160 ? 2.5 : .15;
  if (detQueue.length) {
    S.detT -= dt;
    while (detQueue.length && S.detT <= 0) { const m = detQueue.shift(); scene.remove(m); explode(m.position.x, m.position.y, m.position.z); S.detT += .09; }
  } else S.detT = 0;
  for (let i = fuelQ.length - 1; i >= 0; i--) if ((fuelQ[i].t -= dt) <= 0) { const f = fuelQ[i]; explode(f.x, f.y, f.z, 1.4); sample('fuel_boom', .6, f, .02, 1, 300); wreck(f.x, f.y, f.z); fuelQ.splice(fuelQ.indexOf(f), 1); }
  flash.intensity *= Math.exp(-16 * dt);
  for (const r of rings) if (r.visible) { const t = (r.userData.t += dt / .45); if (t >= 1) { r.visible = false; continue; } r.scale.setScalar((1 + 7.5 * Math.sqrt(t)) * r.userData.s); r.material.opacity = .42 * (1 - t) * (1 - t); }
  for (const f of fireballs) if (f.visible) {
    const t = (f.userData.t += dt / .28);
    if (t >= 1) { f.visible = false; continue; }
    f.scale.setScalar((.3 + 2.1 * Math.sqrt(t)) * f.userData.s); f.material.opacity = .85 * (1 - t) * (1 - t);
  }
}

// ───────────────────────── viewmodels (hammer, rocket launcher, hands, shotgun)
export const hammer = new THREE.Group();
hammer.add(new THREE.Mesh(voxGeo(.016, [0x8a5a2b, 0x6b4420, 0x2b2f35, 0x6b7078, 0x3a3d42, 0x9aa0a8], [
  [-1, 0, -1, 2, 48, 2, 1],    // hickory shaft (0..0.768 m, handle-bottom pivot at y=0)
  [-2, 0, -2, 4, 2, 4, 2],     // pommel cap
  [-2, 3, -2, 4, 13, 4, 3],    // dark rubber grip wrap
  [-2, 40, -2, 4, 4, 4, 5],    // steel neck collar below head
  [-4, 43, -9, 8, 8, 18, 4],   // forged steel sledge head
  [-5, 45, -4, 10, 4, 8, 5],   // reinforced center band
  [-3, 44, -10, 6, 6, 1, 6],   // front striking face
  [-3, 44, 9, 6, 6, 1, 6],     // rear striking face
  [-1, 51, -2, 2, 1, 4, 5],    // top wedge tang
], 0, 0, 0), VOXM));
hammer.position.set(.36, -.7, -.78); vmScene.add(hammer);

export const gun = new THREE.Group();
{
  const body = new THREE.Mesh(voxGeo(.016, [0x3d463b, 0x33373d, 0x1c1e22, 0x565c64, 0xff7a1a, 0xd8a628], [
    [-3, -3, -28, 6, 6, 56, 1],   // main launch tube
    [-4, -2, -28, 8, 4, 56, 1],   // octagonal side flats
    [-2, -4, -28, 4, 8, 56, 1],   // octagonal top/bottom flats
    [-4, -4, -29, 8, 8, 4, 2],    // flared muzzle shroud
    [-2, -2, -29, 4, 4, 2, 3],    // dark muzzle bore
    [-4, -4, 24, 8, 8, 5, 2],     // rear exhaust bell
    [-2, -2, 28, 4, 4, 1, 3],     // rear venturi bore
    [-4, -4, -18, 8, 8, 3, 2],    // front reinforcing band
    [-4, -4, -14, 8, 8, 2, 6],    // amber hazard stripe
    [-4, -4, 6, 8, 8, 3, 2],      // rear reinforcing band
    [-1, -13, 5, 2, 9, 4, 2],     // rear pistol grip
    [-1, -7, 1, 2, 2, 4, 3],      // trigger guard
    [-1, -10, -14, 2, 6, 3, 2],   // forward support grip
    [-1, 4, -12, 2, 2, 12, 4],    // top optic rail
    [-1, 6, -10, 2, 3, 7, 5],     // bright orange sight block
  ], 0, 0, 0), VOXM);
  const sightPip = new THREE.Mesh(new THREE.BoxGeometry(.016, .016, .016), new THREE.MeshBasicMaterial({ color: 0xff9a3a }));
  sightPip.position.set(0, .12, -.11);
  gun.add(body, sightPip);
}
gun.position.set(.3, -.26, -.62); gun.visible = false; vmScene.add(gun);

export const hands = new THREE.Group(), palmMat = new THREE.MeshBasicMaterial({ color: 0x1c5d78 }), orb = new THREE.Group();
{
  const glove = new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: .6, metalness: .2 });
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(.075, .075, .42), glove); arm.position.set(s * .245, -.3, -.4); arm.rotation.set(.3, s * .16, 0);
    const palm = new THREE.Mesh(new THREE.BoxGeometry(.09, .09, .05), glove); palm.position.set(s * .21, -.238, -.6);
    const core = new THREE.Mesh(new THREE.BoxGeometry(.045, .045, .02), palmMat); core.position.set(s * .21, -.238, -.63);
    hands.add(arm, palm, core);
  }
  orb.add(new THREE.Mesh(new THREE.SphereGeometry(.045, 16, 12), new THREE.MeshBasicMaterial({ color: 0x000000 })), new THREE.Mesh(new THREE.TorusGeometry(.062, .006, 6, 28), new THREE.MeshBasicMaterial({ color: 0xffb060 })));
  orb.position.set(0, -.2, -.6); hands.add(orb);
}
hands.visible = false; vmScene.add(hands);

export const sgun = new THREE.Group();
export const sgunPump = new THREE.Mesh(voxGeo(.016, [0x7a4a24], [[-2, -2, -24, 4, 3, 10, 1]]), VOXM);
sgun.add(new THREE.Mesh(voxGeo(.016, [0x3a3f46, 0x2b2f35, 0x7a4a24, 0x1c1e22, 0xf2c230], [[-1, 1, -34, 2, 2, 34, 2], [-1, -1, -30, 2, 2, 28, 4], [-2, -2, 0, 4, 5, 10, 1], [-1, -3, 10, 2, 4, 8, 3], [-1, -5, 16, 2, 4, 8, 3], [-1, -4, 3, 2, 2, 4, 4], [-1, 3, -33, 2, 1, 1, 5]]), VOXM), sgunPump);
sgun.visible = false; vmScene.add(sgun);

export const mgun = new THREE.Group();
const MGP = [0x2b2f35, 0x3a3f46, 0x1c1e22, 0x5a4a32, 0xf2c230, 0x6b7078, 0x4d5638, 0xb8902c];
mgun.add(new THREE.Mesh(voxGeo(.016, MGP, [
  [-2, -2, -8, 4, 5, 26, 1],     // receiver
  [-2, 3, -6, 4, 1, 16, 6],      // feed cover
  [-2, 4, 9, 1, 2, 1, 3], [1, 4, 9, 1, 2, 1, 3],   // rear sight: two posts with a notch between
  [-1, -1, -40, 2, 2, 32, 3],    // barrel
  [-2, -2, -30, 4, 4, 3, 2], [-2, -2, -25, 4, 4, 3, 2], [-2, -2, -20, 4, 4, 3, 2], [-2, -2, -15, 4, 4, 7, 2],   // cooling shroud, in rings
  [-1, -1, -44, 2, 2, 4, 6], [-2, -1, -43, 4, 2, 2, 6],   // flash hider
  [-1, 1, -31, 2, 4, 1, 3], [-1, 5, -31, 2, 1, 1, 5],     // front sight and its bead
  [-2, -3, -38, 1, 1, 14, 6], [1, -3, -38, 1, 1, 14, 6],  // bipod, folded back
  [-1, -8, 8, 2, 7, 4, 4],       // pistol grip
  [-1, -4, 2, 2, 2, 6, 3],       // trigger guard
  [-2, -3, 18, 4, 4, 14, 4], [-2, -7, 28, 4, 4, 4, 4],    // stock, below the line of the sights
  [-9, -8, -4, 7, 7, 9, 7], [-9, -1, -3, 7, 1, 7, 6],     // ammunition box on the left, and its lid
]), VOXM));
const mgBelt = new THREE.Mesh(voxGeo(.016, MGP, [[-7, 0, -1, 1, 1, 4, 8], [-6, 1, -1, 1, 1, 4, 8], [-5, 1, -1, 1, 1, 4, 8], [-4, 2, -1, 1, 1, 4, 8], [-3, 2, -1, 1, 1, 4, 8]]), VOXM);   // the belt, up out of the box and into the feed
const mgBolt = new THREE.Mesh(voxGeo(.016, MGP, [[2, 0, -4, 2, 1, 3, 6]]), VOXM);   // the cocking handle, which runs back and forward with every round
const mgHot = new THREE.Mesh(new THREE.BoxGeometry(.042, .042, .23), new THREE.MeshBasicMaterial({ color: 0xff5a14, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));   // the barrel, glowing
mgHot.position.set(0, 0, -.59); mgun.add(mgBelt, mgBolt, mgHot);
mgun.visible = false; vmScene.add(mgun);

// What you hold to call something down. A radio with a laser clamped to its side for the airstrike and the nuke (the
// nuke's has a guarded red switch on top), a slate with a dish for the orbital beam, and for the meteors a shard of
// something from further off that hangs above the hand and turns.
const CALLP = [0x4a5236, 0x2b2f35, 0x1c1e22, 0x6b7078, 0xd23a2a, 0x38c8e8, 0xf2c230, 0x3a3f46];
export const radio = new THREE.Group(), uplink = new THREE.Group(), cosmic = new THREE.Group();
radio.add(new THREE.Mesh(voxGeo(.016, CALLP, [
  [-3, -7, -2, 6, 13, 4, 1],     // body
  [-2, 1, -3, 4, 4, 1, 3],       // speaker
  [-2, -5, -3, 4, 4, 1, 2],      // keypad
  [-3, 6, -2, 2, 1, 4, 4],       // top plate
  [1, 6, -1, 1, 12, 1, 3],       // aerial
  [3, -2, -9, 2, 2, 11, 2],      // the laser, clamped along its side
  [3, -2, -10, 2, 2, 1, 5],      // its lens
  [-4, -4, -1, 1, 6, 2, 4],      // talk bar
]), VOXM));
const radioKey = new THREE.Mesh(voxGeo(.016, CALLP, [[-3, 6, -2, 4, 2, 4, 7], [-2, 8, -1, 2, 1, 2, 5]]), VOXM);   // the nuke's guarded switch
radio.add(radioKey);
uplink.add(new THREE.Mesh(voxGeo(.016, CALLP, [
  [-7, -1, -5, 14, 2, 10, 2],    // slate
  [-6, 1, -4, 12, 1, 8, 3],      // screen surround
  [-5, 1, -3, 10, 1, 6, 6],      // screen
  [-9, -2, -2, 2, 3, 4, 8], [7, -2, -2, 2, 3, 4, 8],   // grips
  [4, 2, -7, 1, 5, 1, 4],        // mast
  [2, 7, -8, 5, 3, 1, 4], [3, 6, -9, 3, 5, 1, 4],      // dish
]), VOXM));
const cosmicCore = new THREE.Mesh(new THREE.OctahedronGeometry(.045, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, .7, 2.4), toneMapped: false }));
const cosmicHalo = new THREE.Mesh(new THREE.OctahedronGeometry(.075, 0), new THREE.MeshBasicMaterial({ color: 0x9a4dff, transparent: true, opacity: .28, blending: THREE.AdditiveBlending, depthWrite: false }));
const shardG = voxGeo(.012, [0x6a3fd0, 0xc9a2ff, 0x2a1a5a], [[-1, -2, -1, 2, 4, 2, 1], [0, 2, 0, 1, 1, 1, 2], [-1, -3, 0, 1, 1, 1, 3]]);
const cosmicShards = [0, 1, 2, 3].map(() => new THREE.Mesh(shardG, VOXM));
cosmic.add(cosmicCore, cosmicHalo, ...cosmicShards);
radio.visible = uplink.visible = cosmic.visible = false; vmScene.add(radio, uplink, cosmic);
// Where a call-in will land: a thin beam from what you hold to the spot, a point of light on it, and a ring as wide as
// what will arrive. Each has its own colour.
const SIGHT = { 2: [0xff2a1a, 6], 3: [0xb060ff, 12], 4: [0x40c8ff, 1.6], 5: [0xffb020, 28], 6: [0x8a50ff, 7] };
for (const p of POWERS) SIGHT[p.w] = p.sight;
const sightM = new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
const sightBeam = new THREE.Mesh(new THREE.BoxGeometry(.012, .012, 1).translate(0, 0, .5), sightM), sightDot = new THREE.Mesh(new THREE.SphereGeometry(.09, 8, 6), sightM), sightRing = new THREE.Mesh(new THREE.RingGeometry(.94, 1, 40).rotateX(-Math.PI / 2), sightM);
sightBeam.visible = sightDot.visible = sightRing.visible = false; scene.add(sightBeam, sightDot, sightRing);

// the flash at the muzzle of whatever was just fired, and the light it throws on the world for the same instant
export const mzFlash = new THREE.Group(), muzzleLight = new THREE.PointLight(0xffb860, 0, 18, 2);
{
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.1, .9), toneMapped: false, transparent: true, opacity: .9, depthWrite: false });
  mzFlash.add(new THREE.Mesh(new THREE.BoxGeometry(.11, .11, .03), m), new THREE.Mesh(new THREE.BoxGeometry(.21, .035, .03), m), new THREE.Mesh(new THREE.BoxGeometry(.035, .21, .03), m), new THREE.Mesh(new THREE.BoxGeometry(.05, .05, .16), m));
}
mzFlash.visible = false; vmScene.add(mzFlash); scene.add(muzzleLight);
export const torch = new THREE.SpotLight(0xfff0d0, 0, 48, .5, .6, 1.5);   // a hand torch: it points where you look, on foot, when S.torch is set
scene.add(torch, torch.target);
function muzzle(x, y, z, s) { mzFlash.position.set(x, y, z); mzFlash.rotation.z = Math.random() * 6.283; mzFlash.scale.setScalar(s * (.8 + Math.random() * .5)); S.flashT = .05; muzzleLight.position.copy(camera.position).addScaledVector(aimD, .8); }

export function updateSwing(dt) {
  let a = -.3;
  if (S.swing) {
    const t = (S.swing.t += dt / S.swing.dur);
    if (t < .3) a = lerp(-.3, .8, ease(t / .3)); else if (t < .5) a = lerp(.8, -1.5, ((t - .3) / .2) ** 2); else a = lerp(-1.5, -.3, ease(Math.min(1, (t - .5) / .5)));
    if (!S.swing.hit && t >= .48) { S.swing.hit = true; strike(S.swing.heavy); }
    if (t >= 1) S.swing = null;
  }
  if (S.drawT > 0) S.drawT = Math.max(0, S.drawT - dt);
  const dip = (S.drawT / .2) ** 2 * .32, q = Math.max(dt, .001), az = S.adsT;   // az: how far up to the eye what you hold is   // a weapon comes up from below as it is drawn, and trails a little behind a turning view
  swX += (clampv((pl.yaw - swY0) / q * .012, -.05, .05) - swX) * Math.min(1, dt * 9); swV += (clampv((swP0 - pl.pitch) / q * .012, -.04, .04) - swV) * Math.min(1, dt * 9); swY0 = pl.yaw; swP0 = pl.pitch;
  const bob = Math.sin(S.walkT * 9) * .012 * Math.min(1, Math.hypot(pl.vx, pl.vz) / 4) - dip;
  hammer.position.y = -.7 + bob; hammer.rotation.set(a, .15, -.18);
  hammer.visible = S.weapon === 0; gun.visible = S.weapon === 1 || S.weapon === 9; gun.position.set((.3 + swX) * (1 - az), lerp(-.26, -.125, az) + (bob + swV) * (1 - az), lerp(-.62, -.5, az) + S.recoil * .12); gun.rotation.x = S.recoil * .14;
  hands.visible = S.weapon === 6 || S.weapon === 7 || S.weapon === 14 || S.weapon === 15; hands.position.set(0, bob + .03 * az, S.recoil * .1 - .06 * az);
  radio.visible = S.weapon === 2 || S.weapon === 5 || S.weapon === 13; radioKey.visible = S.weapon === 5; radio.position.set(lerp(.24, .15, az) + swX, lerp(-.2, -.1, az) + bob + swV, lerp(-.5, -.44, az) + S.recoil * .04); radio.rotation.set(.12, -.2 * (1 - az), .06);
  uplink.visible = S.weapon === 4 || S.weapon === 11 || S.weapon === 12; uplink.position.set(lerp(.15, .08, az) + swX, lerp(-.16, -.11, az) + bob + swV, -.46); uplink.rotation.set(.55 - .2 * az, -.15, 0);
  const ct = performance.now() * .001; cosmic.visible = S.weapon === 3; cosmic.position.set(lerp(.22, .1, az) + swX, lerp(-.1, -.03, az) + bob + swV + Math.sin(ct * 2) * .008, -.55);
  cosmicCore.rotation.set(ct * 1.3, ct * 1.7, 0); cosmicHalo.rotation.set(-ct, ct * .6, 0); cosmicHalo.scale.setScalar(1 + .12 * Math.sin(ct * 5) + S.recoil * .5);
  for (let k = 0; k < 4; k++) { const a = ct * 1.6 + k * 1.5708; cosmicShards[k].position.set(Math.cos(a) * .1, Math.sin(a * 1.3) * .03, Math.sin(a) * .1); cosmicShards[k].rotation.set(a, a * 2, 0); }
  const cyc = clampv(cool[10] / CD[10], 0, 1);   // 1 as a round goes, 0 when the next is due
  mgun.visible = S.weapon === 10; mgun.position.set((.22 + swX) * (1 - az), lerp(-.2, -.088, az) + (bob + swV) * (1 - az), lerp(-.4, -.52, az) + S.recoil * .05); mgun.rotation.set(S.recoil * .04, 0, Math.sin(performance.now() * .09) * .012 * S.recoil);
  mgBolt.position.z = Math.sin(cyc * Math.PI) * .05; mgBelt.position.x = cyc * .016; mgHot.material.opacity = Math.max(0, S.heat - .35) * 1.3;
  const pump = cool[8] / CD[8]; sgun.visible = S.weapon === 8; sgun.position.set((.25 + swX) * (1 - az), lerp(-.23, -.115, az) + (bob + swV) * (1 - az), lerp(-.42, -.46, az) + S.recoil * .1); sgun.rotation.x = S.recoil * .16; sgunPump.position.z = pump > .2 && pump < .7 ? .07 * Math.sin((pump - .2) * 6.283) : 0; orb.visible = S.weapon === 6 && cool[6] <= 0 && !hole.on; orb.rotation.set(1.2, S.walkT, performance.now() * .004);
}

// ───────────────────────── long-range aim & soldier/vehicle ray intersection
export const aimP = new THREE.Vector3(), aimD = new THREE.Vector3();
let foeI = -1, foeY = 0;   // who the last ray met, and for a soldier the height on him it counts as

// Where a round meets a soldier: his legs, his trunk with the arms at its sides, and his head in its helmet, each a
// little fuller than it is drawn. One who is kneeling sits a third of a metre lower on folded legs. Gives how far along
// the ray it lands, or -1, and leaves in manY the height from his feet that the wound logic should take it at.
export let manY = 0;
export function manRay(px, py, pz, kn, ox, oy, oz, dx, dy, dz, maxT) {
  const lx = ox - px, lz = oz - pz, a = dx * dx + dz * dz, b = lx * dx + lz * dz, c0 = lx * lx + lz * lz, drop = kn ? .32 : 0; let best = -1;
  const cyl = (lo, hi, r, zone) => {
    const c = c0 - r * r, disc = b * b - a * c; if (disc < 0) return;
    let t = Math.max(0, (-b - Math.sqrt(disc)) / a), y = oy + dy * t - py;
    if (y > hi && dy < 0) { t = (py + hi - oy) / dy; y = hi; } else if (y < lo && dy > 0) { t = (py + lo - oy) / dy; y = lo; }   // in through the top of it, or the bottom
    if (y < lo - 1e-6 || y > hi + 1e-6 || t > maxT || (best >= 0 && t >= best)) return;
    const ex = lx + dx * t, ez = lz + dz * t; if (ex * ex + ez * ez > r * r + 1e-6) return;
    best = t; manY = zone ? clampv(y + drop, .8, 1.41) : Math.min(y, .79);
  };
  if (a > 1e-6) { if (kn) cyl(0, .5, .3, 0); else cyl(0, .82, .23, 0); cyl(.8 - drop, 1.44 - drop, .3, 1); }
  const hy = py + 1.6 - drop - oy, m = lx * dx - hy * dy + lz * dz, hc = c0 + hy * hy - .0529, hd = m * m - hc;   // the head: a ball 23 cm across its middle
  if (hd >= 0) { const t = Math.max(0, -m - Math.sqrt(hd)); if (t <= maxT && (best < 0 || t < best) && (-m + Math.sqrt(hd)) >= 0) { best = t; manY = 1.5; } }
  return best;
}

export function foeRayT(ox, oy, oz, dx, dy, dz, maxT) {
  const { npcN, nP, vehicles, low, nK } = hooks.getCombat();
  let t = maxT, hit = false; foeI = -1; const h2 = dx * dx + dz * dz;
  if (!low) for (let i = 0; i < npcN; i++) { const q = i * NS, u = manRay(nP[q], nP[q + 1], nP[q + 2], nK && nK[i], ox, oy, oz, dx, dy, dz, t); if (u >= 0) { t = u; foeI = i; hit = true; foeY = manY; } }
  else if (h2 > 1e-4) for (let i = 0; i < npcN; i++) {
    const q = i * NS, u = ((nP[q] - ox) * dx + (nP[q + 2] - oz) * dz) / h2; if (u < 0 || u > t) continue;
    const ex = ox + dx * u - nP[q], ez = oz + dz * u - nP[q + 2], ey = oy + dy * u - nP[q + 1];
    if (ex * ex + ez * ez < .2 && ey > -.1 && ey < (low && nP[q + 14] & 3 ? 1.15 : 1.9)) { t = u; foeI = i; hit = true; }
  }
  for (const V of vehicles) if (V.hp > 0) {
    const q = V.g.position, cx = q.x - ox, cy = q.y + 1 - oy, cz = q.z - oz, u = cx * dx + cy * dy + cz * dz, d2 = cx * cx + cy * cy + cz * cz - u * u;
    if (u > 0 && d2 < 2.4) { const e = u - Math.sqrt(2.4 - d2); if (e < t) { t = Math.max(0, e); foeI = -1; hit = true; } }
  }
  return hit ? t : -1;
}

export function foeLine(ox, oy, oz, dx, dy, dz, far, r) {
  const { npcN, nP, vehicles, low } = hooks.getCombat();
  const h2 = dx * dx + dz * dz, r2 = r * r;
  if (h2 > 1e-4) for (let i = npcN - 1; i >= 0; i--) {
    const q = i * NS, u = clampv(((nP[q] - ox) * dx + (nP[q + 2] - oz) * dz) / h2, 0, far), ex = ox + dx * u - nP[q], ez = oz + dz * u - nP[q + 2], ey = oy + dy * u - nP[q + 1];
    if (ex * ex + ez * ez < r2 && ey > -r && ey < (low && nP[q + 14] & 3 ? 1.05 : 1.8) + r) hooks.npcKill(i, dx, dz, .7, 3, ex, ey, ez);
  }
  for (const V of vehicles) if (V.hp > 0 && V.hitT <= 0) {
    const q = V.g.position, cx = q.x - ox, cy = q.y + 1 - oy, cz = q.z - oz, u = clampv(cx * dx + cy * dy + cz * dz, 0, far);
    if ((cx - dx * u) ** 2 + (cy - dy * u) ** 2 + (cz - dz * u) ** 2 < (r + 1.3) ** 2) { V.hitT = .25; if (--V.hp <= 0) hooks.vehDie(V); }
  }
}

export function aim(maxT, at) {   // at: a point on the screen to aim through instead of its centre, as [x, y] from -1 to 1
  if (at) aimD.set(at[0], at[1], .5).unproject(camera).sub(camera.position).normalize(); else camera.getWorldDirection(aimD); const o = camera.position; let t = rayLong(o.x, o.y, o.z, aimD.x, aimD.y, aimD.z, maxT);
  const { npcN, vehicles } = hooks.getCombat();
  if (npcN || vehicles.length) { const f = foeRayT(o.x, o.y, o.z, aimD.x, aimD.y, aimD.z, t < 0 ? maxT : t); if (f >= 0) t = f; }
  aimP.copy(o).addScaledVector(aimD, t < 0 ? maxT : t); return t;
}

// ───────────────────────── projectiles
export const shots = [];
const rocketGeo = new THREE.CylinderGeometry(.11, .15, 1.3, 6).rotateX(Math.PI / 2);
const bombGeo = new THREE.CapsuleGeometry(.3, 1, 3, 8).rotateX(Math.PI / 2);
const rockGeo = new THREE.IcosahedronGeometry(1, 0);
const shellMat = new THREE.MeshStandardMaterial({ color: 0x30343a, roughness: .5, metalness: .3 });

export function shoot(k, x, y, z, vx, vy, vz, s, home) {
  const m = new THREE.Mesh(k === 2 || k === 4 ? rockGeo : k ? bombGeo : rocketGeo, k === 2 ? hotMat : k === 4 ? hole.core.material : shellMat);
  m.position.set(x, y, z); if (k === 2) m.scale.setScalar(.45 * s); else if (k === 3) m.scale.setScalar(2.4); else if (k === 4) m.scale.setScalar(.36); else if (k >= 5) m.scale.setScalar(k === 5 ? .7 : k === 8 ? .2 : .32);
  scene.add(m); shots.push({ k, m, v: new THREE.Vector3(vx, vy, vz), s, home, t: 0 });
}

export function stepShots(dt) {
  const { npcN, vehicles, flares } = hooks.getCombat();
  const jet = hooks.getJet();
  for (let i = shots.length - 1; i >= 0; i--) {
    const sh = shots[i], p = sh.m.position, v = sh.v; sh.t += dt;
    if (sh.k === 1 || sh.k === 3 || sh.k > 6) { v.y -= G * dt; if (sh.k === 3) { const e = Math.exp(-1.1 * dt); v.x *= e; v.z *= e; } }
    else if (sh.home) {
      const sp = v.length(); tv.copy(sh.home).sub(p); const d = tv.length();
      if (d < 7) sh.home = null; else v.lerp(tv.multiplyScalar(sp / d), 1 - Math.exp(-5 * dt)).setLength(sp);
    }
    if (sh.k === 5) {
      if (!sh.decoy) for (const f of flares) if (f.p.distanceToSquared(p) < 10000 && Math.random() < 5 * dt) { sh.decoy = f; break; }
      const tg = sh.decoy ? sh.decoy.p : hooks.heroPos(_hq), ms = Math.min(84, v.length() + 60 * dt); tv.copy(tg).sub(p); const md = tv.length();
      v.lerp(tv.multiplyScalar(ms / md), 1 - Math.exp(-1.5 * dt)).setLength(ms);
      if (!sh.decoy && S.mode === 'jet') hero.lockT = Math.max(hero.lockT, .3);
      if (md < 5 || sh.t > 9) { scene.remove(sh.m); shots.splice(i, 1); burst(p.x, p.y, p.z, 1.2); boom(.6, 700, .5, p, 0.03); if (md < 5 && !sh.decoy) hooks.hurt(20, p.x, p.z); continue; }
    } else if (sh.k === 6 && sh.t >= sh.fuse) {
      scene.remove(sh.m); shots.splice(i, 1); burst(p.x, p.y, p.z, .6); boom(.25, 900, .25, p, 0.03); if (S.mode === 'jet' && jet && p.distanceTo(jet.pos) < 8) hooks.hurt(3, p.x, p.z); continue;
    }
    const sp = v.length(), len = sp * dt, dx = v.x / sp, dy = v.y / sp, dz = v.z / sp;
    let t = raycast(p.x, p.y, p.z, dx, dy, dz, len);
    if (t < 0) { const x = p.x + dx * len, y = p.y + dy * len, z = p.z + dz * len; if (sh.t > 14 || skyHit(x, y, z) || hooks.titanTouch(x, y, z)) t = len; }
    if (sh.k < 3 && (npcN || vehicles.length)) { const f = foeRayT(p.x, p.y, p.z, dx, dy, dz, t < 0 ? len : t); if (f >= 0) t = f + .1; }
    if (t >= 0) {
      const x = p.x + dx * (t - .1), y = Math.max(.3, p.y + dy * (t - .1)), z = p.z + dz * (t - .1);
      scene.remove(sh.m); shots.splice(i, 1);
      if (sh.k === 3) nukeDetonate(x, Math.max(y, 2), z);
      else if (sh.k === 4) holeOpen(x - dx * 1.4, Math.max(3, y - dy * 1.4), z - dz * 1.4);
      else {
        explode(x, y, z, sh.s);
        if (sh.k === 2) { damageSphere(x + dx * 2 * sh.s, Math.max(.3, y + dy * 2 * sh.s), z + dz * 2 * sh.s, 1.3 * sh.s, 1100, dx, dy, dz, 3); if (fires.length < 40) fires.push([x, y, z, 8 + Math.random() * 8, 1.6]); }
      }
      continue;
    }
    p.x += dx * len; p.y += dy * len; p.z += dz * len; tv.copy(p).add(v); sh.m.lookAt(tv);
    if (sh.k === 0) fx(p.x, p.y, p.z, -dx * 4, -dy * 4 + .3, -dz * 4, .8, .9, .8, .6);
    else if (sh.k === 2) fx(p.x, p.y, p.z, (Math.random() - .5) * 3, (Math.random() - .5) * 3, (Math.random() - .5) * 3, 1.5 * sh.s, 1.1, 1, 1);
    else if (sh.k === 4) fx(p.x, p.y, p.z, 0, 0, 0, 1.2, .3, .95, 0);
    else if (sh.k === 5) fx(p.x, p.y, p.z, 0, .3, 0, 1, .9, .75, .5);
  }
}

// ───────────────────────── weapons
const beam = new THREE.Group(), beamLight = new THREE.PointLight(0x66c8ff, 0, 60, 2);
export const flyby = [];
beam.add(rayMesh(.28, 0xffffff, 1), rayMesh(.8, 0x58c8ff, .5), rayMesh(1.7, 0x2a7dff, .18)); beam.scale.y = 500; beam.visible = false; scene.add(beam, beamLight);

export function fire() {
  if (cool[S.weapon] > 0 || S.weapon === 7 || S.weapon === 9 || mission.dc) return;
  cool[S.weapon] = CD[S.weapon] + (S.weapon === 10 ? Math.max(-.05, cool[10]) : 0);   // the machine gun carries what was left of the last wait, so its rate holds whatever the frames do
  const t = aim(500), d = aimD, o = camera.position;
  if (S.weapon === 1) {
    if (mission.on && mission.ammo >= 0) { if (!mission.ammo) { hooks.say('NONE LEFT', 1); return; } mission.ammo--; }
    tv.set(1, 0, 0).applyQuaternion(camera.quaternion);
    const sx = .3 * (1 - .7 * S.adsT), mx = o.x + d.x * .9 + tv.x * sx, my = o.y + d.y * .9 - .22 + .1 * S.adsT, mz = o.z + d.z * .9 + tv.z * sx;
    shoot(0, mx, my, mz, d.x * 60, d.y * 60, d.z * 60, 1.7, t >= 0 ? aimP.clone() : null);
    for (let k = 0; k < 3; k++) fx(mx, my, mz, d.x * (6 + k * 4), d.y * (6 + k * 4) + .4, d.z * (6 + k * 4), .55 - k * .1, .12 + k * .03, 1, .4);
    if (!sample('rocket', .6)) { boom(.5, 900, .5); tone('sawtooth', 300, 60, .5, .1); } S.shake = Math.min(.06, S.shake + .02); S.recoil = 1; hooks.npcHear(pl.x, pl.z, 45);
  } else if (S.weapon === 8) shotgun();
  else if (S.weapon === 10) machineGun();
  else if (t < 0) { cool[S.weapon] = 0; hooks.say('NO TARGET', 1); }
  else if (S.weapon >= 11) { if (firePower(S.weapon, aimP, d, S.adsT > .5 ? 1 : .5)) { S.recoil = .9; hooks.npcHear(pl.x, pl.z, 60); } else { cool[S.weapon] = 0; hooks.say('NOTHING TO CUT', 1); } }
  else if (S.weapon === 2) { airstrike(aimP.x, aimP.z, d.x, d.z); S.recoil = .8; }
  else if (S.weapon === 3) { meteors(aimP.x, aimP.z); S.recoil = 1.2; }
  else if (S.weapon === 5) { nukeCall(aimP.x, aimP.z); S.recoil = .8; }
  else if (S.weapon === 6) {
    if (hole.on) { cool[6] = 0; hooks.say('SINGULARITY STILL OPEN', 1); }
    else { shoot(4, o.x + d.x * .9, o.y + d.y * .9 - .2, o.z + d.z * .9, d.x * 44, d.y * 44, d.z * 44, 1); if (!sample('launch', .7)) { tone('sine', 520, 90, .6, .09); boom(.4, 500, .4); } S.recoil = 1; }
  }
}

export function shotgun() {
  const { npcN, nP, vehicles, nK } = hooks.getCombat();
  const o = camera.position, hits = new Map(); camera.getWorldDirection(aimD);
  tv.set(1, 0, 0).applyQuaternion(camera.quaternion); tv2.set(0, 1, 0).applyQuaternion(camera.quaternion);
  const gx = .22 * (1 - S.adsT), gy = .14 - .06 * S.adsT, mx = o.x + aimD.x * .9 + tv.x * gx - tv2.x * gy, my = o.y + aimD.y * .9 + tv.y * gx - tv2.y * gy, mz = o.z + aimD.z * .9 + tv.z * gx - tv2.z * gy;
  for (let k = 0; k < 9; k++) {
    const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * .04 * (1 - .3 * S.adsT), su = Math.cos(a) * r, sv = Math.sin(a) * r;
    let dx = aimD.x + tv.x * su + tv2.x * sv, dy = aimD.y + tv.y * su + tv2.y * sv, dz = aimD.z + tv.z * su + tv2.z * sv; const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
    let t = rayLong(o.x, o.y, o.z, dx, dy, dz, 45), wall = t >= 0, who = -1, hx = 0, hy = 0, hz = 0; if (t < 0) t = 45;
    const tg = dy < -.001 ? (.02 - o.y) / dy : 1e9; let ground = tg < t; if (ground) { t = tg; wall = false; }
    const h2 = dx * dx + dz * dz;
    if (!mission.zom) for (let i = 0; i < npcN; i++) { const q = i * NS, u = manRay(nP[q], nP[q + 1], nP[q + 2], nK && nK[i], o.x, o.y, o.z, dx, dy, dz, t); if (u >= 0) { t = u; who = i; wall = false; hx = o.x + dx * u - nP[q]; hy = manY; hz = o.z + dz * u - nP[q + 2]; } }
    else if (h2 > 1e-4) for (let i = 0; i < npcN; i++) {
      const q = i * NS, u = ((nP[q] - o.x) * dx + (nP[q + 2] - o.z) * dz) / h2; if (u < 0 || u > t) continue;
      const ex = o.x + dx * u - nP[q], ez = o.z + dz * u - nP[q + 2], ey = o.y + dy * u - nP[q + 1];
      if (ex * ex + ez * ez < .2 && ey > -.1 && ey < (mission.zom && nP[q + 14] & 3 ? 1.15 : 1.9)) { t = u; who = i; wall = false; hx = ex; hy = ey; hz = ez; }
    }
    const fm = hooks.mateRay(o.x, o.y, o.z, dx, dy, dz, t); if (fm >= 0) { t = fm; who = -1; wall = ground = false; hooks.mateShot(t < 20 ? 28 : 14, dx, dz); }   // one of your own in the way stops the pellet
    if (who >= 0) { const h = hits.get(who) || [0, 0, 0, 0, 0]; h[0] += t < 20 ? 2 : 1; h[1]++; h[2] += hx; h[3] += hy; h[4] += hz; hits.set(who, h); }   // weight, pellets, and where they landed on him
    else if (wall) { const x = o.x + dx * t, y = o.y + dy * t, z = o.z + dz * t; if (k % 3 === 0) { const m = matAt(x + dx * HALF, y + dy * HALF, z + dz * HALF); damageSphere(x, y, z, .38, 260, dx, dy, dz, 1.2); puff(x, y, z, 2, .2, .7); landed(m, x, y, z, t); } fx(x, y, z, (Math.random() - .5) * 4, 1 + Math.random() * 3, (Math.random() - .5) * 4, .22, .3, 1, -9); }
    else if (ground && who < 0 && k % 2 === 0) dirt(o.x + dx * t, o.z + dz * t, t);
    tracer(mx, my, mz, dx, dy, dz, t, .022, 230, 5);
  }
  for (const i of [...hits.keys()].filter(i => hits.get(i)[0] > 1).sort((a, b) => b - a)) { const h = hits.get(i); hooks.npcKill(i, aimD.x, aimD.z, 1.4, 3, h[2] / h[1], h[3] / h[1], h[4] / h[1]); hitTick(); }
  for (const V of vehicles) if (V.hp > 0 && !V.tank && V.hitT <= 0) {
    const q = V.g.position, u = (q.x - o.x) * aimD.x + (q.y + 1 - o.y) * aimD.y + (q.z - o.z) * aimD.z;
    if (u > 0 && u < 30 && Math.hypot(o.x + aimD.x * u - q.x, o.y + aimD.y * u - q.y - 1, o.z + aimD.z * u - q.z) < 1.4) { V.hitT = .25; if (--V.hp <= 0) hooks.vehDie(V); }
  }
  for (let k = 0; k < 3; k++) fx(mx, my, mz, aimD.x * (5 + k * 4), aimD.y * (5 + k * 4) + .5, aimD.z * (5 + k * 4), .5 - k * .1, .1 + k * .03, 1, .3);
  muzzle(.25 * (1 - S.adsT), -.2 + .09 * S.adsT, -.98, 1.5 - .4 * S.adsT); emit(mx - aimD.x * .4, my, mz - aimD.z * .4, tv.x * 2.4 + Math.random() - .5, 2.2 + Math.random(), tv.z * 2.4 + Math.random() - .5, .7, .1, .08, .22, false);
  if (!sample('shotgun', .8)) { boom(.9, 650, .22); tone('square', 150, 55, .12, .1); } later(.3, () => { if (!sample('pump', .5, null, 0, 1, 0, true)) { tone('square', 900, 520, .03, .03); later(.14, () => tone('square', 560, 900, .03, .03)); } });
  S.recoil = 1.5; S.shake = Math.min(.07, S.shake + .03); climb(.03, .012); hooks.npcHear(pl.x, pl.z, 45);
}

// The machine gun: held down it fires twelve rounds a second, each its own ray with a little scatter that grows as the
// gun climbs. A round wounds whoever it meets where it lands, chips whatever else it hits, and wears down a truck.
export function machineGun() {
  const { nP, vehicles } = hooks.getCombat(), o = camera.position; camera.getWorldDirection(aimD);
  tv.set(1, 0, 0).applyQuaternion(camera.quaternion); tv2.set(0, 1, 0).applyQuaternion(camera.quaternion);
  const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * .011 * (1 + S.recoil) * (1 - .6 * S.adsT), su = Math.cos(a) * r, sv = Math.sin(a) * r;
  let dx = aimD.x + tv.x * su + tv2.x * sv, dy = aimD.y + tv.y * su + tv2.y * sv, dz = aimD.z + tv.z * su + tv2.z * sv; const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
  let t = rayLong(o.x, o.y, o.z, dx, dy, dz, 120), wall = t >= 0; if (t < 0) t = 120;
  const tg = dy < -.001 ? (.02 - o.y) / dy : 1e9, ground = tg < t; if (ground) { t = tg; wall = false; }   // the ground stops a round too
  let f = foeRayT(o.x, o.y, o.z, dx, dy, dz, t); const who = foeI, fm = hooks.mateRay(o.x, o.y, o.z, dx, dy, dz, f < 0 ? t : f); if (fm >= 0) f = fm;   // one of your own in the way stops the round
  const hx = o.x + dx * (f < 0 ? t : f), hy = o.y + dy * (f < 0 ? t : f), hz = o.z + dz * (f < 0 ? t : f);
  if (fm >= 0) { t = f; hooks.mateShot(34, dx, dz); hitTick(); }
  else if (f >= 0) {
    t = f;
    if (who >= 0) { const q = who * NS; hooks.npcKill(who, dx, dz, .7, 3, hx - nP[q], mission.zom ? hy - nP[q + 1] : foeY, hz - nP[q + 2]); hitTick(); }
    else for (const V of vehicles) if (V.hp > 0 && !V.tank && (V.g.position.x - hx) ** 2 + (V.g.position.y + 1 - hy) ** 2 + (V.g.position.z - hz) ** 2 < 9) { fx(hx, hy, hz, (Math.random() - .5) * 5, 2 + Math.random() * 3, (Math.random() - .5) * 5, .25, .25, 1, -9); if ((V.hp -= .12) <= 0) hooks.vehDie(V); break; }
  } else if (wall) {
    const m = matAt(hx + dx * HALF, hy + dy * HALF, hz + dz * HALF);
    damageSphere(hx, hy, hz, .3, 170, dx, dy, dz, 1.2, true); puff(hx, hy, hz, 2, .2, .6);
    fx(hx, hy, hz, (Math.random() - .5) * 5, 1 + Math.random() * 3, (Math.random() - .5) * 5, .22, .25, 1, -9);
    landed(m, hx, hy, hz, t);
  } else if (ground) dirt(hx, hz, t);
  const sx = .2 * (1 - S.adsT), sy = .15 - .07 * S.adsT, mx = o.x + aimD.x * .9 + tv.x * sx - tv2.x * sy, my = o.y + aimD.y * .9 + tv.y * sx - tv2.y * sy, mz = o.z + aimD.z * .9 + tv.z * sx - tv2.z * sy, e = Math.hypot(hx - mx, hy - my, hz - mz) || 1;
  tracer(mx, my, mz, (hx - mx) / e, (hy - my) / e, (hz - mz) / e, e, .04);
  emit(mx - aimD.x * .45, my, mz - aimD.z * .45, tv.x * 2.6 + Math.random() - .5, 2 + Math.random() * 1.5, tv.z * 2.6 + Math.random() - .5, .85, .62, .2, .16, false);   // the spent case
  muzzle(.22 * (1 - S.adsT), -.19 + .1 * S.adsT, -1.12, 1 - .35 * S.adsT);
  if (!auto('mg2', .3, CD[10]) && !auto('mg', .3, CD[10])) { boom(.5, 1400, .08); tone('square', 110, 50, .06, .06); }
  S.heat = Math.min(1, S.heat + .04);
  S.recoil = Math.min(1.2, S.recoil + .32 * (1 - .35 * S.adsT)); S.shake = Math.min(.03, S.shake + .006); climb(.0042 * (1 - .4 * S.adsT), .0026); hooks.npcHear(pl.x, pl.z, 45);
}

export function airstrike(x, z, dx, dz) {
  const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  hooks.say('AIRSTRIKE INBOUND', 2); if (!sample('flyby', .6)) tone('sawtooth', 90, 260, 2.2, .1); later(.9, () => sample('bomb_whistle', .35));
  const j = hooks.jetModel(); j.position.set(x - dx * 300, 62, z - dz * 300); j.rotation.y = Math.atan2(-dx, -dz); scene.add(j); flyby.push({ j, dx, dz, t: 0 });
  later(1.7, () => boom(.6, 500, 2.4));
  for (let k = 0; k < 9; k++) later(1.9 + k * .05, () => shoot(1, x + dx * (k * 4.2 - 20), 60, z + dz * (k * 4.2 - 20), dx * 8.06, -12, dz * 8.06, 2.3));
}

export function meteors(x, z) {
  hooks.say('METEOR SHOWER', 2);
  for (let k = 0; k < 14; k++) later(.4 + k * .23 + Math.random() * .1, () => {
    const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 12, tx = x + Math.cos(a) * r, tz = z + Math.sin(a) * r;
    const sx = tx - 70 + Math.random() * 20, sz = tz - 45 + Math.random() * 20, l = Math.hypot(tx - sx, 150, tz - sz);
    shoot(2, sx, 150, sz, (tx - sx) / l * 80, -150 / l * 80, (tz - sz) / l * 80, 1.8 + Math.random() * 1.6);
    if (!sample('meteor', .4, null, 0, 1, 600)) tone('sine', 900, 200, 1.6, .03);
  });
}

export function nukeCall(x, z) {
  hooks.say('NUCLEAR STRIKE INBOUND', 4);
  if (!sample('nuke_siren', .5)) for (let k = 0; k < 3; k++) later(k * .9, () => tone('square', 440, 660, .7, .06));
  later(2.2, () => shoot(3, x, 190, z, 0, -40, 0, 1));
}

// ───────────────────────── hand beams
const hb = [0, 1].map(() => { const g = new THREE.Group(); g.add(rayMesh(.045, 0xffffff, 1), rayMesh(.12, 0x9af3ff, .55), rayMesh(.3, 0x2f9dff, .2)); g.visible = false; scene.add(g); return g; });
const hbLight = new THREE.PointLight(0x7fe0ff, 0, 45, 2), hbD = new THREE.Vector3();
export const hbO = [new THREE.Vector3(), new THREE.Vector3()];
scene.add(hbLight); let hbOn = false, hbT = 0, hbN = 0;
const hbTaper = new THREE.CylinderGeometry(1, .1, 1, 12, 1, true).translate(0, .5, 0);

export function handBeams(dt, w, Rr, P, skip) {
  camera.getWorldDirection(aimD); const d = aimD, o = camera.position, ox = o.x + d.x * skip, oy = o.y + d.y * skip, oz = o.z + d.z * skip;
  let t = rayLong(ox, oy, oz, d.x, d.y, d.z, 180);
  if (hooks.isTitanOn()) for (let r = 1, far = t < 0 ? 180 : t; r < far; r += 1.5) if (hooks.titanTouch(ox + d.x * r, oy + d.y * r, oz + d.z * r)) { t = r + .8; break; }
  const far = t < 0 ? 180 : t; aimP.set(ox + d.x * far, oy + d.y * far, oz + d.z * far); hbOn = true;
  for (let k = 0; k < 2; k++) {
    const g = hb[k]; hbD.copy(aimP).sub(hbO[k]); const len = hbD.length();
    g.position.copy(hbO[k]); g.quaternion.setFromUnitVectors(UP, hbD.multiplyScalar(1 / len)); g.scale.set(w, len, w); g.visible = true;
    for (const m of g.children) m.geometry = skip ? rayMesh.g : hbTaper;
  }
  hbLight.position.copy(aimP).addScaledVector(d, -.6); hbLight.intensity = t < 0 ? 0 : (260 + Math.random() * 160) * w;
  const combat = hooks.getCombat();
  if ((hbT += dt) > .04 && (combat.npcN || combat.vehicles.length)) foeLine(hbO[0].x, hbO[0].y, hbO[0].z, hbD.copy(aimP).sub(hbO[0]).normalize().x, hbD.y, hbD.z, hbO[0].distanceTo(aimP), .3 + .3 * w);
  if (t >= 0 && hbT > .04) {
    hbT = 0; const x = aimP.x, y = aimP.y, z = aimP.z;
    damageSphere(x + d.x * .35, y + d.y * .35, z + d.z * .35, Rr, P, d.x, d.y, d.z, 2);
    if (!(++hbN & 3)) for (let r = 1.1, th = 0, need = w > 2 ? 8 : 4; r <= 3.6 && th < need; r += .6) th += hooks.titanHit(x, y, z, r);
    fx(x, y, z, -d.x * 5 + (Math.random() - .5) * 7, -d.y * 5 + 2 + Math.random() * 4, -d.z * 5 + (Math.random() - .5) * 7, 1.1 * w, .4, 1, 0);
    if (Math.random() < .25) fx(x, y, z, 0, 2, 0, 2 * w, 2.2, .15, 1.2);
    S.shake = Math.min(.025, S.shake + .003);
  } else if (hbT > .04) hbT = 0;
}

let hoseN = 0;
function hose() {   // the matter hose: sand, water or lava appears above whatever is under the crosshair and falls from there; the torch sets light to timber
  const k = S.hoseKind, t = aim(16), o = camera.position, x = t < 0 ? o.x + aimD.x * 16 : aimP.x, y = t < 0 ? o.y + aimD.y * 16 : aimP.y, z = t < 0 ? o.z + aimD.z * 16 : aimP.z;
  if (k === 3) { matter.igniteNear(x, y, z, .6); fx(o.x + aimD.x, o.y + aimD.y - .25, o.z + aimD.z, aimD.x * 10, aimD.y * 10, aimD.z * 10, .5, Math.min(.5, (t < 0 ? 16 : t) / 10), 1, .4); return; }
  matter.pour(k, x - aimD.x * .3, y + (t < 0 ? 0 : 1.4), z - aimD.z * .3, k === 2 ? 2 : 4);
  if (hoseN++ & 1) {   // and a spray of it from the nozzle to there, which is only for show
    const D = t < 0 ? 16 : t, T = Math.max(.25, D / 16), c = matter.colour(k); tv.set(1, 0, 0).applyQuaternion(camera.quaternion);
    emit(o.x + aimD.x * .9 + tv.x * .3, o.y + aimD.y * .9 - .22, o.z + aimD.z * .9 + tv.z * .3, (x - o.x) / T + (Math.random() - .5), (y + .6 - o.y) / T + G * T / 2, (z - o.z) / T + (Math.random() - .5), c[0], c[1], c[2], .45, false);
  }
  if (Math.random() < .12) boom(.05, 2600, .1);
}

const crossEl = document.getElementById('cross'); let crossS = 1, smokeT = 0, beamWas = false, tickT = 0, swX = 0, swV = 0, swY0 = 0, swP0 = 0;
function climb(up, side) {   // a gun throws the view up and a little aside. What it threw up is remembered and given back once the firing stops
  if (S.view) return;
  const a = Math.min(up, 1.5 - pl.pitch); pl.pitch += a; S.kick += a; pl.yaw += (Math.random() - .5) * side;
}
function hitTick() { crossEl.classList.add('tick'); tickT = .09; }   // a small white cross for a round that found someone; a kill turns it red
function matAt(x, y, z) {   // what the block at this place is made of, or 0
  const vx = Math.floor(x * INV), vy = Math.floor(y * INV), vz = Math.floor(z * INV);
  return vx >= 0 && vx < W.NX && vy >= 0 && vy < W.yUse && vz >= 0 && vz < W.NZ ? W.mat[idx(vx, vy, vz)] : 0;
}
function landed(m, x, y, z, t) {   // the sound of a round arriving: each thing gives its own sound, quieter with distance, and now and then one off steel or an edge sings away
  const pos = { x, y, z };
  if (m) playMatImpact(m, 1, pos, Math.min(.6, 3 / (4 + t)));
  if ((m === STEEL || !m) && Math.random() < .2) sample('ric', Math.min(m ? .4 : .22, 4 / (4 + t)), pos, 0, 1, 700);
}
function dirt(x, z, t) {   // a round into the ground: a spurt of dust and a dull thud
  puff(x, .08, z, 2, .25, .7); fx(x, .08, z, (Math.random() - .5) * 3, 2 + Math.random() * 3, (Math.random() - .5) * 3, .2, .35, .15, -9);
  boom(Math.min(.1, 1 / (4 + t)), 700, .06, { x, y: 0, z }, 0);
}
export function updateWeapons(dt) {
  torch.intensity = S.torch && S.mode === 'foot' ? 130 : 0;
  if (torch.intensity) { camera.getWorldDirection(tv); torch.position.copy(camera.position).addScaledVector(tv, .2); torch.target.position.copy(camera.position).addScaledVector(tv, 6); torch.target.updateMatrixWorld(); }
  for (let i = 0; i < cool.length; i++) if (cool[i] > 0) cool[i] -= dt;
  S.recoil *= Math.exp(-9 * dt);
  const mg = S.weapon === 10 && S.mode === 'foot' && !build.on; if (S.mode !== 'foot' || build.on || !AIM[S.weapon]) S.ads = false;
  if (S.kick > 0 && !(mg && S.firing)) { const r = Math.min(S.kick, (S.kick * 7 + .02) * dt); S.kick -= r; pl.pitch -= r; }   // the view comes back down to where it was
  if (tickT > 0 && (tickT -= dt) <= 0) crossEl.classList.remove('tick');
  if (S.heat > 0) {   // the barrel cools, quicker once the firing stops, and smokes while it is hot and quiet
    S.heat = Math.max(0, S.heat - dt * (S.firing && mg ? .03 : .16));
    if (mg && !S.firing && S.heat > .3 && (smokeT -= dt) <= 0) { smokeT = .09; camera.getWorldDirection(tv); tv2.set(1, 0, 0).applyQuaternion(camera.quaternion); const sx = .2 * (1 - S.adsT); puff(camera.position.x + tv.x * .95 + tv2.x * sx, camera.position.y + tv.y * .95 - .12, camera.position.z + tv.z * .95 + tv2.z * sx, 1, .03, .1 + .14 * S.heat); }
  }
  const at = S.ads ? 1 : 0;
  if (S.adsT !== at) { S.adsT += (at - S.adsT) * Math.min(1, dt * 16); if (Math.abs(S.adsT - at) < .004) S.adsT = at; }
  const fv = 72 - (72 - (AIM[S.weapon] || 72)) * S.adsT; if (!S.cine && Math.abs(camera.fov - fv) > .01) { camera.fov = fv; camera.updateProjectionMatrix(); }   // each weapon narrows the view by its own amount
  const sg = S.mode === 'foot' && !build.on && !S.cine && !S.view && SIGHT[S.weapon];
  sightBeam.visible = !!sg; sightDot.visible = sightRing.visible = false;
  if (sg) {
    const t = aim(500), o = camera.position; tv.set(1, 0, 0).applyQuaternion(camera.quaternion); tv2.set(0, 1, 0).applyQuaternion(camera.quaternion);
    _hq.copy(o).addScaledVector(aimD, .55).addScaledVector(tv, .2 * (1 - .5 * S.adsT)).addScaledVector(tv2, -.13);
    sightM.color.setHex(sg[0]); sightBeam.position.copy(_hq); sightBeam.lookAt(aimP); sightBeam.scale.z = _hq.distanceTo(aimP) * (t < 0 ? .1 : 1);
    if (t >= 0) { sightDot.visible = sightRing.visible = true; sightDot.position.copy(aimP); sightDot.scale.setScalar(Math.max(1, t * .02)); sightRing.position.set(aimP.x, aimP.y + .06, aimP.z); sightRing.scale.setScalar(sg[1] * (1 + .03 * Math.sin(performance.now() * .006))); }
  }
  const cs = mg ? (1 + S.recoil * 2.2) * (1 - .45 * S.adsT) : 1 - .4 * S.adsT; if (Math.abs(cs - crossS) > .03) crossEl.style.scale = (crossS = cs).toFixed(2);   // the ring opens with the gun's scatter
  if (S.flashT > 0) S.flashT -= dt; mzFlash.visible = S.flashT > 0 && S.mode === 'foot'; muzzleLight.intensity = S.flashT > 0 ? 70 : 0;
  let on = false;
  if (S.tHold && S.weapon === 0 && S.mode === 'foot' && !S.cine && !build.on) hooks.press(0);
  if (S.mode === 'foot' && S.firing && !S.cine) {
    if (S.weapon === 1 || S.weapon === 8 || S.weapon === 10) fire();
    else if (S.weapon === 9) hose();
    else if (S.weapon === 4 && aim(500) >= 0) {
      on = true; beam.position.copy(aimP); beamLight.position.copy(aimP).y += 1.5;
      if ((S.beamT += dt) > .045) {
        S.beamT = 0; damageSphere(aimP.x, aimP.y - .4, aimP.z, 1.5, 380, 0, -1, 0, 1.6); hooks.titanHit(aimP.x, aimP.y, aimP.z, 1.9);
        fx(aimP.x, aimP.y + .3, aimP.z, (Math.random() - .5) * 8, 3 + Math.random() * 6, (Math.random() - .5) * 8, 1.4, .5, 1, 0);
        if (Math.random() < .3) fx(aimP.x, aimP.y + .5, aimP.z, 0, 3, 0, 2.5, 3, .15, 1.5);
        S.shake = Math.min(.03, S.shake + .004);
      }
    } else if (S.weapon === 7) {
      const o = camera.position; camera.getWorldDirection(aimD);
      tv.set(1, 0, 0).applyQuaternion(camera.quaternion); tv2.set(0, 1, 0).applyQuaternion(camera.quaternion);
      for (let k = 0; k < 2; k++) hbO[k].copy(o).addScaledVector(aimD, .55).addScaledVector(tv, k ? .27 : -.27).addScaledVector(tv2, -.3);
      handBeams(dt, 1, 1.05, 520, 0);
    }
  }
  beam.visible = on; beamLight.intensity = on ? 600 + Math.random() * 300 : 0;
  if (on && !beamWas) sample('orbital_charge', .4); beamWas = on;
  setHumGain(on || hbOn ? .5 : 0, .05);
  if (!hbOn) { hb[0].visible = hb[1].visible = false; hbLight.intensity = 0; }
  palmMat.color.setHex(hbOn ? 0xbdf6ff : 0x1c5d78); hbOn = false;
  for (let i = flyby.length - 1; i >= 0; i--) { const f = flyby[i]; f.j.position.x += f.dx * 140 * dt; f.j.position.z += f.dz * 140 * dt; if ((f.t += dt) > 6) { scene.remove(f.j); flyby.splice(i, 1); } }
}

// ───────────────────────── black hole (attaches meshes to state.hole)
{
  const H = hole;
  H.g = new THREE.Group();
  H.light = new THREE.PointLight(0xffb489, 0, 45, 2);
  const add = () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide });
  const ring = (r0, r1, cols, streak) => {
    const g = new THREE.RingGeometry(r0, r1, 96, cols.length - 1), n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const k = cols[(i / 97) | 0], f = streak ? .35 + .65 * hash3(i % 96, 5, 1) ** 2 : 1; c[i * 3] = k[0] * f; c[i * 3 + 1] = k[1] * f; c[i * 3 + 2] = k[2] * f; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return new THREE.Mesh(g, add());
  };
  H.core = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }));
  H.rim = ring(.98, 1.1, [[1.5, 1.25, .95], [.9, .4, .1]]);
  H.halo = ring(1.1, 2.1, [[.38, .14, .03], [.1, .02, .1], [0, 0, 0]]);
  H.disc = ring(1.25, 3, [[1.3, .95, .6], [.85, .32, .05], [.22, .03, .3], [0, 0, 0]], true);
  H.wave = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.MeshBasicMaterial({ color: 0xb9a4ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide }));
  H.wave.visible = false; H.wt = -1;
  H.rim.add(H.halo); H.g.add(H.core, H.rim, H.disc); H.g.visible = false; scene.add(H.g, H.light, H.wave);
}

export function holeOpen(x, y, z) {
  const H = hole; if (H.on) return;
  H.on = true; H.t = H.ate = H.tick = 0; H.x = x; H.y = y; H.z = z; H.g.position.set(x, y, z); H.g.scale.setScalar(.01); H.g.visible = true; H.light.position.set(x, y, z);
  const pos = { x, y, z };
  hooks.say('SINGULARITY', 2); if (!sample('hole_open', .7, pos, .02)) { tone('sawtooth', 70, 34, HOLE_T, .16, pos, 0.03); tone('sine', 140, 420, HOLE_T + .4, .05, pos, 0.03); } boom(.7, 140, 1.2, pos, 0.03);
}

export function stepHole(dt) {
  const H = hole, NX = W.NX, NZ = W.NZ, yUse = W.yUse, mat = W.mat;
  if (H.wt >= 0) {
    const k = (H.wt += dt) / .55; H.wave.scale.setScalar(1 + 26 * Math.sqrt(k)); H.wave.material.opacity = .55 * Math.max(0, 1 - k) ** 2;
    if (k >= 1) { H.wt = -1; H.wave.visible = false; H.light.intensity = 0; } else H.light.intensity = 2600 * (1 - k) ** 2;
  }
  if (!H.on) return;
  H.t += dt; S.shadowDirty = true;
  const u = Math.min(1, H.t / HOLE_T), fin = H.t - HOLE_T, x = H.x, y = H.y, z = H.z, cr = .7 + 1.6 * u;
  H.rim.quaternion.copy(camera.quaternion); H.disc.rotation.set(1.3, .25, H.t * 3.2); H.light.intensity = 70 + 150 * u;
  if (fin < 0) {
    const Rr = H.r = 5 + 9 * u, grow = Math.min(1, H.t * 3); H.r2 = (Rr + 4) * (Rr + 4); H.c2 = cr * cr; H.g.scale.setScalar(cr * grow);
    for (let k = 0; k < 1400; k++) {
      const a = Math.random() * 6.283, h = Math.random() * 2 - 1, sr = Math.sqrt(1 - h * h), d = Rr * Math.cbrt(Math.random());
      const ex = Math.cos(a) * sr * d, ey = h * d, ez = Math.sin(a) * sr * d;
      const cx = Math.floor((x + ex) * INV), cy = Math.floor((y + ey) * INV), cz = Math.floor((z + ez) * INV);
      if (cx < 1 || cx > NX - 2 || cz < 1 || cz > NZ - 2 || cy < 0 || cy >= yUse) continue;
      const i = (cy * NZ + cz) * NX + cx, m = mat[i]; if (!m || Math.random() > HOLE_W[m] * (1.15 - d / Rr)) continue;
      const v = 5 + 9 * (1 - d / Rr), l = d + .01;
      shed(i, 1.2, -ex / l * v - ez / l * 5, -ey / l * v + 2, -ez / l * v + ex / l * 5, .6); delVox(i); H.ate++; S.structDirty = true;
    }
    const c0 = cr + .5, c02 = c0 * c0 * INV * INV, gx = x * INV, gy = y * INV, gz = z * INV, q = Math.ceil(c0 * INV);
    for (let yy = Math.max(0, Math.floor(gy) - q), y1 = Math.min(yUse - 1, Math.floor(gy) + q); yy <= y1; yy++) for (let zz = Math.max(1, Math.floor(gz) - q), z1 = Math.min(NZ - 2, Math.floor(gz) + q); zz <= z1; zz++)
      for (let xx = Math.max(1, Math.floor(gx) - q), x1 = Math.min(NX - 2, Math.floor(gx) + q), i = (yy * NZ + zz) * NX + xx; xx <= x1; xx++, i++)
        if (mat[i] && (xx + .5 - gx) ** 2 + (yy + .5 - gy) ** 2 + (zz + .5 - gz) ** 2 < c02) { delVox(i); H.ate++; S.structDirty = true; }
    for (const c of chunks.slice()) {
      if (c.dead) continue;
      const p = c.mesh.position, ex = x - p.x, ey = y - p.y, ez = z - p.z, d = Math.hypot(ex, ey, ez);
      if (d > Rr + 8) continue;
      if (d < cr + 1.2 && (c.n < 700 || d < cr * .8)) { H.ate += c.n; removeChunk(c); continue; }
      if (d < cr + 3 && c.n >= 700 && c.gen < 5 && chunks.length < MAX_CHUNKS && (c.hf = (c.hf || 0) - dt) <= 0) { c.hf = .3; fracture(c, tv2.set(x, y, z), 14); continue; }
      const a = (30 + 30 * u) * dt / (d + .5), e = Math.exp(-.8 * dt);
      c.vel.multiplyScalar(e); c.vel.x += ex * a; c.vel.y += ey * a + G * dt * .9; c.vel.z += ez * a; c.rest = 0;
    }
    if (S.mode !== 'jet') {
      const ex = x - pl.x, ez = z - pl.z, d = Math.hypot(ex, y - pl.y - 1, ez);
      if (d < Rr + 6 && d > 1) { const a = 28 * (1 - d / (Rr + 6)) * dt / d; pl.vx += ex * a; pl.vz += ez * a; }
    }
    if ((H.tick -= dt) <= 0) { H.tick = .2; hooks.titanHit(x, y, z, Rr * .5); if (hooks.getCombat().npcN) { hooks.npcBlast(x, y, z, cr + 1.5); hooks.npcScare(x, z, Rr); } }
    if (Math.random() < .6) {
      const a = Math.random() * 6.283, r = cr * (1.5 + Math.random()), cs = Math.cos(a), sn = Math.sin(a);
      fx(x + cs * r, y + (Math.random() - .5) * cr * .3, z + sn * r, -sn * 6 - cs * 5, 0, cs * 6 - sn * 5, .22 + .1 * u, .3, 1, 0);
    }
    const cd = Math.hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z);
    if (cd < 60) S.shake = Math.max(S.shake, (.01 + .025 * u) / (1 + cd * .05));
  } else {
    const k = Math.max(0, 1 - fin / .4); H.g.scale.setScalar(2.3 * k * k + .02); H.light.intensity = 220 + 900 * (1 - k);
    if (fin >= .4) {
      H.on = false; H.g.visible = false; H.r2 = 0; H.wt = 0; H.wave.position.set(x, y, z); H.wave.visible = true;
      damageSphere(x, y, z, 5.2, 2600, 0, .3, 0, 3); hooks.titanHit(x, y, z, 6); puff(x, y, z, 40, 6, 5);
      S.blast = new THREE.Vector3(x, y, z); S.blast.s = 3.2; for (const c of chunks) if (!c.dead) kick(c);
      const cd = Math.hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z), pos = { x, y, z };
      S.shake = Math.min(.12, S.shake + .8 / (1 + cd * .3)); if (!sample('implode', Math.min(1, 6 / (1 + cd * .1)), pos, 0)) { boom(Math.min(1, 6 / (1 + cd * .1)), 90, 2.2, pos, 0); tone('sine', 900, 40, .9, .12, pos, 0.03); }
      if (S.mode !== 'jet') { const pd = Math.hypot(x - pl.x, z - pl.z) + .5; if (pd < 14) { const j = 16 / (1 + pd * .3); pl.vx += (pl.x - x) / pd * j; pl.vz += (pl.z - z) / pd * j; pl.vy += j * .5; pl.ground = false; } }
      later(.08, () => { for (let q = 0; q < 10; q++) { const a = q / 10 * 6.283, ox = Math.cos(a), oz = Math.sin(a); damageSphere(x + ox * 7, y, z + oz * 7, 3, 1300, ox, .4, oz, 3); } });
      const pc = getPc();
      for (let i = 0; i < pc; i++) {
        const o = i * STR, ex = PA[o] - x, ey = PA[o + 1] - y, ez = PA[o + 2] - z, d = Math.hypot(ex, ey, ez) + .3;
        if (d < 16) { const v = 26 / (1 + d * .15); PA[o + 3] = ex / d * v; PA[o + 4] = ey / d * v + 6; PA[o + 5] = ez / d * v; PA[o + 13] = 0; }
      }
      hooks.say(H.ate.toLocaleString('en-US') + ' BLOCKS SWALLOWED', 2.6);
      shot(new THREE.Vector3(x, y, z), 38, 10, 3, .4);
    }
  }
}

// ───────────────────────── nuke
const nkCell = new Int32Array(LS.max + LG.max + LW.max), nkOff = new Int32Array(NKB + 1);
export const nkBall = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff2c8, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
export const nkRing = new THREE.Mesh(new THREE.RingGeometry(.9, 1, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide }));
nkBall.visible = nkRing.visible = false; scene.add(nkBall, nkRing);

export function nukeDetonate(x, y, z) {
  if (S.nuke) { explode(x, y, z, 3); return; }
  const NX = W.NX, NZ = W.NZ, NXZ = W.NXZ, yUse = W.yUse, mat = W.mat;
  const cx = x * INV, cy = y * INV, cz = z * INV, Rr = NKR * INV, R2 = Rr * Rr;
  const x0 = Math.max(1, Math.floor(cx - Rr)), x1 = Math.min(NX - 2, Math.ceil(cx + Rr)), y0 = Math.max(0, Math.floor(cy - Rr)), y1 = Math.min(NY - 2, yUse - 1, Math.ceil(cy + Rr)), z0 = Math.max(1, Math.floor(cz - Rr)), z1 = Math.min(NZ - 2, Math.ceil(cz + Rr));
  for (let yy = y0; yy <= y1; yy++) for (let zz = z0; zz <= z1; zz++) for (let xx = x0, i = (yy * NZ + zz) * NX + x0; xx <= x1; xx++, i++)
    if (mat[i] && (xx + .5 - cx) ** 2 + (yy + .5 - cy) ** 2 + (zz + .5 - cz) ** 2 < R2) delVox(i);
  const bk = i => { const ex = (i % NX + .5) * VS - x, ez = (((i / NX) | 0) % NZ + .5) * VS - z, ey = (((i / NXZ) | 0) + .5) * VS - y, b = ((Math.sqrt(ex * ex + ey * ey + ez * ez) - NKR) * 2) | 0; return b < 0 ? 0 : b; };
  nkOff.fill(0);
  for (const L of LAYERS) for (let c = 0, n = L.m.count; c < n; c++) { const b = bk(L.cell[c]); if (b < NKB) nkOff[b + 1]++; }
  for (let b = 0; b < NKB; b++) nkOff[b + 1] += nkOff[b];
  const at = nkOff.slice(0, NKB);
  for (const L of LAYERS) for (let c = 0, n = L.m.count; c < n; c++) { const i = L.cell[c], b = bk(i); if (b < NKB) nkCell[at[b]++] = i; }
  S.nuke = { x, y, z, t: 0, rt: 0, b: 0, p: new THREE.Vector3(x, y, z) }; S.nuke.p.s = 45;
  S.structDirty = true; S.blast = S.nuke.p; for (const c of chunks) if (!c.dead) kick(c);
  hooks.titanHit(x, y, z, 26);
  const jet = hooks.getJet();
  if (jet && jet.on && jet.pos.distanceTo(S.nuke.p) < 38) hooks.jetCrash();
  if (S.mode === 'foot') { const pd = Math.hypot(pl.x - x, pl.z - z) + 1; if (pd < 70) { const j = 500 / (pd + 12); pl.vx += (pl.x - x) / pd * j; pl.vz += (pl.z - z) / pd * j; pl.vy += j * .5; pl.ground = false; } }
  for (let k = 0; k < 14 && fires.length < 40; k++) { const a = Math.random() * 6.28, r = 8 + Math.random() * 26; fires.push([x + Math.cos(a) * r, .5, z + Math.sin(a) * r, 14 + Math.random() * 16, 2.5]); }
  nkBall.visible = nkRing.visible = true; nkRing.position.set(x, .35, z);
  const pos = { x, y, z };
  S.shake = .14; if (!sample('nuke', 1, pos, .003)) { boom(1, 3000, .6, pos, 0.01); boom(1, 140, 8, pos, 0.01); later(.5, () => boom(1, 70, 9, pos, 0.01)); }
  tv2.set(x, 22, z); shot(tv2.clone(), 150, 34, 6.5, .5);
}

export function stepNuke(dt, rdt) {
  const K = S.nuke; if (!K) return;
  const NX = W.NX, NZ = W.NZ, mat = W.mat;
  K.t += dt; K.rt += rdt;
  const r = NKR + 42 * K.t, b1 = Math.min(NKB, ((r - NKR) * 2) | 0);
  const combat = hooks.getCombat();
  if (combat.any) hooks.npcBlast(K.p.x, K.p.y, K.p.z, r);
  if (K.b < NKB) {
    S.blast = K.p;
    for (let b = K.b; b < b1; b++) {
      const q = (1 - b / NKB) ** 2;
      for (let j = nkOff[b], e = nkOff[b + 1]; j < e; j++) {
        const i = nkCell[j], m = mat[i];
        if (!m || hash3(i, 3, 1) >= NKW[m] * q) continue;
        const px = (i % NX + .5) * VS - K.x, pz = (((i / NX) | 0) % NZ + .5) * VS - K.z, l = Math.hypot(px, pz) + .1, sp = 14 * q + 2;
        shed(i, 4, px / l * sp, 2 + 5 * q, pz / l * sp, m === GLASS ? .2 : .05); delVox(i);
      }
    }
    if (b1 > K.b) { K.b = b1; S.structDirty = true; }
    for (let k = 0; k < 8; k++) { const a = Math.random() * 6.28; puff(K.x + Math.cos(a) * r, 1, K.z + Math.sin(a) * r, 1, 3, 7); }
    nkRing.scale.setScalar(r); nkRing.material.opacity = .6 * (1 - K.b / NKB);
  } else nkRing.visible = false;
  const top = K.y + 8 + Math.min(60, 13 * K.t);
  nkBall.position.set(K.x, K.y + Math.min(30, 9 * K.t), K.z); nkBall.scale.setScalar(NKR + 7 * Math.sqrt(K.t)); nkBall.material.opacity = Math.max(0, 1 - K.t / 2.6); nkBall.visible = K.t < 2.6;
  if (K.t < 6.5) for (let k = 0, n = Math.random() < dt * 260 ? 4 : 0; k < n; k++) {
    const a = Math.random() * 6.28, hot = K.t < 1.3 ? .95 : .32;
    fx(K.x + Math.cos(a) * 3 * Math.random(), K.y + Math.random() * (top - K.y), K.z + Math.sin(a) * 3 * Math.random(), Math.cos(a), 9 + Math.random() * 8, Math.sin(a), 7 + Math.random() * 5, 4 + Math.random() * 3, hot, 1.5);
    const rr = 5 + 2.2 * K.t;
    fx(K.x + Math.cos(a) * rr, top + (Math.random() - .5) * 6, K.z + Math.sin(a) * rr, Math.cos(a) * (5 + Math.random() * 4), 5 + Math.random() * 4, Math.sin(a) * (5 + Math.random() * 4), 10 + Math.random() * 7, 6 + Math.random() * 4, hot, .6);
  }
  flashEl.style.opacity = Math.max(0, 1 - K.rt / 2.4) ** 2;
  hemi.intensity = R.HEMI + 7 * Math.exp(-2.5 * K.t);
  if (K.t < 3) S.shake = Math.max(S.shake, .1 * Math.exp(-K.t));
  if (K.t > 10) { S.nuke = null; hemi.intensity = R.HEMI; flashEl.style.opacity = 0; }
}
