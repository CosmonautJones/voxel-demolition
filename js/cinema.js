// ───────────────────────── director camera & instant replay
import * as THREE from 'three';
import { RW, RH, RN, RCOL, clampv, lerp } from './constants.js';
import { S, hooks } from './state.js';
import { camera, cv, skyHit } from './render.js';
import { rayLong } from './world.js';

const lboxEl = document.getElementById('lbox');
const crossEl = document.getElementById('cross');

// ───────────────────────── director: picks a clear vantage, slows time and follows the action
export function shot(sub, dist, up, dur, slow, pref) {   // sub: a Vector3 that is followed live (a falling body's position)
  if (!S.autoCine || S.cine || S.cineCool > 0 || S.replay) return;
  const a0 = pref === undefined ? Math.atan2(camera.position.z - sub.z, camera.position.x - sub.x) : pref, sy = Math.max(2, sub.y);
  let best = -1, bx = 0, bz = 0;
  for (let k = 0; k < 10; k++) {   // ten azimuths, starting from the preferred one; keep the one with the longest clear sight line
    const a = a0 + (k & 1 ? -1 : 1) * ((k + 1) >> 1) * .628, cx = Math.cos(a), cz = Math.sin(a), l = Math.hypot(dist, up);
    const t = rayLong(sub.x, sy + 1, sub.z, cx * dist / l, up / l, cz * dist / l, l), free = t < 0 ? l : t;
    if (skyHit(sub.x + cx * dist, sy + up, sub.z + cz * dist)) continue;
    const s = free - k * .02 * l; if (s > best) { best = s; bx = cx * Math.min(dist, free * dist / l - 1); bz = cz * Math.min(dist, free * dist / l - 1); }
  }
  if (best < 6) return;
  S.cine = { sub, pos: new THREE.Vector3(sub.x + bx, sy + up, sub.z + bz), look: sub.clone(), t: 0, dur, slow };
  lboxEl.style.borderWidth = '9vh 0'; crossEl.style.display = 'none';
}

export function bigFall(c, m) {
  const d = clampv(14 + Math.cbrt(m) * 1.1, 26, 80);
  shot(c.mesh.position, d, 5 + d * .14, 4.6, .32);
}

export function endCine() {
  if (!S.cine) return;
  S.cine = null; S.cineCool = 7; camera.fov = 72; camera.updateProjectionMatrix();
  lboxEl.style.borderWidth = '0'; crossEl.style.display = '';
}

export function stepCine(rdt) {
  S.cineCool -= rdt;
  if (!S.cine) { S.timeScale += (1 - S.timeScale) * Math.min(1, rdt * 5); return; }
  const C = S.cine; C.t += rdt;
  S.timeScale += (C.slow - S.timeScale) * Math.min(1, rdt * 6);
  C.look.lerp(C.sub, 1 - Math.exp(-4 * rdt));
  camera.position.copy(C.pos); camera.lookAt(C.look); camera.rotation.z += (Math.random() - .5) * S.shake;
  camera.fov = lerp(54, 44, C.t / C.dur); camera.updateProjectionMatrix();
  if (C.t > C.dur) endCine();
}

// ───────────────────────── instant replay: the last five seconds of action, kept as a ring of small frames
const repC = document.createElement('canvas');
const repEl = document.getElementById('rep'), repLab = document.getElementById('replab');
repC.width = RW * RCOL; repC.height = RH * (RN / RCOL); repEl.width = RW; repEl.height = RH;
const repG = repC.getContext('2d', { alpha: false }), repO = repEl.getContext('2d', { alpha: false });

export function record(rdt) {   // called straight after the frame is drawn, while the canvas still holds it
  if (hooks.isActionHot()) S.hot = 1.2;
  if ((S.hot -= rdt) <= 0 || (S.recT += rdt) < 1 / 30 || !cv.width || !cv.height) return;   // nothing to copy while the page has no size
  S.recT = 0; repG.drawImage(cv, (S.recI % RCOL) * RW, ((S.recI / RCOL) | 0) * RH, RW, RH); S.recI = (S.recI + 1) % RN; if (S.recN < RN) S.recN++;
}

export function toggleReplay() {
  if (S.replay) { S.replay = null; repEl.style.display = repLab.style.display = 'none'; return; }
  if (S.recN < 20) { hooks.say('NOTHING TO REPLAY YET', 1.4); return; }
  S.replay = { f: 0 }; repEl.style.display = repLab.style.display = 'block';
}

export function stepReplay(rdt) {
  const R = S.replay; R.f += rdt * 15;   // half speed
  if (R.f >= S.recN) { toggleReplay(); return; }
  const i = (S.recI - S.recN + (R.f | 0) + RN) % RN;
  repO.drawImage(repC, (i % RCOL) * RW, ((i / RCOL) | 0) * RH, RW, RH, 0, 0, RW, RH);
}
