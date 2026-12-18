// ───────────────────────── Titan boss & AI demolition engineer
import * as THREE from 'three';
import {
  VS, INV, HALF, NY, RUB, DENS, BEAR, TIP_TOL, MV, TS,
  T_RISE, T_SEEK, T_SMASH, T_ROAR, T_DEAD, clampv, wrapA, hash3, ease, lerp,
} from './constants.js';
import { S, pl, mission, hooks } from './state.js';
import { scene, camera, boxGeo, solidMat } from './render.js';
import { tone, boom, sample, cue } from './audio.js';
import { W, idx, seenHas, seenSet, seenClr, NB, colTop, rayLong, damageSphere } from './world.js';
import { emit, puff, fx, burst, fires, hotMat, chargeGeo, rayMesh } from './fx.js';
import { bearV, sectionStress, chunks } from './physics.js';
import { shot } from './cinema.js';
import { plantChargeAt, detonate, aimP, aimD, aim } from './weapons.js';
import { jet, jetCrash } from './vehicles.js';

// ───────────────────────── titan: a 23 m golem of 0.8 m blocks
export const titan = {
  root: new THREE.Group(), parts: [], on: false, hp: 0, hp0: 1, state: 0, t: 0, yaw: 0,
  tx: 0, tz: 0, th: 0, th0: 0, ph: 0, pc: 1, amp: 0, anger: 0, think: 0, armT: 0, arm: 0, hit: false,
  doze: 0, hunt: 0, beamT: -1, beamCd: 0, bz: 0, won: false, aim: new THREE.Vector3(), done: [],
};
const tt = new THREE.Vector3(), tt2 = new THREE.Vector3(), tt3 = new THREE.Vector3(), tc = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0);
export const tBeam = new THREE.Group(); tBeam.add(rayMesh(.35, 0xffffff, 1), rayMesh(1, 0xff5a20, .5)); tBeam.visible = false; scene.add(tBeam);
titan.root.visible = false; scene.add(titan.root);

function titanPart(parent, w, h, d, px, py, pz, hang, keep) {
  const n = w * h * d, m = new THREE.InstancedMesh(boxGeo, solidMat, n), L = new Float32Array(n * 3), A = m.instanceMatrix.array, C = new Float32Array(n * 3);
  const K = (x, y, z) => x < 0 || y < 0 || z < 0 || x >= w || y >= h || z >= d ? 0 : keep ? keep(x, y, z) : 1;
  let k = 0;
  for (let y = 0; y < h; y++) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
    const kp = K(x, y, z); if (!kp) continue;
    const lx = (x - (w - 1) / 2) * MV, ly = (hang ? -1 : 1) * (y + .5) * MV, lz = (z - (d - 1) / 2) * MV, a = k * 16;
    L[k * 3] = lx; L[k * 3 + 1] = ly; L[k * 3 + 2] = lz;
    A[a] = A[a + 5] = A[a + 10] = TS; A[a + 15] = 1; A[a + 12] = lx; A[a + 13] = ly; A[a + 14] = lz;
    const skin = kp === 1 && !(K(x - 1, y, z) && K(x + 1, y, z) && K(x, y - 1, z) && K(x, y + 1, z) && K(x, y, z - 1) && K(x, y, z + 1)), v = .75 + .5 * hash3(x, y + 9, z + w);
    if (!skin) tc.setRGB(1.5 * v, .3 * v, .04); else if (hash3(x + w * 7, y + h * 3, z + d) < .07) tc.setRGB(2.4, .7, .1); else tc.setRGB(.2 * v, .19 * v, .22 * v);
    C[k * 3] = tc.r; C[k * 3 + 1] = tc.g; C[k * 3 + 2] = tc.b; k++;
  }
  m.count = k; m.instanceColor = new THREE.InstancedBufferAttribute(C, 3); m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
  const g = new THREE.Group(); g.position.set(px, py, pz); g.add(m); parent.add(g);
  const P = { g, m, L, n: k, n0: k, hx: w * MV / 2, hy: h * MV / 2, hz: d * MV / 2, cy: (hang ? -1 : 1) * h * MV / 2, inv: new THREE.Matrix4() };
  titan.parts.push(P); return P;
}

