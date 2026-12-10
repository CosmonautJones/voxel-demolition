// ───────────────────────── navigation: a metre grid read from the voxels, and one flow field per side
// A cell can be walked when most of its columns have at most a knee-high step of rubble and headroom above it.
// The grid is re-read a few rows a frame, and at once around a blast, so units follow the battlefield as it changes.
import { VS } from '../constants.js';
import { W } from '../world.js';
import { CELL, NC } from './config.js';
import { heightAt, roughAt, fillAt, dug } from './terrain.js';

export const walk = new Uint8Array(NC * NC);        // 1: a man can stand here
export const hgt = new Float32Array(NC * NC);       // the height he stands at (metres)
export const field = [new Float32Array(NC * NC), new Float32Array(NC * NC)];   // field[t]: distance to the nearest enemy of side t
export const door = new Uint8Array(NC * NC);        // 1: a doorway, walkable only for squads sent into the building (written by sites.js)
export const doorOpen = new Uint8Array(NC * NC);    // 1: a doorway that is open now (re-read with the cell: rubble or a wreck closes it)
export const rough = new Float32Array(NC * NC);      // how churned by shells a cell is, 0 to 1 (slower going, dearer in fields)
export const nav = { ver: 0 };                      // ver: bumped whenever a cell turns walkable or not
const STEP = 5, HEAD = 9;                           // climbable step and headroom, in voxels

const colBlk = new Uint8Array(25);
function readCell(cx, cz) {
  const mat = W.mat, NX = W.NX, NXZ = W.NXZ, yUse = W.yUse;
  let pass = 0, hs = 0;
  for (let b = 0; b < CELL; b++) for (let a = 0; a < CELL; a++) {   // every column of the cell: floor within a step, headroom above
    const c = (cz * CELL + b) * NX + cx * CELL + a;
    let f = 0; while (f <= STEP && f < yUse && mat[f * NXZ + c]) f++;
    if (f && dug.n) fillAt(cx * CELL + a, cz * CELL + b);   // blocks come to rest in a crater fill it
    let clear = f <= STEP;
    if (clear) for (let y = f, e = Math.min(yUse, f + HEAD); y < e; y++) if (mat[y * NXZ + c]) { clear = false; break; }
    colBlk[b * CELL + a] = clear && f < STEP ? 0 : 1;   // for the wall test, a metre of blocks is a wall even where it could be climbed
    if (clear && (a === 1 || a === 2 || a === 4) && (b === 1 || b === 2 || b === 4)) { pass++; hs += f; }   // the nine samples that judge rubble
  }
  let wall = false;   // a wall or hedge right across the cell: one blocked column in every row, or every column, in a line
  for (let i = 0; i < CELL && !wall; i++) {
    let r = true, q = true;
    for (let j = 0; j < CELL; j++) { if (!colBlk[i * CELL + j]) r = false; if (!colBlk[j * CELL + i]) q = false; }
    wall = r || q;
  }
  const k = cz * NC + cx;
  const raw = pass >= 5 && !wall, w = raw && !door[k] ? 1 : 0, o = raw && door[k] ? 1 : 0;   // a doorway is walked only by squads sent into the building
  if (w !== walk[k]) { walk[k] = w; nav.ver++; }
  if (o !== doorOpen[k]) { doorOpen[k] = o; nav.ver++; }
  hgt[k] = pass ? hs / pass * VS : 0;
  if (dug.n) { const r = roughAt(cx, cz); if (Math.abs(r - rough[k]) > .05) { rough[k] = r; nav.ver++; } }
  else if (rough[k]) { rough[k] = 0; nav.ver++; }   // the ground was levelled (a new battle, another map)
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
export function groundAt(x, z) {   // standing height, blended between cells so units climb rubble smoothly, and down into craters
  const fx = x - .5, fz = z - .5, x0 = Math.max(0, Math.min(NC - 2, Math.floor(fx))), z0 = Math.max(0, Math.min(NC - 2, Math.floor(fz)));
  const tx = Math.min(1, Math.max(0, fx - x0)), tz = Math.min(1, Math.max(0, fz - z0)), k = z0 * NC + x0;
  const a = hgt[k], b = hgt[k + 1], c = hgt[k + NC], d = hgt[k + NC + 1];
  return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz + heightAt(x, z);
}

// Dijkstra from every enemy at once, on a binary heap
const heapK = new Int32Array(NC * NC * 8), heapD = new Float32Array(NC * NC * 8);
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1], DC = [1, 1, 1, 1, 1.414, 1.414, 1.414, 1.414];   // straight steps, then diagonals
const NODOOR = new Uint8Array(NC * NC);
const D8 = DX.map((dx, e) => [dx, DZ[e]]);
export function buildField(t, sources) { fillField(field[t], sources, false); }
export function fillField(F, sources, doors) {   // sources: flat [x, z, x, z, ...] in metres; doors: doorways count as walkable
  F.fill(1e9); const D = doors ? doorOpen : NODOOR;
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
    const x = k % NC, z = (k / NC) | 0, hk = hgt[k];
    for (let e = 0; e < 8; e++) {
      const dx = DX[e], dz = DZ[e], ax = x + dx, az = z + dz; if (ax < 0 || az < 0 || ax >= NC || az >= NC) continue;
      const j = az * NC + ax; if (!(walk[j] | D[j])) continue;
      if (e > 3) { const a = z * NC + ax, b = az * NC + x; if (!(walk[a] | D[a]) || !(walk[b] | D[b])) continue; }   // no cutting corners of buildings
      const nd = d + DC[e] + Math.abs(hgt[j] - hk) * 2 + rough[j] * 2; if (nd < F[j]) { F[j] = nd; push(j, nd); }
    }
  }
}

