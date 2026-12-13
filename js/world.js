import {bed,surface} from './street.js';
// ───────────────────────── voxel grid, instanced layers, raycast, radial damage
import * as THREE from 'three';
import {
  VS, INV, NY, NX0, NZ0, CX0, CZ0, AIR, CONC, STEEL, WOOD, GLASS, RUB, FUEL, SAND, WATER, LAVA, LOOSE, HP0, TILE, AO_F, DX, DZ, clampv, hash3,
} from './constants.js';
import { S, hooks } from './state.js';
import { scene, boxGeo, lsMat, glassMat, waterMat, R } from './render.js';
import { playMatBatch } from './audio.js';
import { createMatter } from './matter.js';   // loose matter: sand, water, lava and fire

const initNXZ = NX0 * NZ0, initN = initNXZ * NY;

export const W = {
  NX: NX0, NZ: NZ0, NXZ: initNXZ, N: initN,
  CX: CX0, CZ: CZ0,
  mat: new Uint8Array(initN),
  hp: new Uint8Array(initN),
  sup: new Int8Array(initN),
  seenB: new Uint8Array((initN >> 3) + 1),
  yUse: 0,
  rec: null,
  ihB: 16,
  ihK: new Int32Array(2 << 16).fill(-1),   // cell → instance, key and value side by side: a lookup is one fetch from memory, where two arrays made it two
  ihN: 0,
  TN: NX0 / TILE,
  TT: (NX0 / TILE) * (NX0 / TILE),
  tNext: 0,
};

export function ihSlot(i) {   // the slot a cell has, or would have: its key is at twice the slot and its instance right after
  const K = W.ihK, m = (K.length >> 1) - 1, sh = 32 - W.ihB;
  let s = Math.imul(i, -1640531535) >>> sh;
  while (K[s << 1] !== i && K[s << 1] !== -1) s = (s + 1) & m;
  return s;
}
export const inst = i => W.ihK[(ihSlot(i) << 1) + 1];

export function ihSet(i, c) {
  let s = ihSlot(i);
  if (W.ihK[s << 1] === -1) {
    if (++W.ihN * 4 > W.ihK.length) {   // half full: double it
      const K = W.ihK;
      W.ihB++; W.ihK = new Int32Array(2 << W.ihB).fill(-1);
      for (let j = 0; j < K.length; j += 2) if (K[j] !== -1) { const t = ihSlot(K[j]) << 1; W.ihK[t] = K[j]; W.ihK[t + 1] = K[j + 1]; }
      s = ihSlot(i);
    }
    W.ihK[s << 1] = i;
  }
  W.ihK[(s << 1) + 1] = c;
}

export function ihDel(i) {   // linear probing with backward-shift deletion, so no tombstones build up
  const K = W.ihK, m = (K.length >> 1) - 1, sh = 32 - W.ihB;
  let s = ihSlot(i); if (K[s << 1] !== i) return;
  for (let j = (s + 1) & m; K[j << 1] !== -1; j = (j + 1) & m) {
    const h = Math.imul(K[j << 1], -1640531535) >>> sh;
    if (((j - h) & m) >= ((j - s) & m)) { K[s << 1] = K[j << 1]; K[(s << 1) + 1] = K[(j << 1) + 1]; s = j; }
  }
  K[s << 1] = -1; W.ihN--;
}

export function ihReset() {
  // Reserve a half-full table for Storm on first entry. Reusing it on
  // restart avoids five rehashes while the city is being constructed.
  W.ihB = bed.active ? 21 : 16;
  if(W.ihK.length !== (2 << W.ihB))W.ihK=new Int32Array(2 << W.ihB);
  W.ihK.fill(-1); W.ihN=0;
}

export const idx = (x, y, z) => (y * W.NZ + z) * W.NX + x;
export const seenHas = i => W.seenB[i >> 3] & (1 << (i & 7));
export const seenSet = i => { W.seenB[i >> 3] |= 1 << (i & 7); };
export const seenClr = i => { W.seenB[i >> 3] &= ~(1 << (i & 7)); };

export function makeLayer(material, max, shadows, hasStress = false) {
  const m = new THREE.InstancedMesh(hasStress ? boxGeo.clone() : boxGeo, material, 1);
  m.count = 0; m.frustumCulled = false; m.castShadow = shadows; m.receiveShadow = shadows;
  scene.add(m);
  const L = { m, max, cap: 0, cell: null, dirty: false, blk: null, bd: null, bb: null, hasStress, stress: null, stressAttr: null, mt: null, mtAttr: null };   // blk: dirty flags per 1024 instances
  resizeLayer(L, 65536); return L;
}

