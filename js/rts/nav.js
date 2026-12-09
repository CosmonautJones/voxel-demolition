// ───────────────────────── navigation: a metre grid read from the voxels, and one flow field per side
// A cell can be walked when most of its columns have at most a knee-high step of rubble and headroom above it.
// The grid is re-read a few rows a frame, and at once around a blast, so units follow the battlefield as it changes.
import { VS } from '../constants.js';
import { W } from '../world.js';
import { CELL, NC } from './config.js';

export const walk = new Uint8Array(NC * NC);        // 1: a man can stand here
export const hgt = new Float32Array(NC * NC);       // the height he stands at (metres)
export const field = [new Float32Array(NC * NC), new Float32Array(NC * NC)];   // field[t]: distance to the nearest enemy of side t
const STEP = 5, HEAD = 9;                           // climbable step and headroom, in voxels

function readCell(cx, cz) {
  const mat = W.mat, NX = W.NX, NXZ = W.NXZ, yUse = W.yUse;
  let pass = 0, hs = 0;
  for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
    const x = cx * CELL + 1 + a * 1.5 | 0, z = cz * CELL + 1 + b * 1.5 | 0, c = z * NX + x;
    let f = 0; while (f <= STEP && f < yUse && mat[f * NXZ + c]) f++;
    if (f > STEP) continue;
    let clear = true; for (let y = f, e = Math.min(yUse, f + HEAD); y < e; y++) if (mat[y * NXZ + c]) { clear = false; break; }
    if (clear) { pass++; hs += f; }
  }
  const k = cz * NC + cx;
  walk[k] = pass >= 5 ? 1 : 0; hgt[k] = pass ? hs / pass * VS : 0;
}

let row = 0;
export function navAll() { for (let z = 0; z < NC; z++) for (let x = 0; x < NC; x++) readCell(x, z); }
export function navRows(n) {   // a slow sweep that keeps the whole grid honest
  for (let k = 0; k < n; k++) { for (let x = 0; x < NC; x++) readCell(x, row); row = (row + 1) % NC; }
}
export function navAround(x, z, r) {   // re-read every cell within r metres of a point (world metres = cells)
  const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(NC - 1, Math.floor(x + r)), z0 = Math.max(0, Math.floor(z - r)), z1 = Math.min(NC - 1, Math.floor(z + r));
  for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) readCell(cx, cz);
}

export const cellOf = (x, z) => { const cx = Math.min(NC - 1, Math.max(0, x | 0)), cz = Math.min(NC - 1, Math.max(0, z | 0)); return cz * NC + cx; };
export const canWalk = (x, z) => x >= 0 && z >= 0 && x < NC && z < NC && walk[cellOf(x, z)] === 1;
export function groundAt(x, z) {   // standing height, blended between cells so units climb rubble smoothly
  const fx = x - .5, fz = z - .5, x0 = Math.max(0, Math.min(NC - 2, Math.floor(fx))), z0 = Math.max(0, Math.min(NC - 2, Math.floor(fz)));
  const tx = Math.min(1, Math.max(0, fx - x0)), tz = Math.min(1, Math.max(0, fz - z0)), k = z0 * NC + x0;
  const a = hgt[k], b = hgt[k + 1], c = hgt[k + NC], d = hgt[k + NC + 1];
  return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
}

// Dijkstra from every enemy at once, on a binary heap
const heapK = new Int32Array(NC * NC * 8), heapD = new Float32Array(NC * NC * 8);
const D8 = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
export function buildField(t, sources) {   // sources: flat [x, z, x, z, ...] in metres
  const F = field[t]; F.fill(1e9);
  let n = 0;
  const push = (k, d) => {
    let i = n++; heapK[i] = k; heapD[i] = d;
    while (i > 0) { const p = (i - 1) >> 1; if (heapD[p] <= d) break; heapK[i] = heapK[p]; heapD[i] = heapD[p]; i = p; }
    heapK[i] = k; heapD[i] = d;
  };
  const pop = () => {
    const k = heapK[0], d = heapD[0], lk = heapK[--n], ld = heapD[n]; let i = 0;
    for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && heapD[c + 1] < heapD[c]) c++; if (heapD[c] >= ld) break; heapK[i] = heapK[c]; heapD[i] = heapD[c]; i = c; }
    heapK[i] = lk; heapD[i] = ld; popK = k; return d;
  };
  let popK = 0;
  for (let s = 0; s < sources.length; s += 2) { const k = cellOf(sources[s], sources[s + 1]); if (F[k] > 0) { F[k] = 0; push(k, 0); } }
  while (n > 0 && n < heapK.length - 8) {
    const d = pop(), k = popK; if (d > F[k]) continue;
    const x = k % NC, z = (k / NC) | 0;
    for (const [dx, dz, c] of D8) {
      const ax = x + dx, az = z + dz; if (ax < 0 || az < 0 || ax >= NC || az >= NC) continue;
      const j = az * NC + ax; if (!walk[j]) continue;
      if (dx && dz && (!walk[z * NC + ax] || !walk[az * NC + x])) continue;   // no cutting corners of buildings
      const nd = d + c + Math.abs(hgt[j] - hgt[k]) * 2; if (nd < F[j]) { F[j] = nd; push(j, nd); }
    }
  }
}

// which way to go from (x, z) to close on the enemy: toward the neighbouring cell with the smallest distance
export function flowDir(t, x, z, out) {
  const F = field[t], cx = Math.min(NC - 1, Math.max(0, x | 0)), cz = Math.min(NC - 1, Math.max(0, z | 0));
  let best = F[cz * NC + cx], bx = 0, bz = 0;
  for (const [dx, dz] of D8) {
    const ax = cx + dx, az = cz + dz; if (ax < 0 || az < 0 || ax >= NC || az >= NC) continue;
    const j = az * NC + ax; if (!walk[j]) continue;
    if (dx && dz && (!walk[cz * NC + ax] || !walk[az * NC + cx])) continue;
    if (F[j] < best) { best = F[j]; bx = ax + .5; bz = az + .5; }
  }
  if (!bx) { out.x = 0; out.z = 0; out.d = F[cz * NC + cx]; return out; }
  const ex = bx - x, ez = bz - z, l = Math.hypot(ex, ez) || 1; out.x = ex / l; out.z = ez / l; out.d = best; return out;
}
