// ───────────────────────── player (on foot), jet, brute, player tank
import * as THREE from 'three';
import {
  VS, INV, NY, GLASS, WATER, G, PW, PH, BRP, clampv, wrapA, ease, lerp,
} from './constants.js';
import { S, touchUI, settings, pl, keys, mission, hero, later, hooks } from './state.js';
import { scene, camera, skyHit, R } from './render.js';
import { tone, boom, sample, cue } from './audio.js';
import { W, delVox, solidW, raycast, damageSphere } from './world.js';
import { shed, puff, fx, fires, voxGeo, vox, voxBurst, hotMat } from './fx.js';
import { SCENES } from './buildings.js';
import { explode, aimP, aim, shots, shoot, hbO, handBeams } from './weapons.js';

const tv = new THREE.Vector3();

// ───────────────────────── player (on foot)
export function spawnPlayer() {
  const s = SCENES[S.level].spawn;
  pl.x = s[0] * VS; pl.y = 0; pl.z = s[1] * VS; pl.vx = pl.vy = pl.vz = 0; pl.ground = true;
  pl.yaw = Math.atan2(s[0] - s[2], s[1] - s[3]); pl.pitch = .12; pl.camY = 1.6;
  camera.position.set(pl.x, pl.camY, pl.z);
  camera.rotation.set(pl.pitch, pl.yaw, 0);
}

export function blocked(px, py, pz) {
  const NX = W.NX, NZ = W.NZ, mat = W.mat;
  const x0 = Math.max(0, Math.floor((px - PW) * INV)), x1 = Math.min(NX - 1, Math.floor((px + PW) * INV));
  const y0 = Math.max(0, Math.floor((py + .001) * INV)), y1 = Math.min(NY - 1, W.yUse - 1, Math.floor((py + PH) * INV));
  const z0 = Math.max(0, Math.floor((pz - PW) * INV)), z1 = Math.min(NZ - 1, Math.floor((pz + PW) * INV));
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const m = mat[(y * NZ + z) * NX + x]; if (m && m !== WATER) return true; }   // you wade through water
  return false;
}

export function move(dx, dz) {
  const nx = pl.x + dx, nz = pl.z + dz;
  if (!blocked(nx, pl.y, nz)) { pl.x = nx; pl.z = nz; return true; }
  if (pl.ground) for (let s = 1; s <= 2; s++) { const ny = pl.y + s * VS + .001; if (!blocked(nx, ny, nz)) { pl.x = nx; pl.z = nz; pl.y = ny; return true; } }
  return false;
}

// Preserve the game's jump tuning, but integrate constant acceleration exactly.
function verticalTarget(dt) {
  const dv = 19 * (G / 9.81) * dt;
  const y = pl.y + (pl.vy - dv * .5) * dt;
  pl.vy -= dv;
  return y;
}
let stride = 0, foot = 0;
export function updatePlayer(dt) {
  let t = 0; while (blocked(pl.x, pl.y, pl.z) && t++ < 60) pl.y += VS;
  pl.yaw += ((keys.ArrowLeft ? 1 : 0) - (keys.ArrowRight ? 1 : 0)) * 2.2 * dt;
  pl.pitch = Math.max(-1.5, Math.min(1.5, pl.pitch + ((keys.ArrowUp ? 1 : 0) - (keys.ArrowDown ? 1 : 0)) * 1.6 * dt));
  const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) + S.tF, s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + S.tS;
  const sp = (keys.ShiftLeft || keys.ShiftRight || S.tF * S.tF + S.tS * S.tS > .9) ? 7.5 : 4.3, sn = Math.sin(pl.yaw), cs = Math.cos(pl.yaw);
  let wx = -sn * f + cs * s, wz = -cs * f - sn * s; const l = Math.hypot(wx, wz); if (l > 0) { const m = sp * Math.min(1, l) / l; wx *= m; wz *= m; }
  const k = 1 - Math.exp(-(pl.ground ? 12 : 2.5) * dt); pl.vx += (wx - pl.vx) * k; pl.vz += (wz - pl.vz) * k;
  if (keys.Space && pl.ground) { pl.vy = 6.2; pl.ground = false; }
  if (!move(pl.vx * dt, 0)) pl.vx = 0;
  if (!move(0, pl.vz * dt)) pl.vz = 0;
  const ny = verticalTarget(dt), fell = pl.ground ? 0 : -pl.vy;
  // Walk the swept interval at most one cell at a time. A low frame rate or
  // a long fall must not put the feet inside (or below) a single-voxel roof.
  const steps = Math.max(1, Math.ceil(Math.abs(ny - pl.y) * INV));
  const startY = pl.y;
  pl.ground = false;
  for (let j = 1; j <= steps; j++) {
    const y = startY + (ny - startY) * (j / steps);
    if (blocked(pl.x, Math.max(0,y), pl.z)) {
      if (ny < startY) {
        pl.y = (Math.floor((Math.max(0,y) + .001) * INV) + 1) * VS;
        pl.ground = true;
      }
      pl.vy = 0; break;
    }
    if (y <= 0) { pl.y = pl.vy = 0; pl.ground = true; break; }
    pl.y = y;
  }
  if (pl.ground) {   // a footfall every stride, on sand or on something hard, and a thud after a drop
    const v = Math.hypot(pl.vx, pl.vz); S.walkT += dt * v / 4.3;
    if (fell > 5) { sample('land', Math.min(.6, fell * .045)); stride = 0; }
    else if ((stride += dt * v) > 1.7) { stride = 0; sample('step_' + (pl.y > .1 || !R.env ? 'c' : 'd') + (1 + (foot ^= 1)), .2); }
  }
  pl.x = clampv(pl.x, -14, W.NX * VS + 14); pl.z = clampv(pl.z, -14, W.NZ * VS + 14);
  pl.camY += (pl.y + 1.6 - pl.camY) * (1 - Math.exp(-18 * dt));
  S.shake *= Math.exp(-9 * dt);
  camera.position.set(pl.x, pl.camY, pl.z);
  camera.rotation.set(pl.pitch + (Math.random() - .5) * S.shake, pl.yaw + (Math.random() - .5) * S.shake, 0);
}