// A layer's buffers, and their copies on the GPU, are only as long as the scene needs: they double when the layer
// fills and start small again on a reset. Callers must not hold a layer's arrays across an addVox.
// static usage on purpose: with a dynamic hint the D3D11 backend re-streams the whole instance buffer on every draw
// (22 ms a frame for 600k voxels against 3 ms); changed blocks are still patched in place by the upload loop
export function resizeLayer(L, cap) {
  cap = Math.min(L.max, cap); if (cap === L.cap) return;
  const m = L.m, n = Math.min(m.count, cap), A = new Float32Array(cap * 16), C = new Float32Array(cap * 3), cell = new Int32Array(cap);
  const ST = L.hasStress ? new Float32Array(cap) : null, MT = L.hasStress ? new Uint8Array(cap) : null;
  if (n) {
    A.set(m.instanceMatrix.array.subarray(0, n * 16)); C.set(m.instanceColor.array.subarray(0, n * 3)); cell.set(L.cell.subarray(0, n));
    if (ST && L.stress) { ST.set(L.stress.subarray(0, n)); MT.set(L.mt.subarray(0, n)); }
  }
  m.dispose();   // drops the GPU copies of the outgoing buffers
  m.instanceMatrix = new THREE.InstancedBufferAttribute(A, 16); m.instanceColor = new THREE.InstancedBufferAttribute(C, 3);
  if (L.hasStress) {
    m.geometry.dispose();
    m.geometry = boxGeo.clone();
    L.stress = ST;
    L.stressAttr = new THREE.InstancedBufferAttribute(ST, 1);
    m.geometry.setAttribute('aStress', L.stressAttr);
    L.mt = MT; L.mtAttr = new THREE.InstancedBufferAttribute(MT, 1); m.geometry.setAttribute('aMat', L.mtAttr);   // what each cube is made of, for the surface detail
  }
  L.cap = cap; L.cell = cell; L.blk = new Uint8Array((cap >> 10) + 1);
  L.bd = new Uint8Array((cap >> 10) + 1).fill(1); L.bb = new Int16Array(((cap >> 10) + 1) * 4);   // bb: the footprint each 1024 instances lie within, for the solver; bd: that footprint is out of date
}

export const LS = makeLayer(lsMat, 840000, true, true);
export const LG = makeLayer(glassMat, 280000, false);
export const LW = makeLayer(waterMat, 160000, false);
export const LAYERS = [LS, LG, LW];
export const layerOf = m => m === GLASS ? LG : m === WATER ? LW : LS;   // which layer draws a material: solids, glass, or water

// Grid changes are tracked per 16 m tile, as the footprint of what changed inside it.
export const tX0 = new Int16Array(64).fill(NX0);
export const tX1 = new Int16Array(64).fill(-1);
export const tZ0 = new Int16Array(64).fill(NZ0);
export const tZ1 = new Int16Array(64).fill(-1);
// tSoft marks a tile where loose matter has moved out from under something. What that held up is let go at once, but
// the look at the structures' sections is put off (pX0.. is the footprint waiting, pT when it began to wait): a lake of
// lava draining off a mountain would otherwise have the whole mountain looked at for every grain.
export const hX0 = new Int16Array(64).fill(NX0), hX1 = new Int16Array(64).fill(-1), hZ0 = new Int16Array(64).fill(NZ0), hZ1 = new Int16Array(64);   // the part of a tile's changed footprint that was structural: only that is looked at straight away
export const tSoft = new Uint8Array(64), pX0 = new Int16Array(64), pX1 = new Int16Array(64).fill(-1), pZ0 = new Int16Array(64), pZ1 = new Int16Array(64), pT = new Float64Array(64);

export const AO_OFF = [
  1, -1, NX0, -NX0, initNXZ, -initNXZ,
  1 + NX0, 1 - NX0, -1 + NX0, -1 - NX0,
  1 + initNXZ, 1 - initNXZ, -1 + initNXZ, -1 - initNXZ,
  NX0 + initNXZ, NX0 - initNXZ, -NX0 + initNXZ, -NX0 - initNXZ,
];
export const HOFF = [1, -1, NX0, -NX0];
export const NB = [1, -1, NX0, -NX0, initNXZ, -initNXZ];

