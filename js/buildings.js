// ───────────────────────── procedural buildings, SCENES, and CAMP definitions
import { TALE } from './story.js';
import * as THREE from 'three';
import {
  VS, H, NY, OX, OZ, AIR, CONC, BRICK, WOOD, GLASS, STEEL, FUEL,
  HP0, BRICKS, LOT, CARS, DWAVES, ZWAVES, SBUILDS, hash3,
} from './constants.js';
import { mission, lamps, hooks } from './state.js';
import { W, idx, addVox, delVox, solidW, colTop, matter } from './world.js';
import { fires } from './fx.js';

const cT = new THREE.Color(), SRGB = THREE.SRGBColorSpace;
export const B = { PX: 0, PZ: 0, paint: [.5, .5, .5], brick: BRICKS[0] };   // grid origin of the thing being generated, its paint and brick colours

export function col(m, x, y, z) {
  const n = hash3(x, y, z);
  if (m === CONC) { const v = 0.56 + 0.1 * n; cT.setRGB(v, v * .99, v * .96, SRGB); }
  else if (m === BRICK) { const v = 0.72 + 0.4 * hash3((x + z + (y & 1)) >> 1, y, 91) + 0.08 * n; cT.setRGB(B.brick[0] * v, B.brick[1] * v, B.brick[2] * v, SRGB); }
  else if (m === WOOD) { const v = 0.9 + 0.1 * n; cT.setRGB(.86 * v, .83 * v, .76 * v, SRGB); }
  else if (m === STEEL) { const v = 0.9 + 0.1 * n; cT.setRGB(B.paint[0] * v, B.paint[1] * v, B.paint[2] * v, SRGB); }
  else if (m === FUEL) cT.setRGB(.55, .08, .05, SRGB);
  else cT.setRGB(.55, .75, .9, SRGB);
}

export function put(x, y, z, m, t = 1) {
  const i = idx(B.PX + x, y, B.PZ + z);
  if (W.mat[i]) delVox(i);
  if (m) { col(m, B.PX + x, y, B.PZ + z); addVox(i, m, HP0[m], cT.r * t, cT.g * t, cT.b * t); }
}

export function putIfEmpty(x, y, z, m) { if (!W.mat[idx(B.PX + x, y, B.PZ + z)]) put(x, y, z, m); }

// concrete frame with brick infill: slabs, envelope with one window per bay, beam grid, columns every `step`
export function shell(ox, oz, bx, bz, floors, step, doorU, parapet, mid) {
  B.PX = ox; B.PZ = oz;
  const top = floors * H, w0 = Math.round(step / 3), w1 = step - w0 + 1, colX = [], colZ = [];
  for (let c = 0; c <= bx - 2; c += step) colX.push(c);
  for (let c = 0; c <= bz - 2; c += step) colZ.push(c);
  // floor slabs + roof
  for (let f = 0; f <= floors; f++) for (let z = 0; z < bz; z++) for (let x = 0; x < bx; x++) put(x, f * H, z, CONC, f === floors ? .72 : 1);
  // brick envelope, windows, door, parapet
  for (let y = 1; y <= top + parapet; y++) {
    if (y <= top && y % H === 0) continue;
    const yl = y % H;
    const wall = (x, z, u, front) => {
      let m = BRICK;
      if (y < top) { const b = u % step; if (b >= w0 && b <= w1) { if (yl >= 5 && yl <= 11) m = GLASS; if (front && y < H && u >= doorU && u <= doorU + w1 - w0 && yl <= 11) m = AIR; } }
      put(x, y, z, m);
    };
    for (let x = 0; x < bx; x++) { wall(x, 0, x, true); wall(x, bz - 1, x, false); }
    for (let z = 1; z < bz - 1; z++) { wall(0, z, z, false); wall(bx - 1, z, z, false); }
  }
  // beams under each slab along the column grid
  for (let f = 1; f <= floors; f++) {
    const y = f * H - 1;
    for (const cz of colZ) for (let d = 0; d < 2; d++) for (let x = 0; x < bx; x++) put(x, y, cz + d, CONC, .92);
    for (const cx of colX) for (let d = 0; d < 2; d++) for (let z = 0; z < bz; z++) put(cx + d, y, z, CONC, .92);
  }
  if (mid) mid();
  // concrete columns
  for (const cx of colX) for (const cz of colZ) for (let dx = 0; dx < 2; dx++) for (let dz = 0; dz < 2; dz++)
    for (let y = 1; y < top; y++) put(cx + dx, y, cz + dz, CONC, .97);
}

export function office(ox, oz) {
  const bx = 62, bz = 47, floors = 3, sx = 6, sz = bz - 6;
  shell(ox, oz, bx, bz, floors, 15, 20, 3, () => {
    for (let f = 0; f < floors; f++) {
      const b = f * H;
      for (let z = sz; z < sz + 5; z++) {
        for (let x = sx + 6; x <= sx + 27; x++) { put(x, b + H, z, AIR); put(x, b + H - 1, z, AIR); }
        for (let i = 0; i < 14; i++) for (let d = 0; d < 2; d++) { put(sx + 2 * i + d, b + i + 1, z, CONC, .9); if (i > 0) put(sx + 2 * i + d, b + i, z, CONC, .9); }
        put(sx + 28, b + H - 1, z, CONC, .9); put(sx + 29, b + H - 1, z, CONC, .9);
      }
    }
  });
  for (let f = 0; f < floors; f++) for (let yl = 1; yl < H - 1; yl++) {
    const y = f * H + yl, low = yl <= 11;
    for (let x = 1; x < bx - 1; x++) if (!(low && ((x >= 20 && x <= 26) || (x >= 44 && x <= 50)))) putIfEmpty(x, y, 22, WOOD);
    for (let z = 1; z < 22; z++) if (!(low && z >= 8 && z <= 13)) putIfEmpty(37, y, z, WOOD);
    for (let z = 23; z < bz - 1; z++) if (!(low && z >= 30 && z <= 35)) putIfEmpty(48, y, z, WOOD);
  }
}

export function tower(ox, oz, bx, bz, floors) {
  shell(ox, oz, bx, bz, floors, 11, 4, 3);
  const pz = bz >> 1;
  for (let f = 0; f < floors; f++) for (let yl = 1; yl < H - 1; yl++)
    for (let x = 1; x < bx - 1; x++) if (!(yl <= 11 && x >= 4 && x <= 8)) putIfEmpty(x, f * H + yl, pz, WOOD);
}

export function house(ox, oz) {
  const bx = 32, bz = 32, top = 2 * H;
  shell(ox, oz, bx, bz, 2, 15, 20, 0);
  for (let k = 0; k < bz / 2; k++) {
    const y = top + 1 + k;
    for (let x = 0; x < bx; x++) for (let d = 0; d < 2; d++) { put(x, y, k + d, BRICK, .45); put(x, y, bz - 1 - k - d, BRICK, .45); }
    for (let z = k + 2; z < bz - 2 - k; z++) { put(0, y, z, BRICK); put(bx - 1, y, z, BRICK); put(15, y, z, WOOD); put(16, y, z, WOOD); }
  }
  for (let f = 0; f < 2; f++) for (let yl = 1; yl < H - 1; yl++)
    for (let x = 1; x < bx - 1; x++) if (!(yl <= 11 && x >= 20 && x <= 26)) putIfEmpty(x, f * H + yl, 17, WOOD);
}

export function block(ox, oz, bx, bz, floors) {
  shell(ox, oz, bx, bz, floors, 15, 20, 3);
  const pz = bz >> 1;
  for (let f = 0; f < floors; f++) for (let yl = 1; yl < H - 1; yl++)
    for (let x = 1; x < bx - 1; x++) if (!(yl <= 11 && x >= 20 && x <= 26)) putIfEmpty(x, f * H + yl, pz, WOOD);
}

export function car(ox, oz, alongX, rgb) {
  B.PX = ox; B.PZ = oz; B.paint = rgb;
  const P = (l, y, w, m, t) => alongX ? put(l, y, w, m, t) : put(w, y, l, m, t);
  for (let l = 0; l <= 20; l++) for (let w = 0; w <= 8; w++) {
    const edge = l === 0 || l === 20 || w === 0 || w === 8, cab = l >= 6 && l <= 15;
    if (w >= 1 && w <= 7) P(l, 1, w, STEEL, .3);
    if (edge) { P(l, 2, w, STEEL); P(l, 3, w, STEEL); }
    if (!cab) P(l, 4, w, STEEL);
    else {
      const post = (l === 6 || l === 15) && (w === 0 || w === 8) || (l === 11 && (w === 0 || w === 8));
      if (l === 6 || l === 15 || w === 0 || w === 8) { P(l, 4, w, post ? STEEL : GLASS, post ? 1 : .5); P(l, 5, w, post ? STEEL : GLASS, post ? 1 : .5); }   // tinted glass: the shader lights no window this dark
      P(l, 6, w, STEEL, .92);
    }
  }
  for (const l0 of [2, 15]) for (let l = l0; l < l0 + 4; l++) for (const w of [0, 1, 7, 8]) for (let y = 0; y < 3; y++) { B.paint = [.07, .07, .08]; P(l, y, w, STEEL); }
  for (const w of [1, 2, 6, 7]) { B.paint = [1, .95, .7]; P(0, 3, w, STEEL); B.paint = [.8, .06, .05]; P(20, 3, w, STEEL); }
  for (let l = 17; l <= 18; l++) for (let w = 3; w <= 5; w++) for (let y = 2; y <= 3; y++) P(l, y, w, FUEL);
}

export function city() {
  const [a, b, c] = LOT, BR = BRICKS;
  B.brick = BR[1]; office(a + 4, a + 12);
  B.brick = BR[0]; tower(b + 6, a + 23, 24, 24, 7); B.brick = BR[3]; tower(b + 48, a + 23, 13, 24, 6);
  B.brick = BR[4]; house(c + 2, a + 2); B.brick = BR[5]; house(c + 36, a + 36);
  B.brick = BR[2]; block(a + 12, b + 17, 46, 35, 5);
  B.brick = BR[4]; tower(b + 23, b + 17, 24, 35, 7);
  B.brick = BR[0]; office(c + 4, b + 12);
  [a + 1, a + 29, a + 57].forEach((ox, i) => { B.brick = BR[[5, 1, 3][i]]; tower(ox, c + 23, 13, 24, 6); });
  B.brick = BR[1]; house(b + 2, c + 30); B.brick = BR[2]; tower(b + 46, c + 8, 13, 24, 6);
  B.brick = BR[3]; block(c + 12, c + 17, 46, 35, 4);
  let k = 0;
  const park = (x, z, alongX) => car(x, z, alongX, CARS[k++ % CARS.length]);
  for (const [z, xs] of [[103, [44, 150, 250]], [113, [70, 172]], [199, [36, 236]], [209, [62, 150, 262]]]) for (const x of xs) park(x, z, true);
  for (const [x, zs] of [[103, [42, 150]], [113, [66, 250]], [199, [60, 245]], [209, [150, 268]]]) for (const z of zs) park(x, z, false);
}

