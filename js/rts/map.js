// ───────────────────────── the board: painted ground, three battlefields built from voxels, and scenery beyond the edge
import * as THREE from 'three';
import { VS, H, CONC, BRICK, WOOD, GLASS, STEEL, HP0, BRICKS, CARS, hash3 } from '../constants.js';
import { scene, roads, R } from '../render.js';
import { W, idx, addVox, delVox } from '../world.js';
import { B, house as house0, tower as tower0, block as block0, office as office0, car } from '../buildings.js';
import { VOXM } from '../fx.js';
import { GRID, MAP_M, ZONES, ZZ } from './config.js';
import { treeGeo } from './models.js';
import { addSite, clearSites } from './sites.js';
import { terrainMesh, clearTerrain } from './terrain.js';

// every building a squad could hold is recorded as a site with its footprint (voxels)
const house = (ox, oz) => { house0(ox, oz); addSite(ox, oz, ox + 32, oz + 32, 'house'); };
const office = (ox, oz) => { office0(ox, oz); addSite(ox, oz, ox + 62, oz + 47, 'office'); };
const tower = (ox, oz, bx, bz, f) => { tower0(ox, oz, bx, bz, f); addSite(ox, oz, ox + bx, oz + bz, 'tower'); };
const block = (ox, oz, bx, bz, f) => { block0(ox, oz, bx, bz, f); addSite(ox, oz, ox + bx, oz + bz, 'block'); };

const SRGB = THREE.SRGBColorSpace, cc = new THREE.Color();

// ───────────────────────── ground
let ground = null;
scene.traverse(o => { if (o.isMesh && o.geometry && o.geometry.parameters && o.geometry.parameters.width === 4000) ground = o; });