export function setGrid(nx) {   // make the world grid nx × nx cells (a multiple of 80) and bring everything that depends on its size along
  W.NX = W.NZ = nx; W.NXZ = nx * nx; W.N = W.NXZ * NY; W.CX = nx * VS / 2; W.CZ = nx * VS / 2;
  if (W.mat.length < W.N) { W.mat = new Uint8Array(W.N); W.hp = new Uint8Array(W.N); W.sup = new Int8Array(W.N); W.seenB = new Uint8Array((W.N >> 3) + 1); }
  W.TN = nx / TILE; W.TT = W.TN * W.TN; tX0.fill(nx); tX1.fill(-1); tZ0.fill(nx); tZ1.fill(-1); tSoft.fill(0); pX1.fill(-1); hX0.fill(nx); hX1.fill(-1); hZ0.fill(nx); hZ1.fill(-1); W.tNext = 0;
  const NXZ = W.NXZ;
  AO_OFF.splice(0, 18, 1, -1, nx, -nx, NXZ, -NXZ, 1 + nx, 1 - nx, -1 + nx, -1 - nx, 1 + NXZ, 1 - NXZ, -1 + NXZ, -1 - NXZ, nx + NXZ, nx - NXZ, -nx + NXZ, -nx - NXZ);
  HOFF.splice(0, 4, 1, -1, nx, -nx); NB.splice(0, 6, 1, -1, nx, -nx, NXZ, -NXZ);
  hooks.onGridResize(nx);
  R.skyMesh.position.set(W.CX - CX0, 0, W.CZ - CZ0);   // the skyline stays centred on the site
}

export function touch(x, z, soft) {
  const t = ((x / TILE) | 0) + ((z / TILE) | 0) * W.TN;
  if (soft) tSoft[t] = 1; else { if (x < hX0[t]) hX0[t] = x; if (x > hX1[t]) hX1[t] = x; if (z < hZ0[t]) hZ0[t] = z; if (z > hZ1[t]) hZ1[t] = z; }
  if (x < tX0[t]) tX0[t] = x; if (x > tX1[t]) tX1[t] = x; if (z < tZ0[t]) tZ0[t] = z; if (z > tZ1[t]) tZ1[t] = z;
}

export const hk = { on: false, x0: 0, x1: 0, z0: 0, z1: 0, n: 0 };   // the look a structural change is owed: the solver takes it on the frame after the one that re-solved the support. n: buildings found unsupported and not yet let go
export function anyDirty() { if (hk.on || hk.n) return true; for (let t = 0; t < W.TT; t++) if (tX1[t] >= 0 || pX1[t] >= 0) return true; return false; }

// Ambient occlusion, baked per voxel when a site is built
export function bakeAO() {
  const C = LS.m.instanceColor.array, cell = LS.cell, top = W.yUse * W.NXZ, mat = W.mat;
  for (let c = 0, n = LS.m.count; c < n; c++) {
    const i = cell[c]; let open = 0;
    for (let k = 0; k < 18 && open < 6; k++) { const j = i + AO_OFF[k]; if (j >= 0 && (j >= top || !mat[j] || mat[j] === GLASS)) open++; }
    if (open < 6) { const f = AO_F[open]; C[c * 3] *= f; C[c * 3 + 1] *= f; C[c * 3 + 2] *= f; }
  }
}

// Low nibble = material. High nibble = visible wear, with no extra vertex stream.
export function surfaceCode(m,h){
  return m | (Math.max(0,Math.round(15*(1-h/HP0[m])))<<4);
}
export function showWear(i){
  const m=W.mat[i],L=layerOf(m);
  if(!L.mt)return;
  const c=inst(i);
  L.mt[c]=surfaceCode(m,W.hp[i]);L.blk[c>>10]=1;L.dirty=true;
}
export function addVox(i, m, h, r, g, b) {
  const L = layerOf(m), c = L.m.count;
  if (c >= L.cap) { if (c >= L.max) return false; resizeLayer(L, L.cap * 2); }
  W.watch?.(L,c); W.mat[i] = m; W.hp[i] = h; ihSet(i, c); L.cell[c] = i; if (W.rec) W.rec.push(i);
  const x = i % W.NX, z = ((i / W.NX) | 0) % W.NZ, y = (i / W.NXZ) | 0, a = L.m.instanceMatrix.array, o = c * 16;
  if (y >= W.yUse) W.yUse = y + 1;
  a[o] = a[o + 5] = a[o + 10] = a[o + 15] = 1; a[o + 12] = (x + .5) * VS; a[o + 13] = (y + .5) * VS; a[o + 14] = (z + .5) * VS;
  const ca = L.m.instanceColor.array; ca[c * 3] = r; ca[c * 3 + 1] = g; ca[c * 3 + 2] = b;
  if (L.stress) { L.stress[c] = 0; L.mt[c] = surfaceCode(m,h); }
  W.sup[i] = 1;                  // counts as held until the solver has looked at its tile
  if (!LOOSE[m]) touch(x, z);    // loose matter lying where it fell cannot take support away from anything: no re-solve needed
  L.m.count = c + 1; L.blk[c >> 10] = L.bd[c >> 10] = 1; L.dirty = true; return true;
}