export function highrise(ox, oz, bx, bz, floors, step, fm, sets = []) {
  B.PX = ox; B.PZ = oz;
  let x0 = 0, z0 = 0, x1 = bx - 1, z1 = bz - 1, si = 0;
  const kx = (bx >> 1) - 4, kz = (bz >> 1) - 4, gl = fm === STEEL;
  for (let f = 0; f <= floors; f++) {
    const y = f * H, roof = f === floors;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) put(x, y, z, CONC, roof ? .72 : 1);
    if (roof) break;
    while (si < sets.length && sets[si][0] === f) { const d = sets[si++][1]; x0 += d; z0 += d; x1 -= d; z1 -= d; }
    const w = f * 3 < floors ? 3 : 2;
    for (let yl = 1; yl < H; yl++) {
      const yy = y + yl, band = yl >= (gl ? 3 : 5) && yl <= 12;
      const skin = (x, z, u, front) => {
        if (front && f === 0 && yl <= 11 && u >= 6 && u <= 11) return;
        put(x, yy, z, band && (gl ? u % 5 !== 0 : u % 6 >= 2 && u % 6 <= 4) ? GLASS : fm, band ? 1 : .86);
      };
      for (let x = x0; x <= x1; x++) { skin(x, z0, x - x0, true); skin(x, z1, x - x0, false); }
      for (let z = z0 + 1; z < z1; z++) { skin(x0, z, z - z0, false); skin(x1, z, z - z0, false); }
      for (let cz = 0; cz + 3 <= bz; cz += step) for (let cx = 0; cx + 3 <= bx; cx += step) {
        if (cx < x0 || cx + w - 1 > x1 || cz < z0 || cz + w - 1 > z1) continue;
        if (cx + w > kx && cx < kx + 9 && cz + w > kz && cz < kz + 9) continue;
        for (let a = 0; a < w; a++) for (let b = 0; b < w; b++) put(cx + a, yy, cz + b, CONC, .97);
      }
      for (let a = 0; a < 9; a++) { put(kx + a, yy, kz, CONC, .9); put(kx + a, yy, kz + 8, CONC, .9); if (a && a < 8) { put(kx, yy, kz + a, CONC, .9); put(kx + 8, yy, kz + a, CONC, .9); } }
    }
  }
}

export function parkCars() {
  let k = 0;
  const park = (x, z, alongX) => car(x, z, alongX, CARS[k++ % CARS.length]);
  for (const [z, xs] of [[103, [44, 150, 250]], [113, [70, 172]], [199, [36, 236]], [209, [62, 150, 262]]]) for (const x of xs) park(x, z, true);
  for (const [x, zs] of [[103, [42, 150]], [113, [66, 250]], [199, [60, 245]], [209, [150, 268]]]) for (const z of zs) park(x, z, false);
}

export function metropolis() {
  const [a, b, c] = LOT, BR = BRICKS;
  B.paint = [.2, .27, .36]; highrise(b + 9, b + 9, 51, 51, 19, 16, STEEL, [[11, 8], [16, 6]]);
  for (let y = 19 * H + 1; y < 19 * H + 14; y++) put(25, y, 25, STEEL);
  B.brick = BR[4]; highrise(a + 12, a + 12, 45, 45, 14, 14, BRICK, [[10, 7]]);
  B.paint = [.3, .34, .31]; highrise(c + 2, a + 6, 31, 31, 16, 14, STEEL); highrise(c + 37, a + 30, 31, 31, 13, 14, STEEL);
  highrise(a + 9, c + 17, 51, 35, 15, 16, CONC);
  B.paint = [.37, .28, .2]; highrise(c + 12, c + 12, 45, 45, 17, 14, STEEL, [[13, 7]]);
  B.brick = BR[2]; block(b + 12, a + 17, 46, 35, 6);
  B.brick = BR[0]; tower(a + 6, b + 8, 24, 24, 9); B.brick = BR[3]; tower(a + 40, b + 38, 24, 24, 8);
  B.brick = BR[5]; tower(c + 6, b + 17, 24, 35, 8); B.brick = BR[1]; tower(c + 48, b + 23, 13, 24, 6);
  B.brick = BR[1]; house(b + 2, c + 30); B.brick = BR[0]; tower(b + 44, c + 6, 24, 24, 10);
  parkCars();
}

export function track(name, need, lose, f) {   // build something and remember its cells + cached 3D centroid
  W.rec = []; f();
  const mat = W.mat, NX = W.NX, NZ = W.NZ, NXZ = W.NXZ;
  const cells = Int32Array.from(W.rec.filter(c => mat[c]));
  let sx = 0, sz = 0, y0 = 1e9, y1 = -1;
  for (let k = 0; k < cells.length; k++) {
    const c = cells[k], x = c % NX, z = ((c / NX) | 0) % NZ, y = (c / NXZ) | 0;
    sx += x; sz += z; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const n = cells.length || 1;
  mission.targets.push({ name, need, lose, cells, pct: 0, done: false, cx: (sx / n + .5) * VS, cy: (y1 >= y0 ? y0 + (y1 - y0) * .75 + .5 : 1) * VS, cz: (sz / n + .5) * VS, top: (y1 >= y0 ? y1 + 1 : 2) * VS });
  W.rec = null;
}

export function base() {
  B.PX = B.PZ = 0; B.brick = BRICKS[3];
  const fill = (x0, x1, y0, y1, z0, z1, m, t) => { for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) put(x, y, z, m, t); };
  const room = (x0, x1, y1, z0, z1, m, w) => { for (let y = 0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (x < x0 + w || x > x1 - w || z < z0 + w || z > z1 - w || y > y1 - w) put(x, y, z, m); };
  const target = (name, need, f) => track(name, need, 0, f);
  for (let k = 40; k <= 280; k++) for (let y = 0; y < 12; y++) for (let w = 0; w < 2; w++) { put(k, y, 40 + w, CONC); put(40 + w, y, k, CONC); put(280 - w, y, k, CONC); if (k < 146 || k > 174) put(k, y, 280 - w, CONC); }
  B.paint = [.2, .22, .24];
  for (const [tx, tz] of [[40, 40], [268, 40], [40, 268], [268, 268]]) { room(tx, tx + 12, 30, tz, tz + 12, CONC, 2); put(tx + 6, 31, tz + 6, STEEL); hooks.addTurret(1, tx + 6, 31, tz + 6); }
  target('Command bunker', .5, () => {
    room(118, 202, 26, 58, 112, CONC, 4); fill(122, 198, 0, 22, 84, 86, CONC);
    fill(156, 164, 0, 11, 109, 112, AIR); fill(156, 164, 0, 11, 84, 86, AIR);
    for (let y = 27; y < 52; y++) put(194, y, 66, STEEL);
  });
  target('Radar', .5, () => {
    B.paint = [.72, .74, .76];
    for (const ax of [236, 248]) for (const az of [70, 82]) fill(ax, ax + 1, 0, 39, az, az + 1, STEEL);
    for (let y = 9; y < 40; y += 10) { fill(236, 249, y, y, 70, 71, STEEL); fill(236, 249, y, y, 82, 83, STEEL); fill(236, 237, y, y, 70, 83, STEEL); fill(248, 249, y, y, 70, 83, STEEL); }
    fill(234, 251, 40, 41, 68, 85, STEEL); fill(242, 243, 0, 47, 76, 77, STEEL);
    for (let z = -11; z <= 11; z++) for (let x = -11; x <= 11; x++) { const r = Math.hypot(x, z); if (r > 11.4) continue; const y = 48 + Math.round(r * r / 14); for (let k = 0; k < 3; k++) put(242 + x, y + k, 76 + z, STEEL); }
  });
  target('Fuel depot', .6, () => {
    B.paint = [.84, .84, .8];
    for (const cx of [72, 104]) for (const cz of [196, 232]) for (let y = 0; y <= 20; y++) for (let z = -12; z <= 12; z++) for (let x = -12; x <= 12; x++) {
      const r = Math.hypot(x, z); if (r > 12.5) continue;
      if (r > 11.3 || y === 20 || y === 0) put(cx + x, y, cz + z, STEEL); else if (r < 8.5 && y < 17) put(cx + x, y, cz + z, FUEL);
    }
  });
  B.paint = [.34, .38, .28];
  for (const hx of [150, 206]) for (let z = 190; z <= 244; z++) for (let x = 0; x <= 36; x++) {
    const h = Math.round(12 + Math.sqrt(Math.max(0, 324 - (x - 18) ** 2)) * .5);
    put(hx + x, h, z, STEEL); put(hx + x, h + 1, z, STEEL);
    if (x < 2 || x > 34 || z < 192) for (let y = 0; y < h; y++) put(hx + x, y, z, STEEL);
  }
  for (const bz of [128, 158]) {
    room(60, 110, 15, bz, bz + 20, BRICK, 1); fill(60, 110, 15, 15, bz, bz + 20, CONC);
    for (let x = 66; x < 106; x += 9) for (let y = 6; y < 11; y++) for (let k = 0; k < 4; k++) { put(x + k, y, bz, GLASS); put(x + k, y, bz + 20, GLASS); }
    fill(110, 110, 0, 10, bz + 8, bz + 12, AIR);
  }
  B.paint = [.2, .22, .24];
  for (const [sx, sz] of [[220, 130], [170, 150], [60, 90]]) { fill(sx - 5, sx + 5, 0, 1, sz - 5, sz + 5, CONC); fill(sx - 1, sx + 1, 2, 5, sz - 1, sz + 1, STEEL); hooks.addTurret(0, sx, 5, sz); }
  for (const [cx, cz] of [[122, 132], [122, 144], [122, 162]]) car(cx, cz, true, [.3, .34, .24]);
  B.PX = B.PZ = 0;
  for (let k = 0, n = 0; k < 400 && n < 72; k++) { const x = 9.5 + Math.random() * 45, z = 9.5 + Math.random() * 45; if (!solidW(x, .3, z) && !solidW(x, 1.3, z)) { hooks.addSoldier(x, z); n++; } }
  const loop = [[29.5, 24], [41, 24], [41, 35.5], [29.5, 35.5]]; hooks.addVehicle(false, loop, 0); hooks.addVehicle(false, loop, 2); hooks.addVehicle(true, [[39.2, 36.5], [39.2, 53]], 0);
}

export function stronghold() {
  B.PX = B.PZ = 0; B.brick = BRICKS[3];
  const fill = (x0, x1, y0, y1, z0, z1, m, t) => { for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) put(x, y, z, m, t); };
  const room = (x0, x1, y1, z0, z1, m, w) => { for (let y = 0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (x < x0 + w || x > x1 - w || z < z0 + w || z > z1 - w || y > y1 - w) put(x, y, z, m); };
  const target = (name, need, f) => track(name, need, 0, f), DRAB = [.3, .34, .24];
  for (let k = 40; k <= 600; k++) for (let y = 0; y < 16; y++) for (let w = 0; w < 2; w++) { put(k, y, 40 + w, CONC); put(40 + w, y, k, CONC); if (k < 300 || k > 340) { put(600 - w, y, k, CONC); put(k, y, 600 - w, CONC); } }
  B.paint = [.2, .22, .24];
  for (const [tx, tz] of [[40, 40], [590, 40], [40, 590], [590, 590], [314, 40], [40, 314], [284, 590], [344, 590]]) { room(tx, tx + 12, 34, tz, tz + 12, CONC, 2); put(tx + 6, 35, tz + 6, STEEL); hooks.addTurret(1, tx + 6, 35, tz + 6); }
  target('Citadel', .3, () => {
    highrise(294, 294, 51, 51, 12, 16, CONC, [[6, 8], [10, 6]]); for (let y = 12 * H + 1; y < 12 * H + 22; y++) put(25, y, 25, STEEL); B.PX = B.PZ = 0;
  });
  for (let k = 250; k <= 390; k++) if (Math.abs(k - 320) > 11) for (let y = 0; y < 12; y++) for (let w = 0; w < 2; w++) { put(k, y, 250 + w, CONC); put(k, y, 390 - w, CONC); put(250 + w, y, k, CONC); put(390 - w, y, k, CONC); }
  for (const [sx, sz] of [[264, 264], [376, 264], [264, 376], [376, 376], [490, 222]]) { fill(sx - 5, sx + 5, 0, 1, sz - 5, sz + 5, CONC); fill(sx - 1, sx + 1, 2, 5, sz - 1, sz + 1, STEEL); hooks.addTurret(0, sx, 5, sz); }
  target('Hangars', .5, () => {
    B.paint = [.34, .38, .28];
    for (const hx of [70, 120, 170]) for (let z = 90; z <= 144; z++) for (let x = 0; x <= 36; x++) {
      const h = Math.round(12 + Math.sqrt(Math.max(0, 324 - (x - 18) ** 2)) * .5);
      put(hx + x, h, z, STEEL); put(hx + x, h + 1, z, STEEL);
      if (x < 2 || x > 34 || z < 92) for (let y = 0; y < h; y++) put(hx + x, y, z, STEEL);
    }
  });
  room(210, 224, 62, 150, 164, CONC, 2);
  for (let y = 50; y < 58; y++) for (let k = 212; k <= 222; k++) { put(k, y, 150, GLASS); put(k, y, 164, GLASS); put(210, y, k - 60, GLASS); put(224, y, k - 60, GLASS); }
  target('Fuel depot', .6, () => {
    B.paint = [.84, .84, .8];
    for (const cx of [450, 490, 530]) for (const cz of [110, 160]) for (let y = 0; y <= 20; y++) for (let z = -12; z <= 12; z++) for (let x = -12; x <= 12; x++) {
      const r = Math.hypot(x, z); if (r > 12.5) continue;
      if (r > 11.3 || y === 20 || y === 0) put(cx + x, y, cz + z, STEEL); else if (r < 8.5 && y < 17) put(cx + x, y, cz + z, FUEL);
    }
  });
  target('Radar', .5, () => {
    B.paint = [.72, .74, .76]; B.PX = 300; B.PZ = 330;
    for (const ax of [236, 248]) for (const az of [70, 82]) fill(ax, ax + 1, 0, 39, az, az + 1, STEEL);
    for (let y = 9; y < 40; y += 10) { fill(236, 249, y, y, 70, 71, STEEL); fill(236, 249, y, y, 82, 83, STEEL); fill(236, 237, y, y, 70, 83, STEEL); fill(248, 249, y, y, 70, 83, STEEL); }
    fill(234, 251, 40, 41, 68, 85, STEEL); fill(242, 243, 0, 47, 76, 77, STEEL);
    for (let z = -11; z <= 11; z++) for (let x = -11; x <= 11; x++) { const r = Math.hypot(x, z); if (r > 11.4) continue; const y = 48 + Math.round(r * r / 14); for (let k = 0; k < 3; k++) put(242 + x, y + k, 76 + z, STEEL); }
    B.PX = B.PZ = 0;
  });
  for (const x0 of [70, 140]) for (const bz of [420, 460, 500]) {
    room(x0, x0 + 50, 15, bz, bz + 20, BRICK, 1); fill(x0, x0 + 50, 15, 15, bz, bz + 20, CONC);
    for (let x = x0 + 6; x < x0 + 46; x += 9) for (let y = 6; y < 11; y++) for (let k = 0; k < 4; k++) { put(x + k, y, bz, GLASS); put(x + k, y, bz + 20, GLASS); }
    fill(x0 + 50, x0 + 50, 0, 10, bz + 8, bz + 12, AIR);
  }
  const BR = BRICKS;
  B.brick = BR[1]; tower(410, 440, 24, 24, 7); B.brick = BR[5]; tower(452, 440, 13, 24, 6); B.brick = BR[0]; tower(500, 436, 24, 24, 6);
  B.brick = BR[2]; office(420, 500); B.brick = BR[4]; house(520, 505);
  B.paint = [.25, .3, .36]; highrise(298, 80, 45, 45, 10, 14, STEEL, [[7, 7]]); B.PX = B.PZ = 0;
  for (const [cx, cz, ax] of [[200, 432, true], [200, 446, true], [200, 472, true], [230, 500, false], [244, 500, false], [400, 404, true], [560, 300, false], [150, 200, true]]) car(cx, cz, ax, DRAB);
  B.PX = B.PZ = 0; B.brick = BR[3];
  for (let k = 0; k < 60; k++) {
    const ax = hash3(k, 3, 7) < .5, n = 14 + ((hash3(k, 1, 4) * 12) | 0), x = 56 + ((hash3(k, 5, 1) * 500) | 0), z = 56 + ((hash3(k, 9, 2) * 500) | 0), x1 = x + (ax ? n : 1), z1 = z + (ax ? 1 : n);
    let ok = !(x1 > 242 && x < 398 && z1 > 242 && z < 398);
    for (let b = z - 6; ok && b <= z1 + 6; b += 3) for (let a = x - 6; a <= x1 + 6; a += 3) if (W.mat[idx(a, 0, b)] || W.mat[idx(a, 2, b)]) { ok = false; break; }
    if (ok) fill(x, x1, 0, 5, z, z1, CONC, .9);
  }
  for (let k = 0, n = 0; k < 1500 && n < 140; k++) { const x = 10 + Math.random() * 108, z = 10 + Math.random() * 108; if (!solidW(x, .3, z) && !solidW(x, 1.3, z)) { hooks.addSoldier(x, z); n++; } }
  const ring = [[46, 46], [82, 46], [82, 82], [46, 82]], field = [[16, 40], [44, 40], [44, 80], [16, 80]];
  hooks.addVehicle(false, ring, 0); hooks.addVehicle(false, ring, 2); hooks.addVehicle(false, field, 0); hooks.addVehicle(false, field, 2);
  hooks.addVehicle(true, [[64, 112], [64, 90]], 0); hooks.addVehicle(true, [[112, 64], [92, 64]], 0); hooks.addVehicle(true, [[64, 37], [47, 37]], 0);
  for (const x of [17.6, 27.6, 37.6]) hooks.addVehicle(false, [[x, 34.5]], 0, true);
}

export function laststand() {   // the site: a headquarters tower in a walled yard with a gate in each side, low walls to fight from and two gun posts of your own
  B.PX = B.PZ = 0; B.brick = BRICKS[0];
  const fill = (x0, x1, y0, y1, z0, z1, m, t) => { for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) put(x, y, z, m, t); };
  track('Headquarters', 0, .4, () => { tower(148, 148, 24, 24, 6); B.PX = B.PZ = 0; });
  for (let k = 70; k <= 250; k++) if (k < 151 || k > 169) for (let y = 0; y < 14; y++) for (let w = 0; w < 2; w++) { put(k, y, 70 + w, CONC); put(k, y, 250 - w, CONC); put(70 + w, y, k, CONC); put(250 - w, y, k, CONC); }
  for (const [x0, x1, z0, z1] of [[150, 170, 230, 231], [150, 170, 89, 90], [230, 231, 150, 170], [89, 90, 150, 170], [118, 132, 204, 205], [188, 202, 204, 205], [118, 132, 115, 116], [188, 202, 115, 116], [204, 205, 118, 132], [115, 116, 188, 202]]) fill(x0, x1, 0, 5, z0, z1, CONC, .9);
  B.paint = [.2, .22, .24];
  for (const [sx, sz] of [[128, 128], [192, 192]]) { fill(sx - 3, sx + 3, 0, 1, sz - 3, sz + 3, CONC); fill(sx - 1, sx + 1, 2, 10, sz - 1, sz + 1, STEEL); hooks.addTurret(1, sx, 10, sz, true); }
  for (const [cx, cz, ax] of [[100, 226, true], [214, 96, true], [226, 212, false]]) car(cx, cz, ax, CARS[cx % CARS.length]);
  B.PX = B.PZ = 0;
}