export function titanBuild() {
  const T = titan, hip = 12 * MV; for (const P of T.parts) P.m.dispose(); T.root.clear(); T.parts.length = 0;
  const leg = (x, y, z) => y > 0 && y < 5 && (x % 3 === 0) && (z % 3 === 0) ? 0 : 1, arm = (x, y, z) => y > 0 && y < 6 && x !== 1 && z !== 1 ? 0 : 1;
  T.legL = titanPart(T.root, 4, 12, 4, -3 * MV, hip, 0, true, leg); T.legR = titanPart(T.root, 4, 12, 4, 3 * MV, hip, 0, true, leg);
  T.torso = titanPart(T.root, 12, 12, 6, 0, hip, 0, false, (x, y, z) => {
    const wx = y < 2 ? 1 : y < 5 ? 2 : 0; if (x < wx || x > 11 - wx) return 0;
    return x > 3 && x < 8 && y > 5 && y < 10 ? z ? z === 1 ? 2 : 1 : 0 : 1;
  });
  T.head = titanPart(T.torso.g, 5, 5, 5, 0, 12 * MV, -.4, false, (x, y, z) => y === 1 && x > 0 && x < 4 ? z ? z === 1 ? 2 : 1 : 0 : y === 4 && (x === 0 || x === 4) && z !== 2 ? 0 : 1);
  T.armL = titanPart(T.torso.g, 3, 13, 3, -7.5 * MV, 11 * MV, 0, true, arm); T.armR = titanPart(T.torso.g, 3, 13, 3, 7.5 * MV, 11 * MV, 0, true, arm);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(chargeGeo, hotMat); e.scale.setScalar(5); e.position.set(s * MV, 3 * MV, -2.6 * MV); T.head.g.add(e); }
  T.hp = 0; for (const P of T.parts) T.hp += P.n; T.hp0 = T.hp;
}

export function roar(v = 1) {
  const pos = titan.on ? titan.root.position : null;
  if (sample('titan_roar', Math.min(1, .8 * v), pos, .01, 1, 800)) return;
  tone('sawtooth', 95, 38, 1.9, .28 * v, pos, 0.02); tone('square', 61, 30, 2.2, .12 * v, pos, 0.02); boom(.7 * v, 300, 1.8, pos, 0.02);
}

export function titanSpawn() {
  const T = titan;
  if (T.on) { titanDie(); return; }
  titanBuild();
  let bx = 9, bz = 9, bd = -1;
  for (const x of [9, W.NX * VS - 9]) for (const z of [9, W.NZ * VS - 9]) { const d = Math.hypot(x - pl.x, z - pl.z); if (d > bd) { bd = d; bx = x; bz = z; } }
  T.root.position.set(bx, -24, bz); T.yaw = Math.atan2(bx - W.CX, bz - W.CZ); T.on = true; T.state = T_RISE; T.t = T.anger = T.ph = T.amp = T.armT = T.hunt = T.beamCd = 0; T.beamT = -1; T.think = 0; T.won = false; T.done.length = 0; T.root.visible = true;
  hooks.say('THE TITAN WAKES', 3); roar();
  shot(tt.set(bx, 12, bz).clone(), 46, 6, 3.6, .7);
}

function titanShed(P, k, spd) {
  const L = P.L, A = P.m.instanceMatrix.array, C = P.m.instanceColor.array, last = P.n - 1, o = k * 3, l = last * 3;
  tt2.set(L[o], L[o + 1], L[o + 2]).applyMatrix4(P.m.matrixWorld);
  if (Math.random() < .7) emit(tt2.x, Math.max(.3, tt2.y), tt2.z, (Math.random() - .5) * spd, Math.random() * spd, (Math.random() - .5) * spd, C[o], C[o + 1], C[o + 2], 1.6 + Math.random() * 1.8, Math.random() < .5);
  if (k !== last) {
    L[o] = L[l]; L[o + 1] = L[l + 1]; L[o + 2] = L[l + 2]; C[o] = C[l]; C[o + 1] = C[l + 1]; C[o + 2] = C[l + 2];
    A[k * 16 + 12] = A[last * 16 + 12]; A[k * 16 + 13] = A[last * 16 + 13]; A[k * 16 + 14] = A[last * 16 + 14];
  }
  P.n = last;
}