export function delVox(i) {
  const L = layerOf(W.mat[i]), c = inst(i), last = L.m.count - 1;
  W.watch?.(L,c); W.watch?.(L,last);
  touch(i % W.NX, ((i / W.NX) | 0) % W.NZ);
  L.blk[c >> 10] = L.bd[c >> 10] = 1;
  if (c !== last) {
    const li = L.cell[last], a = L.m.instanceMatrix.array, ca = L.m.instanceColor.array;
    a[c * 16 + 12] = a[last * 16 + 12]; a[c * 16 + 13] = a[last * 16 + 13]; a[c * 16 + 14] = a[last * 16 + 14];
    ca[c * 3] = ca[last * 3]; ca[c * 3 + 1] = ca[last * 3 + 1]; ca[c * 3 + 2] = ca[last * 3 + 2];
    if (L.stress) { L.stress[c] = L.stress[last]; L.mt[c] = L.mt[last]; }
    L.cell[c] = li; ihSet(li, c);
  }
  ihDel(i); L.m.count = last; W.mat[i] = AIR; L.dirty = true;
  matter.opened(i);   // loose matter beside or above the hole can move into it
}

export function moveVox(i, j) {   // a loose voxel moves to an empty cell: the same instance in a new place, and nothing to re-solve
  const mat = W.mat, NX = W.NX, L = layerOf(mat[i]), c = inst(i), a = L.m.instanceMatrix.array, o = c * 16, x = j % NX, z = ((j / NX) | 0) % W.NZ, y = (j / W.NXZ) | 0;
  mat[j] = mat[i]; W.hp[j] = W.hp[i]; W.sup[j] = 1; mat[i] = AIR; ihDel(i); ihSet(j, c); L.cell[c] = j;
  a[o + 12] = (x + .5) * VS; a[o + 13] = (y + .5) * VS; a[o + 14] = (z + .5) * VS;
  if (y >= W.yUse) W.yUse = y + 1; L.blk[c >> 10] = L.bd[c >> 10] = 1; L.dirty = true;
}

export function swapVox(i, j) {   // two loose voxels change places (sand sinking through water)
  const mat = W.mat, hp = W.hp, NX = W.NX, NZ = W.NZ, NXZ = W.NXZ;
  const ci = inst(i), cj = inst(j), m = mat[i], h = hp[i], Li = layerOf(m), Lj = layerOf(mat[j]);   // each keeps its own instance, in its own layer
  mat[i] = mat[j]; hp[i] = hp[j]; mat[j] = m; hp[j] = h; ihSet(i, cj); ihSet(j, ci); Li.cell[ci] = j; Lj.cell[cj] = i;
  for (const [L, c, q] of [[Li, ci, j], [Lj, cj, i]]) { const a = L.m.instanceMatrix.array, o = c * 16; a[o + 12] = (q % NX + .5) * VS; a[o + 13] = (((q / NXZ) | 0) + .5) * VS; a[o + 14] = (((q / NX) | 0) % NZ + .5) * VS; L.blk[c >> 10] = L.bd[c >> 10] = 1; L.dirty = true; }
}

export function tintVox(i, r, g, b) { const L = layerOf(W.mat[i]), c = inst(i), C = L.m.instanceColor.array; C[c * 3] = r; C[c * 3 + 1] = g; C[c * 3 + 2] = b; L.blk[c >> 10] = 1; L.dirty = true; }