// spawn: [player x, player z, look-at x, look-at z] in voxels
// The matter lab: a yard of things to pour on, burn, flood and break. A silo of sand and a tank of water stand on legs
// (knock a hole in one and it empties), the tank over a walled basin; a crucible of lava sits by a timber cabin and a
// stack of fuel; a brick house with a timber roof stands across the yard.
export function matterlab() {
  B.PX = B.PZ = 0; B.brick = BRICKS[1];
  const fill = (x0, x1, y0, y1, z0, z1, m, t) => { for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) put(x, y, z, m, t); };
  const vessel = (x0, x1, y0, y1, z0, z1) => { for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (y === y0 || x === x0 || x === x1 || z === z0 || z === z1) put(x, y, z, STEEL); };   // an open-topped steel box
  const legs = (x0, x1, z0, z1, h) => { for (const x of [x0, x1 - 1]) for (const z of [z0, z1 - 1]) fill(x, x + 1, 0, h, z, z + 1, STEEL); };
  B.paint = [.62, .6, .52]; legs(70, 91, 70, 91, 29); vessel(70, 91, 30, 56, 70, 91); matter.fill(0, 71, 90, 31, 54, 71, 90);            // the sand silo
  for (let k = 180; k <= 230; k++) for (let y = 0; y < 7; y++) for (let w = 0; w < 2; w++) { put(k, y, 70 + w, CONC); put(k, y, 120 - w, CONC); put(180 + w, y, k - 110, CONC); put(230 - w, y, k - 110, CONC); }   // the basin
  B.paint = [.3, .42, .5]; legs(196, 215, 86, 105, 39); vessel(196, 215, 40, 58, 86, 105); matter.fill(1, 197, 214, 41, 56, 87, 104);    // the water tank over it
  B.paint = [.22, .22, .24]; vessel(128, 141, 0, 8, 136, 149); matter.fill(2, 129, 140, 1, 6, 137, 148);                               // the crucible
  for (let y = 0; y <= 14; y++) for (let z = 200; z <= 217; z++) for (let x = 150; x <= 167; x++) {                                  // the cabin: timber walls and roof round a centre post
    const wall = x === 150 || x === 167 || z === 200 || z === 217, door = z === 217 && x >= 157 && x <= 160 && y < 10, post = x >= 158 && x <= 159 && z >= 208 && z <= 209;
    if ((wall && !door) || y === 14 || post) put(x, y, z, WOOD);
  }
  fill(176, 179, 0, 4, 206, 209, FUEL);
  B.brick = BRICKS[0]; house(60, 200); B.PX = B.PZ = 0;
}