// ───────────────────────── jet
export const JETG = (() => {
  const L = [[-3, -3, -19, 6, 5, 38, 1], [-3, -3, -19, 1, 1, 38, 0, 1], [-3, 1, -19, 1, 1, 38, 0, 1],
    [-2, -2, -25, 4, 3, 6, 1], [-1, -2, -29, 2, 2, 4, 1], [-1, -2, -31, 2, 2, 2, 2],
    [-2, 2, -17, 4, 2, 9, 3], [-2, 3, -17, 4, 1, 2, 0], [-2, 3, -9, 4, 1, 1, 0], [-1, 2, -8, 2, 1, 22, 4],
    [3, -3, -12, 3, 3, 16, 4, 1], [3, -3, -12, 3, 3, 1, 2, 1], [0, -2, 19, 3, 3, 2, 2, 1], [2, 1, 10, 1, 1, 9, 1, 1]];
  for (let k = 0; k < 20; k++) { const w = Math.round(k * .75); L.push([3 + k, -1, -5 + w, 1, 1, 15 - w, k === 19 ? 2 : 1, 1], [3 + k, -1, -5 + w, 1, 1, 1, 4, 1]); }
  for (let k = 0; k < 9; k++) { const w = Math.round(k * .6); L.push([3 + k, 0, 13 + w, 1, 1, 8 - w, 1, 1]); }
  for (let k = 0; k < 8; k++) L.push([2 + (k >> 2), 2 + k, 11 + (k >> 1), 1, 1, 8 - (k >> 1) - (k >> 2), k > 5 ? 5 : 1, 1]);
  L.push([11, -1, 3, 2, 1, 7, 5, 1], [9, -2, 0, 1, 1, 8, 6, 1], [9, -2, 0, 1, 1, 1, 5, 1], [15, -2, 5, 1, 1, 5, 6, 1], [15, -2, 5, 1, 1, 1, 5, 1]);
  return voxGeo(.2, [0x8d959e, 0x2a2f36, 0x15324c, 0x737b85, 0xf2c230, 0xe8e6df], L);
})();

const jetGlow = new THREE.BoxGeometry(.44, .44, .06);   // one for every jet: models come and go with each airstrike and each parked aircraft, and a box of their own was never freed
export function jetModel() {
  const g = new THREE.Group(); vox(g, JETG);
  for (const x of [-.3, .3]) { const b = new THREE.Mesh(jetGlow, hotMat); b.position.set(x, -.1, 4.22); g.add(b); }
  return g;
}

export const jet = { g: jetModel(), on: false, pilot: false, pos: null, yaw: 0, pitch: 0, roll: 0, spd: 50, thr: 50, nukeT: 0, gunT: 0, side: 1, rollT: 0, rollD: 1, rollCd: 0 };
jet.pos = jet.g.position; jet.g.rotation.order = 'YXZ'; jet.g.visible = false; scene.add(jet.g);

export const ccip = new THREE.Mesh(new THREE.RingGeometry(9, 10.5, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: .8, depthTest: false, fog: false, toneMapped: false, side: THREE.DoubleSide }));
ccip.visible = false; ccip.renderOrder = 3; scene.add(ccip);

export function leaveJet(x, y, z) {
  S.mode = 'foot'; jet.pilot = false; ccip.visible = false; S.firing = false;
  const near = x > -30 && x < W.NX * VS + 30 && z > -30 && z < W.NZ * VS + 30;
  pl.x = clampv(x, 1, W.NX * VS - 1); pl.z = clampv(z, 1, W.NZ * VS - 1); pl.y = near ? Math.max(0, y) : 0; pl.vx = pl.vy = pl.vz = 0; pl.ground = false; pl.camY = pl.y + 1.6; hooks.drawBar();
}

export function clearRun(a, y) {
  const sx = Math.sin(a), cx = Math.cos(a);
  for (let d = 250; d > 34; d -= 5) for (let o = -16; o <= 16; o += 16) if (skyHit(W.CX + sx * d + cx * o, y - 12, W.CZ + cx * d - sx * o)) return false;
  return true;
}