function grassTile(sz, seed) {
  const c = document.createElement('canvas'); c.width = c.height = sz; const g = c.getContext('2d');
  g.fillStyle = '#6f8f45'; g.fillRect(0, 0, sz, sz);
  for (let i = 0; i < sz * sz / 7; i++) {
    const v = hash3(i, seed, 3), w = hash3(i, seed, 5);
    g.fillStyle = `rgba(${80 + v * 60 | 0},${110 + w * 50 | 0},${45 + v * 25 | 0},.35)`;
    g.fillRect(hash3(i, 1, seed) * sz, hash3(i, 2, seed) * sz, 2, 2 + w * 3);
  }
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${hash3(i, 7, seed) > .5 ? '240,230,170' : '230,190,210'},.55)`; g.fillRect(hash3(i, 8, seed) * sz, hash3(i, 9, seed) * sz, 1.5, 1.5); }   // a few flowers
  return c;
}
const outerTex = (() => { const t = new THREE.CanvasTexture(grassTile(256, 11)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1000, 1000); t.colorSpace = SRGB; t.anisotropy = 8; return t; })();

export const paint = { c: null, g: null, tex: null, k: 0, dirty: false, t: 0 };
{
  const c = document.createElement('canvas'); c.width = c.height = 2048; paint.c = c; paint.g = c.getContext('2d'); paint.k = 2048 / MAP_M;
  const t = new THREE.CanvasTexture(c); t.colorSpace = SRGB; t.anisotropy = 8; paint.tex = t;
}

export function groundSetup() {
  // the painted board lies a hair above the endless grass: push the grass down and the board forward in depth, or they
  // fight over the same pixels at the distances a table-top camera works from
  if (ground) { ground.material.map = outerTex; ground.material.color.setRGB(.93, .96, .9); ground.material.needsUpdate = true; ground.position.y -= .06; }
  if (ground) {   // with a hole where the board is, so the grass never covers a crater dug into the board
    const s = new THREE.Shape([[-2000, -2000], [2000, -2000], [2000, 2000], [-2000, 2000]].map(p => new THREE.Vector2(...p)));
    s.holes.push(new THREE.Path([[0, 0], [0, -MAP_M], [MAP_M, -MAP_M], [MAP_M, 0]].map(p => new THREE.Vector2(...p))));   // local y is world -z
    const g = new THREE.ShapeGeometry(s), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + 2000) / 4000, (p.getY(i) + 2000) / 4000);
    ground.geometry.dispose(); ground.geometry = g;
  }
  R.skyMesh.visible = false;
  Object.assign(roads.material, { map: paint.tex, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }); roads.material.needsUpdate = true;
  roads.scale.set(MAP_M / roads.geometry.parameters.width, MAP_M / roads.geometry.parameters.height, 1);
  roads.position.set(MAP_M / 2, .012, MAP_M / 2); roads.visible = false;
  scene.add(terrainMesh(roads.material));   // the board itself, which shells dig into
}

// painters, in metres
const P = {
  base() {
    const g = paint.g, k = paint.k, pat = g.createPattern(grassTile(256, 11), 'repeat');
    g.save(); g.setTransform(k * 4 / 256, 0, 0, k * 4 / 256, 0, 0); g.fillStyle = pat; g.fillRect(0, 0, 2048 * 256 / (k * 4), 2048 * 256 / (k * 4)); g.restore();
    for (let i = 0; i < 260; i++) {   // soft blotches so the green is never flat
      const x = hash3(i, 3, 1) * MAP_M, z = hash3(i, 4, 1) * MAP_M, r = 2 + hash3(i, 5, 1) * 7, d = hash3(i, 6, 1) > .5;
      const gr = g.createRadialGradient(x * k, z * k, 0, x * k, z * k, r * k); gr.addColorStop(0, d ? 'rgba(60,85,35,.22)' : 'rgba(170,180,90,.16)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect((x - r) * k, (z - r) * k, 2 * r * k, 2 * r * k);
    }
  },
  field(x0, z0, x1, z1, kind, along) {   // crops in rows: 0 wheat, 1 green, 2 ploughed
    const g = paint.g, k = paint.k, base = ['#c9b15a', '#7f9b3e', '#7a5a3a'][kind], row = ['rgba(120,95,40,.35)', 'rgba(60,85,30,.4)', 'rgba(60,40,25,.45)'][kind];
    g.fillStyle = base; g.fillRect(x0 * k, z0 * k, (x1 - x0) * k, (z1 - z0) * k);
    g.fillStyle = row;
    if (along) for (let z = z0 + .4; z < z1; z += .9) g.fillRect(x0 * k, z * k, (x1 - x0) * k, .32 * k);
    else for (let x = x0 + .4; x < x1; x += .9) g.fillRect(x * k, z0 * k, .32 * k, (z1 - z0) * k);
    g.strokeStyle = 'rgba(70,60,30,.35)'; g.lineWidth = .3 * k; g.strokeRect(x0 * k, z0 * k, (x1 - x0) * k, (z1 - z0) * k);
  },
  road(pts, w, paved) {
    const g = paint.g, k = paint.k; g.lineCap = g.lineJoin = 'round';
    const line = (lw, s) => { g.strokeStyle = s; g.lineWidth = lw * k; g.beginPath(); pts.forEach(([x, z], i) => i ? g.lineTo(x * k, z * k) : g.moveTo(x * k, z * k)); g.stroke(); };
    if (paved) { line(w + .8, '#8d8a80'); line(w, '#4a4b4c'); g.setLineDash([1.6 * k, 1.8 * k]); line(.18, 'rgba(235,225,190,.8)'); g.setLineDash([]); }
    else { line(w + 1.2, 'rgba(150,125,80,.5)'); line(w, '#a88d5f'); line(w * .25, 'rgba(120,95,60,.45)'); }
  },
  plaza(x0, z0, x1, z1) {
    const g = paint.g, k = paint.k; g.fillStyle = '#a49a88'; g.fillRect(x0 * k, z0 * k, (x1 - x0) * k, (z1 - z0) * k);
    for (let z = z0; z < z1; z += .45) for (let x = x0 + ((z * 2.2 | 0) & 1) * .22; x < x1; x += .45) {
      const v = 140 + hash3(x * 9 | 0, z * 9 | 0, 2) * 50 | 0; g.fillStyle = `rgb(${v},${v - 8},${v - 20})`; g.fillRect(x * k + 1, z * k + 1, .4 * k - 2, .4 * k - 2);
    }
  },
};

// blasts leave their mark on the ground: soft dark decals, the oldest replaced first
const SCN = 400, scDec = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  for (let i = 0; i < 3; i++) { const ox = 64 + (i - 1) * 9, gr = g.createRadialGradient(ox, 64 + (i & 1) * 6, 0, ox, 64, 58 - i * 8); gr.addColorStop(0, 'rgba(20,16,12,.55)'); gr.addColorStop(.6, 'rgba(35,28,20,.3)'); gr.addColorStop(1, 'rgba(40,32,22,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = SRGB;
  const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), SCN);
  m.count = 0; m.renderOrder = 1; m.frustumCulled = false; scene.add(m); return { m, n: 0 };
})();
const sc4 = new THREE.Matrix4(), scQ = new THREE.Quaternion(), scY = new THREE.Vector3(0, 1, 0), scS = new THREE.Vector3(), scP = new THREE.Vector3();
export function scorch(x, z, r) {
  const i = scDec.n++ % SCN; scQ.setFromAxisAngle(scY, Math.random() * 6.28);
  scDec.m.setMatrixAt(i, sc4.compose(scP.set(x, .02 + (i % 7) * .002, z), scQ, scS.set(r, 1, r)));
  scDec.m.count = Math.min(SCN, scDec.n); scDec.m.instanceMatrix.needsUpdate = true;
}
// and the fallen leave theirs: blocky splats of blood, drawn pixel by pixel so they match the blocks
const BLN = 500, blDec = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 24; const g = c.getContext('2d');
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
    const d = Math.hypot(x - 11.5, y - 11.5) / 11.5, n = hash3(x, y, 5), m = hash3(x >> 2, y >> 2, 9);
    if (d + (n - .5) * .35 + (m - .5) * .5 > .78) continue;
    const v = .75 + n * .3; g.fillStyle = `rgba(${105 * v | 0},${10 * v | 0},${9 * v | 0},${d < .5 ? .9 : .75})`; g.fillRect(x, y, 1, 1);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = SRGB; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), BLN);
  m.count = 0; m.renderOrder = 1; m.frustumCulled = false; scene.add(m); return { m, n: 0 };
})();
export function blood(x, y, z, r) {
  const i = blDec.n++ % BLN; scQ.setFromAxisAngle(scY, (Math.random() * 4 | 0) * Math.PI / 2);
  blDec.m.setMatrixAt(i, sc4.compose(scP.set(x, y + .03 + (i % 5) * .002, z), scQ, scS.set(r, 1, r)));
  blDec.m.count = Math.min(BLN, blDec.n); blDec.m.instanceMatrix.needsUpdate = true;
}
export function clearScorch() { scDec.n = 0; scDec.m.count = 0; blDec.n = 0; blDec.m.count = 0; }

// the deployment zones, washed in each side's colour while the armies are set out
export const zoneMeshes = ZONES.map(([a, b], t) => {
  const c = document.createElement('canvas'); c.width = 128; c.height = 512; const g = c.getContext('2d'), col = t ? '255,110,80' : '90,150,255';
  g.fillStyle = `rgba(${col},.1)`; g.fillRect(0, 0, 128, 512); g.strokeStyle = `rgba(${col},.85)`; g.lineWidth = 3; g.setLineDash([10, 8]); g.strokeRect(2, 2, 124, 508);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = SRGB;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(b - a, ZZ[1] - ZZ[0]).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  m.position.set((a + b) / 2, .03, (ZZ[0] + ZZ[1]) / 2); m.renderOrder = 1; scene.add(m); return m;
});

// ───────────────────────── voxels with colours of our own
function pv(x, y, z, m, hex, hp, vary = .12) {
  x = Math.round(x); y = Math.round(y); z = Math.round(z);   // a fractional cell would write a phantom block the grid does not know about
  if (x < 1 || z < 1 || x >= GRID - 1 || z >= GRID - 1) return;
  const i = idx(x, y, z); if (W.mat[i]) delVox(i);
  cc.setHex(hex); const v = 1 - vary / 2 + vary * hash3(x, y, z); addVox(i, m, hp ?? HP0[m], cc.r * v, cc.g * v, cc.b * v);
}
// sideways support costs the solver 3 per wood voxel, so foliage keeps within 7 steps of the 2×2 trunk or it falls off
const reach = (dx, dz) => (dx < 0 ? -dx : dx > 1 ? dx - 1 : 0) + (dz < 0 ? -dz : dz > 1 ? dz - 1 : 0);
const LEAF = [0x5b8a3c, 0x4c7a35, 0x3d6a2e, 0x6c9a45];
export function tree(x, z, h, r, seed) {   // trunk and a lumpy crown; nothing reaches further than the trunk can hold
  for (let y = 0; y <= h + 2; y++) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) pv(x + a, y, z + b, WOOD, 0x6a4b30, 40, .2);
  const blobs = [[0, 0, 0, r]]; for (let k = 0; k < 3; k++) blobs.push([(hash3(seed, k, 1) - .5) * r * 1.1, (hash3(seed, k, 2) - .3) * r * .8, (hash3(seed, k, 3) - .5) * r * 1.1, r * (.6 + .3 * hash3(seed, k, 4))]);
  const leaf = LEAF[(hash3(seed, 9, 9) * 4) | 0];
  for (let dy = -Math.ceil(r) - 2; dy <= Math.ceil(r) + 3; dy++) for (let dz = -6; dz <= 7; dz++) for (let dx = -6; dx <= 7; dx++) {
    let inside = false; for (const [bx, by, bz, br] of blobs) { const ex = dx - .5 - bx, ey = dy - by, ez = dz - .5 - bz; if (ex * ex + ey * ey * 1.3 + ez * ez < br * br) { inside = true; break; } }
    if (!inside || reach(dx, dz) > 7 || hash3(x + dx, h + dy, z + dz) < .12) continue;
    const y = h + dy; if (y < 3) continue;
    const i = idx(x + dx, y, z + dz); if (W.mat[i]) continue;
    pv(x + dx, y, z + dz, WOOD, leaf, 7, .25);
  }
}
function fir(x, z, h, seed) {
  for (let y = 0; y <= h + 3; y++) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) pv(x + a, y, z + b, WOOD, 0x5a3f2a, 40, .2);
  for (let y = 5; y <= h + 3; y++) {
    const r = Math.max(1, (h + 4 - y) * .32 * (1 + .25 * ((y & 3) === 0)));
    for (let dz = -6; dz <= 7; dz++) for (let dx = -6; dx <= 7; dx++) {
      const ex = dx - .5, ez = dz - .5; if (ex * ex + ez * ez > r * r || reach(dx, dz) > 7 || W.mat[idx(x + dx, y, z + dz)]) continue;
      pv(x + dx, y, z + dz, WOOD, 0x2f5a33, 7, .25);
    }
  }
}
function hedge(x0, z0, x1, z1, gaps) {   // a hedgerow 1.2 m high, two voxels thick, with gaps to walk through
  const n = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)); claim(Math.min(x0, x1) - 1, Math.min(z0, z1) - 1, Math.max(x0, x1) + 3, Math.max(z0, z1) + 3);
  for (let s = 0; s <= n; s++) {
    if (gaps.some(([a, b]) => s >= a && s <= b)) continue;
    const x = Math.round(x0 + (x1 - x0) * s / n), z = Math.round(z0 + (z1 - z0) * s / n), hh = 5 + (hash3(x, 1, z) * 3 | 0);
    for (let y = 0; y < hh; y++) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) if (!W.mat[idx(x + a, y, z + b)]) pv(x + a, y, z + b, WOOD, LEAF[(hash3(x, y, z) * 3) | 0], 9, .3);
  }
}
function wall(x0, z0, x1, z1, hgt, hex, m = BRICK) {   // garden walls and field walls
  const n = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)); claim(Math.min(x0, x1) - 1, Math.min(z0, z1) - 1, Math.max(x0, x1) + 3, Math.max(z0, z1) + 3);
  for (let s = 0; s <= n; s++) { const x = Math.round(x0 + (x1 - x0) * s / n), z = Math.round(z0 + (z1 - z0) * s / n); for (let y = 0; y < hgt; y++) for (let a = 0; a < 2; a++) pv(x + (x0 === x1 ? a : 0), y, z + (z0 === z1 ? a : 0), m, y === hgt - 1 ? 0x9b9285 : hex, undefined, .18); }
}
function roofPyr(ox, oz, bx, bz, y0, hex) {
  for (let k = 0; 2 * k < Math.min(bx, bz); k++) for (let z = oz + k; z < oz + bz - k; z++) for (let x = ox + k; x < ox + bx - k; x++)
    if (x <= ox + k + 1 || z <= oz + k + 1 || x >= ox + bx - k - 2 || z >= oz + bz - k - 2) pv(x, y0 + k, z, BRICK, hex, undefined, .14);
}
function statue(x, z) {
  claim(x - 5, z - 5, x + 5, z + 5);
  for (let y = 0; y < 6; y++) for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) if (y < 2 || (Math.abs(a) < 3 && Math.abs(b) < 3)) pv(x + a, y, z + b, CONC, 0xb7b0a2);
  for (let y = 6; y < 22; y++) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) pv(x + a, y, z + b, STEEL, 0x4f7a6a, 60);
  for (let a = -3; a <= 3; a++) for (let y = 16; y < 18; y++) pv(x + a, y, z, STEEL, 0x4f7a6a, 60);
}
function barn(ox, oz, bx, bz, hgt) {   // timber barn with a red pitched roof
  for (let y = 0; y < hgt; y++) for (let z = 0; z < bz; z++) for (let x = 0; x < bx; x++) {
    const edge = x === 0 || z === 0 || x === bx - 1 || z === bz - 1; if (!edge) continue;
    const door = z === 0 && x > bx / 2 - 6 && x < bx / 2 + 6 && y < hgt - 3;
    const win = (x === 0 || x === bx - 1) && z >= 3 && z <= bz - 4 && (z - 3) % 7 < 3 && y >= 6 && y <= 9;   // a row of small windows along the eaves walls
    if (!door && !win) pv(ox + x, y, oz + z, WOOD, (x + z) % 9 < 1 ? 0x5e3a26 : 0x8a3b2c, 30, .18);
  }
  for (let k = 0; 2 * k <= bx; k++) for (let z = -1; z <= bz; z++) { for (const d of [-1, 0]) { pv(ox + k + d, hgt + k, oz + z, WOOD, 0x4a4440, 30); pv(ox + bx - 1 - k - d, hgt + k, oz + z, WOOD, 0x4a4440, 30); } }
  for (let k = 0; 2 * k < bx; k++) for (let x = k; x < bx - k; x++) { pv(ox + x, hgt + k, oz, WOOD, 0x8a3b2c, 30); pv(ox + x, hgt + k, oz + bz - 1, WOOD, 0x8a3b2c, 30); }
  // cross walls from the floor to the ridge carry the roof: sideways along the ridge it only holds 7 voxels from a gable
  const n = Math.ceil((bz - 1) / 10);
  for (let i = 1; i < n; i++) {
    const z = oz + Math.round(i * (bz - 1) / n);
    for (let x = 1; x < bx - 1; x++) for (let y = 0; y < hgt; y++) if (!(x > 2 && x < 10 && y < hgt - 4)) pv(ox + x, y, z, WOOD, 0x6e4a32, 30, .18);
    for (let k = 0; 2 * k < bx; k++) for (let x = k; x < bx - k; x++) pv(ox + x, hgt + k, z, WOOD, 0x6e4a32, 30, .18);
  }
  addSite(ox, oz, ox + bx, oz + bz, 'barn');
}
function hay(x, z) { claim(x - 1, z - 1, x + 7, z + 6); for (let y = 0; y < 5; y++) for (let a = 0; a < 6; a++) for (let b = 0; b < 5; b++) pv(x + a, y, z + b, WOOD, 0xd8b85e, 6, .2); }

// footprints already used, so scattered things do not land on buildings or roads (voxel coordinates)
let used = [];
const free = (x0, z0, x1, z1) => !used.some(([a, b, c, d]) => x0 < c && x1 > a && z0 < d && z1 > b);
const claim = (x0, z0, x1, z1) => used.push([x0, z0, x1, z1]);
function scatterTrees(n, x0, x1, z0, z1, seed, firs = .3) {
  for (let i = 0, k = 0; i < n && k < n * 20; k++) {
    const x = x0 + (hash3(k, seed, 1) * (x1 - x0)) | 0, z = z0 + (hash3(k, seed, 2) * (z1 - z0)) | 0;
    if (!free(x - 8, z - 8, x + 9, z + 9)) continue;
    claim(x - 6, z - 6, x + 7, z + 7); i++;
    if (hash3(k, seed, 3) < firs) fir(x, z, 22 + (hash3(k, seed, 4) * 14 | 0), k); else tree(x, z, 16 + (hash3(k, seed, 4) * 12 | 0), 5 + hash3(k, seed, 5) * 1.5, k + seed * 31);
  }
}
const H2 = (ox, oz, bi) => { B.brick = BRICKS[bi % BRICKS.length]; house(ox, oz); claim(ox - 2, oz - 2, ox + 34, oz + 34); };
function claimRoad(pts, w) {   // metres in, voxels claimed along the line
  for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i], n = Math.ceil(Math.hypot(bx - ax, bz - az));
    for (let s = 0; s <= n; s++) { const x = (ax + (bx - ax) * s / n) * 5, z = (az + (bz - az) * s / n) * 5; claim(x - w * 3, z - w * 3, x + w * 3, z + w * 3); } }
}
const zonesClear = () => { claim(0, 0, ZONES[0][1] * 5 + 2, GRID); claim(ZONES[1][0] * 5 - 2, 0, GRID, GRID); };

// ───────────────────────── the battlefields. Coordinates are voxels (5 to the metre) unless they say otherwise.
const FROAD = [[[0, 32], [30, 33], [48, 46], [66, 40], [96, 38]], [[44, 0], [47, 30], [48, 46], [52, 96]]];
export const MAPS = [
  {
    name: 'Village', blurb: 'Crossroads, a chapel and its tower, hedged fields either side.',
    paint() {
      P.base();
      P.field(4, 4, 24, 40, 0, true); P.field(4, 56, 24, 92, 1, false); P.field(72, 6, 92, 38, 2, true); P.field(72, 54, 92, 90, 0, false);
      P.field(27, 72, 40, 92, 1, true); P.field(56, 4, 69, 22, 0, false);
      P.road([[0, 48.8], [96, 48.8]], 4.4, true); P.road([[48, 0], [48, 96]], 3.2, false); P.road([[48, 70], [62, 80], [96, 82]], 2.6, false);
      P.plaza(41.5, 42.5, 55, 55);
    },
    build() {
      used = []; claim(0, 232, GRID, 256); claim(228, 0, 252, GRID); claim(206, 210, 274, 278); zonesClear();
      // chapel: a two-storey nave and an 18 m tower with a pointed roof
      B.brick = BRICKS[3]; block(196, 118, 30, 56, 2); claim(194, 116, 228, 176);
      B.brick = BRICKS[3]; tower(200, 94, 20, 20, 5); roofPyr(199, 93, 22, 22, 5 * H + 4, 0x5a5f66); claim(198, 92, 222, 116);
      H2(156, 192, 0); H2(152, 140, 4); H2(262, 186, 1); H2(300, 186, 5); H2(270, 128, 2);
      B.brick = BRICKS[2]; block(304, 118, 36, 30, 3); claim(302, 116, 342, 150);
      H2(152, 262, 3); H2(190, 300, 0); H2(282, 264, 4); H2(150, 330, 1);
      B.brick = BRICKS[0]; office(270, 320); claim(268, 318, 334, 370);
      B.brick = BRICKS[5]; tower(200, 360, 24, 24, 3); claim(198, 358, 226, 386);
      statue(240, 244);
      // garden and field walls, the hedgerows at the edge of the village
      wall(150, 226, 186, 226, 5, 0x9a8a78, CONC); wall(262, 222, 330, 222, 5, 0x9a8a78, CONC); wall(150, 300, 150, 326, 5, 0x8f6d5a); wall(186, 296, 186, 326, 5, 0x8f6d5a);
      hedge(132, 20, 132, 470, [[70, 90], [200, 240], [320, 340]]); hedge(352, 14, 352, 466, [[60, 80], [212, 250], [330, 352]]);
      hedge(132, 100, 190, 100, [[20, 30]]); hedge(290, 380, 352, 380, [[24, 34]]);
      for (const [x, z, ax] of [[150, 234, 1], [182, 234, 1], [276, 246, 1], [310, 246, 1], [231, 282, 0], [241, 150, 0]]) car(x, z, !!ax, CARS[(x + z) % CARS.length]);
      scatterTrees(16, 130, 352, 10, 470, 3, .25); scatterTrees(10, 6, 474, 6, 474, 4, .4);
    },
  },
  {
    name: 'Old Town', blurb: 'Close streets of four and five storeys around a square with a clock tower.',
    paint() {
      P.base();
      P.field(4, 4, 24, 92, 1, true); P.field(72, 4, 92, 92, 2, false);
      for (const z of [26, 48.8, 71]) P.road([[0, z], [96, z]], z === 48.8 ? 4.4 : 3.2, true);
      for (const x of [33, 48, 63]) P.road([[x, 0], [x, 96]], 3.2, true);
      P.plaza(39, 39, 57, 58);
    },
    build() {
      used = []; zonesClear();
      for (const z of [26, 48.8, 71]) claim(0, (z - 2.4) * 5, GRID, (z + 2.4) * 5);
      for (const x of [33, 48, 63]) claim((x - 1.8) * 5, 0, (x + 1.8) * 5, GRID);
      claim(195, 195, 285, 290);
      B.brick = BRICKS[1]; tower(232, 236, 16, 16, 7); roofPyr(231, 235, 18, 18, 7 * H + 4, 0x4b5560);   // the clock tower in the square
      // blocks between the streets: x lanes 175..230 / 250..305 and 130..155 / 325..345; z bands between the roads
      const lanes = [[128, 155], [176, 230], [250, 305], [324, 350]], bands = [[10, 115], [143, 230], [258, 343], [367, 470]];
      let n = 0;
      for (const [x0, x1] of lanes) for (const [z0, z1] of bands) {
        if (x0 === 176 && z0 === 143) { H2(180, 150, 1); continue; }   // the four blocks round the square keep to its far side
        if (x0 === 250 && z0 === 143) { B.brick = BRICKS[2]; tower(272, 150, 30, 36, 4); continue; }
        if (x0 === 176 && z0 === 258) { B.brick = BRICKS[5]; tower(180, 300, 30, 36, 3); continue; }
        if (x0 === 250 && z0 === 258) { B.brick = BRICKS[4]; block(258, 300, 40, 34, 2); continue; }
        const w = x1 - x0, d = z1 - z0, h = hash3(x0, z0, 7);
        B.brick = BRICKS[n++ % BRICKS.length];
        if (w < 40) { tower(x0, z0 + 6, Math.min(24, w), Math.min(40, d - 12), 3 + (h * 3 | 0)); continue; }
        if (h < .3) { block(x0 + 2, z0 + 4, w - 4, Math.min(44, d - 8), 4); if (d > 70) H2(x0 + 8, z0 + 54, n); }
        else if (h < .6) { tower(x0 + 2, z0 + 6, 24, Math.min(36, d - 12), 5); tower(x0 + 30, z0 + 6, Math.min(24, w - 32), Math.min(36, d - 12), 4); }
        else if (h < .8) { block(x0 + 2, z0 + 6, w - 4, Math.min(40, d - 12), 5); }
        else { block(x0 + 3, z0 + 6, w - 6, Math.min(30, d - 12), 3); }
        claim(x0, z0, x1, z1);
      }
      for (const [x, z] of [[205, 214], [270, 266], [205, 270]]) tree(x, z, 16, 5, x);
      hedge(124, 20, 124, 470, [[60, 90], [200, 260], [380, 400]]); hedge(356, 20, 356, 470, [[90, 120], [200, 260], [360, 380]]);
      for (const [x, z, ax] of [[140, 234, 1], [330, 247, 1], [160, 60, 0], [310, 400, 0], [200, 124, 1], [280, 358, 1]]) car(x, z, !!ax, CARS[(x * 3 + z) % CARS.length]);
      scatterTrees(14, 6, 474, 6, 474, 5, .4);
    },
  },
  {
    name: 'Farmland', blurb: 'Open fields and hedgerows, two farms, a barn and a copse to fight over.',
    paint() {
      P.base();
      const F = [[4, 4, 30, 30, 0, 1], [4, 34, 30, 62, 1, 0], [4, 66, 30, 92, 2, 1], [66, 4, 92, 30, 1, 0], [66, 34, 92, 62, 0, 1], [66, 66, 92, 92, 0, 0], [34, 4, 62, 24, 2, 0], [36, 70, 60, 92, 0, 1]];
      for (const f of F) P.field(...f);
      P.road(FROAD[0], 3, false); P.road(FROAD[1], 2.6, false);
    },
    build() {
      used = []; zonesClear();
      claimRoad(FROAD[0], 3); claimRoad(FROAD[1], 2.6);
      H2(178, 150, 4); barn(250, 140, 36, 26, 18); claim(248, 138, 288, 168);
      H2(272, 300, 1); barn(258, 252, 30, 40, 16); claim(256, 250, 290, 294);
      for (const [x, z] of [[190, 200], [198, 206], [236, 280], [300, 270], [306, 276]]) hay(x, z);
      hedge(150, 10, 150, 470, [[80, 110], [240, 270], [380, 400]]); hedge(330, 10, 330, 470, [[60, 90], [200, 240], [360, 390]]);
      hedge(150, 120, 330, 120, [[60, 80], [140, 160]]); hedge(150, 350, 330, 350, [[30, 50], [110, 130]]);
      wall(170, 230, 230, 230, 4, 0x8e8a80, CONC); wall(250, 240, 310, 240, 4, 0x8e8a80, CONC);
      scatterTrees(18, 196, 290, 360, 460, 8, .5);   // the copse
      scatterTrees(14, 150, 330, 10, 470, 9, .3); scatterTrees(8, 6, 474, 6, 474, 10, .3);
    },
  },
];

export function buildMap(i) {
  const M = MAPS[i];
  paint.g.setTransform(1, 0, 0, 1, 0, 0); M.paint(); paint.tex.needsUpdate = true;
  clearScorch(); clearTerrain(); clearSites(); M.build();
}

// ───────────────────────── beyond the board: a ring of woodland and low hills, which are scenery and never change
{
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3(), p = new THREE.Vector3(), ctr = MAP_M / 2;
  const lists = [[], [], []];
  for (let i = 0; i < 2600; i++) {
    const a = hash3(i, 1, 77) * 6.2832, d = MAP_M * .72 + Math.pow(hash3(i, 2, 77), 1.6) * 150, x = ctr + Math.cos(a) * d * 1.08, z = ctr + Math.sin(a) * d;
    if (x > -3 && x < MAP_M + 3 && z > -3 && z < MAP_M + 3) continue;
    if (hash3(i, 5, 77) < .25 && d > MAP_M * .8) continue;   // clearings
    lists[(hash3(i, 3, 77) * 3) | 0].push(x, z, .8 + hash3(i, 4, 77) * .7, a);
  }
  lists.forEach((L, v) => {
    const im = new THREE.InstancedMesh(treeGeo(v), VOXM, L.length / 4);
    for (let k = 0, j = 0; k < L.length; k += 4, j++) { q.setFromAxisAngle(up, L[k + 3] * 7); im.setMatrixAt(j, m4.compose(p.set(L[k], 0, L[k + 1]), q, s.setScalar(L[k + 2]))); }
    im.castShadow = true; im.receiveShadow = true; scene.add(im);
  });
  const hills = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 9, 0, 6.2832, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5f8045, roughness: 1, flatShading: true }), 26);
  for (let i = 0; i < 26; i++) { const a = i / 26 * 6.2832 + hash3(i, 1, 9) * .2, d = 260 + hash3(i, 2, 9) * 220; hills.setMatrixAt(i, m4.compose(p.set(ctr + Math.cos(a) * d, -4, ctr + Math.sin(a) * d), q.identity(), s.set(70 + hash3(i, 3, 9) * 90, 18 + hash3(i, 4, 9) * 34, 60 + hash3(i, 5, 9) * 80))); }
  hills.receiveShadow = true; scene.add(hills);
}