// Outbreak: a farmhouse in a fenced yard out in the open, a timber barn, low walls to fight from, a few wrecks and two
// stacks of fuel. Nothing here is to be destroyed or kept standing. The dead come from every side, and what you hold is yourself.
export function outbreak() {
  B.PX = B.PZ = 0; B.brick = BRICKS[2];
  const fill = (x0, x1, y0, y1, z0, z1, m, t) => { for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) put(x, y, z, m, t); };
  house(144, 140); B.PX = B.PZ = 0;
  for (let k = 92; k <= 228; k++) if (Math.abs(k - 160) > 7) for (let y = 0; y < (k % 8 ? 5 : 7); y++) { put(k, y, 92, WOOD); put(k, y, 228, WOOD); put(92, y, k, WOOD); put(228, y, k, WOOD); }   // a plank fence with a gap in each side
  for (let y = 0; y <= 14; y++) for (let z = 196; z <= 213; z++) for (let x = 102; x <= 119; x++) {                                   // the barn
    const wall = x === 102 || x === 119 || z === 196 || z === 213, door = x === 119 && z >= 203 && z <= 206 && y < 10, post = x >= 110 && x <= 111 && z >= 204 && z <= 205;
    if ((wall && !door) || y === 14 || post) put(x, y, z, WOOD);
  }
  fill(124, 127, 0, 4, 200, 203, FUEL); fill(196, 199, 0, 4, 108, 111, FUEL);
  for (const [x0, x1, z0, z1] of [[130, 146, 190, 191], [174, 190, 190, 191], [130, 146, 124, 125], [174, 190, 124, 125], [118, 119, 150, 166], [200, 201, 150, 166]]) fill(x0, x1, 0, 4, z0, z1, CONC, .9);
  for (const [cx, cz, ax] of [[196, 204, true], [104, 116, false], [244, 150, false], [150, 60, true]]) car(cx, cz, ax, CARS[cx % CARS.length]);
  B.PX = B.PZ = 0;
  for (const [x, z, h] of [[60, 70, 20], [250, 84, 24], [270, 200, 18], [240, 262, 22], [70, 262, 20], [36, 150, 16], [176, 40, 22], [120, 284, 18], [288, 130, 20], [200, 292, 16], [216, 216, 18], [98, 100, 16]]) {   // dead trees: a trunk and three bare limbs
    for (let y = 0; y < h; y++) for (let k = 0; k < 4; k++) if (y < h - 3 || k === 0) put(x + (k & 1), y, z + (k >> 1), WOOD, .55);
    for (let b = 0; b < 3; b++) {   // each limb runs out from the trunk and turns up, every block touching the last by a face so it holds
      const dx = [1, -1, 0][b], dz = [0, 0, -1][b], y0 = h - 9 + b * 3;
      for (let k = 1; k <= 5 - b; k++) { const px = x + (dx > 0 ? 1 : 0) + dx * k, pz = z + dz * k, up = Math.max(0, k - 2); put(px, y0 + up, pz, WOOD, .5); if (up) put(px, y0 + up - 1, pz, WOOD, .5); }
    }
  }
  B.paint = [.44, .45, .46];   // the graveyard, west of the fence: stones and timber crosses inside an iron rail
  for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) {
    const x = 48 + c * 10, z = 200 + r * 12;
    if ((c + r) % 3 === 2) { for (let y = 0; y < 7; y++) put(x + 1, y, z, WOOD, .6); for (let k = 0; k < 4; k++) put(x + k - .5 | 0, 4, z, WOOD, .6); }
    else for (let k = 0; k < 4; k++) for (let y = 0; y < (k === 0 || k === 3 ? 4 : 5); y++) put(x + k, y, z, CONC, .8 + .2 * hash3(x, y, z));
  }
  B.paint = [.1, .1, .11];
  for (let k = 42; k <= 88; k++) for (const z of [194, 232]) { put(k, 2, z, STEEL); if (k % 4 === 2) for (let y = 0; y < 4; y++) put(k, y, z, STEEL); }
  for (let k = 194; k <= 232; k++) for (const x of [42, 88]) if (x === 42 || Math.abs(k - 213) > 4) { put(x, 2, k, STEEL); if (k % 4 === 2) for (let y = 0; y < 4; y++) put(x, y, k, STEEL); }
  for (const [x, z] of [[158, 222], [158, 98], [222, 158], [98, 158], [146, 180]]) {   // a lamp inside each gate and one by the door
    B.paint = [.13, .13, .15]; for (let y = 0; y < 16; y++) put(x, y, z, STEEL); put(x + 1, 15, z, STEEL); put(x + 2, 15, z, STEEL);
    put(x + 2, 14, z, GLASS, 1.25); put(x + 2, 13, z, GLASS, 1.25); lamps.push([(x + 2.5) * VS, 14 * VS, (z + .5) * VS, idx(x + 2, 14, z)]);
  }
}

// Dead city: the long night. A whole district, 128 m across. Your camp is at the south edge. North of it are seventeen
// blocks of streets and a square, and at the far end the quarantine fortress: walls, six gun towers that still fire at
// anything living, a citadel, and three sirens on masts that go on calling the dead in. The people who fight beside
// you, and the ones waiting to be found, are put on the site through hooks.addMate.
export const DLOT = [54, 166, 278, 390, 502], DLOTW = 84;
export function deadcity() {
  B.PX = B.PZ = 0;
  const fill = (x0, x1, y0, y1, z0, z1, m, t) => { for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) put(x, y, z, m, t); };
  const room = (x0, x1, y1, z0, z1, m, w) => { for (let y = 0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (x < x0 + w || x > x1 - w || z < z0 + w || z > z1 - w || y > y1 - w) put(x, y, z, m); };
  const L = DLOT, BR = BRICKS, DRAB = [.3, .34, .24];
  const at = (c, r, f) => { f(L[c], L[r]); B.PX = B.PZ = 0; };
  const towers = (a, b) => (ox, oz) => { B.brick = BR[a]; tower(ox + 6, oz + 8, 24, 24, 5); B.brick = BR[b]; tower(ox + 58, oz + 46, 13, 24, 5); };
  const offices = a => (ox, oz) => { B.brick = BR[a]; office(ox + 10, oz + 18); };
  const blocks = (a, b, fl) => (ox, oz) => { B.brick = BR[a]; block(ox + 18, oz + 8, 46, 35, fl); B.brick = BR[b]; tower(ox + 6, oz + 54, 13, 24, 5); };
  const homes = (a, b) => (ox, oz) => { B.brick = BR[a]; house(ox + 4, oz + 4); B.brick = BR[b]; house(ox + 48, oz + 8); B.PX = B.PZ = 0; tree(ox + 18, oz + 60, 20); tree(ox + 62, oz + 62, 17); tree(ox + 40, oz + 72, 22); };
  const park = (ox, oz) => {   // bare trees round a bandstand
    for (const [x, z, h] of [[10, 12, 22], [38, 8, 18], [70, 14, 20], [8, 44, 17], [74, 46, 23], [14, 72, 19], [44, 76, 21], [72, 70, 18]]) tree(ox + x, oz + z, h);
    fill(ox + 32, ox + 50, 0, 1, oz + 32, oz + 50, WOOD); for (const x of [32, 49]) for (const z of [32, 49]) fill(ox + x, ox + x + 1, 2, 13, oz + z, oz + z + 1, WOOD); fill(ox + 41, ox + 42, 2, 13, oz + 41, oz + 42, WOOD); B.paint = [.2, .3, .24]; fill(ox + 31, ox + 51, 14, 14, oz + 31, oz + 51, STEEL);
    for (const [x, z] of [[20, 40], [58, 40], [40, 22], [40, 58]]) fill(ox + x, ox + x + 5, 0, 2, oz + z, oz + z + 1, WOOD);
  };
  const carpark = (ox, oz) => {   // rows of wrecks behind a kerb wall
    for (let j = 0; j < 84; j++) if (Math.abs(j - 42) > 8) for (let y = 0; y < 3; y++) { put(ox + j, y, oz, CONC, .9); put(ox + j, y, oz + 83, CONC, .9); put(ox, y, oz + j, CONC, .9); put(ox + 83, y, oz + j, CONC, .9); }
    for (let n = 0; n < 6; n++) if (n !== 4) { car(ox + 10 + (n % 3) * 26, oz + 10 + ((n / 3) | 0) * 40, false, CARS[(n * 3 + 1) % CARS.length]); B.PX = B.PZ = 0; }
  };
  const glass = fl => (ox, oz) => { B.paint = [.2, .27, .36]; highrise(ox + 44, oz + 44, 31, 31, fl, 14, STEEL); B.brick = BR[4]; house(ox + 4, oz + 4); };
  const brickhi = fl => (ox, oz) => { B.brick = BR[4]; highrise(ox + 20, oz + 20, 45, 45, fl, 14, BRICK, [[fl - 3, 7]]); };
  const slab = fl => (ox, oz) => highrise(ox + 16, oz + 24, 51, 35, fl, 16, CONC);
  at(0, 0, brickhi(7)); at(4, 0, glass(8));
  at(0, 1, carpark); at(4, 1, towers(0, 3));
  at(0, 2, offices(1)); at(1, 2, towers(2, 5)); at(3, 2, slab(5)); at(4, 2, homes(0, 4));
  at(0, 3, blocks(2, 0, 4)); at(1, 3, park); at(2, 3, towers(1, 4)); at(3, 3, offices(0)); at(4, 3, towers(5, 2));
  at(0, 4, homes(1, 2)); at(1, 4, towers(3, 0)); at(3, 4, blocks(4, 3, 3)); at(4, 4, slab(4));

  // the fortress: 64 m by 42 m inside a wall with a gate in its south side
  const X0 = 160, X1 = 479, Z0 = 48, Z1 = 255; B.brick = BR[3];
  for (let k = X0; k <= X1; k++) for (let y = 0; y < (k % 6 < 3 ? 18 : 16); y++) for (let w = 0; w < 2; w++) { put(k, y, Z0 + w, CONC); if (Math.abs(k - 320) > 13) put(k, y, Z1 - w, CONC); }
  for (let k = Z0; k <= Z1; k++) for (let y = 0; y < (k % 6 < 3 ? 18 : 16); y++) for (let w = 0; w < 2; w++) { put(X0 + w, y, k, CONC); put(X1 - w, y, k, CONC); }
  B.paint = [.2, .22, .24];
  for (const [tx, tz] of [[X0, Z0], [X1 - 12, Z0], [X0, Z1 - 12], [X1 - 12, Z1 - 12], [293, Z1 - 12], [335, Z1 - 12]]) { room(tx, tx + 12, 34, tz, tz + 12, CONC, 2); put(tx + 6, 35, tz + 6, STEEL); hooks.addTurret(1, tx + 6, 35, tz + 6); }
  highrise(295, 100, 51, 51, 6, 16, CONC, [[4, 8]]); for (let y = 6 * H + 1; y < 6 * H + 22; y++) put(25, y, 25, STEEL); B.PX = B.PZ = 0;   // the citadel
  const siren = (name, cx, cz) => track(name, .5, 0, () => {   // a lattice mast with four horns at its head
    B.paint = [.55, .12, .09];
    for (const ax of [cx - 5, cx + 4]) for (const az of [cz - 5, cz + 4]) fill(ax, ax + 1, 0, 44, az, az + 1, STEEL);
    for (let y = 10; y <= 40; y += 10) { fill(cx - 5, cx + 5, y, y, cz - 5, cz - 4, STEEL); fill(cx - 5, cx + 5, y, y, cz + 4, cz + 5, STEEL); fill(cx - 5, cx - 4, y, y, cz - 5, cz + 5, STEEL); fill(cx + 4, cx + 5, y, y, cz - 5, cz + 5, STEEL); }
    fill(cx - 6, cx + 6, 45, 46, cz - 6, cz + 6, STEEL);
    B.paint = [.8, .78, .7]; fill(cx - 1, cx, 47, 55, cz - 1, cz, STEEL);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let k = 0; k <= 5; k++) { const w = (k + 1) >> 1; for (let a = -w; a <= w; a++) for (let b = -w; b <= w; b++) put(cx + dx * (k + 1) + (dx ? 0 : a), 52 + b, cz + dz * (k + 1) + (dz ? 0 : a), STEEL); }
  });
  siren('West siren', 212, 96); siren('East siren', 428, 96); siren('Court siren', 320, 200);
  B.paint = [.84, .84, .8];   // the fuel store
  for (const cx of [200, 236]) for (let y = 0; y <= 20; y++) for (let z = -12; z <= 12; z++) for (let x = -12; x <= 12; x++) {
    const r = Math.hypot(x, z); if (r > 12.5) continue;
    if (r > 11.3 || y === 20 || y === 0) put(cx + x, y, 214 + z, STEEL); else if (r < 8.5 && y < 17) put(cx + x, y, 214 + z, FUEL);
  }
  B.paint = [.34, .38, .28];   // two hangars
  for (const hx of [390, 432]) for (let z = 184; z <= 238; z++) for (let x = 0; x <= 36; x++) {
    const h = Math.round(12 + Math.sqrt(Math.max(0, 324 - (x - 18) ** 2)) * .5);
    put(hx + x, h, z, STEEL); put(hx + x, h + 1, z, STEEL);
    if (x < 2 || x > 34 || z < 186) for (let y = 0; y < h; y++) put(hx + x, y, z, STEEL);
  }
  for (const x0 of [176, 414]) {   // two barracks
    room(x0, x0 + 50, 15, 150, 170, BRICK, 1); fill(x0, x0 + 50, 15, 15, 150, 170, CONC);
    for (let x = x0 + 6; x < x0 + 46; x += 9) for (let y = 6; y < 11; y++) for (let k = 0; k < 4; k++) { put(x + k, y, 150, GLASS); put(x + k, y, 170, GLASS); }
    fill(x0 + 22, x0 + 26, 0, 10, 170, 170, AIR);
  }
  for (const [x0, x1, z0, z1] of [[292, 310, 228, 229], [330, 348, 228, 229], [300, 340, 172, 173], [262, 263, 180, 200], [376, 377, 180, 200]]) fill(x0, x1, 0, 5, z0, z1, CONC, .9);
  for (const [cx, cz, ax] of [[256, 216, true], [256, 232, true], [352, 216, true], [270, 120, false], [362, 120, false]]) car(cx, cz, ax, DRAB);
  B.PX = B.PZ = 0;

  // the square in front of the gate
  fill(314, 326, 0, 3, 314, 326, CONC, .85); fill(317, 323, 4, 9, 317, 323, CONC, .8); B.paint = [.35, .37, .36]; fill(319, 321, 10, 34, 319, 321, STEEL);
  for (const [x0, x1, z0, z1] of [[290, 310, 296, 297], [330, 350, 296, 297], [296, 297, 322, 342], [343, 344, 322, 342], [304, 336, 350, 351]]) fill(x0, x1, 0, 5, z0, z1, CONC, .9);

  // wrecks in the streets
  let k = 0;
  for (const [x, z, ax] of [[20, 148, true], [596, 150, true], [80, 258, true], [230, 266, true], [400, 258, true], [540, 268, true], [60, 380, true], [190, 366, true], [330, 378, true], [450, 366, true], [560, 380, true],
    [100, 478, true], [240, 490, true], [410, 478, true], [530, 492, true], [142, 300, false], [154, 420, false], [142, 540, false], [254, 300, false], [266, 430, false], [366, 310, false], [378, 440, false], [366, 560, false],
    [480, 80, false], [490, 200, false], [478, 330, false], [490, 450, false], [480, 570, false], [300, 300, true], [336, 334, false]]) { car(x, z, ax, CARS[k++ % CARS.length]); B.PX = B.PZ = 0; }

  // the camp: a line of low walls, two gun posts of your own, a watch tower, a shack, a fire
  for (const [x0, x1, z0, z1] of [[286, 312, 510, 511], [328, 354, 510, 511], [284, 285, 512, 540], [284, 285, 552, 574], [355, 356, 512, 540], [355, 356, 552, 574], [286, 312, 578, 579], [328, 354, 578, 579]]) fill(x0, x1, 0, 5, z0, z1, CONC, .9);
  B.paint = [.2, .22, .24];
  for (const [sx, sz] of [[294, 518], [346, 518]]) { fill(sx - 3, sx + 3, 0, 1, sz - 3, sz + 3, CONC); fill(sx - 1, sx + 1, 2, 10, sz - 1, sz + 1, STEEL); hooks.addTurret(1, sx, 10, sz, true); }
  for (const ax of [334, 343]) for (const az of [560, 569]) fill(ax, ax + 1, 0, 19, az, az + 1, WOOD);
  fill(339, 340, 0, 19, 564, 565, WOOD); fill(333, 345, 20, 20, 559, 571, WOOD);
  for (let j = 333; j <= 345; j++) for (const y of [21, 22]) { put(j, y, 559, WOOD); put(j, y, 571, WOOD); put(333, y, j + 226, WOOD); put(345, y, j + 226, WOOD); }
  for (let y = 0; y <= 14; y++) for (let z = 552; z <= 569; z++) for (let x = 292; x <= 309; x++) {
    const wall = x === 292 || x === 309 || z === 552 || z === 569, door = x === 309 && z >= 559 && z <= 562 && y < 10, post = x >= 300 && x <= 301 && z >= 560 && z <= 561;
    if ((wall && !door) || y === 14 || post) put(x, y, z, WOOD);
  }
  fill(288, 291, 0, 4, 544, 547, FUEL); fill(330, 333, 0, 3, 528, 531, WOOD); fill(335, 338, 0, 3, 530, 533, WOOD); fill(331, 334, 4, 6, 529, 532, WOOD);
  car(298, 524, true, DRAB); B.PX = B.PZ = 0;
  for (let a = 0; a < 8; a++) put(346 + Math.round(Math.cos(a * .785) * 2.4), 0, 546 + Math.round(Math.sin(a * .785) * 2.4), CONC, .7);
  fires.push([346.5 * VS, .3, 546.5 * VS, 1e6, .8]);

  // barricades wherever a street is open, south of the fortress
  for (let b = 0; b < 90; b++) {
    const ax = hash3(b, 3, 7) < .5, n = 12 + ((hash3(b, 1, 4) * 12) | 0), x = 14 + ((hash3(b, 5, 1) * 600) | 0), z = 262 + ((hash3(b, 9, 2) * 350) | 0), x1 = x + (ax ? n : 1), z1 = z + (ax ? 1 : n);
    let ok = !(x1 > 270 && x < 370 && z1 > 494) && x1 < 630 && z1 < 630;
    for (let q = z - 7; ok && q <= z1 + 7; q += 3) for (let p = x - 7; p <= x1 + 7; p += 3) if (W.mat[idx(p, 0, q)] || W.mat[idx(p, 2, q)]) { ok = false; break; }
    if (ok) fill(x, x1, 0, 5, z, z1, CONC, .9);
  }

  // lamps at the corners, and two in the camp
  for (const [x, z] of [[160, 272], [272, 272], [384, 272], [496, 272], [160, 384], [272, 384], [384, 384], [496, 384], [160, 496], [272, 496], [384, 496], [496, 496], [48, 272], [48, 496], [316, 514], [312, 548]]) {
    B.paint = [.13, .13, .15]; for (let y = 0; y < 16; y++) put(x, y, z, STEEL); put(x + 1, 15, z, STEEL); put(x + 2, 15, z, STEEL);
    put(x + 2, 14, z, GLASS, 1.25); put(x + 2, 13, z, GLASS, 1.25); lamps.push([(x + 2.5) * VS, 14 * VS, (z + .5) * VS, idx(x + 2, 14, z)]);
  }

  // the dead already here: thirty in the fortress and a few in the streets, still until something living comes near
  const free = (x, z) => !solidW(x, .3, z) && !solidW(x, 1.3, z);
  for (let t = 0, n = 0; t < 600 && n < 30; t++) { const x = 33.5 + Math.random() * 61, z = 11 + Math.random() * 39; if (free(x, z)) { hooks.addSoldier(x, z, undefined, 9); n++; } }
  for (let t = 0, n = 0; t < 600 && n < 14; t++) { const x = 4 + Math.random() * 120, z = 54 + Math.random() * 30; if (free(x, z)) { hooks.addSoldier(x, z, undefined, 9); n++; } }
  // your squad, and three more holed up in the city
  for (const [x, z] of [[312, 552], [328, 552], [320, 546]]) hooks.addMate(x * VS, z * VS, false);
  for (const [x, z] of [[96, 372], [566, 300], [428, 434]]) hooks.addMate(x * VS, z * VS, true);
}