export function boardJet() {
  if (S.cine) return;
  if (S.mode === 'brute') bruteToggle(); else if (S.mode === 'tank') tankToggle();
  if (S.mode === 'jet') { leaveJet(jet.pos.x, jet.pos.y, jet.pos.z); hooks.say('EJECTED', 1.5); return; }
  S.mode = 'jet'; jet.on = jet.pilot = true; jet.g.visible = true; S.firing = false;
  let a = pl.yaw; for (let k = 0; k < 40 && !clearRun(a, Math.max(60, W.yUse * VS + 12)); k++) a = pl.yaw + (k & 1 ? 1 : -1) * ((k >> 1) + 1) * .15;
  const low = Math.max(60, W.yUse * VS + 12), alt = clearRun(a, low) ? low : Math.max(110, low); pl.yaw = a;
  jet.pos.set(W.CX + Math.sin(pl.yaw) * 240, alt, W.CZ + Math.cos(pl.yaw) * 240); jet.yaw = pl.yaw; jet.pitch = jet.roll = 0; pl.pitch = -.08; jet.spd = jet.thr = 50;
  hooks.say('JET SCRAMBLED', 2); hooks.drawBar();
}

export function jetRoll() {
  const J = jet; if (!J.pilot || J.rollT > 0 || J.rollCd > 0 || S.cine) return;
  const dy = wrapA(pl.yaw - J.yaw) - S.tS; J.rollD = Math.abs(dy) > .02 ? Math.sign(dy) : -J.rollD; J.rollT = .8; J.rollCd = 2.2;
  let n = 0; for (const sh of shots) if (sh.k === 5 && !sh.decoy) { sh.decoy = { p: J.pos.clone() }; n++; }
  hero.lockT = 0; cue('confirm', .35, () => tone('sawtooth', 240, 620, .5, .05), 1.1); if (n) hooks.say(n > 1 ? n + ' MISSILES SHAKEN' : 'MISSILE SHAKEN', 1.2);
}

export function jetNuke() {
  const J = jet, p = J.pos; if (!J.pilot) return;
  if (mission.on) {
    if (J.nukeT > 0) return;
    const c = Math.cos(J.pitch); J.nukeT = .8; shoot(1, p.x, p.y - 1.2, p.z, -Math.sin(J.yaw) * c * J.spd, Math.sin(J.pitch) * J.spd, -Math.cos(J.yaw) * c * J.spd, 2.3); if (!sample('bomb_release', .6)) tone('square', 500, 300, .2, .05); return;
  }
  if (J.nukeT > 0) { hooks.say('NUKE REARMING ' + Math.ceil(J.nukeT), 1); return; }
  const c = Math.cos(J.pitch); J.nukeT = 20;
  shoot(3, p.x, p.y - 1.8, p.z, -Math.sin(J.yaw) * c * J.spd, Math.sin(J.pitch) * J.spd, -Math.cos(J.yaw) * c * J.spd, 1);
  hooks.say('NUKE AWAY', 1.5); if (!sample('bomb_release', .8, null, 0, .8, 0, true)) tone('square', 660, 330, .5, .07);
}

export function jetCrash() {
  const J = jet, p = J.pos; if (!J.on) return;
  voxBurst(J.g, 70, 24, 1); J.on = false; J.g.visible = false;
  explode(p.x, Math.max(.5, p.y), p.z, 3); if (fires.length < 40) fires.push([p.x, Math.max(.5, p.y), p.z, 12, 3]);
  if (J.pilot) { leaveJet(p.x, p.y, p.z); hooks.say('JET DOWN', 2); }
}

