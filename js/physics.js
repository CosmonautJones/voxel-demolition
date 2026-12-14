import {bed,surface,dig} from './street.js';
// ───────────────────────── structural solver & rigid-body chunks
import * as THREE from 'three';
import {
  VS, INV, HALF, NY, HP0, STEEL, GLASS, RUB, FUEL, LOOSE, DENS, HCOST, CAP, BEAR, STRENGTH, WREST,
  SUP_MAX, G, TAU, FRACT_V, MAX_CHUNKS, YTOP, TIP_TOL, NS, clampv, hash3,
} from './constants.js';
import { S, pl, mission, hero, hooks } from './state.js';
import { scene, camera, boxGeo, solidMat } from './render.js';
import { boom, boomThrottled, playMatImpact, playMatBatch, playSlam, sample } from './audio.js';
import {
  W, inst, idx, seenHas, seenSet, seenClr, LS, LAYERS, tX0, tX1, tZ0, tZ1, tSoft, pX0, pX1, pZ0, pZ1, pT, hX0, hX1, hZ0, hZ1, hk,
  HOFF, NB, receivedDamage, showWear, surfaceCode, touch, addVox, delVox, placeRubble, layerOf, matter,
} from './world.js';
import { emit, shed, puff, impactDust, collapseDust } from './fx.js';

// ───────────────────────── structural solver
const buckets = Array.from({ length: SUP_MAX + 1 }, () => []);
const KD = 8, DCX = [], DCZ = [];
for (let k = 0; k < KD; k++) { DCX.push(Math.cos(k * Math.PI / KD)); DCZ.push(Math.sin(k * Math.PI / KD)); }
const lvM = new Float64Array(NY), lvX = new Float64Array(NY), lvZ = new Float64Array(NY);
const lvMax = new Float32Array(NY * KD), lvMin = new Float32Array(NY * KD);

export const bearV = new Int32Array(LS.max);
export const bearS = new Float32Array(LS.max);
export const worstS = new Float32Array(LS.max);
// Scratch the solver works in, made once: nothing is allocated while a structure is being looked at.
const bX = new Int16Array(LS.max), bZ = new Int16Array(LS.max), bM = new Uint8Array(LS.max);   // each bearing voxel's column and material, worked out once a section
const BS = BEAR.map(b => b * STRENGTH);                                                        // what a voxel of each material can bear
const cb = new Int32Array(LAYERS.reduce((n, L) => n + L.max, 0)), cEnd = [];
const LOOK_MAX = 120000; let lookAcc = 0;   // a look takes on no further footprint once it holds this many voxels: the rest wait for the next frame
const OWE_MIN = 8000, pend = [];   // a piece this big is let go on the frame after the one that found it: finding it and taking it out of the grid were 45 to 55 ms together
const GLASS_MAX = 5000, glq = [];   // and no more panes than this break in one frame: a tower's 16,000 at once were 8 to 10 ms. The rest wait here, a frame at a time
let warmN = 0, tipped = false, gatherN = 0;   // warmN: voxels looked at so far to warm the code up; tipped: a look has let part of a structure go; gatherN: solves counted
const PUT_OFF = 1.5; let lookWait = PUT_OFF;   // how long a put-off look waits: longer after one that proved dear   // seconds a look at the sections waits when only loose matter has moved                   // every structure's voxels end to end, and where each one stops

export function sectionStress(lo, hi, Wmass, cx, cz) {   // fills bearS[lo..hi) with load / strength, returns the peak
  const NX = W.NX, NZ = W.NZ, mat = W.mat;
  for (let j = lo; j < hi; j++) { const v = bearV[j]; bX[j] = v % NX; bZ[j] = ((v / NX) | 0) % NZ; bM[j] = mat[v]; bearS[j] = 0; }   // the passes below go round up to four times: divide once
  let peak = 0;
  for (let it = 0; it < 4; it++) {
    let n = 0, mx = 0, mz = 0;
    for (let j = lo; j < hi; j++) if (bearS[j] >= 0) { n++; mx += bX[j]; mz += bZ[j]; }
    mx = mx / n + .5; mz = mz / n + .5;
    let ixx = n / 12, izz = n / 12, ixz = 0;
    for (let j = lo; j < hi; j++) if (bearS[j] >= 0) { const dx = bX[j] + .5 - mx, dz = bZ[j] + .5 - mz; ixx += dx * dx; izz += dz * dz; ixz += dx * dz; }
    const ex = cx - mx, ez = cz - mz, det = ixx * izz - ixz * ixz, ga = (ex * izz - ez * ixz) / det, gb = (ez * ixx - ex * ixz) / det;
    let drop = 0; peak = 0;
    for (let j = lo; j < hi; j++) if (bearS[j] >= 0) {
      const sg = Wmass / n + Wmass * (ga * (bX[j] + .5 - mx) + gb * (bZ[j] + .5 - mz));
      if (sg < 0) { if (it < 3) { bearS[j] = -1; drop++; } else bearS[j] = 0; }
      else { const m=bM[j], health=bed.active ? .56+.44*W.hp[bearV[j]]/HP0[m] : 1;
        const r = sg / (BS[m]*health); bearS[j] = r; if (r > peak) peak = r; }
    }
    if (!drop) break;
  }
  return peak;
}

// Deadlines run in simulation time. Re-evaluate the actual load before
// breaking a support so unloading it during the yield interval can save it.
const yielding=new Map();
let loadTime=0;
export function advanceLoad(dt){
  if(!bed.active)return;
  loadTime+=dt;
  if(yielding.size)S.crushT=Math.max(S.crushT,.12);
  for(const [v,state] of yielding){
    if(W.mat[v]!==state.m){yielding.delete(v);continue;}
    if(state.due<=loadTime&&!state.queued){
      touch(v%W.NX,Math.floor(v/W.NX)%W.NZ,false);
      state.queued=true;S.structDirty=true;
    }
  }
}
export function saveLoad(){
  return Array.from(yielding,([v,s])=>[v,s.m,s.due-loadTime]);
}
export function restoreLoad(list=[]){
  yielding.clear();loadTime=0;
  for(const [v,m,due] of list)yielding.set(v,{m,due,queued:false});
}
export function analyse(x0, x1, z0, z1, more) {   // more: further footprints, four numbers each, looked at in the same pass; returns how many of its numbers were used
  const NX = W.NX, NZ = W.NZ, NXZ = W.NXZ, N = W.N, mat = W.mat, sup = W.sup;
  const cnt = LS.m.count, cell = LS.cell, stress = LS.stress, kill = [], yUse = W.yUse;
  let peak = -1, peakX = 0, peakY = 0, peakZ = 0, cn = 0; cEnd.length = 0;
  // 1. Every structure with a voxel inside the footprint, flooded out whole. Loose matter joins the structure it lies
  //    on or against, so its weight counts, but it only passes the flood straight up and down: a pool of lava or a
  //    drift of sand between two buildings does not make one structure of them.
  const grow = i0 => {
    const c0 = cn; cb[cn++] = i0; seenSet(i0);
    for (let h = c0; h < cn; h++) {
      const v = cb[h];
      for (let k = LOOSE[mat[v]] ? 4 : 0; k < 6; k++) {
        const n = v + NB[k]; if (n < 0 || n >= N) continue;
        const mn = mat[n]; if (mn && mn !== RUB && sup[n] > 0 && !seenHas(n)) { seenSet(n); cb[cn++] = n; }
      }
    }
    cEnd.push(cn);
  };
  const seed = (x0, x1, z0, z1) => { if ((x1 - x0 + 1) * (z1 - z0 + 1) * yUse < cnt * 4) {   // look through the footprint's own cells, which lie in a row in memory, unless it is most of the site
    const gx0 = Math.max(0, x0), gx1 = Math.min(NX - 1, x1), gz0 = Math.max(0, z0), gz1 = Math.min(NZ - 1, z1);
    for (let y = 0; y < yUse; y++) for (let z = gz0; z <= gz1; z++) for (let x = gx0, i = (y * NZ + z) * NX + gx0; x <= gx1; x++, i++) {
      const m = mat[i]; if (m && !LOOSE[m] && sup[i] > 0 && layerOf(m) === LS && !seenHas(i)) grow(i);
    }
  } else for (let c = 0; c < cnt; c++) {
    const i0 = cell[c], X = i0 % NX, Z = ((i0 / NX) | 0) % NZ; if (X < x0 || X > x1 || Z < z0 || Z > z1) continue;   // where it is first: that needs nothing from the grid
    if (seenHas(i0) || LOOSE[mat[i0]] || sup[i0] <= 0) continue;
    grow(i0);
  } };
  seed(x0, x1, z0, z1); let used = 0; if (more) for (; used < more.length && cn < LOOK_MAX; used += 4) seed(more[used], more[used + 1], more[used + 2], more[used + 3]);
  // Only reconsider timers belonging to components covered by this pass.
  const pending=new Set();
  for(const [v,state] of yielding){
    if(seenHas(v))pending.add(v);
    else if(state.queued&&sup[v]<=0)yielding.delete(v);
  }
  // 2. Their old stress shading comes off, in one pass over the instances and without a lookup for each voxel.
  // Cache only on eligible jobs. A display toggle must never flush pending releases in solve(true).
  const shade = S.trackStress;
  if(cn && shade){
    // Small connected islands cost less to look up than scanning distant districts.
    if(cn*8<cnt){
      for(let h=0;h<cn;h++){
        const i=cb[h];if(layerOf(mat[i])!==LS)continue;
        const c=inst(i);
        if(stress[c]!==0){stress[c]=0;LS.blk[c>>10]=1;LS.dirty=true;}
      }
    }else for(let c=0;c<cnt;c++)if(stress[c]!==0&&seenHas(cell[c])){
      stress[c]=0;LS.blk[c>>10]=1;LS.dirty=true;
    }
  }
  // 3. Each one's sections, from the top down
  for (let ci = 0, c0 = 0; ci < cEnd.length; c0 = cEnd[ci++]) {
    const c1 = cEnd[ci]; if (c1 - c0 < 60) continue;
    lvM.fill(0); lvX.fill(0); lvZ.fill(0); lvMax.fill(-1e9); lvMin.fill(1e9);
    let y0 = NY, y1 = 0, nb = 0;
    for (let h = c0; h < c1; h++) {
      const v = cb[h], mv = mat[v], s = sup[v], x = v % NX + .5, z = ((v / NX) | 0) % NZ + .5, y = (v / NXZ) | 0, m = DENS[mv], o = y * KD;
      lvM[y] += m; lvX[y] += m * x; lvZ[y] += m * z; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (!BEAR[mv] || (y > 0 && (!mat[v - NXZ] || sup[v - NXZ] < s))) continue;
      bearV[nb++] = v;
      for (let k = 0; k < KD; k++) { const p = x * DCX[k] + z * DCZ[k]; if (p > lvMax[o + k]) lvMax[o + k] = p; if (p < lvMin[o + k]) lvMin[o + k] = p; }
    }
    bearV.subarray(0, nb).sort();            // the cell index grows with height, so this groups the voxels by level
    let M = 0, SX = 0, SZ = 0, fail = -1, bi = nb, worst = 1, wLo = 0, wHi = 0;
    while (bi > 0 && bearV[bi - 1] >= y1 * NXZ) bi--;
    for (let y = y1; y > y0; y--) {          // walk down; the lowest failing section wins
      M += lvM[y]; SX += lvX[y]; SZ += lvZ[y];
      const s = y - 1, o = s * KD, hi = bi; while (bi > 0 && bearV[bi - 1] >= s * NXZ) bi--;
      if (M < 30 || hi === bi) continue;
      const cx = SX / M, cz = SZ / M;
      for (let k = 0; k < KD; k++) { const p = cx * DCX[k] + cz * DCZ[k]; if (p > lvMax[o + k] + TIP_TOL || p < lvMin[o + k] - TIP_TOL) { fail = s; break; } }
      const r = sectionStress(bi, hi, M * (G / 9.81), cx, cz);
      if (shade) for (let j = bi; j < hi; j++) {
        const bv = bearV[j];
        if (layerOf(mat[bv]) !== LS) continue;
        const q = inst(bv), val = bearS[j] > 0 ? bearS[j] : 0;
        if (stress[q] !== val) { stress[q] = val; LS.blk[q >> 10] = 1; LS.dirty = true; }
      }
      if (r > peak) { peak = r; peakX = cx * VS; peakY = (s + .5) * VS; peakZ = cz * VS; }
      if (r >= worst) { worst = r; wLo = bi; wHi = hi; worstS.set(bearS.subarray(bi, hi), bi); }
    }
    if (fail >= 0) { tipped = true; for (let h = c0; h < c1; h++) if (((cb[h] / NXZ) | 0) > fail) sup[cb[h]] = 0; }
    else if (worst > 1) for (let j = wLo; j < wHi; j++) if (worstS[j] > 1) {
      const v=bearV[j],m=mat[v];
      if(!bed.active){kill.push(v);continue;}
      const delay=clampv((m===STEEL?1.05:.68)/worstS[j]**1.5,.09,1.05);
      const prior=yielding.get(v);
      const due=prior?.m===m?Math.min(prior.due,loadTime+delay):loadTime+delay;
      if(due<=loadTime){kill.push(v);yielding.delete(v);}
      else {pending.delete(v);yielding.set(v,{m,due,queued:false});}
    }
  }
  for (let h = 0; h < cn; h++) seenClr(cb[h]);
  for(const v of pending)yielding.delete(v);

  if (peak >= 0) { S.peakLoad = peak; S.groanX = peakX; S.groanY = peakY; S.groanZ = peakZ; }
  else if (x0 <= 1 && x1 >= NX - 2 && z0 <= 1 && z1 >= NZ - 2) S.peakLoad = 0;
  if (kill.length) {                         // crushed masonry; look again shortly, because the load has moved
    let px = 0, py = 0, pz = 0;
    for (const v of kill) { px += v % NX; pz += ((v / NX) | 0) % NZ; py += (v / NXZ) | 0; shed(v, 1.6, 0, .4, 0, .6); delVox(v); }
    const k = VS / kill.length, cx = (px + .5) * k, cy = (py + .5) * k, cz = (pz + .5) * k;
    puff(cx, cy, cz, Math.min(14, 3 + (kill.length >> 2)), 1.6, 1.8);
    boom(Math.min(.5, .12 + kill.length / 300), 600, .3, { x: cx, y: cy, z: cz }, 0.04); S.crushT = .07;
  }
  return used;
}