// ───────────────────────── activities: small sites, each built to show one thing the engine does
const afill = (x0, x1, y0, y1, z0, z1, m, t) => { for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) put(x, y, z, m, t); };
const tree = (x, z, h) => {   // a dead tree: a trunk and three bare limbs, every block touching the last by a face so it holds
  for (let y = 0; y < h; y++) for (let k = 0; k < 4; k++) if (y < h - 3 || k === 0) put(x + (k & 1), y, z + (k >> 1), WOOD, .55);
  for (let b = 0; b < 3; b++) { const dx = [1, -1, 0][b], dz = [0, 0, -1][b], y0 = h - 9 + b * 3; for (let k = 1; k <= 5 - b; k++) { const px = x + (dx > 0 ? 1 : 0) + dx * k, pz = z + dz * k, up = Math.max(0, k - 2); put(px, y0 + up, pz, WOOD, .5); if (up) put(px, y0 + up - 1, pz, WOOD, .5); } }
};
const timber = (x, y, z, d = 1) => {   // wood the colour of sawn planks, with a darker course every fourth
  const i = idx(B.PX + x, y, B.PZ + z), v = (.82 + .18 * hash3(x, y, z)) * (y % 4 ? 1 : .76) * d;
  if (W.mat[i]) delVox(i); cT.setRGB(.52 * v, .34 * v, .19 * v, SRGB); addVox(i, WOOD, HP0[WOOD], cT.r, cT.g, cT.b);
};
const cabin = (x0, z0) => {   // plank walls and a darker roof round a centre post, a door in the south wall and a window in each of the others
  for (let y = 0; y <= 14; y++) for (let z = 0; z <= 17; z++) for (let x = 0; x <= 17; x++) {
    const wall = !x || x === 17 || !z || z === 17, door = z === 17 && x >= 7 && x <= 10 && y < 10, post = x >= 8 && x <= 9 && z >= 8 && z <= 9;
    const pane = y >= 5 && y <= 9 && (z !== 17 && (x >= 7 && x <= 10) || x >= 0 && z >= 7 && z <= 10 && (!x || x === 17));
    if (y === 14) timber(x0 + x, y, z0 + z, .62); else if (wall && pane) put(x0 + x, y, z0 + z, GLASS); else if ((wall && !door) || post) timber(x0 + x, y, z0 + z);
  }
};
const same = (name, need, lose, f) => f();   // stands in for track where an activity is only being looked at

const PIER = [86, 115, 143, 172, 200, 229];
function span(part) {   // a road bridge. part 0: the abutments, ramps and six pairs of piers. part 1: the deck and the steel truss over it.
  // Nothing here is more than 22 blocks sideways from something that goes straight down to the ground: that is as far as the solver lets concrete or steel reach.
  B.PX = B.PZ = 0; const Z0 = 150, Z1 = 169, Y = 34;
  if (!part) {
    for (const [a, s] of [[59, -1], [260, 1]]) {
      afill(Math.min(a, a + s * 19), Math.max(a, a + s * 19), 0, Y + 1, Z0, Z1, CONC, .8);
      for (let k = 0; k <= Y; k += 2) { const x = a + s * (20 + k); afill(Math.min(x, x + s), Math.max(x, x + s), 0, Y - k, Z0, Z1, CONC, .8); }
    }
    for (const px of PIER) { for (const pz of [Z0 + 2, Z1 - 5]) afill(px, px + 3, 0, Y - 3, pz, pz + 3, CONC); afill(px, px + 3, Y - 2, Y - 1, Z0, Z1, CONC, .9); }
    return;
  }
  afill(60, 259, Y, Y + 1, Z0, Z1, CONC, .62);
  B.paint = [.5, .2, .14];
  for (const z of [Z0, Z1]) {
    afill(60, 259, Y + 2, Y + 3, z, z, STEEL); afill(60, 259, Y + 18, Y + 19, z, z, STEEL);
    for (const x of [60, ...PIER.map(p => p + 1), 258]) {   // a post over each pier, and a strut rising from its foot to the top chord on each side. Rising, because a block is held from below or from the side, never from above
      afill(x, x + 1, Y + 4, Y + 17, z, z, STEEL);
      for (let k = 1; k <= 13; k++) for (const s of [-1, 1]) { const dx = x + s * k + (s > 0 ? 1 : 0); if (dx >= 60 && dx <= 259) { put(dx, Y + 3 + k, z, STEEL); put(dx, Y + 4 + k, z, STEEL); } }
    }
  }
  for (const x of [60, ...PIER.map(p => p + 1), 258]) afill(x, x + 1, Y + 18, Y + 19, Z0, Z1, STEEL);
  B.paint = [.78, .62, .16]; afill(118, 131, Y + 2, Y + 8, 153, 158, STEEL); afill(132, 136, Y + 2, Y + 6, 153, 158, STEEL);   // a lorry caught on the deck
  B.paint = [.2, .34, .5]; afill(196, 205, Y + 2, Y + 5, 161, 165, STEEL);
}

