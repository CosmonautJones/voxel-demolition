// ───────────────────────── procedural buildings, SCENES, and CAMP definitions
import * as THREE from 'three';
import {
  VS, H, OX, OZ, AIR, CONC, BRICK, WOOD, GLASS, STEEL, FUEL,
  HP0, BRICKS, LOT, CARS, hash3,
} from './constants.js';
import { mission, lamps, hooks } from './state.js';
import { W, idx, addVox, delVox, solidW, matter } from './world.js';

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
      if (l === 6 || l === 15 || w === 0 || w === 8) { P(l, 4, w, post ? STEEL : GLASS); P(l, 5, w, post ? STEEL : GLASS); }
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
    put(x + 2, 14, z, GLASS); put(x + 2, 13, z, GLASS); lamps.push([(x + 2.5) * VS, 14 * VS, (z + .5) * VS, idx(x + 2, 14, z)]);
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
];

export const CAMP = [
  { name: 'First contract', site: 1, brief: 'Bring the tower down. Hammer and charges only.', w: [0], can: 'EQ', stress: true, limit: 150, par: [40, 80], whole: ['Tower', .5, 0] },
  { name: 'Clean drop', site: 2, brief: 'Drop the middle tower and leave its neighbours standing.', w: [0], can: 'EQ', stress: true, limit: 180, par: [50, 100],
    build: () => [40, 85, 130].forEach((ox, k) => track(k === 1 ? 'Middle tower' : k ? 'East tower' : 'West tower', k === 1 ? .5 : 0, k === 1 ? 0 : .3, () => tower(OX + ox, OZ + 48, 13, 24, 6))) },
  { name: 'Strike', site: 6, brief: 'Fly in and destroy the bunker, the radar and the fuel depot.', w: [0, 1, 7, 8, 10], can: 'EQFZ', start: 'jet', hull: true, par: [100, 200] },
  { name: 'Titan', site: 4, brief: 'Kill the titan before half the city is gone.', w: [1, 2, 3, 4, 7], can: 'F', par: [60, 120], whole: ['City', 0, .5], titan: true },
  { name: 'Rampage', site: 6, brief: 'You are the brute. Flatten the base before the clock runs out.', w: [], can: '', start: 'brute', hull: true, limit: 150, par: [70, 110] },
  { name: 'Stronghold', site: 7, brief: 'Take the fortress apart: citadel, hangars, fuel depot and radar.', w: [0, 1, 2, 7, 8, 10], can: 'EQFZH', start: 'jet', hull: true, par: [300, 480] },
  { name: 'Last stand', site: 8, brief: 'Eight waves are coming for the headquarters. Build, fight, keep it standing.', w: [0, 1, 2, 7, 8, 10], can: 'EQ', hull: true, par: [330, 420] },
];

export function stressAllowed() { return Boolean(mission.on && mission.c && mission.c.stress); }