export function updateJet(dt) {
  const J = jet; if (!J.on) return;
  J.nukeT -= dt; J.gunT -= dt; J.rollCd -= dt;
  if (J.pilot) {
    pl.yaw += (((keys.ArrowLeft || keys.KeyA ? 1 : 0) - (keys.ArrowRight || keys.KeyD ? 1 : 0)) * 1.4 - S.tS * 2) * dt;
    pl.pitch = clampv(pl.pitch + ((keys.ArrowUp ? 1 : 0) - (keys.ArrowDown ? 1 : 0)) * 1.2 * dt, -1.2, 1.2);
    if (touchUI) {   // touch: the left stick flies the jet by itself, across to turn and up or down for the nose, so the right thumb is free for Fire; speed holds at cruise
      if (Math.abs(S.tF) > .12) pl.pitch = clampv(pl.pitch + S.tF * (settings.invY ? -1 : 1) * .8 * dt, -1.2, 1.2);
      J.thr = 50;
    }
    else J.thr = clampv(J.thr + ((keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0)) * 30 * dt, 26, 85);
    if (Math.hypot(J.pos.x - W.CX, J.pos.z - W.CZ) > 440) pl.yaw += clampv(wrapA(Math.atan2(J.pos.x - W.CX, J.pos.z - W.CZ) - pl.yaw), -1, 1) * 1.8 * dt;
    if (J.pos.y > 240) pl.pitch = Math.min(pl.pitch, -.15);
    const dy = wrapA(pl.yaw - J.yaw), dp = pl.pitch - J.pitch;
    const yr = touchUI ? 2.2 : 1.5;
    J.yaw += clampv(dy * 3.2, -yr, yr) * dt; J.pitch += clampv(dp * 3.2, -1.2, 1.2) * dt;
    J.roll += (clampv(dy * 2.4, -1.3, 1.3) - J.roll) * (1 - Math.exp(-5 * dt));
  } else { J.pitch -= .12 * dt; J.roll += .5 * dt; }
  J.spd += (J.thr - J.spd) * (1 - Math.exp(-1.2 * dt));
  const c = Math.cos(J.pitch), fX = -Math.sin(J.yaw) * c, fY = Math.sin(J.pitch), fZ = -Math.cos(J.yaw) * c, p = J.pos;
  p.x += fX * J.spd * dt; p.y += fY * J.spd * dt; p.z += fZ * J.spd * dt;
  let spin = 0;
  if (J.rollT > 0) { J.rollT -= dt; const u = clampv(1 - J.rollT / .8, 0, 1); spin = J.rollD * 6.2832 * ease(u); const j = J.rollD * 20 * Math.sin(u * Math.PI) * dt; p.x -= Math.cos(J.yaw) * j; p.z += Math.sin(J.yaw) * j; }
  J.g.rotation.set(J.pitch, J.yaw, J.roll + spin);
  fx(p.x - fX * 4.4, p.y - fY * 4.4, p.z - fZ * 4.4, -fX * 8, -fY * 8, -fZ * 8, 1.1, .35, .95, 0);
  if (!S.cine && (p.y < 1.3 || solidW(p.x, p.y, p.z) || skyHit(p.x, p.y, p.z) || hooks.titanTouch(p.x, p.y, p.z))) { jetCrash(); return; }
  if (!J.pilot) { if (Math.hypot(p.x - W.CX, p.z - W.CZ) > 800) { J.on = false; J.g.visible = false; } return; }
  if (S.firing && J.gunT <= 0 && !S.cine) {
    J.gunT = .2; J.side = -J.side; aim(1200);
    tv.set(J.side * 2.9, -.5, 0).applyEuler(J.g.rotation);
    shoot(0, p.x + tv.x, p.y + tv.y, p.z + tv.z, fX * (J.spd + 100), fY * (J.spd + 100), fZ * (J.spd + 100), 2.1, aimP.clone());
    if (!sample('missile', .5, null, .05, J.side > 0 ? 1 : 1.04, 0, true, .32)) boom(.35, 1500, .35);   // only the launch: the recording's tail rings on one note, and five of those a second made a chord
  }
  const vy = fY * J.spd, tf = (vy + Math.sqrt(vy * vy + 2 * G * p.y)) / G;
  const rg = mission.on ? J.spd * c * tf : J.spd * (1 - Math.exp(-1.1 * tf)) / 1.1; ccip.position.set(p.x + fX * rg, .4, p.z + fZ * rg); ccip.visible = true; ccip.material.opacity = J.nukeT <= 0 ? .85 : .2;
  S.shake *= Math.exp(-9 * dt);
  if (!S.cine) {
    const c2 = Math.cos(pl.pitch), lx = -Math.sin(pl.yaw) * c2, ly = Math.sin(pl.pitch), lz = -Math.cos(pl.yaw) * c2;
    camera.position.set(p.x - lx * 17, Math.max(1, p.y - ly * 17 + 3.6), p.z - lz * 17);
    camera.rotation.set(pl.pitch + (Math.random() - .5) * S.shake, pl.yaw + (Math.random() - .5) * S.shake, J.roll * .22);
  }
}

// ───────────────────────── brute
export const brute = { g: new THREE.Group(), ph: 0, pc: 1, amp: 0, act: 0, t: 0, arm: 0, hit: false, dive: 0, camD: 14, cy: 0, lean: 0, spread: 0, side: 2.6 };
{
  const B = brute, Gv = L => voxGeo(.25, BRP, L);
  const pivot = (par, x, y, z) => { const p = new THREE.Group(); p.position.set(x, y, z); par.add(p); return p; };
  B.body = pivot(B.g, 0, 3.3, 0);
  vox(B.body, Gv([[-5, -1, -4, 10, 4, 8, 2], [-5, 3, -4, 10, 1, 8, 6], [-1, 3, -5, 2, 1, 1, 4],
    [-6, 4, -4, 12, 4, 8, 1], [-3, 5, -5, 2, 3, 1, 5, 1], [-7, 8, -4, 14, 5, 9, 1], [-6, 10, -5, 5, 3, 1, 5, 1],
    [-9, 12, -4, 18, 4, 9, 3], [-3, 16, -3, 6, 1, 7, 3], [-1, 8, 5, 2, 7, 1, 6],
    [-12, 13, -5, 4, 4, 11, 2, 1], [-11, 17, -4, 3, 1, 9, 6, 1], [-12, 15, -3, 1, 1, 1, 4, 1], [-12, 15, 3, 1, 1, 1, 4, 1]]));
  B.head = vox(B.body, Gv([[-3, -2, -3, 6, 5, 6, 1], [-3, -3, -4, 6, 2, 2, 2], [-3, 1, -4, 6, 1, 1, 3], [-1, 3, -2, 2, 1, 5, 2]]), 0, 4.6, -.35);
  for (const x of [-.3, .3]) { const b = new THREE.Mesh(new THREE.BoxGeometry(.26, .14, .06), hotMat); b.position.set(x, .12, -.78); B.head.add(b); }
  const leg = Gv([[-3, -6, -3, 6, 7, 6, 1], [-3, -2, -3, 6, 3, 6, 2], [-3, -7, -4, 6, 2, 7, 6], [-3, -10, -3, 6, 3, 6, 3], [-3, -13, -5, 6, 3, 8, 2], [-3, -13, -5, 6, 1, 1, 6]]);
  const arm = Gv([[-3, -8, -3, 6, 10, 6, 1], [-4, -17, -4, 8, 9, 8, 2], [-4, -9, -4, 8, 1, 8, 4], [-4, -17, -4, 8, 2, 8, 6], [-4, -13, -5, 8, 1, 1, 4]]);
  for (const s of [-1, 1]) {
    const L = pivot(B.g, s * .85, 3.3, 0); vox(L, leg);
    const A = pivot(B.body, s * 2.8, 3.5, 0); vox(A, arm);
    if (s < 0) { B.legL = L; B.armL = A; } else { B.legR = L; B.armR = A; }
  }
  B.g.visible = false; scene.add(B.g);
}