export function titanHit(x, y, z, Rr) {
  const T = titan; if (!T.on || T.state === T_DEAD) return 0;
  let hit = 0; const R2 = Rr * Rr, seed = ++S.hitSeed;
  for (const P of T.parts) {
    if (!P.n) continue;
    tt.set(x, y, z).applyMatrix4(P.inv);
    if (Math.abs(tt.x) > P.hx + Rr || Math.abs(tt.y - P.cy) > P.hy + Rr || Math.abs(tt.z) > P.hz + Rr) continue;
    const L = P.L, n0 = P.n;
    for (let k = P.n - 1; k >= 0; k--) {
      const dx = L[k * 3] - tt.x, dy = L[k * 3 + 1] - tt.y, dz = L[k * 3 + 2] - tt.z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < R2 && hash3(k, seed, 7) < 1.25 - d2 / R2) titanShed(P, k, 6);
    }
    if (P.n < P.n0 * .3) while (P.n) titanShed(P, P.n - 1, 4);
    if (P.n !== n0) { hit += n0 - P.n; P.m.count = P.n; P.m.instanceMatrix.needsUpdate = P.m.instanceColor.needsUpdate = true; }
  }
  if (hit) { T.hp -= hit; T.anger += hit; if (!T.torso.n || !T.head.n || !T.legL.n || !T.legR.n || T.hp < T.hp0 * .42) titanDie(); }
  return hit;
}

export function titanTouch(x, y, z) {
  const T = titan; if (!T.on || T.state === T_DEAD) return false;
  for (const P of T.parts) { if (!P.n) continue; tt.set(x, y, z).applyMatrix4(P.inv); if (Math.abs(tt.x) < P.hx + .4 && Math.abs(tt.y - P.cy) < P.hy + .4 && Math.abs(tt.z) < P.hz + .4) return true; }
  return false;
}

export function titanDie() {
  const T = titan; if (!T.on || T.state === T_DEAD) return;
  T.state = T_DEAD; T.t = 0; T.beamT = -1; tBeam.visible = false; hooks.say('TITAN DESTROYED', 3); roar(.7);
  shot(tt.copy(T.root.position).setY(12).clone(), 44, 8, 4, .45);
}

function titanThink() {
  const T = titan, p = T.root.position;
  if (mission.zom && T.hunt < 2) T.hunt = 2;   // among the dead it wants you and nothing else
  if (T.anger > 40) { T.anger = 0; T.hunt = 7; if (T.beamCd <= 0 && (S.mode === 'jet' || Math.hypot(pl.x - p.x, pl.z - p.z) > 22)) { T.beamT = 0; T.beamCd = 9; if (!sample('titan_beam', .8, p, .01)) tone('sawtooth', 200, 900, .9, .1, p, 0.02); } }
  if (T.hunt > 0) { const q = S.mode === 'jet' ? jet.pos : pl; T.tx = clampv(q.x, 6, W.NX * VS - 6); T.tz = clampv(q.z, 6, W.NZ * VS - 6); T.th = 0; if (T.state === T_SMASH && (T.th0 || Math.hypot(T.tx - p.x, T.tz - p.z) > 11)) T.state = T_SEEK; return; }
  for (let i = T.done.length - 1; i >= 0; i--) if ((T.done[i][2] -= .6) <= 0) T.done.splice(i, 1);
  if (T.state !== T_SEEK) return;
  let best = 0, bx = -1, bz = 0, bh = 0;
  for (let gz = 12; gz < W.NZ; gz += 16) for (let gx = 12; gx < W.NX; gx += 16) {
    const h = colTop(gx, gz); if (h < 18) continue;
    let s = Math.pow(h, 1.2) / (1 + Math.hypot(gx * VS - p.x, gz * VS - p.z) / 25);
    for (const d of T.done) if (Math.abs(d[0] - gx * VS) + Math.abs(d[1] - gz * VS) < 9) s *= .1;
    if (s > best) { best = s; bx = gx; bz = gz; bh = h; }
  }
  if (bx < 0) { T.tx = W.CX; T.tz = W.CZ; T.th = 0; if (!T.won) { T.won = true; T.state = T_ROAR; T.t = 0; roar(); hooks.say('NOTHING LEFT STANDING', 3); } return; }
  T.tx = bx * VS; T.tz = bz * VS; T.th = bh;
}