function undermine(t) {   // a tower to strip, with a water tank on its roof that has to stay there
  const ox = 148, oz = 148, top = 8 * H;
  t('Tower', .2, 0, () => tower(ox, oz, 24, 24, 8));
  t('Roof tank', 0, .3, () => {
    B.PX = ox; B.PZ = oz; B.paint = [.3, .42, .5];
    for (const x of [7, 15]) for (const z of [7, 15]) afill(x, x + 1, top + 1, top + 6, z, z + 1, STEEL);
    for (let y = top + 7; y <= top + 15; y++) for (let z = 6; z <= 17; z++) for (let x = 6; x <= 17; x++) if (y === top + 7 || y === top + 15 || x === 6 || x === 17 || z === 6 || z === 17) put(x, y, z, STEEL);
  });
  B.PX = B.PZ = 0;
}

function depot(t) {   // a tank farm: twenty tanks of fuel in steel jackets, the rows joined by fuel lines along the ground
  B.PX = B.PZ = 0;
  t('Tank farm', .5, 0, () => {
    for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) {
      const x = 104 + i * 28, z = 116 + j * 28; B.paint = [.62, .62, .6];
      for (let y = 0; y <= 11; y++) for (let a = -4; a <= 5; a++) for (let b = -4; b <= 5; b++) { const r = Math.hypot(a - .5, b - .5); if (r < 5.2) put(x + a, y, z + b, r > 3.9 || y === 11 ? STEEL : FUEL); }
      if (i < 4) afill(x + 6, x + 23, 0, 1, z, z + 1, FUEL);
    }
  });
}

function dropzone(t) {   // a high-rise with a house a few steps off each of its sides
  B.brick = BRICKS[3]; t('High-rise', .6, 0, () => highrise(135, 135, 51, 51, 9, 16, BRICK, [[6, 7]]));
  [[87, 144, 'West house'], [202, 144, 'East house'], [144, 87, 'North house'], [144, 202, 'South house']].forEach(([x, z, n], k) => { B.brick = BRICKS[k % BRICKS.length]; t(n, 0, .3, () => house(x, z)); });
  B.PX = B.PZ = 0; B.brick = BRICKS[0];
}

function proving() {   // one of everything to shoot at
  B.PX = B.PZ = 0; B.paint = [.36, .4, .46]; B.brick = BRICKS[1];
  [CONC, BRICK, WOOD, GLASS, STEEL].forEach((m, i) => afill(58 + i * 42, 87 + i * 42, 0, 19, 150, 153, m));   // a wall of each material
  cabin(60, 84); house(104, 70); B.PX = B.PZ = 0; tower(166, 66, 24, 24, 4); B.PX = B.PZ = 0;
  for (let y = 0; y <= 16; y++) for (let z = 78; z <= 100; z++) for (let x = 220; x <= 250; x++) { const e = (x === 220 || x === 250) + (z === 78 || z === 100) + (y === 16); if (e > 1) put(x, y, z, STEEL); else if (e) put(x, y, z, GLASS); }   // a glasshouse on a steel frame
  for (const [x, z] of [[88, 190], [160, 196], [232, 190]]) afill(x, x + 3, 0, 4, z, z + 3, FUEL);
  [70, 112, 154, 196, 238].forEach((x, k) => car(x, 222, true, CARS[k % CARS.length])); B.PX = B.PZ = 0;
}

function killfloor() {   // open ground, low walls to fight from, drums to light, a firing step and four gun posts of your own
  B.PX = B.PZ = 0; B.paint = [.3, .32, .3];
  for (const [x0, x1, z0, z1] of [[128, 150, 118, 119], [170, 192, 118, 119], [128, 150, 200, 201], [170, 192, 200, 201], [118, 119, 128, 150], [118, 119, 170, 192], [200, 201, 128, 150], [200, 201, 170, 192]]) afill(x0, x1, 0, 5, z0, z1, CONC, .9);
  for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6 + .26, x = Math.round(160 + Math.cos(a) * 74), z = Math.round(160 + Math.sin(a) * 74); afill(x, x + 1, 0, 4, z, z + 1, FUEL); }
  for (const [sx, sz] of [[134, 134], [186, 134], [134, 186], [186, 186]]) { afill(sx - 3, sx + 3, 0, 1, sz - 3, sz + 3, CONC); afill(sx - 1, sx + 1, 2, 10, sz - 1, sz + 1, STEEL); hooks.addTurret(1, sx, 10, sz, true); }
  afill(152, 167, 0, 7, 152, 167, CONC, .85); for (let k = 0; k < 4; k++) afill(152, 167, 0, 5 - 2 * k, 168 + 2 * k, 169 + 2 * k, CONC, .85);   // the firing step in the middle, with stairs up its south side
}

function volcano() {   // a cone of dark rock with a lake of lava in its crater, and a timber village at its foot
  B.PX = B.PZ = 0; const cx = 160, cz = 110;   // solid below the crater: a hollow cone leans in further than the solver lets rock reach sideways
  for (let y = 0; y <= 64; y++) { const r1 = Math.round(54 - y * .6); for (let dz = -r1; dz <= r1; dz++) for (let dx = -r1; dx <= r1; dx++) { const d = Math.hypot(dx, dz); if (d <= r1 && (y < 50 || d > r1 - 5)) put(cx + dx, y, cz + dz, CONC, .34 + .14 * hash3(dx, y, dz)); } }
  for (let y = 50; y <= 60; y++) { const r = Math.round(54 - y * .6) - 5; for (let dz = -r; dz <= r; dz++) { const w = Math.floor(Math.sqrt(r * r - dz * dz)); matter.fill(2, cx - w, cx + w, y, y, cz + dz, cz + dz); } }   // the lake, row by row, so none of it is put down outside the rim
  // Lava runs down a slope and then lies one block deep on flat ground, so the village stands right at the foot of the cone where the pool will reach it
  for (const [x, z] of [[151, 170], [116, 166], [186, 166], [130, 194], [172, 194]]) cabin(x, z);
  for (const [x, z, h] of [[142, 172, 19], [176, 174, 17], [104, 176, 21], [212, 176, 18], [160, 198, 20], [118, 204, 17], [200, 204, 22]]) tree(x, z, h);
  for (const [x, z] of [[146, 190], [196, 188]]) afill(x, x + 1, 0, 3, z, z + 1, FUEL);
}

// ───────────────────────── the builder: what it can put down, and the Sandbox's own list of what has been
// A whole building: its footprint and height in blocks, and what makes it with its corner at x, z
export const PREFAB = [
  { name: 'Wall', bx: 20, bz: 2, top: 8, f: (x, z) => afill(x, x + 19, 0, 7, z, z + 1, CONC, .92) },
  { name: 'Cabin', bx: 18, bz: 18, top: 15, f: cabin },
  { name: 'House', bx: 32, bz: 32, top: 47, f: house },
  { name: 'Tower', bx: 24, bz: 24, top: 4 * H + 4, f: (x, z) => tower(x, z, 24, 24, 4) },
  { name: 'Tall tower', bx: 24, bz: 24, top: 8 * H + 4, f: (x, z) => tower(x, z, 24, 24, 8) },
  { name: 'Office block', bx: 62, bz: 47, top: 3 * H + 4, f: office },
  { name: 'High-rise', bx: 31, bz: 31, top: 13 * H + 1, f: (x, z) => highrise(x, z, 31, 31, 13, 14, STEEL) },
];
// The Sandbox is kept as the list of things put down in it, five numbers each: which, where (x, y, z) and how big or
// which building. Building the site plays the list back, so what was made stands again however badly it was wrecked.
// Who a Sandbox fight is against, and with. While you build they are only marks; Enter starts the fight and they are real.
export const GARR = [{ name: 'Six soldiers', w: 2.6, h: 1.9 }, { name: 'Gun post', w: 1.5, h: 2.9 }, { name: 'Tank', w: 3.2, h: 2.3 }, { name: 'Three allies', w: 3.2, h: 1.9 }];
export const SBOX = { ops: [], max: 24000, fight: false,
  job: { name: 'Sandbox fight', brief: 'Put every defender down. R goes back to building.', w: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], can: 'EQTGFHZ', hull: true, sand: true } };