// Loose matter lives in this grid. What it needs from modules further up (flames, fragments) comes through hooks.
export const matter = createMatter({ ids: { SAND, WATER, LAVA, WOOD, FUEL, CONC }, NY, VS, grid: () => W, addVox, delVox, moveVox, swapVox, tint: tintVox,
  fx: (x, y, z, vx, vy, vz, s, life, heat, up) => hooks.fx(x, y, z, vx, vy, vz, s, life, heat, up),
  burnOut: i => { hooks.shed(i, 1.5, 0, 1.5, 0, .25); delVox(i); S.structDirty = true; },             // timber burnt through, or fuel set off
  unsettle: i => { touch(i % W.NX, ((i / W.NX) | 0) % W.NZ, true); S.structDirty = true; } });               // something solid was resting on a grain that moved

export function uploadLayers() {
  for (const L of LAYERS) if (L.dirty) {   // upload only the 1024-instance blocks that changed
    L.dirty = false;
    const M = L.m.instanceMatrix, C = L.m.instanceColor, ST = L.stressAttr, MT = L.mtAttr, nb = (L.m.count + 1023) >> 10, B = L.blk;
    // ranges queue up until the renderer consumes them; if draws are being skipped, fall back to one full upload
    if (M.updateRanges.length > 48) { M.clearUpdateRanges(); C.clearUpdateRanges(); if (ST) { ST.clearUpdateRanges(); MT.clearUpdateRanges(); } B.fill(1, 0, nb); }
    for (let b = 0; b < nb; b++) if (B[b]) {
      let e = b; while (e + 1 < nb && B[e + 1]) e++;
      const s = b << 10, n = Math.min(L.m.count, (e + 1) << 10) - s;
      M.addUpdateRange(s * 16, n * 16); C.addUpdateRange(s * 3, n * 3); if (ST) { ST.addUpdateRange(s, n); MT.addUpdateRange(s, n); } b = e;
    }
    B.fill(0); S.shadowDirty = true;
    if (M.updateRanges.length) { M.needsUpdate = C.needsUpdate = true; if (ST) ST.needsUpdate = MT.needsUpdate = true; }
  }
}

export function solidW(x, y, z) {
  const cx = Math.floor(x * INV), cy = Math.floor(y * INV), cz = Math.floor(z * INV);
  return cx >= 0 && cx < W.NX && cy >= 0 && cy < W.yUse && cz >= 0 && cz < W.NZ && W.mat[(cy * W.NZ + cz) * W.NX + cx] !== 0;
}

export function colTop(x, z) {   // height in voxels of the highest structure in a column
  const mat = W.mat, NX = W.NX, NZ = W.NZ, NXZ = W.NXZ;
  for (let y = Math.min(NY - 2, W.yUse - 1), i = (y * NZ + z) * NX + x; y > 0; y--, i -= NXZ) if (mat[i] && mat[i] !== RUB) return y;
  return 0;
}

// settled fragments re-enter the grid as rubble: fall, then slide to respect a 45° angle of repose
export function placeRubble(wx, wy, wz, r, g, b, m = RUB) {   // m: what it lands as (rubble, or sand that will go on flowing)
  const NX = W.NX, NZ = W.NZ, mat = W.mat;
  let x = Math.floor(wx * INV), z = Math.floor(wz * INV), y = Math.min(NY - 2, W.yUse, Math.max(0, Math.floor(wy * INV)));
  if (x < 1 || x > NX - 2 || z < 1 || z > NZ - 2) return;
  for (let it = 0; it < 6; it++) {
    const floor=bed.active?Math.round(surface((x+.5)*VS,(z+.5)*VS)/VS):0;
    y=Math.max(y,floor);
    while (y > floor && !mat[idx(x, y - 1, z)]) y--;
    let up = 0; while (mat[idx(x, y, z)] && up++ < 10 && y < NY - 2) y++;
    if (mat[idx(x, y, z)]) return;
    if (y === floor) break;
    let moved = false; const s0 = (Math.random() * 4) | 0;
    for (let k = 0; k < 4; k++) {
      const d = (s0 + k) & 3, ax = x + DX[d], az = z + DZ[d];
      if (ax < 1 || ax > NX - 2 || az < 1 || az > NZ - 2) continue;
      if (!mat[idx(ax, y, az)] && !mat[idx(ax, y - 1, az)]) { x = ax; z = az; moved = true; break; }
    }
    if (!moved) break;
  }
  if (addVox(idx(x, y, z), m, HP0[m], r, g, b) && m === SAND) matter.adopt(idx(x, y, z));
}