export function bruteToggle() {
  const B = brute; if (S.mode === 'jet') return;
  if (S.mode === 'tank') tankToggle();
  S.firing = false; puff(pl.x, pl.y + 3.5, pl.z, 30, 4, 6);
  if (S.mode === 'brute') { S.mode = 'foot'; B.g.visible = false; pl.vx = pl.vz = 0; pl.camY = pl.y + 1.6; hooks.say('HUMAN AGAIN', 1.4); hooks.drawBar(); return; }
  S.mode = 'brute'; B.g.visible = true; B.act = B.dive = B.amp = B.lean = 0; B.cy = pl.y; B.camD = 6; pl.pitch = clampv(pl.pitch, -.5, .25);
  hooks.roar(.6); S.shake = .08; hooks.say('YOU ARE THE BRUTE', 2.2); hooks.drawBar();
}

export function bruteCarve(cx, cy, cz, ux, uz, low) {
  const NX = W.NX, NZ = W.NZ, mat = W.mat;
  const x0 = Math.max(1, Math.floor((cx - 2.5) * INV)), x1 = Math.min(NX - 2, Math.floor((cx + 2.5) * INV));
  const z0 = Math.max(1, Math.floor((cz - 2.5) * INV)), z1 = Math.min(NZ - 2, Math.floor((cz + 2.5) * INV));
  const y0 = Math.max(0, Math.floor((cy + .01) * INV)), y1 = Math.min(NY - 2, W.yUse - 1, Math.floor((cy + (low ? 2.5 : 8.4)) * INV));
  let broken = 0;
  for (let y = y0; y <= y1; y++) {
    const h = (y + .5) * VS - cy, r = low ? 1.9 : h < 4.7 ? 1.5 : h < 7.1 ? 2.5 : 1.1, r2 = r * r;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const i = (y * NZ + z) * NX + x, m = mat[i]; if (!m) continue;
      const ex = (x + .5) * VS - cx, ez = (z + .5) * VS - cz; if (ex * ex + ez * ez >= r2) continue;
      shed(i, 2.5, ux * 7 + ex * 2.5, 1 + Math.random() * 3, uz * 7 + ez * 2.5, m === GLASS ? 1 : .5); delVox(i); broken++;
    }
  }
  if (broken) S.structDirty = true;
  return broken;
}

export function bruteFloor(x, y, z) {
  return solidW(x, y - .02, z) || solidW(x + .9, y - .02, z) || solidW(x - .9, y - .02, z) || solidW(x, y - .02, z + .9) || solidW(x, y - .02, z - .9);
}

export function bruteBlow(x, y, z, Rr, P, dx, dy, dz, tR) {
  let n = damageSphere(x, y, z, Rr, P, dx, dy, dz, 3), th = 0;
  for (let r = tR; r <= tR + 3 && th < 7; r += .75) th += hooks.titanHit(x, y, z, r);
  n += th;
  puff(x, y, z, 10 + Math.min(20, n >> 3), Rr, Rr); S.shake = Math.min(.12, S.shake + .02 + Rr * .012);
  boom(.5 + Rr * .1, 260, .25 + Rr * .12); if (n && !sample('brute_punch', .5, null, 0, 1, 200)) boom(.5, 1800, .14);
  return n;
}

export function brutePress(btn) {
  const B = brute; if (B.act) return;
  if (btn === 0) { B.act = 1; B.arm ^= 1; S.firing = true; }
  else if (btn === 2) { if (pl.ground) B.act = 2; else if (!B.dive) { B.dive = 1; pl.vy = -42; pl.vx *= .3; pl.vz *= .3; if (!sample('dive', .7)) tone('sawtooth', 300, 70, .5, .08); } }
  B.t = 0; B.hit = false;
}