// One piece of what has lost its support: every voxel joined to i0, left in cb[0..n) in the order a stack visits them.
// It is a function of its own, working in cb (the piece from the front, the stack from the back), because written out
// inside solve() it ran unoptimised the first time a page brought anything big down: 151 ms for one 27,000-voxel piece.
function piece(i0, mat, sup, N) {
  const end = cb.length; let n = 0, sp = end; cb[--sp] = i0; sup[i0] = -1;
  while (sp < end) {
    const v = cb[sp++]; cb[n++] = v;
    for (let k = 0; k < 6; k++) {
      const q = v + NB[k]; if (q < 0 || q >= N) continue;
      const mn = mat[q]; if (mn && mn !== GLASS && !LOOSE[mn] && sup[q] === 0) { sup[q] = -1; cb[--sp] = q; }
    }
  }
  // Keep the perimeter panes held by a falling frame. Never expand
  // through glazing, which would glue separate structural islands together.
  if(bed.active && n>=32){
    const frame=n;
    for(let j=0;j<frame;j++)for(let k=0;k<6;k++){
      const q=cb[j]+NB[k];
      if(mat[q]===GLASS && sup[q]===0){
        sup[q]=-1;cb[n++]=q;
      }
    }
  }
  return n;
}

export function solve(all, region=null) {   // re-solves the next dirty tile (or, for a freshly built scene, everything at once); false when there was nothing to do
  const NX = W.NX, NZ = W.NZ, NXZ = W.NXZ, N = W.N, yUse = W.yUse, mat = W.mat, sup = W.sup;
  let t = -1, dX0 = 1, dX1 = NX - 2, dZ0 = 1, dZ1 = NZ - 2, soft = 0, looked = false, gx0 = 1, gx1 = 0, gz0 = 1, gz1 = 0;
  // Synchronous local edits still use the normal support halo. Keep dirty
  // tiles queued for the next tick. Deferred pieces carry negative marks
  // and require a complete rebuild if interrupted by an immediate edit.
  if(all && region && !pend.length && !glq.length){
    dX0=region.x0;dX1=region.x1;dZ0=region.z0;dZ1=region.z1;
  }
  else if (all) { hk.on = false; hk.n = pend.length = glq.length = 0; tX0.fill(NX); tX1.fill(-1); tZ0.fill(NZ); tZ1.fill(-1); tSoft.fill(0); pX1.fill(-1); hX0.fill(NX); hX1.fill(-1); hZ0.fill(NZ); hZ1.fill(-1); lookWait = PUT_OFF; }
  else if (pend.length || glq.length) { letGo(); return true; }
  else {
    let first = -1, due = false;
    // A structural change is re-solved on one frame and its structures are looked at on the next: together they were
    // 14 to 20 ms for a 100,000-voxel tower, more than a frame has
    if (hk.on) { hk.on = false; analyse(hk.x0, hk.x1, hk.z0, hk.z1); looked = true; }
    else {
    for (let k = 0; k < W.TT; k++) if (pX1[k] >= 0) { if (first < 0) first = k; if (S.clock - pT[k] > lookWait) due = true; }
    if (due) {   // looks that were put off fall due together, in one pass over all their footprints: a structure that spans several tiles is looked at once
      const more = [], tile = [];   // (up to LOOK_MAX voxels a frame: a whole district's footprints in one pass was 45 to 50 ms)
      for (let k = first + 1; k < W.TT; k++) if (pX1[k] >= 0) { more.push(pX0[k] - 1, pX1[k] + 1, pZ0[k] - 1, pZ1[k] + 1); tile.push(k); }
      const a0 = performance.now(), used = analyse(pX0[first] - 1, pX1[first] + 1, pZ0[first] - 1, pZ1[first] + 1, more); pX1[first] = -1;
      for (let j = 0; j * 4 < used; j++) pX1[tile[j]] = -1;
      lookAcc += performance.now() - a0; looked = true;
      if (used >= more.length) { lookWait = clampv(lookAcc * .12, PUT_OFF, 6); lookAcc = 0; }   // one that proved dear (a whole mountain under running lava) is asked for less often
    }
    for (let k = 0; k < W.TT && t < 0; k++) { const q = (W.tNext + k) % W.TT; if (tX1[q] >= 0) t = q; }
    }
    if (t < 0 && !looked) return false;
    if (t >= 0) {
      dX0 = tX0[t]; dX1 = tX1[t]; dZ0 = tZ0[t]; dZ1 = tZ1[t]; tX0[t] = NX; tX1[t] = -1; tZ0[t] = NZ; tZ1[t] = -1; W.tNext = t + 1;
      soft = tSoft[t]; tSoft[t] = 0;
    }
  }
  if (all || t >= 0) {
  const x0 = Math.max(1, dX0 - SUP_MAX), x1 = Math.min(NX - 2, dX1 + SUP_MAX), z0 = Math.max(1, dZ0 - SUP_MAX), z1 = Math.min(NZ - 2, dZ1 + SUP_MAX);
  let tx0 = dX0 - 1, tx1 = dX1 + 1, tz0 = dZ0 - 1, tz1 = dZ1 + 1, hard = all; gx0 = x0; gx1 = x1; gz0 = z0; gz1 = z1;
  if (t >= 0 && hX1[t] >= 0) { hard = true; tx0 = hX0[t] - 1; tx1 = hX1[t] + 1; tz0 = hZ0[t] - 1; tz1 = hZ1[t] + 1; hX0[t] = NX; hX1[t] = -1; hZ0[t] = NZ; hZ1[t] = -1; }
  // In a full city rebuild only occupied cells can seed or carry support.
  // Avoid writing one byte for every empty cell of the 640-wide volume.
  if(x0===1&&z0===1&&x1===NX-2&&z1===NZ-2){
    for(const L of LAYERS)for(let c=0,n=L.m.count;c<n;c++)sup[L.cell[c]]=0;
  }else for (let y = 0; y < yUse; y++) for (let z = z0; z <= z1; z++) { const o = (y * NZ + z) * NX; sup.fill(0, o + x0, o + x1 + 1); }
  const top = buckets[SUP_MAX];
  for (let z = z0; z <= z1; z++) for (let x = x0, i = z * NX + x0; x <= x1; x++, i++) if (mat[i]) { sup[i] = SUP_MAX; top.push(i); }
  if(bed.active) for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
    const h=Math.round(surface((x+.5)*VS,(z+.5)*VS)/VS);
    for(let y=1;y<=h;y++){
      const i=(y*NZ+z)*NX+x;
      if(mat[i]){sup[i]=SUP_MAX;top.push(i);}
    }
  }
  const feed = i => { const s = sup[i]; if (s > 0 && mat[i] && !LOOSE[mat[i]]) buckets[s].push(i); };
  for (let y = 0, o = 0; y < yUse; y++, o += NXZ) {
    for (let z = z0; z <= z1; z++) { feed(o + z * NX + x0 - 1); feed(o + z * NX + x1 + 1); }
    for (let x = x0; x <= x1; x++) { feed(o + (z0 - 1) * NX + x); feed(o + (z1 + 1) * NX + x); }
  }
  for (let s = SUP_MAX; s > 0; s--) {
    const q = buckets[s];
    while (q.length) {
      const v = q.pop(); if (sup[v] !== s) continue;
      let n = v + NXZ;
      if (n < N && mat[n] && sup[n] < s) { sup[n] = s; q.push(n); }
      if (LOOSE[mat[v]]) continue;                        // rubble and loose matter only prop up what sits on them
      for (let k = 0; k < 4; k++) {
        n = v + HOFF[k]; const mn = mat[n];
        if (mn && !LOOSE[mn]) { const ns = s - HCOST[mn]; if (ns > sup[n]) { sup[n] = ns; buckets[ns].push(n); } }
      }
      n = v - NXZ;
      if (n >= 0) { const mn = mat[n]; if (mn && !LOOSE[mn]) { const ns = s - 2 * HCOST[mn]; if (ns > sup[n]) { sup[n] = ns; buckets[ns].push(n); } } }
    }
  }
  if (soft) {   // loose matter moved: remember the footprint, and look at its structures once the wait is up
    if (pX1[t] < 0) { pX0[t] = dX0; pX1[t] = dX1; pZ0[t] = dZ0; pZ1[t] = dZ1; pT[t] = S.clock; }
    else { if (dX0 < pX0[t]) pX0[t] = dX0; if (dX1 > pX1[t]) pX1[t] = dX1; if (dZ0 < pZ0[t]) pZ0[t] = dZ0; if (dZ1 > pZ1[t]) pZ1[t] = dZ1; }
  }
  if (all) analyse(tx0, tx1, tz0, tz1);   // only structures a structural change touches can have a different section, and only they are looked at
  else if (hard) { hk.on = true; hk.x0 = tx0; hk.x1 = tx1; hk.z0 = tz0; hk.z1 = tz1; }
  }
  // gather everything unsupported, label connected components, release them as rigid bodies.
  // Only the re-solved footprint can hold anything newly unsupported, so only the instances lying over it are read: each
  // 1024 of them keep the footprint they lie within. Reading every instance on the site was a third of the solver's time
  // on a big one. The whole site is still read when a look has let part of a structure go, and every sixteenth time.
  const list = [], full = all || tipped || !(++gatherN & 15); tipped = false;
  for (const L of LAYERS) {
    const cnt = L.m.count, cell = L.cell, bd = L.bd, bb = L.bb;
    for (let c = 0, b = 0; c < cnt; b++) {
      const e = Math.min(cnt, c + 1024), o = b * 4;
      if (bd[b]) {   // instances came, went or moved: the footprint is worked out again as they are read
        let ax = NX, bx = -1, az = NZ, bz = -1;
        for (; c < e; c++) { const i = cell[c], x = i % NX, z = ((i / NX) | 0) % NZ; if (x < ax) ax = x; if (x > bx) bx = x; if (z < az) az = z; if (z > bz) bz = z; if (sup[i] <= 0) list.push(i); }
        bb[o] = ax; bb[o + 1] = bx; bb[o + 2] = az; bb[o + 3] = bz; bd[b] = 0;
      } else if (full || (bb[o] <= gx1 && bb[o + 1] >= gx0 && bb[o + 2] <= gz1 && bb[o + 3] >= gz0)) { for (; c < e; c++) if (sup[cell[c]] <= 0) list.push(cell[c]); }
      else c = e;
    }
  }
  if (!list.length) return true;
  let released = 0, rx = 0, ry = 0, rz = 0, glassN = 0, gx = 0, gy = 0, gz = 0, shedN = 0;
  for (const i0 of list) {
    const m0 = mat[i0]; if (!m0 || sup[i0] < 0) continue;
    if (m0 > FUEL) { matter.wake(i0); continue; }   // sand and liquid fall by their own rules
    if (m0 === GLASS || m0 === RUB) {
      if (m0 === GLASS) { glassN++; gx += i0 % NX + .5; gy += ((i0 / NXZ) | 0) + .5; gz += (((i0 / NX) | 0) % NZ) + .5; }
      if (++shedN > GLASS_MAX && !all) { glq.push(i0); continue; }   // heard now, broken over the next few frames
      shed(i0, 1.2, 0, 0, 0, .8); delVox(i0); continue;
    }
    const m = piece(i0, mat, sup, N); released += m;
    if (m <= 4 || (chunks.length >= MAX_CHUNKS && m < 80)) {
      rx += (i0 % NX + .5) * VS * m; ry += (((i0 / NXZ) | 0) + .5) * VS * m; rz += ((((i0 / NX) | 0) % NZ) + .5) * VS * m;
      for (let k = 0; k < m; k++) { const v = cb[k]; shed(v, 1, 0, 0, 0, .7); delVox(v); } continue;
    }
    const comp = cb.subarray(0, m);   // a view, not a copy: nothing below uses cb while the piece is let go
    if (chunks.length >= MAX_CHUNKS * 2 && m < 4000) {
      rx += (i0 % NX + .5) * VS * m; ry += (((i0 / NXZ) | 0) + .5) * VS * m; rz += ((((i0 / NX) | 0) % NZ) + .5) * VS * m;
      pancake(comp); continue;
    }
    if (m >= OWE_MIN && !all) {
      rx += (i0 % NX + .5) * VS * m; ry += (((i0 / NXZ) | 0) + .5) * VS * m; rz += ((((i0 / NX) | 0) % NZ) + .5) * VS * m;
      pend.push(cb.slice(0, m)); continue;
    }
    const c = releaseBody(comp, 1);
    rx += c.mesh.position.x * m; ry += c.mesh.position.y * m; rz += c.mesh.position.z * m;
    if (m > 5000) hooks.bigFall(c, m);
  }
  hk.n = pend.length + glq.length;
  if (glassN > 0) playMatImpact(GLASS, glassN, { x: gx / glassN * VS, y: gy / glassN * VS, z: gz / glassN * VS }, clampv(0.4 + glassN / 60, 0.4, 1.1));
  if (released > 150) {   // a little coming down is rubble; a lot is the building going
    const at = { x: rx / released, y: ry / released, z: rz / released }, big = released > 1500;
    if (!sample(big ? 'collapse' : 'rubble', Math.min(.9, .25 + released / 5000), at, 0.03, big ? clampv(1.06 - released / 80000, .86, 1.06) : clampv(1.16 - released / 5000, .94, 1.16), big ? 2500 : 700)) boom(Math.min(.8, .15 + released / 4000), 240, 1.4, at, 0.03);   // the more that comes down, the deeper it sounds
  }
  return true;
}