try { const a = JSON.parse(localStorage.getItem('voxsand') || '[]'); if (Array.isArray(a) && a.length % 5 === 0 && a.length <= SBOX.max * 5 && a.every(Number.isInteger)) SBOX.ops = a; } catch (e) {}
let keepT = 0;
export function sandKeep() { clearTimeout(keepT); keepT = setTimeout(() => { try { localStorage.setItem('voxsand', JSON.stringify(SBOX.ops)); } catch (e) {} }, 400); }
// A lot as a link: the list as 16-bit numbers, deflated, in the letters an address takes. The first letter is the format.
export async function sandCode() {
  const z = new Uint8Array(await new Response(new Blob([Int16Array.from(SBOX.ops)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  let s = ''; for (let i = 0; i < z.length; i++) s += String.fromCharCode(z[i]);
  return 'a' + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function sandRead(code) {   // the list a link carries, or null. It comes from anyone, so it is read no further than a full list is long
  try {
    if (code[0] !== 'a' || code.length > 400000) return null;
    const z = Uint8Array.from(atob(code.slice(1).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    const rd = new Blob([z]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), out = new Uint8Array(SBOX.max * 10); let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; if (n + value.length > out.length) { rd.cancel(); return null; } out.set(value, n); n += value.length; }
    return n && n % 10 === 0 ? Array.from(new Int16Array(out.buffer, 0, n >> 1)) : null;
  } catch (e) { return null; }
}
export function sandFits(p, x, z) {   // a building wants bare ground under all of it
  if (x < 3 || z < 3 || x + p.bx > W.NX - 4 || z + p.bz > W.NZ - 4) return false;
  for (let b = 0; b < p.bz; b++) for (let a = 0; a < p.bx; a++) if (W.mat[idx(x + a, 0, z + b)] || colTop(x + a, z + b)) return false;
  return true;
}
export function sandDo(it, x, y, z, n) {   // put one thing down, or take a cube of blocks away; says how many blocks that changed
  const o = SBUILDS[it]; if (!o) return 0;
  B.PX = B.PZ = 0; B.paint = [.36, .4, .46]; B.brick = BRICKS[0];
  if (o.gar) {
    if (!GARR[n] || x < 8 || z < 8 || x > W.NX - 9 || z > W.NZ - 9) return 0;
    const wx = (x + .5) * VS, wz = (z + .5) * VS, lim = v => Math.max(4, Math.min(W.NX * VS - 4, v));
    if (n === 1) {   // the gun stands on a post of its own, and dies with it
      for (let b = 0; b <= 10; b++) for (let c = z - 3; c <= z + 3; c++) for (let a = x - 3; a <= x + 3; a++) if (W.mat[idx(a, b, c)]) return 0;
      B.paint = [.2, .22, .24]; afill(x - 3, x + 3, 0, 1, z - 3, z + 3, CONC); afill(x - 1, x + 1, 2, 10, z - 1, z + 1, STEEL);
    }
    if (!SBOX.fight) { hooks.sandMark(n, wx, wz); return 1; }
    if (n === 0) for (let k = 0; k < 6; k++) hooks.addSoldier(wx + Math.cos(k * 1.05) * 1.2, wz + Math.sin(k * 1.05) * 1.2);
    else if (n === 1) hooks.addTurret(1, x, 10, z);
    else if (n === 2) hooks.addVehicle(true, [[wx, wz], [lim(wx + 8), wz], [lim(wx + 8), lim(wz + 8)], [wx, lim(wz + 8)]], 0);
    else for (let k = 0; k < 3; k++) hooks.addMate(wx + (k - 1) * 1.2, wz, false);
    return 1;
  }
  if (o.pre) {
    const p = PREFAB[n]; if (!p || !sandFits(p, x, z)) return 0;
    B.brick = BRICKS[(x * 7 + z * 13) % BRICKS.length]; p.f(x, z); B.PX = B.PZ = 0; B.brick = BRICKS[0]; return 1;
  }
  if (!(n >= 1 && n <= 8)) return 0;
  const x0 = Math.max(3, x), x1 = Math.min(W.NX - 5, x + n - 1), y0 = Math.max(0, y), y1 = Math.min(NY - 3, y + n - 1), z0 = Math.max(3, z), z1 = Math.min(W.NZ - 5, z + n - 1); let k = 0;
  if (o.k != null) {   // loose matter is put in place awake, so it pours from where it was left
    k = matter.fill(o.k, x0, x1, y0, y1, z0, z1);
    if (k) for (let b = y0; b <= y1; b++) for (let c = z0; c <= z1; c++) for (let a = x0; a <= x1; a++) matter.wake(idx(a, b, c));
    return k;
  }
  for (let b = y0; b <= y1; b++) for (let c = z0; c <= z1; c++) for (let a = x0; a <= x1; a++) {
    const i = idx(a, b, c);
    if (o.del) { if (W.mat[i]) { delVox(i); k++; } } else if (!W.mat[i]) { put(a, b, c, o.m); k++; }
  }
  return k;
}
function sandBuild() { const a = SBOX.ops; for (let k = 0; k + 4 < a.length; k += 5) sandDo(a[k], a[k + 1], a[k + 2], a[k + 3], a[k + 4]); }

// A pressurised observatory, two habitation pods, a relay and photovoltaic arrays.
// Every surface uses the same destructible grid as the city.
function moonBase() {
  const white = [.87,.89,.91], trim = [.95,.37,.06], graphite = [.21,.26,.32], solar = [.09,.29,.56];
  B.PX = B.PZ = 0;
  function box(x,y,z,w,h,d,paint) {
    B.paint = paint;
    for (let j=y;j<y+h;j++) for(let k=z;k<z+d;k++) for(let i=x;i<x+w;i++) put(i,j,k,STEEL);
  }
  for (const [x,z] of [[88,148],[196,148]]) {
    for (let j=0;j<22;j++) {
      for (let i=0;i<37;i++) for(let k=0;k<44;k++) {
        if (j && j<21 && i!==0 && i!==36 && k && k<43) continue;
        if (k===43 && i>13 && i<23 && j<13) continue;
        B.paint = j===4 || j===15 ? trim : k%11===0 || j<3 ? graphite : white;
        put(x+i,j,z+k,j>8 && j<14 && !(k===43 && j===13) && (i===0 || i===36 ? k%5>1 : i%5>1) ? GLASS : STEEL);
      }
    }
    for (const a of [7,18,29]) for(const b of [8,22,35]) box(x+a,0,z+b,2,22,2,white);
    box(x+10,22,z+9,17,3,15,graphite);
    for(let i=0;i<4;i++) box(x+12+i*4,25,z+10,2,1,13,white);
  }
  for(let j=0;j<42;j++) {
    const r = j<17 ? 24 : Math.round(24*Math.sqrt(1-((j-17)/26)**2));
    for(let i=-r;i<=r;i++) for(let k=-r;k<=r;k++) {
      const d = Math.hypot(i,k);
      if(d>r || (j && d<r-3 && j<40) || (k>0 && Math.abs(i)<6 && j<13)) continue;
      B.paint = j===14 || j===15 || j===30 ? trim : j<3 ? graphite : white;
      put(160+i,j,141+k,j>16 && j<38 && j%3>0 && d>r-1.5 && Math.abs(Math.sin(Math.atan2(i,k)*8))>.48 ? GLASS : STEEL);
    }
  }
  for(const a of [-6,6]) for(const b of [-6,6]) box(160+a,0,141+b,2,41,2,graphite);
  for(const x of [63,257]) for(const z of [119,160,201]) {
    for(const a of [-10,0,10]) for(const b of [-9,-6,0,6]) box(x+a,0,z+b,2,13-b/3,2,graphite);
    for(let k=-9;k<=9;k++) box(x-14,12-Math.floor(k/3),z+k,29,2,1,k%6===0 ? white : solar);
    for(let i=-14;i<=14;i+=7) for(let k=-9;k<=9;k++) box(x+i,14-Math.floor(k/3),z+k,1,1,1,graphite);
  }
  for(let j=0;j<74;j++) {
    const w=8-Math.floor(j/12);
    for(const a of [-1,1]) for(const b of [-1,1]) box(205+a*w,j,103+b*w,2,1,2,j%12<6?white:trim);
    if(j%12===11) box(205-w,j,103-w,2*w+2,1,2*w+2,graphite);
  }
  box(204,72,102,3,17,3,white); box(204,89,102,3,3,3,trim);
  for(let j=0;j<6;j++) for(const x of [142,178]) {
    box(x,0,177+j*14,1,4,1,graphite); box(x,4,177+j*14,1,2,1,trim);
  }
}
function cascade(trackTargets) {
  const colors = [[.87,.29,.1],[.2,.56,.77],[.85,.64,.16]];
  for (let i=0;i<3;i++) {
    const x = 108 + 45*i;
    const build = () => {
      tower(x,140,13,24,5);
      B.PX=x; B.PZ=140; B.paint=colors[i];
      for (let j=0;j<13;j++) for (let y=72;y<=74;y++) put(j,y,23,STEEL);
    };
    if (trackTargets) track(['West','Center','East'][i],.45,0,build);
    else build();
  }
}
export const SCENES = [
  { name: 'Office block', build: () => office(OX + 59, OZ + 36), spawn: [OX + 82.5, OZ + 9, OX + 82.5, OZ + 36] },
  { name: 'Tower', build: () => tower(OX + 78, OZ + 48, 24, 24, 7), spawn: [OX + 84.5, OZ + 14, OX + 84.5, OZ + 48] },
  { name: 'Domino row', build: () => { for (const ox of [40, 85, 130]) tower(OX + ox, OZ + 48, 13, 24, 6); }, spawn: [OX + 64, OZ + 10, OX + 92, OZ + 60] },
  { name: 'House', build: () => house(OX + 74, OZ + 44), spawn: [OX + 97.5, OZ + 18, OX + 97.5, OZ + 44] },
  { name: 'City', build: city, spawn: [112, 132, 150, 60], city: true, ext: 48 },
  { name: 'Metropolis', build: metropolis, spawn: [112, 132, 160, 160], city: true, ext: 70 },
  { name: 'Enemy base', build: base, spawn: [160, 300, 160, 160], ext: 48, mission: true, clear: 205, env: 'desert' },
  { name: 'Stronghold', build: stronghold, spawn: [320, 630, 320, 320], ext: 100, mission: true, clear: 300, grid: 640, env: 'desert' },
  { name: 'Last stand', build: laststand, spawn: [160, 182, 160, 300], ext: 48, mission: true, waves: true, clear: 205 },
  { name: 'Matter lab', build: matterlab, spawn: [160, 285, 160, 150], ext: 44, hose: true },   // hose: you arrive holding the matter hose
  { name: 'Outbreak', build: outbreak, spawn: [160, 182, 160, 300], ext: 48, mission: true, waves: true, zom: true, clear: 205, env: 'desert', tod: 1, mist: true },   // zom: the waves are the dead; tod: it is dusk here
  { name: 'Dead city', build: deadcity, spawn: [320, 556, 320, 300], ext: 100, mission: true, waves: true, zom: true, clear: 110, grid: 640, tod: 1, mist: true,
    zw: DWAVES, rest: 24, near: true, boss: true, lots: [DLOT, DLOTW] },   // zw: its own waves; near: they come in round you, not at the edge of the site; boss: the last wave brings the titan
  // act: an activity's site. Listed under Activities, not under Free play
  { name: 'Span', build: () => { span(0); span(1); }, spawn: [160, 96, 160, 160], ext: 48, clear: 205, act: true },
  { name: 'Undermine', build: () => undermine(same), spawn: [160, 104, 160, 160], act: true },
  { name: 'Chain reaction', build: () => depot(same), spawn: [160, 262, 160, 160], ext: 48, clear: 205, env: 'desert', act: true },
  { name: 'Controlled drop', build: () => dropzone(same), spawn: [160, 290, 160, 160], ext: 48, clear: 205, act: true },
  { name: 'Killing floor', build: killfloor, spawn: [160, 176, 160, 60], ext: 48, mission: true, waves: true, zom: true, clear: 205, env: 'desert', tod: 1, mist: true, zw: [60, 90, 120, 150], rest: 30, cash: 1500, act: true },   // cash: what you start with
  { name: 'Proving ground', build: proving, spawn: [160, 262, 160, 150], ext: 48, clear: 205, env: 'desert', act: true },
  { name: 'Volcano', build: volcano, spawn: [160, 268, 160, 110], ext: 48, clear: 205, act: true },
  { name: 'Sandbox', build: sandBuild, spawn: [160, 262, 160, 150], ext: 48, clear: 205, act: true, sand: true },   // sand: what is built here is kept
  { name: 'Moon Base', build: moonBase, spawn: [160,267,160,141], ext: 38, clear: 205, env: 'moon', gravity: 1.62, act: true },
  { name: 'Cascade', build: () => cascade(false), spawn: [160,246,160,152], ext: 40, act: true, tod: 1 },
];

export const CAMP = [
  { name: 'First contract', site: 1, brief: 'Bring the tower down. Hammer and charges only.', w: [0], can: 'EQ', stress: true, limit: 150, par: [40, 80], whole: ['Tower', .5, 0] },
  { name: 'Clean drop', site: 2, brief: 'Drop the middle tower and leave its neighbours standing.', w: [0], can: 'EQ', stress: true, limit: 180, par: [50, 100],
    build: () => [40, 85, 130].forEach((ox, k) => track(k === 1 ? 'Middle tower' : k ? 'East tower' : 'West tower', k === 1 ? .5 : 0, k === 1 ? 0 : .3, () => tower(OX + ox, OZ + 48, 13, 24, 6))) },
  { name: 'Rush job', site: 0, brief: 'Flatten the office block before the inspectors arrive.', w: [0], can: 'EQ', stress: true, limit: 240, par: [100, 170], whole: ['Office block', .5, 0] },
  { name: 'Strike', site: 6, brief: 'Fly in and destroy the bunker, the radar and the fuel depot.', w: [0, 1, 7, 8, 10], can: 'EQFZ', start: 'jet', hull: true, par: [100, 200] },
  { name: 'Rampage', site: 6, brief: 'You are the brute. Flatten the base before the clock runs out.', w: [], can: '', start: 'brute', hull: true, limit: 150, par: [25, 50] },   // a leap and a dive on each target ends it in about 15 s, so the stars are for finding that out
  { name: 'Stronghold', site: 7, brief: 'Take the fortress apart: citadel, hangars, fuel depot and radar.', w: [0, 1, 2, 7, 8, 10], can: 'EQFZH', start: 'jet', hull: true, par: [300, 480] },
  { name: 'Last stand', site: 8, brief: 'Eight waves are coming for the headquarters. Build, fight, keep it standing.', w: [0, 1, 2, 7, 8, 10], can: 'EQ', hull: true, par: [330, 420] },
  { name: 'Titan', site: 4, brief: 'Kill the titan before half the city is gone.', w: [1, 2, 3, 4, 7], can: 'F', par: [30, 50], whole: ['City', 0, .5], titan: true },   // left alone it has half the city in about a minute, so the stars are for speed inside that
  { name: 'Quarantine', site: 10, brief: 'The outpost is sealed with you inside. Eight waves of the dead. Build traps and hold out.', w: [0, 1, 8, 10], can: 'EQ', hull: true, par: [330, 420] },
  { name: 'Skyline', site: 5, brief: 'A second titan is loose in the metropolis. Kill it from the jet before the clock runs out.', w: [1, 2, 3, 4, 7], can: 'F', start: 'jet', hull: true, limit: 240, par: [90, 160], titan: true },   // no share of the city to keep: one tower falling is a sixth of it
  { name: 'The long night', site: 11, brief: 'Ten waves in a dead city. Hold out with your squad, or go north and silence the three sirens.', w: [0, 1, 2, 8, 10], can: 'EQ', hull: true, par: [600, 900], open: true },   // open: there from the start
  { name: 'Daybreak', site: 11, brief: 'Take the frame north. Break the three sirens, then kill what answers them.', w: [], can: '', start: 'brute', hull: true, par: [150, 240] },   // a steady run is about two minutes: the sirens go in a leap and a dive each, the rest is the fight
];
for (const c of CAMP) Object.assign(c, TALE[c.name]);   // the story each job carries: briefing, radio lines, what it leaves behind

// ───────────────────────── the activities list: a site, and a job where there is something to win
const AJOB = { can: 'EQ', w: [0], stress: true, act: true };
export const ACTV = [
  { name: 'Span', note: 'Six charges, one bridge', job: { ...AJOB, brief: 'Six charges, and the hammer will not swing on this job. Drop three tenths of the deck with them.', w: [], ammo: 6, limit: 150, par: [45, 90], build: () => { span(0); track('Deck', .3, 0, () => span(1)); } } },
  { name: 'Undermine', note: 'Strip it, keep the tank up', job: { ...AJOB, brief: 'Take a fifth of the tower away without dropping the water tank off its roof.', limit: 300, par: [90, 160], build: () => undermine(track) } },
  { name: 'Chain reaction', note: 'One rocket, twenty tanks', job: { ...AJOB, brief: 'One rocket. Take out half the tank farm with it. Pick your tank.', w: [1], can: '', stress: false, ammo: 1, limit: 60, par: [12, 25], build: () => depot(track) } },
  { name: 'Controlled drop', note: 'Miss the four houses', job: { ...AJOB, brief: 'Bring the high-rise down and leave the house on each side of it standing.', limit: 300, par: [100, 180], build: () => dropzone(track) } },
  { name: 'Killing floor', note: 'Four huge waves, a fortune in traps', brief: 'Four waves, the last of them a hundred and fifty strong, and fifteen hundred to spend on traps before they come.' },
  { name: 'Proving ground', note: 'One of everything to shoot', brief: 'A wall of each material, a cabin, a house, a tower, a glasshouse, fuel and cars. Nothing to win. Every weapon and machine.' },
  { name: 'Volcano', note: 'Lava over a timber village', brief: 'A lake of lava sits in the crater. Break the rim and see where it runs.' },
  { name: 'Matter lab', note: 'Sand, water, lava, fire', brief: 'A sand silo, a water tank, a crucible of lava and a hose that sprays all three.' },
  { name: 'Sandbox', note: 'Build it, break it, bring it back', brief: 'An empty lot and the builder: blocks of every material, sand, water, lava and whole buildings. Wreck what you make, and a reset stands it all back up.' },
  { name: 'Moon Base', note: 'Lunar gravity · 0.17 g', brief: 'Explore the observatory. Jump over the airlocks and watch the glass canopy fall in lunar gravity.' },
  { name: 'Cascade', note: 'Three towers · 10 second chain', job: {
    ...AJOB, brief: 'Drop all three towers. Once the first falls, you have 10 seconds to finish the chain.',
    limit: 120, par: [35,70], chain: 10, build: () => cascade(true)
  } },
];
for (const a of ACTV) { a.site = SCENES.findIndex(s => s.name === a.name); if (a.job) a.job.name = a.name; }

// ───────────────────────── skirmish: one of five sets of rules, on a site of your choosing
export const SKI = SCENES.length;   // the slot a skirmish writes its site into. Never listed
SCENES.push({ ...SCENES[4], hidden: true });
export const SKDIFF = ['Easy', 'Normal', 'Hard'], SKRIDE = ['On foot', 'Jet', 'Brute', 'Tank'];
export const SKMODES = [
  { name: 'Survival', note: 'Waves of the dead', brief: 'The dead come in waves. Outlive the last one. Build traps between them.', sites: [4, 5, 10, 11, 0, 1, 3], opts: ['squad', 'boss'] },
  { name: 'Titan hunt', note: 'Kill it on the clock', brief: 'A titan is loose. Kill it before the clock runs out. Every weapon and machine is yours.', sites: [4, 5, 2, 0], opts: [], timed: true },
  { name: 'Assault', note: 'Destroy every target', brief: 'Destroy every marked target, on foot or in the machine you pick.', sites: [6, 7], opts: ['ride'], timed: true },
  { name: 'Hold the line', note: 'Soldiers and tanks', brief: 'Eight waves of soldiers and tanks are coming for the headquarters. Build, fight, keep it standing.', sites: [8], opts: ['squad'] },
  { name: 'Wrecking race', note: 'Flatten it fast', brief: 'Bring the site down against the clock with the hammer, charges, rockets and guns.', sites: [1, 0, 2, 3], opts: [], timed: true },
  { name: 'All-out war', note: 'Two armies, the same health', brief: 'Two armies, and nobody is tougher than anybody else: two rounds to the body put down any soldier on the field, you included, and one to the head. When you fall you carry on as the nearest of your side. Reserves come in from each end until there are none. It ends when one side has nobody left.', sites: [4, 5, 2, 3, 0], opts: ['army'], timed: true, war: true },
];
export function skSetup(k) {   // write the chosen site into the skirmish slot under the chosen rules; returns the job that goes with it, or null where the site's own waves are the whole game
  k.mode = SKMODES[k.mode] ? k.mode | 0 : 0; const m = SKMODES[k.mode];
  if (!m.sites.includes(k.site)) k.site = m.sites[0]; k.diff = k.diff === 0 || k.diff === 2 ? k.diff : 1; k.squad = k.squad === 0 || k.squad === 6 ? k.squad : 3; k.ride = k.ride > 0 && k.ride < 4 ? k.ride | 0 : 0; k.boss = k.boss ? 1 : 0; k.army = k.army === 24 || k.army === 120 ? k.army : 60;
  const base = SCENES[k.site], d = k.diff, sc = { ...base, hidden: true, dmg: [.6, 1, 1.6][d] }, job = { name: m.name, brief: m.brief, w: [0, 1, 2, 3, 4, 5, 6, 8, 10], can: 'EQTGFHZ', hull: true, sk: true };
  const squad = () => {   // the squad forms up a few steps behind where you start. The dead city brings its own
    if (k.site === 11 || !m.opts.includes('squad')) return;
    const s = base.spawn, l = Math.hypot(s[2] - s[0], s[3] - s[1]) || 1, bx = (s[0] - s[2]) / l, bz = (s[1] - s[3]) / l, lim = v => Math.max(6, Math.min(W.NX - 6, v));
    for (let i = 0; i < k.squad; i++) { const side = (i % 3 - 1) * 7, back = 5 + (i / 3 | 0) * 6; hooks.addMate(lim(s[0] + bx * back + bz * side) * VS, lim(s[1] + bz * back - bx * side) * VS, false); }
  };
  SCENES[SKI] = sc; sc.build = () => { base.build(); squad(); };
  if (k.mode === 0) { Object.assign(sc, { mission: true, waves: true, zom: true, zw: (base.zw || ZWAVES).map(n => Math.round(n * [.6, 1, 1.5][d])), boss: !!k.boss, near: (base.grid || 320) > 320, rest: base.rest || 20, mist: true, tod: base.tod ?? 1 }); return null; }
  if (k.mode === 1) return Object.assign(job, { titan: true, limit: [330, 240, 160][d] });
  if (k.mode === 2) return Object.assign(job, { start: ['foot', 'jet', 'brute', 'tank'][k.ride] });
  if (k.mode === 3) return null;
  if (m.war) {   // two sides at opposite ends of the site. Harder is more of them, never tougher ones
    sc.dmg = 1; sc.build = () => {
      base.build(); const Wm = W.NX * VS, Zm = W.NZ * VS, top = W.yUse * VS, free = (x, z) => { for (let y = .35; y < top; y += VS) if (solidW(x, y, z)) return false; for (let a = -.3; a < .31; a += .1) for (let b = -.3; b < .31; b += .1) if (solidW(x + a, .35, z + b) || solidW(x + a, 1, z + b) || solidW(x + a, 1.7, z + b)) return false; return true; };   // open ground with nothing at all over it, and room for you to stand: a room indoors, or a place astride a thin wall, is neither
      const line = z0 => { const P = []; for (let t = 0; t < 3000 && P.length < 60; t++) { const x = Wm / 2 + (Math.random() - .5) * Math.min(Wm - 12, 52), z = z0 + (Math.random() - .5) * 9; if (free(x, z)) P.push([x, z]); } return P; };
      const mine = line(Zm - 8), theirs = line(8), foe = Math.round(k.army * [.75, 1, 1.3][d]);   // thirty of each side on the field at most: the rest wait at their end and come in as others fall
      for (const p of mine.slice(0, Math.min(k.army, 30) - 1)) hooks.addMate(p[0], p[1], false); for (const p of theirs.slice(0, Math.min(foe, 30))) hooks.addSoldier(p[0], p[1]);
      sc.warB = mine; sc.warR = theirs; sc.warN = [k.army, foe];
      const open = (x, z) => { const ux = Wm / 2 - x, uz = Zm / 2 - z, l = Math.hypot(ux, uz) || 1; let d = 0; while (d < 30 && !solidW(x + ux / l * d, 1.3, z + uz / l * d)) d++; return d; };   // how far you can see towards the middle from here
      let px = Wm / 2, pz = Zm - 8, far = -1; for (let t = 0; t < 160; t++) { const x = Wm / 2 + (Math.random() - .5) * 30, z = Zm - 8 + (Math.random() - .5) * 9, c = free(x, z) ? open(x, z) : -1; if (c > far) { far = c; px = x; pz = z; } }   // you start where a street runs on ahead, not facing a wall
      sc.spawn = [px / VS, pz / VS, W.NX / 2, W.NZ / 2];
    };
    return Object.assign(job, { war: true, w: [10, 8, 1, 0], can: 'EQ' });
  }
  return Object.assign(job, { w: [0, 1, 8, 10], can: 'EQ', hull: false, stress: true, limit: [300, 200, 130][d], whole: [base.name, [.5, .6, .7][d], 0] });
}

export function stressAllowed() { return Boolean(mission.on && mission.c && mission.c.stress); }
