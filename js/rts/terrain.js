// ───────────────────────── terrain: the board as soft ground that shells dig into
// The board is a grid of 241 × 241 points, 40 cm apart, each storing how deep the ground there has been dug (a crater's
// raised rim is a negative depth). The board's mesh has a vertex at each point, so what a unit stands on is exactly
// what is drawn. Ground under buildings, and under any block standing on the board, is never dug; blocks that come to
// rest on dug ground fill it back in.
import * as THREE from 'three';
import { VS } from '../constants.js';
import { W, idx } from '../world.js';
import { MAP_M } from './config.js';

export const TN = 241, TS = MAP_M / (TN - 1);   // points a side, metres between them
export const depth = new Float32Array(TN * TN);
export const dug = { n: 0 };   // craters dug since the board was last cleared
const keep = [];   // [x0, z0, x1, z1] in metres: footprints never dug (buildings)
let mesh = null, pos = null, nrm = null, col = null;
const SOIL = [.42, .33, .24];   // the colour the paint darkens to as the ground is churned

export function keepOut(x0, z0, x1, z1) { keep.push([x0 - TS, z0 - TS, x1 + TS, z1 + TS]); }
export function clearKeep() { keep.length = 0; }

// how high the ground stands at (x, z), in metres (0 is the board; a crater is below it)
export function heightAt(x, z) {
  const fx = Math.min(TN - 1.001, Math.max(0, x / TS)), fz = Math.min(TN - 1.001, Math.max(0, z / TS));
  const ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, k = iz * TN + ix;
  const a = depth[k], b = depth[k + 1], c = depth[k + TN], d = depth[k + TN + 1];
  return -((a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz);
}

// how churned the ground of a 1 m cell is, 0 to 1
export function roughAt(cx, cz) {
  let s = 0; for (const a of [.25, .75]) for (const b of [.25, .75]) s += Math.max(0, -heightAt(cx + a, cz + b));
  return Math.min(1, s / 4 / .3);
}

const blocked = (i, j) => {
  if (i < 3 || j < 3 || i > TN - 4 || j > TN - 4) return true;   // the board's edge stays at board level
  const x = i * TS, z = j * TS;
  for (const b of keep) if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3]) return true;
  const vx = Math.min(W.NX - 1, Math.round(x / VS)), vz = Math.min(W.NZ - 1, Math.round(z / VS));
  return !!W.mat[idx(vx, 0, vz)];   // something stands on the board here
};

// a crater at (x, z): a bowl of radius r and depth d at its centre, with a low rim out to 1.25 r
export function dig(x, z, r, d) {
  const R = r * 1.25, i0 = Math.max(0, Math.floor((x - R) / TS)), i1 = Math.min(TN - 1, Math.ceil((x + R) / TS));
  const j0 = Math.max(0, Math.floor((z - R) / TS)), j1 = Math.min(TN - 1, Math.ceil((z + R) / TS));
  let any = false;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const q = Math.hypot(i * TS - x, j * TS - z) / r; if (q >= 1.25 || blocked(i, j)) continue;
    const k = j * TN + i, o = depth[k];
    if (q < 1) { const b = d * (1 - q * q); depth[k] = Math.min(1.2, Math.max(o, b) + .25 * Math.max(0, Math.min(o, b))); }   // overlapping craters dig deeper
    else { const rim = .12 * d * (1 - Math.abs(q - 1.125) / .125); depth[k] = o > 0 ? Math.max(0, o - rim) : Math.min(o, -rim); }
    any = true;
  }
  if (any) { dug.n++; touch(i0, j0, i1, j1); }
  return any;
}

// blocks resting on the board at voxel column (vx, vz) fill the ground under them back to the board
export function fillAt(vx, vz) {
  const i = Math.round(vx * VS / TS), j = Math.round(vz * VS / TS); if (i < 0 || j < 0 || i >= TN || j >= TN) return;
  const k = j * TN + i; if (depth[k] === 0) return;
  depth[k] = 0; touch(i, j, i, j);
}

export function clearTerrain() { if (!dug.n) return; dug.n = 0; depth.fill(0); touch(0, 0, TN - 1, TN - 1); }

// the board's mesh: the painted material, darkened toward soil where dug
export function terrainMesh(material) {
  if (mesh) return mesh;
  const g = new THREE.PlaneGeometry(MAP_M, MAP_M, TN - 1, TN - 1).rotateX(-Math.PI / 2).translate(MAP_M / 2, 0, MAP_M / 2);
  pos = g.attributes.position; nrm = g.attributes.normal;
  col = new THREE.BufferAttribute(new Float32Array(TN * TN * 3).fill(1), 3); g.setAttribute('color', col);
  const m = material.clone(); m.vertexColors = true;
  mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.position.y = .012;
  return mesh;
}
function touch(i0, j0, i1, j1) {   // refresh the mesh over a range of points (and one beyond, for the normals)
  if (!mesh) return;
  i0 = Math.max(0, i0 - 1); j0 = Math.max(0, j0 - 1); i1 = Math.min(TN - 1, i1 + 1); j1 = Math.min(TN - 1, j1 + 1);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * TN + i, h = -depth[k];
    pos.setY(k, h);
    const hx = -depth[j * TN + Math.min(TN - 1, i + 1)] + depth[j * TN + Math.max(0, i - 1)], hz = -depth[Math.min(TN - 1, j + 1) * TN + i] + depth[Math.max(0, j - 1) * TN + i];
    const nx = -hx / (2 * TS), nz = -hz / (2 * TS), l = Math.hypot(nx, 1, nz); nrm.setXYZ(k, nx / l, 1 / l, nz / l);
    const f = Math.min(1, Math.max(0, depth[k]) / .35) * .85 + (depth[k] < 0 ? .25 : 0);   // churned earth, and the thrown-up rim
    col.setXYZ(k, 1 + (SOIL[0] - 1) * f, 1 + (SOIL[1] - 1) * f, 1 + (SOIL[2] - 1) * f);
  }
  pos.needsUpdate = nrm.needsUpdate = col.needsUpdate = true;
}