// A page's first looks at a big structure ran in code the browser had not yet made fast: 29 ms for a 100,000-voxel tower
// that takes 2.5 ms a few looks later, and it fell on the first blast. A fresh site is looked at a few more times as it
// loads, until enough has gone through for the fast code to be there.
function letGo() {   // what the frame before found and left: a building first (its voxels have kept the mark the search gave them, -1), then glass
  const mat = W.mat, sup = W.sup;
  if (!pend.length) {
    for (let k = Math.max(0, glq.length - GLASS_MAX); k < glq.length; k++) { const i = glq[k], m = mat[i]; if ((m === GLASS || m === RUB) && sup[i] <= 0) { shed(i, 1.2, 0, 0, 0, .8); delVox(i); } }
    glq.length = Math.max(0, glq.length - GLASS_MAX); hk.n = glq.length; return;
  }
  const P = pend.shift(); hk.n = pend.length + glq.length; let n = 0;
  for (let k = 0; k < P.length; k++) { const i = P[k], m = mat[i]; if (sup[i] === -1 && m && !LOOSE[m]) P[n++] = i; }   // what that one frame took out of it, or put in its place, is not part of it
  if (n > 4) { const c = releaseBody(P.subarray(0, n), 1); if (n > 5000) hooks.bigFall(c, n); }
  else for (let k = 0; k < n; k++) { shed(P[k], 1, 0, 0, 0, .7); delVox(P[k]); }
}
function warm() { const pk = S.peakLoad; for (let k = 0; k < 3 && warmN < 1.5e6; k++) { analyse(1, W.NX - 2, 1, W.NZ - 2); warmN += LS.m.count + 1; } S.peakLoad = pk; }
export function solveAll() { solve(true); warm(); const pk = S.peakLoad; for (let n = 0; n < 32 && solve(); n++); S.peakLoad = pk; }

// ───────────────────────── rigid bodies (falling chunks)
export const chunks = [];
export const ZERO = new THREE.Vector3(), IDQ = new THREE.Quaternion();
const tv = new THREE.Vector3(), tv2 = new THREE.Vector3(), tP = new THREE.Vector3(), tN = new THREE.Vector3(), tR = new THREE.Vector3();
const tV = new THREE.Vector3(), tA = new THREE.Vector3(), tJ = new THREE.Vector3(), tT = new THREE.Vector3(), tW = new THREE.Vector3();
const tq = new THREE.Quaternion(), m4 = new THREE.Matrix4();
const cK = new Int32Array(LS.max), cS = new Int32Array(LS.max), kills = new Int32Array(LS.max);
const chunkMatCnt = new Int32Array(8);

export function kick(c, lift = .45) {
  tv.copy(c.mesh.position).sub(S.blast); const l = tv.length() + .3, dv = 16 * S.blast.s / (1 + l * l * .5) * Math.min(1, Math.cbrt(300 / c.n));
  if (dv < .2) return;
  c.vel.addScaledVector(tv, dv / l); c.vel.y += dv * lift;
  c.om.x += (Math.random() - .5) * dv; c.om.y += (Math.random() - .5) * dv * .5; c.om.z += (Math.random() - .5) * dv;
}

export function spawnChunk(o, q, L, M, Hh, C, n, gen) {
  const geo = boxGeo.clone(); geo.setAttribute('aMat', new THREE.InstancedBufferAttribute(Uint8Array.from(M,(m,i)=>surfaceCode(m,Hh[i])), 1));   // its own copy of the cube, so the surface detail knows each voxel's material
  const mesh = new THREE.InstancedMesh(geo, solidMat, n);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(C, 3);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.quaternion.copy(q); mesh.position.copy(o);
  scene.add(mesh);
  const c = { mesh, n, L, M, H: Hh, mass: 0, r: 0, invI: new THREE.Matrix3(),
    vel: new THREE.Vector3(), om: new THREE.Vector3(), gen, age: 0, rest: 0, dv: 0, dead: false, ph: 0, id: 0 };
  recenter(c);
  chunks.push(c); return c;
}

// Game-scale impact thresholds relative to concrete. Worn sections fracture
// earlier, masonry chips along seams, metal tends to stay in larger sheets.
// Scale both the material baseline and the incremental loss after chipping.
function fractureBase(){return bed.active?4.25:FRACT_V;}
const toughness = [1,1,.74,.86,.32,.6,1.85,.65];
const chipping = [1,1,1.38,.67,1.5,1,.25,1];
// Preserve every surviving voxel's world position and instantaneous velocity.
function recenter(c) {
  const {n,L,M,mesh} = c, A = mesh.instanceMatrix.array;
  let mx = 0, my = 0, mz = 0, mass = 0, strength = 0;
  for (let k = 0; k < n; k++) { const m = DENS[M[k]]; mass += m; strength += m*toughness[M[k]]*(.55+.45*c.H[k]/HP0[M[k]]); mx += m * L[k * 3]; my += m * L[k * 3 + 1]; mz += m * L[k * 3 + 2]; }
  mx /= mass; my /= mass; mz /= mass;
  let lx=Infinity,ly=Infinity,lz=Infinity,hx=-Infinity,hy=-Infinity,hz=-Infinity;
  // exact inertia tensor of the voxel set about its centre of mass
  let ixx = 0, iyy = 0, izz = 0, ixy = 0, ixz = 0, iyz = 0, r2 = 0; const self = VS * VS / 6;
  for (let k = 0; k < n; k++) {
    const x = (L[k * 3] -= mx), y = (L[k * 3 + 1] -= my), z = (L[k * 3 + 2] -= mz), m = DENS[M[k]], a = k * 16;
    if(n>=350){
      lx=Math.min(lx,x);ly=Math.min(ly,y);lz=Math.min(lz,z);
      hx=Math.max(hx,x);hy=Math.max(hy,y);hz=Math.max(hz,z);
    }
    const d2 = x * x + y * y + z * z; if (d2 > r2) r2 = d2;
    ixx += m * (y * y + z * z + self); iyy += m * (x * x + z * z + self); izz += m * (x * x + y * y + self);
    ixy -= m * x * y; ixz -= m * x * z; iyz -= m * y * z;
    A[a] = A[a + 5] = A[a + 10] = A[a + 15] = 1; A[a + 12] = x; A[a + 13] = y; A[a + 14] = z;
  }
  // Immutable local bounds are shared with recorded frames.
  c.bounds=n>=350?[(lx+hx)/2,(ly+hy)/2,(lz+hz)/2,hx-lx+VS,hy-ly+VS,hz-lz+VS]:null;
  c.mass = mass;
  c.fractureSpeed = fractureBase() * strength/mass;
  c.r = Math.sqrt(r2) + VS;
  c.invI.set(ixx, ixy, ixz, ixy, iyy, iyz, ixz, iyz, izz).invert();
  const shift = queryPoint.set(mx,my,mz).applyQuaternion(mesh.quaternion);
  mesh.position.add(shift);
  c.vel.add(queryDir.crossVectors(c.om,shift));
  mesh.instanceMatrix.needsUpdate = true;
  // c.r includes a full voxel margin. Cull only the draw, never contacts.
  if(!mesh.boundingSphere)mesh.boundingSphere=new THREE.Sphere();
  mesh.boundingSphere.radius=c.r;
}