export function updateBrute(dt) {
  const B = brute, sn = Math.sin(pl.yaw), cs = Math.cos(pl.yaw); S.shadowDirty = true;
  pl.yaw += ((keys.ArrowLeft ? 1 : 0) - (keys.ArrowRight ? 1 : 0)) * 2.2 * dt;
  pl.pitch = clampv(pl.pitch + ((keys.ArrowUp ? 1 : 0) - (keys.ArrowDown ? 1 : 0)) * 1.6 * dt, -1.2, 1.2);
  const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) + S.tF, s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + S.tS;
  let wx = -sn * f + cs * s, wz = -cs * f - sn * s; const l = Math.hypot(wx, wz); if (l > 0) { const m = (B.act === 2 ? 3 : 12) * Math.min(1, l) / l; wx *= m; wz *= m; }
  const k = 1 - Math.exp(-(pl.ground ? 7 : .9) * dt); pl.vx += (wx - pl.vx) * k; pl.vz += (wz - pl.vz) * k;
  if (keys.Space && pl.ground && B.act !== 2) {
    pl.vy = 25; pl.ground = false; pl.vx *= 1.7; pl.vz *= 1.7; puff(pl.x, pl.y + .5, pl.z, 16, 3, 4); boom(.6, 180, .5); S.shake = Math.min(.1, S.shake + .03);
  }
  pl.x = clampv(pl.x + pl.vx * dt, 1, W.NX * VS - 1); pl.z = clampv(pl.z + pl.vz * dt, 1, W.NZ * VS - 1);
  const sp = Math.hypot(pl.vx, pl.vz), ux = sp > .5 ? pl.vx / sp : -sn, uz = sp > .5 ? pl.vz / sp : -cs;
  const smashed = bruteCarve(pl.x, pl.y, pl.z, ux, uz);
  const combat = hooks.getCombat();
  if (combat.any) hooks.npcBlast(pl.x, pl.y + 2, pl.z, 2.4);
  if (smashed > 40) { S.shake = Math.min(.08, S.shake + .01); if (Math.random() < .25) boom(.35, 700, .2); }
  let ny = verticalTarget(dt), land = false;
  if (pl.vy <= 0) for (let yy = pl.y; ; yy = Math.max(ny, yy - VS)) {
    if (yy <= 0) { ny = 0; land = true; break; }
    if (bruteFloor(pl.x, yy, pl.z)) { ny = (Math.floor((yy - .02) * INV) + 1) * VS; land = true; break; }
    if (yy <= ny) break;
  }
  pl.y = ny;
  if (land) {
    const v = -pl.vy;
    if (!pl.ground && (v > 16 || B.dive)) bruteBlow(pl.x, pl.y - .3, pl.z, Math.min(5.5, 1.8 + v * .09), 1700, 0, -1, 0, 2.2);
    else if (!pl.ground && v > 6) { puff(pl.x, pl.y + .3, pl.z, 12, 2.5, 3); boom(.45, 150, .4); S.shake = Math.min(.08, S.shake + .025); }
    if (B.dive && pl.y > .3 && B.dive++ < 12) { pl.vy = -30; pl.ground = false; }
    else { B.dive = 0; pl.vy = 0; pl.ground = true; }
  } else pl.ground = false;
  if (S.firing && !B.act && !S.cine) brutePress(0);
  if (B.act) {
    const u = (B.t += dt / (B.act === 1 ? .3 : .6));
    if (!B.hit && u >= (B.act === 1 ? .45 : .62)) {
      B.hit = true;
      const c2 = Math.cos(pl.pitch), lx = -sn * c2, ly = Math.sin(pl.pitch), lz = -cs * c2;
      if (B.act === 1) {
        let hx = pl.x + lx * 5, hy = pl.y + 5.6 + ly * 5, hz = pl.z + lz * 5, r = 3;
        for (; r <= 7.5; r += .75) if (hooks.titanTouch(pl.x + lx * r, pl.y + 5.6 + ly * r, pl.z + lz * r)) break;
        if (r <= 7.5) { r += .8; hx = pl.x + lx * r; hy = pl.y + 5.6 + ly * r; hz = pl.z + lz * r; }
        else if (aim(60) >= 0 && Math.hypot(aimP.x - pl.x, aimP.y - pl.y - 5, aimP.z - pl.z) < 8) { hx = aimP.x + lx * .6; hy = aimP.y + ly * .6; hz = aimP.z + lz * .6; }
        bruteBlow(hx, Math.max(.6, hy), hz, 3, 1600, lx, ly, lz, 1.5);
      } else {
        const x = pl.x - sn * 3, y = pl.y + .9, z = pl.z - cs * 3;
        bruteBlow(x, y, z, 3.6, 1800, -sn, -.5, -cs, 2.4); S.shake = .12; boom(1, 110, 1.1);
        for (const [rad, Rr, P, n, t] of [[5.6, 2.6, 1400, 8, .07], [9.5, 2.3, 1000, 12, .16]]) later(t, () => {
          for (let q = 0; q < n; q++) { const a = q / n * 6.283, ox = Math.cos(a), oz = Math.sin(a); damageSphere(x + ox * rad, y, z + oz * rad, Rr, P, ox, .6, oz, 3); puff(x + ox * rad, y, z + oz * rad, 5, Rr, Rr); }
          hooks.titanHit(x, y + 2, z, rad * .35);
        });
      }
    }
    if (u >= 1) B.act = 0;
  }
  B.amp += ((pl.ground ? Math.min(.75, sp * .07) : 0) - B.amp) * (1 - Math.exp(-8 * dt)); B.ph += sp * dt * .42;
  const sw = B.amp * Math.sin(B.ph), cw = Math.cos(B.ph), air = pl.ground ? 0 : 1, u = B.act ? Math.min(1, B.t) : 0;
  if (pl.ground && sp > 2 && cw * B.pc < 0) { boom(.3, 120, .28); S.shake = Math.min(.06, S.shake + .012); puff(pl.x, pl.y + .3, pl.z, 4, 1.6, 2); }
  B.pc = cw;
  B.lean += ((B.dive ? 1.1 : Math.min(.3, sp * .02) + air * .25) - B.lean) * (1 - Math.exp(-9 * dt));
  B.cy += (pl.y - B.cy) * (1 - Math.exp(-14 * dt));
  B.g.position.set(pl.x, pl.y + Math.abs(sw) * .25, pl.z); B.g.rotation.y = pl.yaw;
  B.legL.rotation.x = sw + air * .5; B.legR.rotation.x = -sw - air * .35;
  let aL = -sw * .7 - air * .6, aR = sw * .7 - air * .6, twist = 0, bend = -B.lean;
  if (B.act === 1) {
    const a = u < .25 ? lerp(0, -.8, ease(u / .25)) : u < .45 ? lerp(-.8, 1.55 + pl.pitch, (u - .25) / .2) : lerp(1.55 + pl.pitch, 0, ease((u - .45) / .55));
    twist = (B.arm ? -1 : 1) * (u < .25 ? -.3 * ease(u / .25) : u < .45 ? lerp(-.3, .45, (u - .25) / .2) : lerp(.45, 0, ease((u - .45) / .55)));
    if (B.arm) aR = a; else aL = a;
  } else if (B.act === 2) {
    aL = aR = u < .5 ? 3 * ease(u / .5) : u < .62 ? lerp(3, .7, ((u - .5) / .12) ** 2) : lerp(.7, 0, ease((u - .62) / .38));
    bend = u < .5 ? .25 * ease(u / .5) : u < .62 ? lerp(.25, -.7, (u - .5) / .12) : lerp(-.7, 0, ease((u - .62) / .38));
  } else if (B.dive) aL = aR = 2.6;
  const beams = keys.KeyB && !B.act && !B.dive && !S.cine;
  if (beams) aL = aR = 1.5 + pl.pitch * .9;
  B.spread += ((beams ? .5 : 0) - B.spread) * (1 - Math.exp(-12 * dt));
  B.armL.rotation.set(aL, 0, -B.spread); B.armR.rotation.set(aR, 0, B.spread); B.body.rotation.set(bend, twist, 0);
  S.shake *= Math.exp(-9 * dt);
  if (!S.cine) {
    const c2 = Math.cos(pl.pitch), lx = -sn * c2, ly = Math.sin(pl.pitch), lz = -cs * c2, hx = pl.x, hy = B.cy + 7, hz = pl.z;
    B.side += ((beams ? 7 : 2.6) - B.side) * (1 - Math.exp(-5 * dt));
    let dx = -lx * 14 + cs * B.side, dy = -ly * 14 + 1.6 + (B.side - 2.6) * .35, dz = -lz * 14 - sn * B.side; const len = Math.hypot(dx, dy, dz); dx /= len; dy /= len; dz /= len;
    const t = raycast(hx, hy, hz, dx, dy, dz, len), d = t < 0 ? len : Math.max(7, t - .7);
    B.camD += (d - B.camD) * (1 - Math.exp(-(d < B.camD ? 22 : 3) * dt));
    camera.position.set(hx + dx * B.camD, Math.max(.6, hy + dy * B.camD), hz + dz * B.camD);
    camera.rotation.set(pl.pitch + (Math.random() - .5) * S.shake, pl.yaw + (Math.random() - .5) * S.shake, 0);
  }
  if (beams) { B.g.updateMatrixWorld(true); B.armL.localToWorld(hbO[0].set(0, -4.2, 0)); B.armR.localToWorld(hbO[1].set(0, -4.2, 0)); handBeams(dt, 3.2, 1.7, 900, B.camD + 3); }
}