function titanBlow(x, y, z, Rr, P, fX, fY, fZ) {
  damageSphere(x, y, z, Rr, P, fX, fY, fZ, 3); puff(x, y, z, 18, Rr * 1.4, Rr * 1.2);
  const d = Math.hypot(x - camera.position.x, z - camera.position.z);
  S.shake = Math.min(.1, S.shake + .5 / (1 + d * .12)); if (!sample('titan_step', Math.min(1, 2.5 / (1 + d * .05)), { x, y, z }, 0, 1, 200)) boom(Math.min(1, 2.5 / (1 + d * .05)), 130, .9, { x, y, z }, 0);
  if (S.mode !== 'jet') { const pd = Math.hypot(pl.x - x, pl.z - z) + .5; if (pd < Rr + 3 && pl.y < y + 4) { hooks.hurt(24, x, z); pl.vx += (pl.x - x) / pd * 9; pl.vz += (pl.z - z) / pd * 9; pl.vy = 8; pl.ground = false; } }
}

export function updateTitan(dt) {
  const T = titan; if (!T.on) return;
  const p = T.root.position; T.t += dt; S.shadowDirty = true;
  if (T.state === T_RISE) {
    p.y = Math.min(0, -24 + T.t * 7.5); S.shake = Math.max(S.shake, .05 / (1 + Math.hypot(p.x - camera.position.x, p.z - camera.position.z) * .03));
    if (Math.random() < dt * 30) puff(p.x + (Math.random() - .5) * 9, .5, p.z + (Math.random() - .5) * 6, 3, 3, 5);
    if (p.y >= 0) { T.state = T_SEEK; T.think = 0; }
  } else if (T.state === T_DEAD) {
    T.torso.g.rotation.x = Math.min(.5, T.t * .35); p.y = -T.t * 1.2;
    if (Math.random() < dt * 9) { T.torso.g.getWorldPosition(tt3); burst(tt3.x + (Math.random() - .5) * 8, tt3.y + Math.random() * 10, tt3.z + (Math.random() - .5) * 5, 1.6); boom(.5, 500, .4, tt3, 0.02); }
    if (T.t > 1.7) {
      T.torso.g.getWorldPosition(tt3);
      for (const P of T.parts) { while (P.n) titanShed(P, P.n - 1, 11); P.m.count = 0; }
      burst(tt3.x, tt3.y + 5, tt3.z, 4); puff(tt3.x, tt3.y, tt3.z, 40, 9, 7); boom(1, 200, 3, tt3, 0.015); S.shake = .12; fires.push([tt3.x, 1, tt3.z, 14, 3]);
      T.on = false; T.root.visible = false;
    }
  } else {
    T.anger = Math.max(0, T.anger - 6 * dt); T.hunt -= dt; T.beamCd -= dt;
    if ((T.think -= dt) <= 0) { T.think = .6; titanThink(); }
    const dx = T.tx - p.x, dz = T.tz - p.z, dist = Math.hypot(dx, dz), err = wrapA(Math.atan2(-dx, -dz) - T.yaw), fX = -Math.sin(T.yaw), fZ = -Math.cos(T.yaw);
    const reach = T.hunt > 0 ? 8.5 : T.th > 60 ? 10 : 1.5;
    let walk = 0;
    if (T.state === T_ROAR) { if (T.t > 1.9) { T.state = T_SEEK; T.think = 0; } }
    else {
      if (dist > .5) T.yaw += clampv(err * 3, -1, 1) * dt;
      if (T.state === T_SEEK) {
        if (dist > reach) { if (Math.abs(err) < .7) walk = T.hunt > 0 ? 6.5 : 4.4; }
        else if (T.hunt > 0) { if (S.mode !== 'jet') { T.state = T_SMASH; T.t = 0; T.th0 = 0; T.armT = 0; T.hit = false; } }
        else if (T.th > 60) { T.state = T_SMASH; T.t = 0; T.th0 = T.th; T.armT = 0; T.hit = false; }
        else { T.done.push([T.tx, T.tz, 45]); T.think = 0; }
      } else if (T.th0) {
        if (dist > 2 && T.t < 18) { if (Math.abs(err) < .7) walk = 1.4; }
        else { T.done.push([T.tx, T.tz, 45]); T.state = T_ROAR; T.t = 0; roar(); }
      }
    }
    p.x = clampv(p.x + fX * walk * dt, 5, W.NX * VS - 5); p.z = clampv(p.z + fZ * walk * dt, 5, W.NZ * VS - 5);
    T.amp += ((walk ? .5 : 0) - T.amp) * (1 - Math.exp(-6 * dt)); T.ph += walk * dt * .34;
    const sw = T.amp * Math.sin(T.ph), cw = Math.cos(T.ph), up = T.state === T_ROAR ? Math.sin(Math.min(1, T.t / 1.9) * Math.PI) : 0;
    T.legL.g.rotation.x = sw; T.legR.g.rotation.x = -sw; p.y = -12 * MV * (1 - Math.cos(sw));
    T.root.rotation.y = T.yaw; T.head.g.rotation.x = up * .5; T.torso.g.rotation.x = up * .12;
    T.armL.g.rotation.set(-sw * .6, 0, -up * 1.3); T.armR.g.rotation.set(sw * .6, 0, up * 1.3);
    if (walk && cw * T.pc < 0) { const P = cw < 0 ? T.legL : T.legR; tt3.set(0, -12 * MV, 0).applyMatrix4(P.g.matrixWorld); titanBlow(tt3.x, 1.2, tt3.z, 2.8, 900, fX, -.4, fZ); }
    T.pc = cw;
    if (T.state === T_SMASH) {
      const u = (T.armT += dt) / 1.5; let A = T.arm ? T.armR : T.armL; if (!A.n) A = T.arm ? T.armL : T.armR;
      if (A.n) A.g.rotation.x = u < .55 ? 2.9 * ease(u / .55) : u < .7 ? lerp(2.9, 1, ((u - .55) / .15) ** 2) : lerp(1, 0, ease(Math.min(1, (u - .7) / .3)));
      T.torso.g.rotation.x = u < .55 ? .15 * ease(u / .55) : u < .7 ? lerp(.15, -.4, (u - .55) / .15) : lerp(-.4, 0, ease(Math.min(1, (u - .7) / .3)));
      if (!T.hit && u >= .7) {
        T.hit = true;
        if (A.n) { tt3.set(0, -13 * MV, 0).applyMatrix4(A.g.matrixWorld); const hx = tt3.x, hy = tt3.y, hz = tt3.z; titanBlow(hx, hy, hz, 4.6, 1600, fX, -.7, fZ); damageSphere(hx + fX * 2, Math.max(1.5, hy * .45), hz + fZ * 2, 3.6, 1300, fX, -.3, fZ, 3); }
        else titanBlow(p.x + fX * 4, 1.5, p.z + fZ * 4, 4, 1500, fX, 0, fZ);
      }
      if (u >= 1) { T.armT = 0; T.arm ^= 1; T.hit = false; if (!T.th0 && (T.hunt <= 0 || dist > 11)) T.state = T_SEEK; }
    }
    if ((T.doze -= dt) <= 0 && (walk || T.state === T_SMASH)) {
      T.doze = .12;
      for (const P of [T.legL, T.legR]) { tt3.set(0, -6 * MV, 0).applyMatrix4(P.g.matrixWorld); const lx = tt3.x, ly = tt3.y, lz = tt3.z; damageSphere(lx, ly, lz, 2.6, 700, fX, 0, fZ, 2); damageSphere(lx, 1.8, lz, 2.4, 700, fX, 0, fZ, 2); }
      damageSphere(p.x + fX * 2, 12 * MV + 5, p.z + fZ * 2, 4.6, 700, fX, 0, fZ, 2); damageSphere(p.x + fX * 2, 12 * MV + 11, p.z + fZ * 2, 3.4, 700, fX, 0, fZ, 2);
    }
    if (T.beamT >= 0) {
      T.beamT += dt; const q = S.mode === 'jet' ? jet.pos : camera.position;
      T.head.g.getWorldPosition(tt3); const ox = tt3.x, oy = tt3.y + 2.2, oz = tt3.z;
      if (T.beamT < .9) T.aim.copy(q);
      else {
        T.aim.lerp(q, 1 - Math.exp(-2.4 * dt));
        tt3.copy(T.aim).sub(tBeam.position.set(ox, oy, oz)); const far = tt3.length(); tt3.multiplyScalar(1 / far);
        const bx = tt3.x, by = tt3.y, bz = tt3.z, t = rayLong(ox, oy, oz, bx, by, bz, 700), len = t < 0 ? 700 : t;
        tBeam.quaternion.setFromUnitVectors(UP, tt3); tBeam.scale.set(1, len, 1); tBeam.visible = true;
        if (t >= 0 && (T.bz -= dt) <= 0) { T.bz = .05; damageSphere(ox + bx * len, oy + by * len, oz + bz * len, 1.7, 500, bx, by, bz, 2); fx(ox + bx * len, oy + by * len, oz + bz * len, 0, 4, 0, 2, .6, 1, 0); }
        const wx = q.x - ox, wy = q.y - oy, wz = q.z - oz, s = wx * bx + wy * by + wz * bz;
        if (s > 0 && s < len && Math.hypot(wx - bx * s, wy - by * s, wz - bz * s) < (S.mode === 'jet' ? 5 : 2)) {
          if (S.mode === 'jet') { hooks.say('SHOT DOWN', 2); jetCrash(); } else { pl.vx += bx * 14; pl.vz += bz * 14; pl.vy = 9; pl.ground = false; }
          T.beamT = 9;
        }
      }
      if (T.beamT > 2.2) { T.beamT = -1; tBeam.visible = false; }
    }
  }
  T.root.updateMatrixWorld(true);
  for (const P of T.parts) P.inv.copy(P.m.matrixWorld).invert();
}