// Carry a finite part of the reaction into any section released by this
// contact. The solver may release it several ticks after the actual impact.
const shocks=[];
export const collapse={released:0,largest:0,hits:0,crushed:0,peak:0};
export function clearCollapse(){
  restoreLoad();shocks.length=0;
  for(const key in collapse) collapse[key]=0;
}
function inheritShock(c){
  collapse.released+=c.mass;
  collapse.largest=Math.max(collapse.largest,c.n);
  for(const s of shocks){
    if(s.left<=0 || s.at+1<S.clock)continue;
    const p=c.mesh.position;
    if(Math.hypot(p.x-s.x,p.z-s.z)>s.radius+2 || p.y+c.r<s.y-1)continue;
    const j=Math.min(s.left,c.mass*4);
    s.left-=j;
    c.vel.addScaledVector(s.dir,j/c.mass);
    tA.set(s.x-p.x,s.y-p.y,s.z-p.z).cross(s.dir).multiplyScalar(j);
    invInertiaMul(c,tA).clampLength(0,1.1);
    c.om.add(tA);
  }
}

// Spread compressive work around the actual contact, including the far side
// of thin facades. The radius scales with the cube root of contact energy.
function crushZone(c,x,y,z,vx,vy,vz,energy){
  const speed=Math.hypot(vx,vy,vz);
  if(speed<2 || energy<650 || c.age<(c.nextCrush||0))return;
  c.nextCrush=c.age+.16;
  const radius=Math.min(c.mass>30000?6.4:c.mass>12000?5.4:4.6,.13*Math.cbrt(energy));   // a falling floor plate takes more of what it lands on than a lump does
  const dir=new THREE.Vector3(vx,vy,vz).normalize();
  const cx=x+dir.x*radius*.38, cy=y+dir.y*radius*.38, cz=z+dir.z*radius*.38;
  const {NX,NZ,mat,hp}=W;
  let lost=0;
  const x0=Math.max(1,Math.floor((cx-radius)*INV)),x1=Math.min(NX-2,Math.ceil((cx+radius)*INV));
  const z0=Math.max(1,Math.floor((cz-radius)*INV)),z1=Math.min(NZ-2,Math.ceil((cz+radius)*INV));
  const y0=Math.max(0,Math.floor((cy-radius*.69)*INV)),y1=Math.min(W.yUse-1,Math.ceil((cy+radius*.69)*INV));
  for(let b=y0;b<=y1;b++)for(let d=z0;d<=z1;d++){
    const yz=((b+.5)*VS-cy)**2*2.1+((d+.5)*VS-cz)**2;
    if(yz>radius*radius)continue;
    for(let a=x0,i=(b*NZ+d)*NX+x0;a<=x1;a++,i++){
      const m=mat[i];if(!m||LOOSE[m])continue;
      const f=1-(yz+((a+.5)*VS-cx)**2)/(radius*radius);
      if(f<=0)continue;
      const damage=receivedDamage(m,f*(112+Math.min(185,speed*18))*(.85+.3*hash3(a,b,d))/toughness[m]);
      if(damage<hp[i]){if(W.watch)W.watch(layerOf(m),inst(i));hp[i]-=Math.floor(damage);showWear(i);continue;}
      if(lost%8===0)shed(i,2,vx*.34,1+vy*.12,vz*.34,1);
      delVox(i);lost++;
    }
  }
  if(!lost)return;
  S.structDirty=true;
  collapse.crushed+=lost;
  collapse.hits++;
  const impulse=Math.min(energy/speed*.5,c.mass*speed*.25);
  c.vel.addScaledVector(dir,-impulse/c.mass);
  if(shocks.length>=20)shocks.shift();
  shocks.push({x,y,z,dir,radius,left:impulse,at:S.clock});
  puff(x,y,z,Math.min(18,3+Math.sqrt(lost)),radius,1.4+radius*.35);
  if(lost>60)collapseDust(x,y,z,Math.min(1.6,Math.sqrt(lost)/22),vx,vz);
}

// The floor can only push up within the convex hull of the remaining
// bearing faces. Project the centre of mass onto that footprint. An uneven
// distribution of columns under a balanced slab must not induce rotation.
function bearingPoint(cells,nx,p){
  const stride=nx+1, corners=new Set();
  for(const i of cells){
    const v=i+Math.floor(i/nx);
    corners.add(v);corners.add(v+1);corners.add(v+stride);corners.add(v+stride+1);
  }
  const pts=Array.from(corners).sort((a,b)=>a-b);
  const x=i=>(i%stride)*VS,z=i=>Math.floor(i/stride)*VS;
  const cross=(a,b,c)=>(x(b)-x(a))*(z(c)-z(a))-(z(b)-z(a))*(x(c)-x(a));
  const hull=[];
  function append(v,base){
    while(hull.length>=base+2 && cross(hull[hull.length-2],hull[hull.length-1],v)<=0)hull.pop();
    hull.push(v);
  }
  for(const v of pts)append(v,0);
  const last=hull.length-1;
  for(let i=pts.length-2;i>=0;i--)append(pts[i],last);
  let best=Infinity,bx=p.x,bz=p.z,inside=true;
  for(let i=1;i<hull.length;i++){
    const a=hull[i-1],b=hull[i],ax=x(a),az=z(a),dx=x(b)-ax,dz=z(b)-az;
    const rx=p.x-ax,rz=p.z-az;
    if(dx*rz-dz*rx < -1e-8)inside=false;
    const t=clampv((rx*dx+rz*dz)/(dx*dx+dz*dz),0,1);
    const d=(rx-t*dx)**2+(rz-t*dz)**2;
    if(d<best){best=d;bx=ax+t*dx;bz=az+t*dz;}
  }
  return inside?[p.x,p.z]:[bx,bz];
}

export function releaseBody(comp, shade) {   // a set of static voxels leaves the grid as one rigid body
  const NX = W.NX, NZ = W.NZ, NXZ = W.NXZ, mat = W.mat, hp = W.hp;
  const m = comp.length;
  // A failed section may still be bearing on a few solid cells. Only count
  // supported cells outside the released set (its own support flags are -1).
  const contacts = [];
  const L = new Float32Array(m * 3), M = new Uint8Array(m), Hh = new Uint8Array(m), C = new Float32Array(m * 3);
  for (let k = 0; k < m; k++) {
    const i = comp[k], x = i % NX, z = ((i / NX) | 0) % NZ, y = (i / NXZ) | 0, ci = inst(i) * 3;
    L[k * 3] = (x + .5) * VS; L[k * 3 + 1] = (y + .5) * VS; L[k * 3 + 2] = (z + .5) * VS;
    const below = i - NXZ;
    if (shade === 1 && below >= 0 && W.sup[below] > 0 && mat[below] && !LOOSE[mat[below]] && mat[below] !== GLASS) {
      contacts.push(z*NX+x);
    }
    const SC=layerOf(mat[i]).m.instanceColor.array;
    M[k] = mat[i]; Hh[k] = hp[i]; C[k * 3] = SC[ci] * shade; C[k * 3 + 1] = SC[ci + 1] * shade; C[k * 3 + 2] = SC[ci + 2] * shade;
    delVox(i);
  }
  const c = spawnChunk(ZERO, IDQ, L, M, Hh, C, m, 0);
  if(shade===1) inheritShock(c);
  if (contacts.length) c.bearing = bearingPoint(contacts,NX,c.mesh.position);
  if (S.blast) kick(c, shade < 1 ? 1.4 : .45);   // a car wreck is thrown mostly upward
  return c;
}

export function pancake(comp) {   // far too much is already falling: this piece drops straight into a rubble pile
  const NX = W.NX, NZ = W.NZ, NXZ = W.NXZ;
  const n = comp.length, P = new Float32Array(n * 6);
  for (let k = 0; k < n; k++) {
    const v = comp[k], c = inst(v) * 3, o = k * 6, SC=layerOf(W.mat[v]).m.instanceColor.array;
    P[o] = (v % NX + .5) * VS; P[o + 1] = (((v / NXZ) | 0) + .5) * VS; P[o + 2] = (((v / NX) | 0) % NZ + .5) * VS; P[o + 3] = SC[c] * .8; P[o + 4] = SC[c + 1] * .8; P[o + 5] = SC[c + 2] * .8;
    delVox(v);
  }
  for (let o = 0; o < n * 6; o += 6) if (hash3(comp[o / 6], 1, 2) < .4) placeRubble(P[o], P[o + 1], P[o + 2], P[o + 3], P[o + 4], P[o + 5]);
  puff(P[0], P[1], P[2], 8, 3, 4);
}

export function removeChunk(c) { c.dead = true; scene.remove(c.mesh); c.mesh.dispose(); c.mesh.geometry.dispose(); }
function invInertiaMul(c, v) { tq.copy(c.mesh.quaternion).invert(); return v.applyQuaternion(tq).applyMatrix3(c.invI).applyQuaternion(c.mesh.quaternion); }
function chunkShed(c, k, spd, p) {
  if (Math.random() > p) return;
  const C = c.mesh.instanceColor.array;
  tW.set(c.L[k * 3], c.L[k * 3 + 1], c.L[k * 3 + 2]).applyQuaternion(c.mesh.quaternion).add(c.mesh.position);
  emit(tW.x, Math.max(HALF, tW.y), tW.z, c.vel.x * .6 + (Math.random() - .5) * spd, c.vel.y * .4 + (Math.random() - .3) * spd, c.vel.z * .6 + (Math.random() - .5) * spd,
    C[k * 3], C[k * 3 + 1], C[k * 3 + 2], .45 + Math.random() * .45, Math.random() < .45,c.M[k]);
}
function chunkRemove(c, k) {
  const last = c.n - 1, L = c.L, A = c.mesh.instanceMatrix.array, C = c.mesh.instanceColor.array;
  c.mass -= DENS[c.M[k]];
  if (k !== last) {
    L[k * 3] = L[last * 3]; L[k * 3 + 1] = L[last * 3 + 1]; L[k * 3 + 2] = L[last * 3 + 2]; c.M[k] = c.M[last]; c.H[k] = c.H[last];
    c.mesh.geometry.attributes.aMat.array[k]=c.mesh.geometry.attributes.aMat.array[last];
    A[k * 16 + 12] = A[last * 16 + 12]; A[k * 16 + 13] = A[last * 16 + 13]; A[k * 16 + 14] = A[last * 16 + 14];
    C[k * 3] = C[last * 3]; C[k * 3 + 1] = C[last * 3 + 1]; C[k * 3 + 2] = C[last * 3 + 2];
  }
  c.n = last; c.mesh.count = last; c.mesh.instanceMatrix.needsUpdate = true; c.mesh.instanceColor.needsUpdate = true; c.mesh.geometry.attributes.aMat.needsUpdate = true;
}
// Transform the segment once per candidate. Test actual cubes, including gaps,
// without touching render matrices (which may still describe the last frame).
const queryPoint = new THREE.Vector3(), queryDir = new THREE.Vector3(), queryQ = new THREE.Quaternion();
const extent = HALF + 1e-6;
export function rayChunks(ox,oy,oz,dx,dy,dz,maxT,hit,pick=null) {
  if (!chunks.length || maxT < 0) return hit;
  let end = hit < 0 ? maxT : hit;
  const len2 = dx*dx + dy*dy + dz*dz;
  for (const c of chunks) {
    if (c.dead || !c.n || c===pick?.ignore) continue;
    const o = queryPoint.set(ox,oy,oz).sub(c.mesh.position);
    const t = len2 ? clampv(-(o.x*dx+o.y*dy+o.z*dz)/len2,0,end) : 0;
    if ((o.x+t*dx)**2+(o.y+t*dy)**2+(o.z+t*dz)**2 > c.r*c.r) continue;
    queryQ.copy(c.mesh.quaternion).invert();
    o.applyQuaternion(queryQ);
    const d = queryDir.set(dx,dy,dz).applyQuaternion(queryQ);
    // Finite reciprocals avoid NaN on a face parallel to the segment.
    const ix = 1/(d.x || 1e-30), iy = 1/(d.y || 1e-30), iz = 1/(d.z || 1e-30);
    const hx = Math.sign(ix)*extent, hy = Math.sign(iy)*extent, hz = Math.sign(iz)*extent;
    const L = c.L;
    for (let i=0; i<c.n*3; i+=3) {
      const x=L[i]-o.x, y=L[i+1]-o.y, z=L[i+2]-o.z;
      const enter=Math.max(0,(x-hx)*ix,(y-hy)*iy,(z-hz)*iz);
      if (enter>end || enter>Math.min((x+hx)*ix,(y+hy)*iy,(z+hz)*iz)) continue;
      end=hit=enter;
      if(pick)pick.body=c;
      if (!hit) return 0;
    }
  }
  return hit;
}