// Clip only the static query. Detached bodies can travel beyond the grid bounds.
export function raycast(ox,oy,oz,dx,dy,dz,maxT,lim) {
  const hit = gridRay(ox,oy,oz,dx,dy,dz,maxT,lim);
  return hooks.rayChunks(ox,oy,oz,dx,dy,dz,maxT,hit);
}
export function rayLong(ox,oy,oz,dx,dy,dz,maxT) {
  const hit = gridLong(ox,oy,oz,dx,dy,dz,maxT);
  return hooks.rayChunks(ox,oy,oz,dx,dy,dz,maxT,hit);
}

function gridRay(ox, oy, oz, dx, dy, dz, maxT, lim = W.NX + W.NZ + NY + 3) { // Amanatides–Woo voxel traversal; returns distance or -1
  const NX = W.NX, NZ = W.NZ, yUse = W.yUse, mat = W.mat;
  let x = Math.floor(ox * INV), y = Math.floor(oy * INV), z = Math.floor(oz * INV);
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
  const tdx = dx ? Math.abs(VS / dx) : Infinity, tdy = dy ? Math.abs(VS / dy) : Infinity, tdz = dz ? Math.abs(VS / dz) : Infinity;
  let tmx = dx ? ((dx > 0 ? x + 1 : x) * VS - ox) / dx : Infinity, tmy = dy ? ((dy > 0 ? y + 1 : y) * VS - oy) / dy : Infinity, tmz = dz ? ((dz > 0 ? z + 1 : z) * VS - oz) / dz : Infinity;
  let t = 0;
  for (let s = 0; s < lim; s++) {
    if (y < 0) { const tg = -oy / dy; return tg <= maxT ? tg : -1; }
    if (x >= 0 && x < NX && y < yUse && z >= 0 && z < NZ && mat[(y * NZ + z) * NX + x]) return t;
    if (tmx < tmy && tmx < tmz) { t = tmx; tmx += tdx; x += sx; } else if (tmy < tmz) { t = tmy; tmy += tdy; y += sy; } else { t = tmz; tmz += tdz; z += sz; }
    if (t > maxT) return -1;
  }
  return -1;
}

export function gridLong(ox, oy, oz, dx, dy, dz, maxT) {   // raycast for rays that may start far outside the grid: clip to its box first
  let t0 = 0, t1 = maxT;
  if (dx) { const a = -ox / dx, b = (W.NX * VS - ox) / dx; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); } else if (ox < 0 || ox > W.NX * VS) t1 = -1;
  if (dz) { const a = -oz / dz, b = (W.NZ * VS - oz) / dz; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); } else if (oz < 0 || oz > W.NZ * VS) t1 = -1;
  if (dy > 0) t1 = Math.min(t1, (NY * VS - oy) / dy); else if (dy < 0 && oy > NY * VS) t0 = Math.max(t0, (NY * VS - oy) / dy);
  // Each iteration steps one axis, so a corner-to-corner ray may visit
  // NX + NZ + NY cells, even though its Euclidean length is much shorter.
  if (t1 > t0) {
    t0 += Math.min(1e-4,(t1-t0)*.5);
    const t = gridRay(ox + dx*t0,oy + dy*t0,oz + dz*t0,dx,dy,dz,t1-t0);
    if (t >= 0) return t0 + t;
  }
  const tg = dy < 0 ? -oy / dy : -1;
  return tg >= 0 && tg <= maxT ? tg : -1;
}

const matCnt = new Int32Array(8), hitCnt = new Int32Array(8);

