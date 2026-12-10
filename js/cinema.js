// ───────────────────────── director camera & instant replay
import * as THREE from 'three';
import { RW, RH, RN, RCOL, clampv, lerp } from './constants.js';
import { S, pl, hooks } from './state.js';
import { scene, camera, cv, skyHit } from './render.js';
import { rayLong } from './world.js';
import { voxGeo, VOXM } from './fx.js';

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

// ───────────────────────── other views: from overhead, and a director that cuts between angles while you play
// The game still moves and aims through your own eyes; only the picture is taken from somewhere else, for the length of
// one frame. A figure stands where you are. A line runs from it to where the gun points, since the ring in the middle of
// the screen no longer shows that: looking down brings that point nearer, looking up sends it away.
export const VIEWS = ['First person', 'Overhead', 'Director'];
const ME = [0xffb21a, 0x2f3d4a, 0x39424d, 0xd9a77c, 0xf3f1ea, 0x1c1e22];
const me = new THREE.Group(), meLegs = [0, 1].map(k => new THREE.Mesh(voxGeo(.1, ME, [[k ? 0 : -2, 0, -1, 2, 8, 2, 3]], 0, 8, 0), VOXM));
me.add(new THREE.Mesh(voxGeo(.1, ME, [[-2, 8, -1, 4, 6, 2, 1], [-3, 8, -1, 1, 6, 2, 2], [2, 8, -1, 1, 6, 2, 2], [-2, 14, -2, 4, 3, 4, 4], [-2, 17, -2, 4, 1, 4, 5], [1, 10, -7, 1, 1, 7, 6]]), VOXM), meLegs[0], meLegs[1]);
meLegs[0].position.y = meLegs[1].position.y = .8;
const aimM = new THREE.MeshBasicMaterial({ color: 0xff5a2a, transparent: true, opacity: .6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
const aimLine = new THREE.Mesh(new THREE.BoxGeometry(.09, .09, 1).translate(0, 0, .5), aimM), aimDot = new THREE.Mesh(new THREE.BoxGeometry(.3, .3, .3), aimM);
{ const r = new THREE.Mesh(new THREE.RingGeometry(.62, .8, 28).rotateX(-Math.PI / 2), aimM); r.position.y = .06; me.add(r); }   // a ring on the ground round your feet, so you can be found from high up
me.visible = aimLine.visible = aimDot.visible = false; scene.add(me, aimLine, aimDot);
const SHOT = [[1, 7], [2, 5], [0, 6], [3, 4], [4, 6]];   // the director's running order: which angle, and for how many seconds
const vw = { on: false, k: 0, t: 0, a: 0, x: 0, z: 0, yaw: 0, p: new THREE.Vector3(), q: new THREE.Quaternion(), c: [0, 0, 0, 0, 0, 0], d: new THREE.Vector3() };
function angle(k, t, c) {   // where angle k puts the camera t seconds into its shot (c[0..2]) and what it looks at (c[3..5])
  const x = pl.x, y = pl.y, z = pl.z, sn = Math.sin(k > 1 ? vw.yaw : pl.yaw), cs = Math.cos(k > 1 ? vw.yaw : pl.yaw);   // you face (-sn, -cs); your right is (cs, -sn)
  if (k === 0) { c[0] = x + sn * 1.5; c[1] = y + 17; c[2] = z + cs * 1.5; c[3] = x - sn * 3; c[4] = y; c[5] = z - cs * 3; }   // overhead: the way you face is up the screen
  else if (k === 1) { const a = vw.a + t * .3; c[0] = x + Math.cos(a) * 13; c[1] = y + 6.5; c[2] = z + Math.sin(a) * 13; c[3] = x; c[4] = y + 1.2; c[5] = z; }   // a slow circle round you
  else if (k === 2) { c[0] = x + sn * 5.5 + cs * 1.2; c[1] = y + 2.8; c[2] = z + cs * 5.5 - sn * 1.2; c[3] = x - sn * 8; c[4] = y + 1.2; c[5] = z - cs * 8; }   // over your shoulder
  else if (k === 3) { c[0] = x - sn * 7 + cs * 2.5; c[1] = y + .8; c[2] = z - cs * 7 - sn * 2.5; c[3] = x; c[4] = y + 1.3; c[5] = z; }   // low, from in front of you
  else { c[0] = vw.x; c[1] = y + 19; c[2] = vw.z; c[3] = x; c[4] = y + 1; c[5] = z; }   // high and wide, from one spot
}
export function viewCam(rdt) {   // called just before the frame is drawn; true when the picture is being taken from somewhere else
  const on = S.view > 0 && S.mode === 'foot' && !S.cine && !S.replay;
  if (on !== vw.on) { vw.on = on; me.visible = aimLine.visible = aimDot.visible = on; document.body.classList.toggle('view', on); vw.t = 0; vw.yaw = pl.yaw; }
  if (!on) return false;
  pl.pitch = clampv(pl.pitch, -.6, .03);
  let k = 0;
  if (S.view === 2) {
    if ((vw.t += rdt) > SHOT[vw.k][1]) { vw.t = 0; vw.k = (vw.k + 1) % SHOT.length; vw.a = Math.random() * 6.283; vw.x = pl.x + Math.cos(vw.a) * 26; vw.z = pl.z + Math.sin(vw.a) * 26; }
    k = SHOT[vw.k][0];
  }
  const dy = pl.yaw - vw.yaw; vw.yaw += Math.atan2(Math.sin(dy), Math.cos(dy)) * Math.min(1, rdt * 5);   // the shots that sit behind or in front of you swing round after you
  const c = vw.c, hx = pl.x, hy = pl.y + 1.5, hz = pl.z; angle(k, vw.t, c);
  const dx = c[0] - hx, dv = c[1] - hy, dz = c[2] - hz, l = Math.hypot(dx, dv, dz), t = rayLong(hx, hy, hz, dx / l, dv / l, dz / l, l);
  if (t >= 0) { const f = Math.max(Math.min(2, l), t - .4) / l; c[0] = hx + dx * f; c[1] = hy + dv * f; c[2] = hz + dz * f; }   // something stands between: the camera comes in to this side of it
  const sw = Math.sin(S.walkT * 14) * .7 * Math.min(1, Math.hypot(pl.vx, pl.vz) / 3);
  me.position.set(pl.x, pl.y, pl.z); me.rotation.y = pl.yaw; meLegs[0].rotation.x = sw; meLegs[1].rotation.x = -sw;
  camera.getWorldDirection(vw.d); const e = camera.position, r = rayLong(e.x, e.y, e.z, vw.d.x, vw.d.y, vw.d.z, 60), far = r < 0 ? 60 : r;   // the camera is still at your eyes here
  aimDot.position.set(e.x + vw.d.x * far, e.y + vw.d.y * far, e.z + vw.d.z * far); aimDot.rotation.y += rdt * 3;
  aimLine.position.set(pl.x, pl.y + 1.3, pl.z); aimLine.lookAt(aimDot.position); aimLine.scale.z = aimLine.position.distanceTo(aimDot.position);
  vw.p.copy(e); vw.q.copy(camera.quaternion); camera.position.set(c[0], c[1], c[2]); camera.lookAt(c[3], c[4], c[5]); return true;
}
export function viewDone() { camera.position.copy(vw.p); camera.quaternion.copy(vw.q); }   // once the frame is drawn the camera goes back to your eyes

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