const movingHits = {broken:0, damaged:0};
export function damageChunks(x,y,z,r,power,kick,seed,brokenByMat,hitsByMat) {
  movingHits.broken = movingHits.damaged = 0;
  for (const c of chunks) {
    if (c.dead || !c.n) continue;
    const p = queryPoint.set(x,y,z).sub(c.mesh.position);
    if (p.lengthSq() > (r+c.r)**2) continue;
    p.applyQuaternion(queryQ.copy(c.mesh.quaternion).invert());
    const L=c.L, colors=c.mesh.instanceColor, before=c.n;
    // Walk backwards so swap-removal never processes a voxel twice.
    for (let k=c.n-1; k>=0; k--) {
      const i=k*3, d2=(L[i]-p.x)**2+(L[i+1]-p.y)**2+(L[i+2]-p.z)**2;
      if (d2>=r*r) continue;
      const f=1-d2/(r*r), m=c.M[k], dmg=receivedDamage(m,power*f*f*(.55+.9*hash3(seed,k,c.gen)));
      if (dmg>=c.H[k]) {
        brokenByMat[m]++; movingHits.broken++;
        chunkShed(c,k,2.5*kick,.55);
        chunkRemove(c,k);
      } else {
        const hp=c.H[k],loss=bed.active ? Math.min(hp-1,Math.round(dmg)) : dmg;
        if(loss<=0)continue;
        hitsByMat[m]++; movingHits.damaged++;
        c.H[k]-=loss;
        const attr=c.mesh.geometry.attributes.aMat;
        attr.array[k]=surfaceCode(m,c.H[k]);attr.needsUpdate=true;
        c.fractureSpeed-=fractureBase()*.45*DENS[m]*toughness[m]*(hp-c.H[k])/(HP0[m]*c.mass);
        const shade=bed.active ? 1-.42*loss/HP0[m] : .8;
        colors.array[i]*=shade;colors.array[i+1]*=shade;colors.array[i+2]*=shade;
        colors.needsUpdate=true;
      }
    }
    if (!c.n) removeChunk(c);
    else if (c.n!==before) { recenter(c); c.cut=true; c.rest=0; }
  }
  return movingHits;
}

export function dissolve(c) { for (let k = 0; k < c.n; k++) chunkShed(c, k, 1.5, .8); removeChunk(c); }

export function stamp(c) {
  const NX = W.NX, NZ = W.NZ, mat = W.mat;
  const p = c.mesh.position, L = c.L, C = c.mesh.instanceColor.array;
  m4.makeRotationFromQuaternion(c.mesh.quaternion); const e = m4.elements;
  for (let k = 0, o = 0; k < c.n; k++, o += 3) {
    const cx = Math.floor((p.x + e[0] * L[o] + e[4] * L[o + 1] + e[8] * L[o + 2]) * INV);
    const cy = Math.floor((p.y + e[1] * L[o] + e[5] * L[o + 1] + e[9] * L[o + 2]) * INV);
    const cz = Math.floor((p.z + e[2] * L[o] + e[6] * L[o + 1] + e[10] * L[o + 2]) * INV);
    if (cx >= 1 && cx <= NX - 2 && cz >= 1 && cz <= NZ - 2 && cy >= 0 && cy <= NY - 2) {
      const i = idx(cx, cy, cz);
      if (!mat[i] && addVox(i, c.M[k], c.H[k], C[o], C[o + 1], C[o + 2])) continue;
    }
    chunkShed(c, k, 1, .3);
  }
  removeChunk(c); S.structDirty = true;
}