// ───────────────────────── tank geometry & player tank
export function tankGeo(body, shade) {
  const P = [body, shade, 0x1b1d20, 0x4d5257, 0x23272b, 0x15171a], L = [[5, 0, -12, 3, 4, 24, 3, 1], [5, 0, -12, 3, 1, 1, 0, 1], [5, 0, 11, 3, 1, 1, 0, 1]];
  for (let k = 0; k < 6; k++) L.push([7, 1, -11 + k * 4, 1, 2, 2, 4, 1]);
  L.push([-5, 2, -11, 10, 4, 22, 1], [-8, 4, -11, 16, 2, 21, 1], [-8, 5, -11, 16, 1, 2, 0], [-5, 2, -11, 10, 2, 1, 2],
    [-4, 5, 4, 8, 1, 5, 6], [6, 6, -2, 2, 1, 6, 2, 1], [-3, 3, 10, 2, 2, 1, 6, 1], [-7, 4, -9, 1, 1, 1, 4, 1]);
  return [voxGeo(.15, P, L),
    voxGeo(.15, P, [[-4, -2, -4, 8, 4, 9, 1], [-4, -2, -4, 1, 4, 1, 0, 1], [-3, -1, 5, 6, 3, 2, 2], [-2, -1, -6, 4, 2, 2, 2], [1, 2, 0, 2, 1, 2, 2], [-3, 2, 0, 2, 1, 2, 6], [-4, 2, 5, 1, 3, 1, 5], [1, 3, -3, 1, 1, 3, 5]]),
    voxGeo(.15, P, [[0, 0, -17, 1, 1, 11, 5], [-1, 0, -18, 3, 1, 2, 5], [0, -1, -18, 1, 3, 2, 5]], .5, .5)];
}

export function tankParts(g, T) {
  vox(g, T[0]); const tur = new THREE.Group(); tur.position.y = 1.1; g.add(tur); vox(tur, T[1]); vox(tur, T[2]); return tur;
}

