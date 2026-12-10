// ───────────────────────── planned routes drawn on the board: dashes on the ground in the side's colour, a numbered
// ring at each waypoint, and the outline of a building a squad is sent to hold
import * as THREE from 'three';
import { scene } from '../render.js';
import { TEAMS } from './config.js';
import { sites } from './sites.js';
import { groundAt } from './nav.js';

const MAXD = 3000, MAXM = 160;
function fadeMat() {   // a flat, untoned material whose instances each carry their own opacity
  const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  m.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute float ia;\nvarying float vIa;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvIa = ia;');
    sh.fragmentShader = 'varying float vIa;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vIa;');
  };
  return m;
}
function layer(geo, max) {
  const im = new THREE.InstancedMesh(geo, fadeMat(), max);
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  im.setColorAt(0, new THREE.Color()); im.instanceColor.setUsage(THREE.DynamicDrawUsage);
  const ia = new THREE.InstancedBufferAttribute(new Float32Array(max), 1); ia.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('ia', ia);
  im.count = 0; im.frustumCulled = false; im.renderOrder = 2; scene.add(im);
  return im;
}
const dashes = layer(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), MAXD);
const rings = layer(new THREE.RingGeometry(.5, .72, 28).rotateX(-Math.PI / 2), MAXM);

// numbers over the waypoints: camera-facing sprites, one cached texture per number
const numTex = {};
function numberTex(n) {
  if (numTex[n]) return numTex[n];
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.fillStyle = 'rgba(17,21,27,.78)'; g.beginPath(); g.arc(32, 32, 27, 0, 7); g.fill();
  g.fillStyle = '#f4f1e8'; g.font = '700 38px "Barlow Condensed", "Arial Narrow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), 32, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return (numTex[n] = t);
}
const labels = [];
function label(i) {
  if (!labels[i]) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, toneMapped: false })); s.scale.setScalar(1.15); s.renderOrder = 3; scene.add(s); labels[i] = s; }
  return labels[i];
}

const WHITE = new THREE.Color(1, 1, 1), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), scl = new THREE.Vector3(), col = new THREE.Color();
const dashN = L => Math.max(1, Math.floor((L + .4) / .9));   // 0.5 m dashes with 0.4 m gaps
let nd = 0, nm = 0;
function dashLine(ax, az, bx, bz, c, a) {
  const L = Math.hypot(bx - ax, bz - az), n = dashN(L), step = L / n, len = Math.min(.5, step * .6), h = Math.atan2(bx - ax, bz - az);
  q.setFromAxisAngle(up, h);
  for (let i = 0; i < n && nd < MAXD; i++) {
    const f = (i + .5) / n, x = ax + (bx - ax) * f, z = az + (bz - az) * f;
    dashes.setMatrixAt(nd, m4.compose(pos.set(x, groundAt(x, z) + .06, z), q, scl.set(.24, 1, len)));
    dashes.setColorAt(nd, c); dashes.geometry.attributes.ia.array[nd++] = a;
  }
}

// placements: [{ team, x, z, grp, route, occ }]; sel: the selected squads (an array, or one group id, or null), each
// marked by a wide ring round where it stands; alpha: 0 hides everything
export function drawRoutes(placements, sel, alpha) {
  nd = nm = 0;
  const on = Array.isArray(sel) ? sel : sel == null ? [] : [sel];
  if (alpha > .001) for (const p of placements) {
    if (on.includes(p.grp) && nm < MAXM) {
      col.setHex(TEAMS[p.team].ring).lerp(WHITE, .6);
      rings.setMatrixAt(nm, m4.compose(pos.set(p.x, groundAt(p.x, p.z) + .07, p.z), q.identity(), scl.set(3.6, 1, 3.6)));
      rings.setColorAt(nm, col); rings.geometry.attributes.ia.array[nm] = alpha; label(nm).visible = false; nm++;
    }
    if (!p.route || !p.route.length) continue;
    const a = alpha * (!on.length || on.includes(p.grp) ? 1 : .6);
    col.setHex(TEAMS[p.team].ring).lerp(WHITE, .35);   // lifted toward white so it reads over the zone wash
    let px = p.x, pz = p.z, k = 0;
    for (const [x, z] of p.route) {
      k++;
      dashLine(px, pz, x, z, col, a); px = x; pz = z;
      if (nm < MAXM) {
        rings.setMatrixAt(nm, m4.compose(pos.set(x, groundAt(x, z) + .07, z), q.identity(), scl.set(1, 1, 1)));
        rings.setColorAt(nm, col); rings.geometry.attributes.ia.array[nm] = a;
        const s = label(nm); s.visible = true; const t = numberTex(k); if (s.material.map !== t) { s.material.map = t; s.material.needsUpdate = true; } s.material.opacity = a; s.position.set(x, groundAt(x, z) + 1.3, z);
        nm++;
      }
    }
    const s = (p.occ ?? -1) >= 0 && sites[p.occ];
    if (s) { dashLine(s.x0, s.z0, s.x1, s.z0, col, a); dashLine(s.x1, s.z0, s.x1, s.z1, col, a); dashLine(s.x1, s.z1, s.x0, s.z1, col, a); dashLine(s.x0, s.z1, s.x0, s.z0, col, a); }
  }
  for (let i = nm; i < labels.length; i++) if (labels[i]) labels[i].visible = false;
  for (const [im, n] of [[dashes, nd], [rings, nm]]) {
    im.count = n; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; im.geometry.attributes.ia.needsUpdate = true;
  }
}
export const counts = () => ({ dashes: nd, markers: nm });