export function fracture(c, P, speed) {
  const n = c.n, L = c.L, pos = c.mesh.position, q = c.mesh.quaternion, C = c.mesh.instanceColor.array;
  const px = P.x, py = P.y, pz = P.z;
  const big=n>850;
  const severity=clampv(speed/c.fractureSpeed,.5,3);
  const k=big ? Math.min(n>6000?28:18,Math.max(4,Math.ceil(Math.cbrt(n)*severity*.52))) :
    Math.max(2,Math.min(10,Math.round(n/(45*c.fractureSpeed/FRACT_V))+1));
  tq.copy(q).invert(); tv.set(px, py, pz).sub(pos).applyQuaternion(tq);
  const sd = new Float32Array(k * 3);
  for (let s = 0; s < k; s++) {
    let best = (Math.random() * n) | 0;
    // Spread failure planes through the full section. The old outside
    // group held unrelated floors together like a single indestructible box.
    let metric=-Infinity;
    for(let t=0;t<10;t++){
      const v=(Math.random()*n|0),x=L[v*3],y=L[v*3+1],z=L[v*3+2];
      let value=-( (x-tv.x)**2+(y-tv.y)**2+(z-tv.z)**2 );
      if(s>0){
        value=Infinity;
        for(let j=0;j<s;j++)value=Math.min(value,(x-sd[j*3])**2+(y-sd[j*3+1])**2+(z-sd[j*3+2])**2);
      }
      if(value>metric){metric=value;best=v;}
    }
    sd[s * 3] = L[best * 3]; sd[s * 3 + 1] = L[best * 3 + 1]; sd[s * 3 + 2] = L[best * 3 + 2];
  }
  const groups = []; for (let s = 0; s < k; s++) groups.push([]);
  for (let v = 0; v < n; v++) {
    const x = L[v * 3], y = L[v * 3 + 1], z = L[v * 3 + 2]; let d1 = 1e9, d2 = 1e9, b = 0;
    for (let s = 0; s < k; s++) {
      const dx = x - sd[s * 3], dy = (y - sd[s * 3 + 1])*(c.M[v]===3?.52:1.25), dz = z - sd[s * 3 + 2], d = dx * dx + dy * dy + dz * dz;
      if (d < d1) { d2 = d1; d1 = d; b = s; } else if (d < d2) d2 = d;
    }
    if (Math.sqrt(d2) - Math.sqrt(d1) < VS * chipping[c.M[v]] * (.4 + .7 * Math.random())*Math.sqrt(severity)) chunkShed(c, v, Math.min(6,1+speed*.48), .8);
    else groups[b].push(v);
  }
  for (const g of groups) {
    const m = g.length;
    if (m <= 5 || (chunks.length>=MAX_CHUNKS && m<60) || (chunks.length>=MAX_CHUNKS*2 && m<300) || chunks.length>=230) { for (const v of g) chunkShed(c, v, 2, .8); continue; }
    const nl = new Float32Array(m * 3), nm = new Uint8Array(m), nh = new Uint8Array(m), nc = new Float32Array(m * 3);
    for (let j = 0; j < m; j++) {
      const v = g[j];
      nl[j * 3] = L[v * 3]; nl[j * 3 + 1] = L[v * 3 + 1]; nl[j * 3 + 2] = L[v * 3 + 2]; nm[j] = c.M[v]; nh[j] = c.H[v];
      nc[j * 3] = C[v * 3]; nc[j * 3 + 1] = C[v * 3 + 1]; nc[j * 3 + 2] = C[v * 3 + 2];
    }
    const p = spawnChunk(pos, q, nl, nm, nh, nc, m, m > n * .5 ? c.gen : c.gen + 1);
    tv.copy(p.mesh.position).sub(pos); p.vel.copy(c.om).cross(tv).add(c.vel);
    tv2.copy(p.mesh.position).set(p.mesh.position.x - px, p.mesh.position.y - py, p.mesh.position.z - pz);
    const loose = Math.min(1, (big?310:90) / m);   // small pieces are flung; big ones carry on with the parent's motion, so a tower keeps toppling
    p.vel.addScaledVector(tv2, (.4 + Math.random() * .8)*severity * Math.sqrt(loose) / (tv2.length() || 1));
    p.om.copy(c.om).add(tv2.set(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(2.4 * loose));
  }
  if(big){
    collapse.peak=Math.max(collapse.peak,speed);
    boomThrottled(.72,100,1.6,140,{x:px,y:py,z:pz},.016);
    const strength=clampv(Math.sqrt(c.mass/7000)*speed/12,.25,bed.active?1.25:2);
    const distance=camera.position.distanceTo(P);
    S.shake=Math.max(S.shake,.17*strength/(1+distance*.018));
    if(bed.active)impactDust(px,Math.max(surface(px,pz),py),pz,strength,c.vel.x,c.vel.z);
    collapseDust(px,Math.max(surface(px,pz),py),pz,strength*(bed.active?.7:1),c.vel.x,c.vel.z);   // the cloud that rolls out along the ground and hangs
  }
  puff(px, py, pz, 10, 1.2, 1.6);
  removeChunk(c);
}

export function chunkHitsLocal(L, n, es, lx, ly, lz, r2) {
  for (let k = 0, o = 0; k < n; k += es, o += es * 3) {
    const ax = L[o] - lx, ay = L[o + 1] - ly, az = L[o + 2] - lz;
    if (ax * ax + ay * ay + az * az < r2) return true;
  }
  return false;
}

let cStride = 1;

// Where the falling bodies are, so that one cannot pass through another: a grid of cells two voxels across, each holding
// the number of the first body to put a voxel there this step. A body looks its own voxels up as it marks them, so
// every pair that meets is found once, by whichever of the two is stepped second.
let dyn = new Uint8Array(0), dNX = 0, dynN = 0;
const dynL = new Int32Array(60000+2*MAX_CHUNKS*600), oL = new Uint8Array(256), oN = new Int32Array(256), oS = new Float64Array(256 * 9), cM = new THREE.Matrix3(), cC = new THREE.Matrix3(); let pushJ = 0;   // oS: for each body met, the sums of x, y, z and of their six products over the voxels that met it

function push(a, b, x, y, z) {   // takes out of both what speed they close at, at this point and along tN; returns that speed (below zero: closing) and leaves the blow in pushJ
  const pa = a.mesh.position, pb = b.mesh.position; pushJ = 0;
  tR.set(x - pa.x, y - pa.y, z - pa.z); tT.set(x - pb.x, y - pb.y, z - pb.z);
  tV.copy(a.om).cross(tR).add(a.vel).sub(tW.copy(b.om).cross(tT)).sub(b.vel);
  const vn = tV.dot(tN); if (vn >= 0) return vn;               // already parting
  tA.copy(tR).cross(tN); invInertiaMul(a, tA); tA.cross(tR); let k = 1 / a.mass + Math.max(0, tA.dot(tN));
  tA.copy(tT).cross(tN); invInertiaMul(b, tA); tA.cross(tT); k += 1 / b.mass + Math.max(0, tA.dot(tN));
  const j = pushJ = -vn / k;
  a.vel.addScaledVector(tN, j / a.mass); tA.copy(tR).cross(tN).multiplyScalar(j); invInertiaMul(a, tA); a.om.add(tA);
  b.vel.addScaledVector(tN, -j / b.mass); tA.copy(tT).cross(tN).multiplyScalar(-j); invInertiaMul(b, tA); b.om.add(tA);
  return vn;
}
function collide(a, b, x, y, z) {   // two falling bodies overlap around (x, y, z), cC holding how the overlap is spread and cM its inverse: neither goes on into the other, and a hard enough blow breaks them
  // Which way they push apart: from b's middle towards a's, with whatever lies along the overlap taken out of it. Two
  // floors overlap in a flat patch, so that leaves straight up; two walls cross in a line, so it leaves square to the line.
  tN.copy(a.mesh.position).sub(b.mesh.position).applyMatrix3(cM); const l = tN.length(); if (!(l > 1e-9)) return;
  tN.multiplyScalar(1 / l);
  let vn = push(a, b, x, y, z), j = pushJ;
  // Stopped at the middle of the overlap they can still turn about it, one side of it sinking in: so again at that side.
  tv.copy(a.om).sub(b.om); tv.crossVectors(tN, tv); const g = tv.length();
  if (g > 1e-3) {
    tv.multiplyScalar(1 / g); const sp = 1.5 * Math.sqrt(Math.max(0, tv2.copy(tv).applyMatrix3(cC).dot(tv)));
    if (sp > VS) { vn = Math.min(vn, push(a, b, x - tv.x * sp, y - tv.y * sp, z - tv.z * sp)); j += pushJ; }
  }
  if (vn > -1.2) return;                                       // one lying on the other: no blow to speak of
  a.dv += j / a.mass; b.dv += j / b.mass; tP.set(x, y, z);
  const d = tP.distanceTo(camera.position), e2 = Math.min(1, j / 3000);
  S.shake = Math.min(.05, S.shake + e2 * .05 / (1 + d * .15));
  boomThrottled(Math.min(.7, (.1 + e2) / (1 + d * .08)), 500 - 300 * e2, .25 + e2 * .9, 70, tP, 0);
  playSlam(a.M[0], e2, tP, Math.min(a.mass, b.mass), e2 > .5);
  if (Math.random() < .5) puff(x, y, z, 2 + (e2 * 8 | 0), .8 + e2 * 2, 1 + e2 * 2);
  if (-vn < Math.min(a.fractureSpeed,b.fractureSpeed)) return;
  for (let s = 0; s < 2; s++) { const c = s ? b : a; if (!c.dead && -vn >= c.fractureSpeed && chunks.length < MAX_CHUNKS && c.n > 12 && c.gen < 5 && c.dv > .8) fracture(c, tP.set(x, y, z), -vn); }
}

// Local plastic yield. Keep displacement below half a cell so the cut
// connectivity test can still recover the original steel lattice.
function buckle(c,contact,normal,speed){
  if(c.yielded || c.n<8 || speed<2.3 || !c.M.subarray(0,c.n).includes(STEEL))return;
  const q=queryQ.copy(c.mesh.quaternion).invert();
  const at=queryPoint.copy(contact).sub(c.mesh.position).applyQuaternion(q);
  const axis=queryDir.copy(normal).applyQuaternion(q);
  const r2=Math.min(16,1+speed*.8),depth=Math.min(.088,(speed-2)*.024);
  let bent=false;
  for(let i=0;i<c.n;i++)if(c.M[i]===STEEL){
    const o=i*3,L=c.L,d2=(L[o]-at.x)**2+(L[o+1]-at.y)**2+(L[o+2]-at.z)**2;
    if(d2>=r2)continue;
    const f=depth*(1-d2/r2)**2;
    L[o]+=axis.x*f;L[o+1]+=axis.y*f;L[o+2]+=axis.z*f;bent=true;
  }
  if(bent){c.yielded=true;recenter(c);}
}
// Resolve an exposed face along each axis. For a one-voxel sheet use
// the entry side from the previous substep, even after crossing its centre.
function faceSign(low,high,offset,step){
  if(low)return high?0:1;
  if(high)return -1;
  const prev=offset-step;
  return (Math.abs(prev)>HALF?prev:offset)<0?-1:1;
}
function cap(m){return bed.active&&m===STEEL?12400:CAP[m];}
// Falling masonry does not stay a clean block: corners and edges break away while it
// tumbles, as grit and fragments that trail behind it. Weak, brittle materials go first;
// steel keeps its shape. Only bodies that are really moving lose anything, and only
// down to a core that is left whole for the landing to break.
const CRUMB = [0, .5, 1, .22, 1.4, 1.2, 0, .3];
function crumble(c, dt) {
  if (c.n < 30 || c.age < .2 || c.tether) return;
  const sp = c.vel.length(), spin = c.om.length() * c.r, move = sp + spin;
  if (move < 3.5) return;
  c.crumbT = (c.crumbT || 0) + dt; if (c.crumbT < .11) return; c.crumbT = 0;
  const rate = Math.min(1.4, move / 16), n = c.n, L = c.L, edge = Math.max(VS * 1.5, c.r - VS * (1.6 + .004 * n ** .5)), e2 = edge * edge;
  const want = Math.min(22, Math.max(1, Math.round(n * .006 * rate)));
  let took = 0, x = 0, y = 0, z = 0;
  for (let t = 0; t < want * 4 && took < want && c.n > 30; t++) {
    const k = (Math.random() * c.n) | 0, d2 = L[k * 3] ** 2 + L[k * 3 + 1] ** 2 + L[k * 3 + 2] ** 2;
    if (d2 < e2 || Math.random() > CRUMB[c.M[k]] * (.6 + .4 * (1 - c.H[k] / HP0[c.M[k]]))) continue;
    chunkShed(c, k, 1 + sp * .08, .7);
    if (!took) { tW.set(L[k * 3], L[k * 3 + 1], L[k * 3 + 2]).applyQuaternion(c.mesh.quaternion).add(c.mesh.position); x = tW.x; y = tW.y; z = tW.z; }
    chunkRemove(c, k); took++;
  }
  if (!took) return;
  recenter(c); c.rest = 0;
  if (took > 2 || Math.random() < .35) puff(x, Math.max(.3, y), z, Math.min(6, 1 + took * .5), .5 + c.r * .06, .9);   // the grit leaves a trail of dust
}
export function stepChunk(c, dt) {
  const NX = W.NX, NZ = W.NZ, NXZ = W.NXZ, mat = W.mat;
  c.age += dt; c.dv *= Math.max(0, 1 - 4 * dt);
  crumble(c, dt);
  const p = c.mesh.position, q = c.mesh.quaternion, v = c.vel, w = c.om, L = c.L, n = c.n;
  v.y -= G * dt;
  // A force-limited spring keeps suspended chunks in the contact solver.
  // Heavier bodies accelerate more slowly and retain momentum on release.
  if(c.tether){
    tA.copy(c.tether).sub(p).multiplyScalar(48).addScaledVector(v,-13);
    tA.y+=G;
    v.addScaledVector(tA.clampLength(0,Math.min(110,85000/c.mass)),dt);
    w.multiplyScalar(Math.exp(-3*dt));c.rest=0;
  }
  if (c.bearing) {
    // One unilateral impulse at release, then the normal solver takes over.
    // The angular Jacobian for an upward reaction is r cross (0,1,0).
    const dx = c.bearing[0] - p.x, dz = c.bearing[1] - p.z;
    c.bearing = null;
    const closing = -(v.y + w.z*dx - w.x*dz);
    if (closing > 0) {
      tA.set(-dz,0,dx); invInertiaMul(c,tA);
      const impulse = closing / (1/c.mass + Math.max(0, dx*tA.z - dz*tA.x));
      v.y += impulse/c.mass;
      w.addScaledVector(tA,impulse);
    }
  }
  m4.makeRotationFromQuaternion(q); const e = m4.elements;
  const r00 = e[0], r10 = e[1], r20 = e[2], r01 = e[4], r11 = e[5], r21 = e[6], r02 = e[8], r12 = e[9], r22 = e[10];
  // contact sampling: every voxel of the body against the ground plane and the static grid
  let wall=-1,wallSpeed=0,wallX=0,wallY=0,wallZ=0;
  let patchX=0,patchY=0,patchZ=0,patchWeight=0;
  const face=c.face;
  let onFace=0;
  let cn = 0, ax = 0, ay = 0, az = 0, nx = 0, ny = 0, nz = 0, gd = 0, bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9;
  const st = n < 600 ? 1 : cStride, k0 = (c.ph = (c.ph + 1) % st), me = c.id, dNXZ = dNX * dNX; let on = 0;
  for (let k = k0, o = k0 * 3; k < n; k += st, o += 3 * st) {
    const lx = L[o], ly = L[o + 1], lz = L[o + 2];
    const wy = p.y + r10 * lx + r11 * ly + r12 * lz;
    if (wy >= YTOP) continue;
    const wx = p.x + r00 * lx + r01 * ly + r02 * lz, wz = p.z + r20 * lx + r21 * ly + r22 * lz;
    const floor=bed.active && wy<1.5 ? surface(wx,wz) : 0;
    if (wy < HALF+floor) {
      cK[cn] = k; cS[cn] = -1; cn++; ax += wx; ay+=floor; az += wz; ny += 1; if (HALF+floor - wy > gd) gd = HALF+floor - wy;
      if (wx < bx0) bx0 = wx; if (wx > bx1) bx1 = wx; if (wz < bz0) bz0 = wz; if (wz > bz1) bz1 = wz;
      continue;
    }
    const cx = Math.floor(wx * INV), cz = Math.floor(wz * INV);
    if (cx < 0 || cx >= NX || cz < 0 || cz >= NZ) continue;
    if (me) {
      const di = ((wy * INV) >> 1) * dNXZ + (cz >> 1) * dNX + (cx >> 1), d = dyn[di];
      if (!d) { if (dynN < dynL.length) { dynL[dynN++] = di; dyn[di] = me; } }
      else if (d !== me) { if (!oN[d]) oL[on++] = d; oN[d]++; const q = d * 9; oS[q] += wx; oS[q + 1] += wy; oS[q + 2] += wz; oS[q + 3] += wx * wx; oS[q + 4] += wy * wy; oS[q + 5] += wz * wz; oS[q + 6] += wx * wy; oS[q + 7] += wx * wz; oS[q + 8] += wy * wz; }
    }
    const cy = Math.floor((wy - .3 * VS) * INV), i = (cy * NZ + cz) * NX + cx;
    if (!mat[i]) continue;
    if(face && !LOOSE[mat[i]]){
      const normal=face.normal;
      const gap=VS*(normal.x*(cx+.5)+normal.y*(cy+.5)+normal.z*(cz+.5))+face.offset;
      if(gap<=1e-5 && gap>=-VS*2.5)onFace++;
    }
    const dx=wx-(cx+.5)*VS,dy=wy-(cy+.5)*VS,dz=wz-(cz+.5)*VS;
    let sx=0,sy=0,sz=0;
    if(n>=80 && !LOOSE[mat[i]]){
      const rx=wx-p.x,ry=wy-p.y,rz=wz-p.z;
      const ux=v.x+w.y*rz-w.z*ry,uy=v.y+w.z*rx-w.x*rz,uz=v.z+w.x*ry-w.y*rx;
      // A flat facade cannot absorb the full energy of a slab sliding
      // along it. Project onto the incoming face before computing work.
      if(bed.active){
        sx=faceSign(mat[i-1],mat[i+1],dx,ux*dt);
        sy=faceSign(mat[i-NXZ],mat[i+NXZ],dy-.3*VS,uy*dt);
        sz=faceSign(mat[i-NX],mat[i+NX],dz,uz*dt);
        // At edges and corners choose the dominant incoming face. The
        // cut-plane override below still handles inclined bearing surfaces.
        const a=-sx*ux,b=-sy*uy,d=-sz*uz;
        if(a>0||b>0||d>0){
          if(a>=b&&a>=d)sy=sz=0;
          else if(b>=d)sx=sz=0;
          else sx=sy=0;
        }
      }
      const closing=Math.max(0,-(sx*ux+sy*uy+sz*uz));
      const speed=bed.active?closing*closing:ux*ux+uy*uy+uz*uz;
      if(speed>wallSpeed){
        wallSpeed=speed;wall=i;
        wallX=bed.active?-sx*closing:ux;
        wallY=bed.active?-sy*closing:uy;
        wallZ=bed.active?-sz*closing:uz;
      }
      if(bed.active&&speed>4){
        patchX+=cx*speed;patchY+=cy*speed;patchZ+=cz*speed;patchWeight+=speed;
      }
    }
    if(sx||sy||sz){
      nx+=sx;ny+=sy;nz+=sz;
    }else{
      const l=Math.sqrt(dx*dx+dy*dy+dz*dz)+1e-6;
      nx+=dx/l;ny+=dy/l;nz+=dz/l;
    }
    cK[cn]=k;cS[cn]=i;cn++;ax+=wx;ay+=wy-HALF;az+=wz;
    if (wx < bx0) bx0 = wx; if (wx > bx1) bx1 = wx; if (wz < bz0) bz0 = wz; if (wz > bz1) bz1 = wz;
  }
  for (let a = 0; a < on; a++) {   // the other falling bodies it has run into
    const d = oL[a], q = d * 9, f = 1 / oN[d], x = oS[q] * f, y = oS[q + 1] * f, z = oS[q + 2] * f, b = chunks[d - 1];
    const xy = oS[q + 6] * f - x * y, xz = oS[q + 7] * f - x * z, yz = oS[q + 8] * f - y * z;
    cC.set(oS[q + 3] * f - x * x, xy, xz, xy, oS[q + 4] * f - y * y, yz, xz, yz, oS[q + 5] * f - z * z); cM.copy(cC);
    cM.elements[0] += .02; cM.elements[4] += .02; cM.elements[8] += .02; cM.invert();
    oN[d] = 0; oS.fill(0, q, q + 9);
    if (!b || b.dead || c.dead) continue;
    if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (z < bz0) bz0 = z; if (z > bz1) bz1 = z;   // it is propped there as well as on the ground
    collide(c, b, x, y, z);
  }
  if (c.dead) return;
  // falling debris vs soldiers, vehicles, and ground-mode player (checked before ground impulse/fracture)
  const combat = hooks.getCombat(), npcN = combat.npcN, nP = combat.nP, vehicles = combat.vehicles;
  const hitPl = mission.on && mission.begun && !mission.over && mission.hull && S.mode !== 'jet' && hero.debrisT <= 0;
  if ((npcN || vehicles.length || hitPl) && c.mass >= 4 && v.length() + w.length() * c.r >= 2.2) {
    const es = n < 1200 ? 1 : Math.min(cStride, 4);
    const sBr = c.r + 1.05, sBr2 = sBr * sBr;
    for (let i = npcN - 1; i >= 0; i--) {
      const o = i * NS, dx = nP[o] - p.x, dy = nP[o + 1] + .9 - p.y, dz = nP[o + 2] - p.z;
      if (dx * dx + dy * dy + dz * dz > sBr2) continue;
      const pvx = v.x + w.y * dz - w.z * dy, pvy = v.y + w.z * dx - w.x * dz, pvz = v.z + w.x * dy - w.y * dx;
      const spd2 = pvx * pvx + pvy * pvy + pvz * pvz;
      if (spd2 < 4.84) continue;
      const lx = r00 * dx + r10 * dy + r20 * dz, ly = r01 * dx + r11 * dy + r21 * dz, lz = r02 * dx + r12 * dy + r22 * dz;
      if (!chunkHitsLocal(L, n, es, lx, ly, lz, .7225)) continue;
      const h = Math.hypot(pvx, pvz) > .8, tx = h ? pvx : dx, tz = h ? pvz : dz;
      const pw = clampv(Math.sqrt(spd2) * .18 + Math.log10(c.mass + 1) * .25, .8, 2.4);
      hooks.npcKill(i, tx, tz, pw);
    }
    if (c.mass >= 12) for (const V of vehicles) {
      if (V.hp <= 0 || V.hitT > 0) continue;
      const vp = V.g.position, br = c.r + (V.parked ? 2.2 : 1.7), dx = vp.x - p.x, dy = vp.y + 1 - p.y, dz = vp.z - p.z;
      if (dx * dx + dy * dy + dz * dz > br * br) continue;
      const pvx = v.x + w.y * dz - w.z * dy, pvy = v.y + w.z * dx - w.x * dz, pvz = v.z + w.x * dy - w.y * dx;
      const spd2 = pvx * pvx + pvy * pvy + pvz * pvz;
      if (spd2 < 6.25) continue;
      const lx = r00 * dx + r10 * dy + r20 * dz, ly = r01 * dx + r11 * dy + r21 * dz, lz = r02 * dx + r12 * dy + r22 * dz;
      const nr = V.parked ? 2 : 1.55;
      if (!chunkHitsLocal(L, n, es, lx, ly, lz, nr * nr)) continue;
      const imp = Math.sqrt(spd2) * Math.sqrt(c.mass), dmg = clampv(Math.round(imp / 35), 1, 6);
      V.hitT = .35; V.hp -= dmg;
      if (V.hp <= 0) hooks.vehDie(V);
    }
    if (hitPl && c.mass >= 8) {
      const py = S.mode === 'brute' ? 4 : S.mode === 'tank' ? 1.1 : .9, pR = S.mode === 'brute' ? 2.1 : S.mode === 'tank' ? 1.5 : .75;
      const br = c.r + pR + .1, dx = pl.x - p.x, dy = pl.y + py - p.y, dz = pl.z - p.z;
      if (dx * dx + dy * dy + dz * dz <= br * br) {
        const pvx = v.x + w.y * dz - w.z * dy, pvy = v.y + w.z * dx - w.x * dz, pvz = v.z + w.x * dy - w.y * dx;
        const spd2 = pvx * pvx + pvy * pvy + pvz * pvz;
        if (spd2 >= 6.25) {
          const lx = r00 * dx + r10 * dy + r20 * dz, ly = r01 * dx + r11 * dy + r21 * dz, lz = r02 * dx + r12 * dy + r22 * dz;
          if (chunkHitsLocal(L, n, es, lx, ly, lz, pR * pR)) {
            const imp = Math.sqrt(spd2) * Math.sqrt(c.mass), dmg = clampv(10 + imp * .14, 12, 42);
            hero.debrisT = .45; hooks.hurt(dmg, p.x, p.z); boom(Math.min(.65, .25 + dmg / 80), 220, .25, p, 0);
          }
        }
      }
    }
  }
  if (cn) {
    const inv = 1 / cn, nl = Math.hypot(nx, ny, nz);
    tP.set(ax * inv, ay * inv, az * inv);
    // Grid centres along a sawn incline give nearly vertical normals.
    // Recover the plane only when the contact patch lies on that face.
    const seated=onFace>cn*.5 && gd===0;
    if(seated)tN.copy(face.normal);
    else {
      c.face=null;
      if (nl < cn * .05) tN.set(0, 1, 0); else tN.set(nx / nl, ny / nl, nz / nl);
    }
    tR.copy(tP).sub(p); tV.copy(w).cross(tR).add(v);
    const vn = tV.dot(tN);
    tA.copy(tR).cross(tN); invInertiaMul(c, tA); tA.cross(tR);
    const meff = 1 / (1 / c.mass + Math.max(0, tA.dot(tN)));
    // A flush cut spreads compression across its bearing patch. A corner
    // impact still concentrates stress. Crushing stroke is bounded to the
    // same 2.5-cell band used to recognize a cut contact.
    const cnE = cn * st, ce = seated || cnE <= 4 ? cnE : 2 * Math.sqrt(cnE);
    const duration=seated ? clampv(2.5*VS/Math.max(.01,-vn),TAU,.12) : TAU;
    const F = c.mass * G * Math.max(tN.y, 0) / cnE * WREST + (vn < -1.2 ? (-vn - 1.2) * meff / duration : 0) / ce;
    const stable = (!seated || tN.y>.98) && p.x > bx0 - VS && p.x < bx1 + VS && p.z > bz0 - VS && p.z < bz1 + VS;
    // Centre the load on the compression patch, never the first sampled
    // corner. Require a real contact near the centroid before removing
    // cells so disconnected patches cannot crush an untouched wall.
    let mid=-1,centred=false;
    if(patchWeight>0){
      patchX/=patchWeight;patchY/=patchWeight;patchZ/=patchWeight;
      mid=idx(Math.round(patchX),Math.round(patchY),Math.round(patchZ));
    }
    let remaining = 0, resist = 0, nk = 0, broke = 0, friction = 0;
    chunkMatCnt.fill(0);
    for (let j = 0; j < cn; j++) {
      const s = cS[j], k = cK[j], rnd = .6 + .8 * hash3(s, k, c.M[k]);
      if (s >= 0) {
        const ms = mat[s];
        if(s===mid&&ms&&!LOOSE[ms])centred=true;
        if (ms) {
          if (F > cap(ms) * (.6 + .8 * hash3(s, 5, 9))) {
            resist += cap(ms); broke++; chunkMatCnt[ms]++;
            if (Math.random() < .06) puff((s % NX + .5) * VS, (((s / NXZ) | 0) + .5) * VS, ((((s / NX) | 0) % NZ) + .5) * VS, 2, .5, 1.3);
            shed(s, 2, v.x * .3, v.y * .3, v.z * .3, .5); delVox(s); S.structDirty = true;
          } else { remaining++; friction += ms === GLASS ? .32 : ms === STEEL ? .46 : .7; }
        }
      } else { remaining++; friction+=.7; }
      if (F > cap(c.M[k]) * rnd * 1.15) { kills[nk++] = k; chunkMatCnt[c.M[k]]++; }
    }
    if(seated && broke){
      collapse.crushed+=broke;
      collapse.hits++;
      if(-vn>2 && broke>=4)puff(tP.x,tP.y,tP.z,Math.min(12,broke),1.4,1.3);
    }else if(!seated && wall>=0 && wallSpeed>4){
      const work=.5*Math.min(c.mass,meff*2)*wallSpeed;
      const x=centred?patchX:wall%NX,y=centred?patchY:Math.floor(wall/NXZ),z=centred?patchZ:Math.floor(wall/NX)%NZ;
      crushZone(c,(x+.5)*VS,(y+.5)*VS,(z+.5)*VS,wallX,wallY,wallZ,work);
    }
    if (vn < 0) {
      // Suppress micro-bounces at rest and dissipate impact energy in crushed cells.
      const rebound = .12 * clampv((-vn-.4)/1.6,0,1) * (1 - broke/cn);
      // Crumbling faces resist through the depth of the crushed layer.
      // Cap by closing momentum, so a crushed patch cannot add energy.
      const crushTime=seated ? st*duration : TAU*.35;
      const j = remaining ? -(1+rebound) * vn * meff : Math.min(resist * crushTime, -vn * meff * .9);
      tJ.copy(tN).multiplyScalar(j);
      if (remaining) {
        // Friction opposes slip *after* applying the normal impulse. The
        // latter can already reverse the tangential speed at a long lever arm.
        tA.copy(tR).cross(tJ); invInertiaMul(c,tA); tA.cross(tR);
        tT.copy(tV).addScaledVector(tJ,1/c.mass).add(tA);
        tT.addScaledVector(tN,-tT.dot(tN)); const vt = tT.length();
        if (vt > 1e-4) {
          tT.multiplyScalar(1 / vt); tA.copy(tR).cross(tT); invInertiaMul(c, tA); tA.cross(tR);
          const mt = 1 / (1 / c.mass + Math.max(0, tA.dot(tT)));
          tJ.addScaledVector(tT, -Math.min(friction/remaining * j * (seated ? .38 : 1), vt * mt * .9));
        }
      }
      v.addScaledVector(tJ, 1 / c.mass); tA.copy(tR).cross(tJ); invInertiaMul(c, tA); w.add(tA);
      if (vn < -1.2) c.dv += j / c.mass;
      if (vn < -1.2) {
        const d = tP.distanceTo(camera.position), e2 = Math.min(1, c.mass * -vn / 3000);
        S.shake = Math.min(.05, S.shake + e2 * .05 / (1 + d * .15));
        boomThrottled(Math.min(.7, (.1 + e2) / (1 + d * .08)), 500 - 300 * e2, .25 + e2 * .9, 70, tP, 0);
        if (playSlam(c.M[cK[0]], e2, tP, c.mass, false)) { if (chunkMatCnt[GLASS]) playMatImpact(GLASS, chunkMatCnt[GLASS], tP, clampv(e2, 0.3, 1)); }   // the recording of a piece that size landing, and its windows going
        else if (broke || nk) playMatBatch(chunkMatCnt, tP, clampv(e2, 0.3, 1));
        else if (cn) playMatImpact(c.M[cK[0]], Math.min(cn, 6), tP, clampv(e2 * 0.7, 0.25, 0.85));
        if (Math.random() < .5) puff(tP.x, tP.y + .1, tP.z, 2 + (e2 * 8 | 0), .8 + e2 * 2, 1 + e2 * 2);
      }
    }
    if(gd>0 && bed.active && vn < -3 && meff>180 && !c.dented){
      c.dented=true;dig(tP.x,tP.z,Math.min(3.8,.094*Math.cbrt(meff*vn*vn)));
    }
    if (gd > 0) p.y += gd * .8;
    w.multiplyScalar(Math.max(0, 1 - (stable ? 6 : .25) * dt)); v.y *= Math.max(0, 1 - .8 * dt);
    if (nk) { const ks = kills.subarray(0, nk).sort(); for (let j = nk - 1; j >= 0; j--) { chunkShed(c, ks[j], 2, .5); chunkRemove(c, ks[j]); } }
    if (c.n <= 3) { dissolve(c); return; }
    if(nk && (nk>=n*.06 || n<240)) recenter(c);
    if(vn < -2.3)buckle(c,tP,tN,-vn);
    // A glancing impact on the fresh seam already crushes local cells
    // above. Use the normal shock, not sliding speed, for bulk fracture.
    const seamCrush=seated && -vn<c.fractureSpeed*1.55;
    if (!seamCrush && chunks.length < MAX_CHUNKS && c.n > 12 && c.gen < 5 && ((vn < -c.fractureSpeed && c.dv > .8) || (broke * st > 40 && c.n > 300 && -vn > c.fractureSpeed*.72 && c.dv>1.1))) { fracture(c, tP, -vn); return; }
    if(!seamCrush && c.n>480 && c.gen<5 && (chunks.length<MAX_CHUNKS*2 || c.n>1500) && (-vn>c.fractureSpeed*.82 || wallSpeed>c.fractureSpeed**2*1.7 || (stable && c.r>4 && c.dv>1.25 && -vn>c.fractureSpeed*.55))){
      fracture(c,tP,Math.max(-vn,Math.sqrt(wallSpeed),c.dv));return;
    }
    if (stable && v.lengthSq() < .35 && w.lengthSq() < 1.5) { if ((c.rest += dt) > .35) { stamp(c); return; } } else c.rest = Math.max(0, c.rest - dt * .5);
    if (!c.tether && stable && c.age > 6 && v.lengthSq() < 1) { stamp(c); return; }
  } else c.rest = 0;
  if (!c.tether && c.age > 30 * Math.sqrt(9.81 / G)) { stamp(c); return; }
  p.addScaledVector(v, dt);
  const hx = w.x * dt * .5, hy = w.y * dt * .5, hz = w.z * dt * .5, qx = q.x, qy = q.y, qz = q.z, qw = q.w;
  q.set(qx + hx * qw + hy * qz - hz * qy, qy + hy * qw + hz * qx - hx * qz, qz + hz * qw + hx * qy - hy * qx, qw - hx * qx - hy * qy - hz * qz).normalize();
}

// A cut can leave disconnected islands in a single moving mesh. Rebuild the
// face-connected components in the body's original lattice, even after rotation.
// Only edited bodies pay for the flood fill. Reuse the scratch space across cuts.
const lattice = new Map(), neighbors = [1,-1,2048,-2048,4194304,-4194304];
let order = new Int32Array(0), keys = new Float64Array(0);
function splitIslands(c) {
  if (chunks.length >= MAX_CHUNKS*2) return;
  c.cut = false;
  const {L,n,mesh} = c;
  if (n < 2) return;
  if (order.length < n) { order = new Int32Array(n); keys = new Float64Array(n); }
  for (let k=0; k<n; k++) {
    const i=k*3;
    const key=Math.round((L[i]-L[0])*INV)+2048*Math.round((L[i+1]-L[1])*INV)+4194304*Math.round((L[i+2]-L[2])*INV);
    keys[k]=key;
    lattice.set(key,k);
  }
  const ranges=[];
  let end=0;
  // Claim panes from solid cells first, then shed any orphaned glass.
  for (let k=0; k<n; k++) {
    if (c.M[k]===GLASS || !lattice.delete(keys[k])) continue;
    const start=end;
    order[end++]=k;
    for (let j=start; j<end; j++) {
      if(c.M[order[j]]===GLASS)continue;
      const key=keys[order[j]];
      for (const delta of neighbors) {
        const v=lattice.get(key+delta);
        if (v===undefined) continue;
        lattice.delete(key+delta);
        order[end++]=v;
      }
    }
    if (end-start>3) ranges.push([start,end]);
    else for (let j=start;j<end;j++) chunkShed(c,order[j],1,1);
    if (end===n) break;
  }
  for(const k of lattice.values())chunkShed(c,k,1,1);
  lattice.clear();
  if (ranges.length===1 && ranges[0][1]-ranges[0][0]===n) return;

  ranges.sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]));
  for (const [a,b] of ranges) {
    if (chunks.length>=MAX_CHUNKS*2 || (chunks.length>=MAX_CHUNKS && b-a<40)) {
      for(let j=a;j<b;j++) chunkShed(c,order[j],1,.5);
      continue;
    }
    const m=b-a, xyz=new Float32Array(m*3), rgb=new Float32Array(m*3);
    const mat=new Uint8Array(m), hp=new Uint8Array(m), colors=mesh.instanceColor.array;
    for (let j=0;j<m;j++) {
      const v=order[a+j];
      mat[j]=c.M[v]; hp[j]=c.H[v];
      for(let axis=0;axis<3;axis++) {
        xyz[3*j+axis]=L[3*v+axis]; rgb[3*j+axis]=colors[3*v+axis];
      }
    }
    const part=spawnChunk(mesh.position,mesh.quaternion,xyz,mat,hp,rgb,m,c.gen);
    part.age=c.age;part.face=c.face;
    part.om.copy(c.om);
    part.vel.copy(part.mesh.position).sub(mesh.position).crossVectors(c.om,part.vel).add(c.vel);
  }
  removeChunk(c);
}