// ───────────────────────── AI demolition engineer
export const eng = { plan: null, msg: '' };
export const engArrow = new THREE.Mesh(
  new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -.12, .74, 0, -.12, .74, 0, .12, 0, 0, -.12, .74, 0, .12, 0, 0, .12, .74, 0, -.32, 1, 0, 0, .74, 0, .32], 3)),
  new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: .6, depthWrite: false, side: THREE.DoubleSide, fog: false })
);
engArrow.visible = false; scene.add(engArrow);

export function engineer(seed, tries = 0) {
  if (eng.plan || S.cine || S.mode !== 'foot') return;
  const NX = W.NX, NZ = W.NZ, NXZ = W.NXZ, N = W.N, mat = W.mat, sup = W.sup;
  let i0 = seed;
  if (seed === undefined) {
    if (aim(150) < 0) { hooks.say('AIM AT A BUILDING', 1.4); return; }
    const hx = Math.floor((aimP.x + aimD.x * HALF) * INV), hy = Math.floor((aimP.y + aimD.y * HALF) * INV), hz = Math.floor((aimP.z + aimD.z * HALF) * INV);
    i0 = hx > 0 && hx < NX - 1 && hz > 0 && hz < NZ - 1 && hy >= 0 && hy < NY - 1 ? idx(hx, hy, hz) : -1;
  }
  if (i0 < 0 || !mat[i0] || mat[i0] === RUB || sup[i0] <= 0) { hooks.say('AIM AT A BUILDING', 1.4); return; }
  const comp = [i0]; seenSet(i0);
  for (let h = 0; h < comp.length; h++) for (let k = 0; k < 6; k++) {
    const n = comp[h] + NB[k]; if (n < 0 || n >= N || seenHas(n)) continue;
    const mn = mat[n]; if (mn && mn !== RUB && sup[n] > 0) { seenSet(n); comp.push(n); }
  }
  let y0 = NY, y1 = 0; for (const v of comp) { seenClr(v); const y = (v / NXZ) | 0; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const yc = y0 + 7, hgt = (y1 - y0) * VS;
  const LW = Math.ceil(NX / 7), cM = new Float64Array(LW * LW), cX = new Float64Array(LW * LW), cZ = new Float64Array(LW * LW), cover = new Int16Array(LW * LW);
  let M0 = 0, nb = 0;
  for (const v of comp) {
    const y = (v / NXZ) | 0, x = v % NX, z = ((v / NX) | 0) % NZ;
    if (y > yc) { const m = DENS[mat[v]], c = ((x / 7) | 0) + ((z / 7) | 0) * LW; M0 += m; cM[c] += m; cX[c] += m * (x + .5); cZ[c] += m * (z + .5); }
    else if (y === yc && BEAR[mat[v]] && mat[v - NXZ] && sup[v - NXZ] >= sup[v]) bearV[nb++] = v;
  }
  if (nb < 6 || M0 < 300) { hooks.say('NOTHING THERE TO BRING DOWN', 1.6); return; }
  const piers = new Map();
  let ext = 0, gx = 0, gz = 0;
  for (let j = 0; j < nb; j++) {
    const v = bearV[j], x = v % NX, z = ((v / NX) | 0) % NZ, c = ((x / 7) | 0) + ((z / 7) | 0) * LW;
    let P = piers.get(c); if (!P) piers.set(c, P = { x: 0, z: 0, n: 0, c, v: [] });
    P.x += x + .5; P.z += z + .5; P.n++; P.v.push(v); gx += x + .5; gz += z + .5;
  }
  gx /= nb; gz /= nb;
  const PL = [...piers.values()]; for (const P of PL) { P.x /= P.n; P.z /= P.n; ext = Math.max(ext, Math.hypot(P.x - gx, P.z - gz)); }
  const al = Math.hypot(aimD.x, aimD.z) || 1, ax = aimD.x / al, az = aimD.z / al;
  let evals = 0, best = null;
  for (let j = 0; j < 16 && hgt > 1.6 * ext * VS; j++) {
    const a = j * Math.PI / 8, dx = Math.cos(a), dz = Math.sin(a);
    let col = 0;
    for (let r = ext + 8; r < ext + hgt * INV; r += 10) { const qx = Math.round(gx + dx * r), qz = Math.round(gz + dz * r); if (qx > 0 && qx < NX - 1 && qz > 0 && qz < NZ - 1) col += colTop(qx, qz) * VS; }
    PL.sort((p, q) => (q.x - p.x) * dx + (q.z - p.z) * dz);
    cover.fill(0);
    for (const P of PL) for (let b = -3; b <= 3; b++) for (let c = Math.abs(b) - 3; c <= 3 - Math.abs(b); c++) { const i = P.c + c + b * LW; if (i >= 0 && i < LW * LW) cover[i]++; }
    let M = 0, SX = 0, SZ = 0, k = 1, r = 0, fail = false;
    for (let i = 0; i < LW * LW; i++) if (cover[i] && cM[i]) { M += cM[i]; SX += cX[i]; SZ += cZ[i]; }
    for (; k < PL.length && k <= 80; k++) {
      for (let b = -3, pc = PL[k - 1].c; b <= 3; b++) for (let c = Math.abs(b) - 3; c <= 3 - Math.abs(b); c++) { const i = pc + c + b * LW; if (i >= 0 && i < LW * LW && --cover[i] === 0 && cM[i]) { M -= cM[i]; SX -= cX[i]; SZ -= cZ[i]; } }
      if (M < M0 * .3) break;
      const cx = SX / M, cz = SZ / M;
      let n = 0, pmax = -1e9;
      for (let q = k; q < PL.length; q++) for (const v of PL[q].v) { bearV[nb + n++] = v; const pr = (v % NX + .5 - cx) * dx + (((v / NX) | 0) % NZ + .5 - cz) * dz; if (pr > pmax) pmax = pr; }
      evals++;
      if (pmax < -TIP_TOL) { fail = true; r = 9; break; }
      r = sectionStress(nb, nb + n, M, cx, cz); if (r > 1.3) { fail = true; break; }
    }
    if (!fail) continue;
    const score = col / 6 - k + 2.5 * (dx * ax + dz * az);
    if (!best || score > best.score) best = { score, k, dx, dz, col, r, q: PL.slice(0, k) };
  }
  let how;
  if (best) how = `fall line ${['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'][Math.round(Math.atan2(best.dz, best.dx) / (Math.PI / 4)) & 7]}${best.col > 12 ? ' onto its neighbour' : ''}, predicted ${best.r > 8 ? 'overturn' : 'load ' + Math.round(best.r * 100) + '%'}`;
  else if (PL.length <= 88) { PL.sort((p, q) => Math.hypot(p.x - gx, p.z - gz) - Math.hypot(q.x - gx, q.z - gz)); best = { k: PL.length, dx: 0, dz: 0, q: PL }; how = 'too squat to topple: implosion, centre first'; }
  else { hooks.say('TOO BIG FOR 88 CHARGES', 2); eng.msg = `AI ENGINEER · ${evals} cut plans tested · none brings it down`; return; }
  const { dx, dz } = best;
  eng.plan = { q: best.q.map(P => [P.x * VS, (yc + .5) * VS, P.z * VS]), i: 0, t: 0, n: 9, stage: 0, dx, dz, x: gx * VS, z: gz * VS, hgt, gx: Math.round(gx), gz: Math.round(gz), top: y1, tries };
  eng.msg = `AI ENGINEER · ${comp.length} voxels, ${hgt.toFixed(0)} m, ${Math.round(M0 * .008)} t · ${PL.length} piers · ${evals} cut plans tested\nplan: ${best.k} charges, ${how}`;
  if (dx || dz) { engArrow.position.set((gx + dx * ext) * VS, .15, (gz + dz * ext) * VS); engArrow.rotation.y = -Math.atan2(dz, dx); engArrow.scale.set(hgt, 1, hgt * .5); engArrow.visible = true; }
  hooks.say('AI ENGINEER: PLAN READY', 2);
}

export function stepEngineer(dt) {
  const P = eng.plan; if (!P) return;
  P.t += dt;
  if (P.stage === 0) {
    while (P.i < P.q.length && P.t > P.i * .08) { const c = P.q[P.i++]; plantChargeAt(c[0], c[1], c[2]); }
    if (P.i >= P.q.length && P.t > P.i * .08 + .4) { P.stage = 1; P.t = 0; }
  } else if (P.stage === 1) {
    const n = 3 - Math.floor(P.t);
    if (n !== P.n && n > 0) { P.n = n; hooks.say(String(n), .8); cue('beep', .45, () => tone('square', 880, 880, .12, .08), 1, 0); }
    if (P.t >= 3) {
      P.stage = 2; P.t = 0; detonate(); hooks.say('FIRE IN THE HOLE', 1.6);
      shot(new THREE.Vector3(P.x, P.hgt * .45, P.z), clampv(P.hgt * 1.5, 26, 80), P.hgt * .2 + 4, 6.5, .4, P.dx || P.dz ? Math.atan2(P.dx, -P.dz) : undefined);
    }
  } else if (!P.chk && (P.t > 16 || (P.t > 6 && chunks.length < 3))) {
    P.chk = true; let top = 0, seed = -1;
    for (let b = -14; b <= 14; b += 7) for (let a = -14; a <= 14; a += 7) { const x = clampv(P.gx + a, 1, W.NX - 2), z = clampv(P.gz + b, 1, W.NZ - 2), h = colTop(x, z); if (h > top && W.sup[idx(x, h, z)] > 0) { top = h; seed = idx(x, h, z); } }
    if (top > P.top * .55 && P.tries < 2 && !S.cine) { eng.plan = null; engArrow.visible = false; hooks.say('STILL STANDING: SECOND CUT', 2); engineer(seed, P.tries + 1); }
  } else if (P.chk && P.t > 11) { eng.plan = null; eng.msg = ''; engArrow.visible = false; }
}