// Soot on what a blast left standing just outside its reach: darker toward the blast and patchy, and only on blocks
// with a face open to the air, so a solid mass does not have its inside re-coloured (and re-uploaded) for nothing.
export function scorch(px, py, pz, R0, R1) {
  const NX = W.NX, NZ = W.NZ, NXZ = W.NXZ, mat = W.mat, C = LS.m.instanceColor.array, blk = LS.blk, seed = S.hitSeed, R12 = R1 * R1, r0 = R0 * .8, R02 = r0 * r0;
  const x0 = Math.max(1, Math.floor((px - R1) * INV)), x1 = Math.min(NX - 2, Math.floor((px + R1) * INV));
  const y0 = Math.max(1, Math.floor((py - R1) * INV)), y1 = Math.min(NY - 2, W.yUse - 1, Math.floor((py + R1) * INV));
  const z0 = Math.max(1, Math.floor((pz - R1) * INV)), z1 = Math.min(NZ - 2, Math.floor((pz + R1) * INV));
  let n = 0;
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const i = (y * NZ + z) * NX + x, m = mat[i]; if (!m || m === GLASS || m === FUEL || m > SAND) continue;
    const ex = (x + .5) * VS - px, ey = (y + .5) * VS - py, ez = (z + .5) * VS - pz, d2 = ex * ex + ey * ey + ez * ez;
    if (d2 >= R12 || d2 < R02) continue;
    if (mat[i - 1] && mat[i + 1] && mat[i - NX] && mat[i + NX] && mat[i - NXZ] && mat[i + NXZ]) continue;
    const g = 1 - (Math.sqrt(d2) - r0) / (R1 - r0), f = 1 - .62 * g * g * (.3 + .7 * hash3(x + seed, y, z)), q = inst(i), c = q * 3;
    W.watch?.(LS,q); C[c] *= f; C[c + 1] *= f * .97; C[c + 2] *= f * .94; blk[q >> 10] = 1; n++;
  }
  if (n) LS.dirty = true;
}

// Storm frames absorb more work per cell. Leave legacy contract budgets intact.
export function receivedDamage(material,energy){
  if(!bed.active)return energy;
  return energy*(material===STEEL ? .24 : material===CONC ? .72 : 1);
}
export function damageSphere(px, py, pz, R, Pw, dx, dy, dz, kick = 1, quiet) { // smooth-kernel radial damage with per-voxel noise
  const combat = hooks.getCombat();
  if (!quiet && combat.any) hooks.npcBlast(px, py, pz, R * .75 + .3);   // quiet: the blocks alone, for hands that claw at a wall
  const NX = W.NX, NZ = W.NZ, mat = W.mat, hp = W.hp;
  const R2 = R * R, seed = ++S.hitSeed;
  const x0 = Math.max(1, Math.floor((px - R) * INV)), x1 = Math.min(NX - 2, Math.floor((px + R) * INV));
  const y0 = Math.max(0, Math.floor((py - R) * INV)), y1 = Math.min(NY - 2, W.yUse - 1, Math.floor((py + R) * INV));
  const z0 = Math.max(1, Math.floor((pz - R) * INV)), z1 = Math.min(NZ - 2, Math.floor((pz + R) * INV));
  let broken = 0, damaged = 0;
  matCnt.fill(0); hitCnt.fill(0);
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const i = (y * NZ + z) * NX + x, m = mat[i]; if (!m) continue;
    const ex = (x + .5) * VS - px, ey = (y + .5) * VS - py, ez = (z + .5) * VS - pz, d2 = ex * ex + ey * ey + ez * ez;
    if (d2 >= R2) continue;
    const f = 1 - d2 / R2, dmg = receivedDamage(m,Pw * f * f * (.55 + .9 * hash3(x + seed, y, z)));
    if (dmg >= hp[i]) {
      const l = Math.sqrt(d2) + .05, sp = (1.5 + 2.5 * f) * kick;
      hooks.shed(i, 2.5, ex / l * sp + dx * 3 * f, ey / l * sp + dy * 3 * f + 1, ez / l * sp + dz * 3 * f, m === GLASS ? 1 : .55);
      delVox(i); broken++; matCnt[m]++;
    } else {
      // Quantize once. Tiny edge overlaps must not strip a full point per substep.
      const loss=bed.active ? Math.min(hp[i]-1,Math.round(dmg)) : dmg;
      if(loss<=0)continue;
      hp[i]-=loss;showWear(i);damaged++;hitCnt[m]++;
      const shade=bed.active ? 1-.42*loss/HP0[m] : .8;
      const L = layerOf(m), q = inst(i), c = q * 3, C = L.m.instanceColor.array; W.watch?.(L,q); C[c] *= shade; C[c + 1] *= shade; C[c + 2] *= shade; L.blk[q >> 10] = 1; L.dirty = true;
    }
  }
  const moving = hooks.damageChunks(px,py,pz,R,Pw,kick,seed,matCnt,hitCnt);
  if (broken) S.structDirty = true;
  if (broken || moving.broken) {
    playMatBatch(matCnt, { x: px, y: py, z: pz }, clampv(Pw / 400, 0.35, 1.2));
  } else if (damaged || moving.damaged) {
    playMatBatch(hitCnt, { x: px, y: py, z: pz }, clampv(Pw / 600, 0.25, 0.7));
  }
  return broken + moving.broken;
}