// Plane in world coordinates. Transform once per moving body.
export function sliceBodies(plane,width) {
  let count=0;
  for (const c of chunks) {
    if (c.dead) continue;
    const bias=plane.distanceToPoint(c.mesh.position);
    if (Math.abs(bias)>width+c.r) continue;
    const normal=queryDir.copy(plane.normal).applyQuaternion(queryQ.copy(c.mesh.quaternion).invert());
    const L=c.L, n=c.n;
    for(let k=n-1;k>=0;k--) {
      const i=3*k;
      if (Math.abs(normal.x*L[i]+normal.y*L[i+1]+normal.z*L[i+2]+bias)>width) continue;
      chunkShed(c,k,3,.09); chunkRemove(c,k); count++;
    }
    if (!c.n) removeChunk(c);
    else if (c.n!==n) { recenter(c); c.cut=true; c.rest=0; }
  }
  return count;
}

export function stepChunks(dt) {
  for (let i=chunks.length-1;i>=0;i--) if(chunks[i].cut && !chunks[i].dead) splitIslands(chunks[i]);
  // Contact pairs only exist with two or more bodies. No broad-phase grid for an empty lot.
  if (!chunks.length) return;
  // Keep fast small bodies from stepping through thin floors. Bound the
  // extra work on city collapses, where thousands of samples already run.
  let tot = 0, speed = 0;
  for (const c of chunks) {
    tot += c.n;
    speed = Math.max(speed, c.vel.length() + c.r*c.om.length());
  }
  const steps = Math.min(tot > 60000 ? 2 : 4, Math.max(1, Math.ceil(speed*dt/VS)));
  for (let k=0;k<steps && chunks.length;k++) integrateBodies(dt/steps,tot);
}
function integrateBodies(dt,tot) {
  cStride = Math.max(1, Math.ceil(tot / 60000));
  for (let i = 0; i < dynN; i++) dyn[dynL[i]] = 0; dynN = 0;
  const nx = (W.NX + 1) >> 1; if (chunks.length > 1 && nx !== dNX) { dNX = nx; if (dyn.length < nx * nx * (NY >> 1)) dyn = new Uint8Array(nx * nx * (NY >> 1)); }
  for (let i = 0; i < chunks.length; i++) chunks[i].id = chunks.length > 1 && i < 255 ? i + 1 : 0;
  for (let i = chunks.length - 1; i >= 0; i--) if (!chunks[i].dead) stepChunk(chunks[i], dt);
  let j = 0; for (let i = 0; i < chunks.length; i++) if (!chunks[i].dead) chunks[j++] = chunks[i];
  chunks.length = j;
}