export const fx_ = (x, y, z, dx, dy, dz) => { for (let k = 0; k < 6; k++) fx(x, y, z, dx * (4 + k * 3) + Math.random() - .5, dy * (4 + k * 3) + Math.random(), dz * (4 + k * 3) + Math.random() - .5, .9 - k * .1, .22 + k * .04, 1 - k * .12, .4); };

export const myTank = { g: new THREE.Group(), tur: null, yaw: 0, spd: 0, cd: 0, camD: 9 };
myTank.tur = tankParts(myTank.g, tankGeo(0x8a7a4f, 0x6f6340)); myTank.g.visible = false; scene.add(myTank.g);

export function tankToggle() {
  const K = myTank; if (S.mode === 'jet') return;
  if (S.mode === 'brute') bruteToggle();
  S.firing = false; puff(pl.x, pl.y + 1, pl.z, 16, 3, 3);
  if (S.mode === 'tank') { S.mode = 'foot'; K.g.visible = false; pl.vx = pl.vz = 0; pl.camY = pl.y + 1.6; hooks.say('ON FOOT', 1.2); hooks.drawBar(); return; }
  S.mode = 'tank'; K.g.visible = true; K.yaw = pl.yaw; K.spd = 0; K.cd = 0; K.camD = 5; pl.pitch = clampv(pl.pitch, -.3, .3);
  boom(.5, 200, .6); hooks.say('TANK', 1.4); hooks.drawBar();
}

export function updateTank(dt) {
  const K = myTank, f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) + S.tF, st = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + S.tS; S.shadowDirty = true;
  pl.yaw += ((keys.ArrowLeft ? 1 : 0) - (keys.ArrowRight ? 1 : 0)) * 2.2 * dt;
  pl.pitch = clampv(pl.pitch + ((keys.ArrowUp ? 1 : 0) - (keys.ArrowDown ? 1 : 0)) * 1.6 * dt, -.5, .7);
  K.yaw -= st * 1.6 * dt * (f < -.15 ? -1 : 1); K.spd += (clampv(f, -1, 1) * 9 - K.spd) * (1 - Math.exp(-2.5 * dt));
  const fx0 = -Math.sin(K.yaw), fz0 = -Math.cos(K.yaw);
  pl.x = clampv(pl.x + fx0 * K.spd * dt, 2, W.NX * VS - 2); pl.z = clampv(pl.z + fz0 * K.spd * dt, 2, W.NZ * VS - 2);
  if (bruteCarve(pl.x, pl.y, pl.z, fx0 * Math.sign(K.spd || 1), fz0 * Math.sign(K.spd || 1), true) > 30) { S.shake = Math.min(.06, S.shake + .01); K.spd *= .96; if (Math.random() < .2) boom(.35, 500, .2); }
  const combat = hooks.getCombat();
  if (combat.any && Math.abs(K.spd) > 1.5) hooks.npcBlast(pl.x, pl.y + .8, pl.z, 1.9);
  let ny = verticalTarget(dt), land = false;
  if (pl.vy <= 0) for (let yy = pl.y; ; yy = Math.max(ny, yy - VS)) {
    if (yy <= 0) { ny = 0; land = true; break; }
    if (bruteFloor(pl.x, yy, pl.z)) { ny = (Math.floor((yy - .02) * INV) + 1) * VS; land = true; break; }
    if (yy <= ny) break;
  }
  pl.y = ny; if (land) { pl.vy = 0; pl.ground = true; } else pl.ground = false;
  const c2 = Math.cos(pl.pitch), lx = -Math.sin(pl.yaw) * c2, ly = Math.sin(pl.pitch), lz = -Math.cos(pl.yaw) * c2;
  K.g.position.set(pl.x, pl.y, pl.z); K.g.rotation.y = K.yaw; K.tur.rotation.y = pl.yaw - K.yaw;
  if ((K.cd -= dt) <= 0 && S.firing && !S.cine) {
    K.cd = 1.1; shoot(7, pl.x + lx * 2.8, pl.y + 1.5 + ly * 2.8, pl.z + lz * 2.8, lx * 75, ly * 75 + 1.5, lz * 75, 1.5);
    if (!sample('tank_shot', .8)) { boom(.8, 260, .6); tone('sawtooth', 160, 50, .3, .1); } S.shake = Math.min(.08, S.shake + .04); K.spd -= 1.2 * Math.sign(lx * fx0 + lz * fz0 || 1);
    fx_(pl.x + lx * 3, pl.y + 1.5 + ly * 3, pl.z + lz * 3, lx, ly, lz);
  }
  S.shake *= Math.exp(-9 * dt);
  if (!S.cine) {
    const hx = pl.x, hy = pl.y + 2.6, hz = pl.z; let dx = -lx * 10.5, dy = -ly * 10.5 + 3.6, dz = -lz * 10.5; const len = Math.hypot(dx, dy, dz); dx /= len; dy /= len; dz /= len;
    const t = raycast(hx, hy, hz, dx, dy, dz, len), d = t < 0 ? len : Math.max(4, t - .6);
    K.camD += (d - K.camD) * (1 - Math.exp(-(d < K.camD ? 22 : 3) * dt));
    camera.position.set(hx + dx * K.camD, Math.max(.6, hy + dy * K.camD), hz + dz * K.camD);
    camera.rotation.set(pl.pitch + (Math.random() - .5) * S.shake, pl.yaw + (Math.random() - .5) * S.shake, 0);
  }
}