// which way to go from (x, z) to close on the enemy: toward the neighbouring cell with the smallest distance
export function flowDir(t, x, z, out) { return flowDirF(field[t], x, z, out, false); }
export function flowDirF(F, x, z, out, doors) {
  const ok = doors ? j => walk[j] || doorOpen[j] : j => walk[j], cx = Math.min(NC - 1, Math.max(0, x | 0)), cz = Math.min(NC - 1, Math.max(0, z | 0));
  let best = F[cz * NC + cx], bx = 0, bz = 0;
  for (const [dx, dz] of D8) {
    const ax = cx + dx, az = cz + dz; if (ax < 0 || az < 0 || ax >= NC || az >= NC) continue;
    const j = az * NC + ax; if (!ok(j)) continue;
    if (dx && dz && (!ok(cz * NC + ax) || !ok(az * NC + cx))) continue;
    if (F[j] < best) { best = F[j]; bx = ax + .5; bz = az + .5; }
  }
  if (!bx) { out.x = 0; out.z = 0; out.d = F[cz * NC + cx]; return out; }
  const ex = bx - x, ez = bz - z, l = Math.hypot(ex, ez) || 1; out.x = ex / l; out.z = ez / l; out.d = best; return out;
}

// how much cover a man at (x, z) has toward (tx, tz): the top (m above his ground) of low blocks within arm's reach
// that way, a hedge or a wall he can fire over. 0 when there is none, or when a wall too high to fire over is in the way.
export function coverToward(x, z, tx, tz) {
  const dx = tx - x, dz = tz - z, l = Math.hypot(dx, dz); if (l < .5) return 0;
  const ux = dx / l, uz = dz / l, mat = W.mat, NX = W.NX, NXZ = W.NXZ, yUse = W.yUse;
  const fc = Math.floor(z / VS) * NX + Math.floor(x / VS); let g = 0; while (g <= STEP && g < yUse && mat[g * NXZ + fc]) g++;   // the floor under his own feet
  let best = 0;
  const own = heightAt(x, z);   // in a crater: its side toward the enemy is cover too
  if (own < -.3) for (let s = .3; s <= 2.41; s += .3) best = Math.max(best, heightAt(x + ux * s, z + uz * s) - own);
  if (best > 1.1) best = 1.1;
  for (let s = .3; s <= 1.21; s += .15) {
    const vx = Math.floor((x + ux * s) / VS), vz = Math.floor((z + uz * s) / VS);
    if (vx < 0 || vz < 0 || vx >= NX || vz >= W.NZ) continue;
    const c = vz * NX + vx; let h = 0;
    while (h < 9 && g + h < yUse && mat[(g + h) * NXZ + c]) h++;
    if (!h) continue;
    for (let y = g + h; y < g + h + 3 && y < yUse; y++) if (mat[y * NXZ + c]) return 0;   // a wall: no firing over that
    if (h * VS > 1.5) return 0;
    if (h * VS > best) best = h * VS;
  }
  return best >= .5 ? best : 0;
}
