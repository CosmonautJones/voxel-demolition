// ───────────────────────── block models: toy soldiers, tanks, howitzers and trees, built like everything else from small cubes
import * as THREE from 'three';
import { voxGeo, VOXM } from '../fx.js';
import { TEAMS } from './config.js';

export const SS = .07;    // a soldier's block: 25 of them make a man 1.75 m tall
export const TS = .1;     // a tank's block
export const GS = .08;    // a howitzer's block

const cache = new Map();
const memo = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };

// a soldier faces +z and stands on his own origin; the legs are separate so they can swing
export function soldierGeo(team, kind) {
  return memo(`s${team}${kind}`, () => {
    const P = TEAMS[team].pal;
    const pal = [P.uni, P.dark, 0xe0b48e, P.helm, 0x2b2d30, 0x5d6b3e, P.top, 0x6b5a3e];
    const L = [
      [-3, 10, -2, 6, 2, 4, 2],            // belt
      [-3, 12, -2, 6, 7, 4, 1],            // torso
      [-5, 15, -1, 2, 4, 3, 1, 1],         // upper arms
      [-2, 19, -2, 4, 3, 4, 3],            // face
      ...kind === 'sniper' ? [
        [-3, 21, -3, 6, 1, 6, 1], [-2, 22, -3, 4, 1, 5, 1], [-2, 21, 3, 4, 1, 2, 1],   // a soft cap with a peak
        [-1, 23, -2, 2, 1, 3, 7]] : [      // its crown
        [-3, 21, -3, 6, 2, 6, 4],          // helmet
        [-2, 23, -2, 4, 1, 4, 7]],         // its crown, in the team's bright colour: it is what you see from above
      [-2, 12, -4, 4, 5, 2, 8],            // pack
    ];
    if (kind === 'sniper') L.push(
      [-4, 13, 0, 2, 2, 5, 1, 1],
      [-2, 13, 5, 1, 2, 2, 3], [1, 13, 5, 1, 2, 2, 3],
      [0, 14, -4, 1, 2, 19, 8], [0, 15, 7, 1, 1, 8, 5], [0, 16, 0, 1, 1, 5, 5], [0, 13, 2, 1, 1, 2, 5]);   // the long rifle: wooden stock, barrel, scope and grip
    else if (kind === 'rocket') L.push(
      [-5, 12, -1, 2, 3, 3, 1, 1],
      [2, 21, -7, 2, 2, 14, 6], [2, 21, -8, 2, 2, 1, 5], [2, 21, 7, 2, 2, 1, 5],   // the launcher on his right shoulder
      [3, 18, 0, 2, 3, 2, 3]);
    else L.push(
      [-4, 13, 0, 2, 2, 5, 1, 1],          // forearms brought forward
      [-2, 13, 5, 1, 2, 2, 3], [1, 13, 5, 1, 2, 2, 3],
      [0, 14, -3, 1, 2, 13, 5], [0, 13, 1, 1, 1, 3, 5]);  // rifle and magazine
    return voxGeo(SS, pal, L, 0, 0, 0);
  });
}
export function legGeo(team) {
  return memo(`l${team}`, () => voxGeo(SS, [TEAMS[team].pal.uni, TEAMS[team].pal.dark], [[-1, 0, -2, 2, 10, 3, 1], [-1, 0, -2, 2, 2, 4, 2]], 0, 10, 0));
}
export function deadGeo(team, kind) { return soldierGeo(team, kind); }

// ───────────────────────── a man in pieces: each part centred on its own origin so it tumbles about itself
const RED = 0x6e0b0b, RED2 = 0x9a1812;
const gibPal = P => [P.uni, P.dark, 0xe0b48e, P.helm, 0x2b2d30, 0x5d6b3e, P.top, 0x6b5a3e, RED, RED2];
// a body that has lost its head: the standing model with a bloody stump at the collar
export function headlessGeo(team, kind) {
  return memo(`hl${team}${kind}`, () => {
    const L = [[-3, 10, -2, 6, 2, 4, 2], [-3, 12, -2, 6, 7, 4, 1], [-5, 15, -1, 2, 4, 3, 1, 1], [-2, 12, -4, 4, 5, 2, 8], [-1, 19, -1, 2, 1, 2, 9], [-2, 18, -2, 4, 1, 4, 10]];
    if (kind === 'rocket') L.push([-5, 12, -1, 2, 3, 3, 1, 1], [2, 21, -7, 2, 2, 14, 6], [2, 21, -8, 2, 2, 1, 5], [2, 21, 7, 2, 2, 1, 5], [3, 18, 0, 2, 3, 2, 3]);
    else L.push([-4, 13, 0, 2, 2, 5, 1, 1], [-2, 13, 5, 1, 2, 2, 3], [1, 13, 5, 1, 2, 2, 3], [0, 14, -3, 1, 2, 13, 5], [0, 13, 1, 1, 1, 3, 5]);
    return voxGeo(SS, gibPal(TEAMS[team].pal), L, 0, 0, 0);
  });
}
// part: [geometry, centre in the standing man's frame (m), resting half-height (m)]
export function gibParts(team, kind) {
  return memo(`g${team}${kind}`, () => {
    const pal = gibPal(TEAMS[team].pal), part = (L, cx, cy, cz, r) => [voxGeo(SS, pal, L, cx, cy, cz), cx * SS, cy * SS, cz * SS, r];
    const out = {
      head: part([[-2, 19, -2, 4, 3, 4, 3], [-3, 21, -3, 6, 2, 6, 4], [-2, 23, -2, 4, 1, 4, 7], [-1, 18, -1, 2, 1, 2, 9]], 0, 21, 0, .16),
      torso: part([[-3, 10, -2, 6, 2, 4, 2], [-3, 12, -2, 6, 7, 4, 1], [-2, 12, -4, 4, 5, 2, 8], [-2, 19, -2, 4, 1, 4, 10], [-2, 9, -1, 4, 1, 2, 9], [-3, 15, -1, 1, 3, 3, 9], [2, 15, -1, 1, 3, 3, 9]], 0, 14.5, -1, .17),
      leg: part([[-1, 0, -2, 2, 10, 3, 1], [-1, 0, -2, 2, 2, 4, 2], [-1, 10, -2, 2, 1, 3, 9]], 0, 5.5, -.5, .09),
    };
    if (kind === 'rocket') {
      out.armL = part([[-5, 15, -1, 2, 4, 3, 1], [-5, 12, -1, 2, 3, 3, 1], [-5, 19, -1, 2, 1, 3, 9]], -4, 16, .5, .08);
      out.armR = part([[3, 15, -1, 2, 4, 3, 1], [3, 12, -1, 2, 3, 3, 1], [3, 18, 0, 2, 3, 2, 3], [3, 19, -1, 2, 1, 1, 9]], 4, 16, .5, .08);
      out.gun = part([[2, 21, -7, 2, 2, 14, 6], [2, 21, -8, 2, 2, 1, 5], [2, 21, 7, 2, 2, 1, 5]], 3, 22, 0, .08);
    } else {
      out.armL = part([[-5, 15, -1, 2, 4, 3, 1], [-4, 13, 0, 2, 2, 5, 1], [-2, 13, 5, 1, 2, 2, 3], [-5, 19, -1, 2, 1, 3, 9]], -3, 16, 2, .08);
      out.armR = part([[3, 15, -1, 2, 4, 3, 1], [2, 13, 0, 2, 2, 5, 1], [1, 13, 5, 1, 2, 2, 3], [3, 19, -1, 2, 1, 3, 9]], 3, 16, 2, .08);
      out.gun = part([[0, 14, -3, 1, 2, 13, 5], [0, 13, 1, 1, 1, 3, 5]], .5, 14.5, 3.5, .06);
    }
    return out;
  });
}

// ───────────────────────── tank: hull, turret and barrel, each its own mesh so the turret can traverse and the gun recoil
export function makeTank(team) {
  const P = TEAMS[team].pal;
  const hull = memo(`th${team}`, () => {
    const pal = [P.body, P.bodyDark, 0x2a2b2d, 0x55575b, 0x3a3c40, P.accent, 0x18191b];
    const L = [
      [-9, 2, -16, 18, 5, 32, 1], [-11, 7, -15, 22, 3, 30, 1], [-9, 6, 15, 18, 2, 2, 2], [-9, 7, -16, 18, 2, 1, 2],
      [-11, 0, -16, 4, 6, 32, 3, 1],
      [-6, 10, -14, 12, 1, 7, 2], [-9, 10, -5, 18, 1, 2, 6], [-11, 10, 13, 4, 1, 2, 7, 1],
    ];
    for (let z = -13; z <= 11; z += 6) L.push([-12, 1, z, 1, 4, 4, 4, 1]);
    return voxGeo(TS, pal, L, 0, 0, 0);
  });
  const tur = memo(`tt${team}`, () => voxGeo(TS, [P.body, P.bodyDark, P.accent, 0x18191b], [
    [-7, 0, -8, 14, 4, 15, 1], [-6, 4, -7, 12, 1, 12, 1], [-3, 0, 7, 6, 4, 3, 2], [-4, 5, -4, 4, 1, 4, 2],
    [-6, 5, 2, 12, 1, 2, 3], [-7, 1, -10, 14, 3, 2, 2], [5, 5, -7, 1, 5, 1, 4]], 0, 0, 0));
  const bar = memo(`tb${team}`, () => voxGeo(TS, [0x3a3c40, 0x1d1e20], [[-1, -1, 0, 2, 2, 22, 1], [-2, -2, 20, 4, 4, 3, 2]], 0, 0, 0));
  const g = new THREE.Group(), hm = new THREE.Mesh(hull, VOXM), turret = new THREE.Group(), tm = new THREE.Mesh(tur, VOXM), barrel = new THREE.Mesh(bar, VOXM);
  turret.position.set(0, 1, -.1); barrel.position.set(0, .2, .9);
  for (const m of [hm, tm, barrel]) { m.castShadow = true; m.receiveShadow = true; }
  turret.add(tm, barrel); g.add(hm, turret);
  return { g, turret, barrel, hull: hm };
}

// ───────────────────────── towed howitzer with two crew
export function makeGun(team) {
  const P = TEAMS[team].pal;
  const body = memo(`gh${team}`, () => voxGeo(GS, [0x5e6a45, 0x3b432b, 0x222325, 0x4a4d52, P.top], [
    [-11, 0, -4, 2, 8, 8, 3, 1], [-9, 3, -1, 18, 2, 2, 2], [-4, 3, -6, 8, 4, 12, 1], [-8, 4, 3, 16, 9, 1, 1], [-8, 13, 3, 16, 1, 1, 5],
    [-5, 2, -21, 2, 2, 15, 1, 1], [-8, 1, -28, 3, 2, 8, 1, 1], [-9, 0, -30, 4, 3, 1, 2, 1]], 0, 0, 0));
  const bar = memo(`gb${team}`, () => voxGeo(GS, [0x4a4d52, 0x2a2c2f, 0x5e6a45], [[-1, -1, -6, 2, 2, 30, 1], [-2, -2, -9, 4, 4, 4, 2], [-1, 1, -4, 2, 1, 16, 3], [-2, -2, 22, 4, 3, 2, 2]], 0, 0, 0));
  const g = new THREE.Group(), bm = new THREE.Mesh(body, VOXM), pivot = new THREE.Group(), barrel = new THREE.Mesh(bar, VOXM);
  pivot.position.set(0, .72, .1); pivot.add(barrel); g.add(bm, pivot);
  const crew = [];
  for (const [x, z, a] of [[-1.1, -1.4, .5], [1.0, -1.9, -.3]]) {
    const c = new THREE.Group(), b = new THREE.Mesh(soldierGeo(team, 'rifle'), VOXM), l1 = new THREE.Mesh(legGeo(team), VOXM), l2 = new THREE.Mesh(legGeo(team), VOXM);
    l1.position.set(-.1, .7, 0); l2.position.set(.1, .7, 0); c.add(b, l1, l2); c.position.set(x, 0, z); c.rotation.y = a; g.add(c); crew.push(c);
  }
  g.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return { g, pivot, barrel, crew };
}

// ───────────────────────── scenery that is not part of the battle: trees beyond the edge of the board
export function treeGeo(v) {
  return memo(`tr${v}`, () => {
    const leaf = [[0x4f7f3a, 0x3e6b2f, 0x2f5a27, 0x6b6a35], [0x5d8d3f, 0x467838, 0x365f2b, 0x6b5a35], [0x3f6f45, 0x305d39, 0x244b2d, 0x5c4a30]][v % 3];
    const L = [[-1, 0, -1, 2, 6, 2, 4]];
    if (v % 3 === 2) for (let k = 0; k < 5; k++) { const w = 7 - k * 1.4 | 0; L.push([-w, 3 + k * 3, -w, 2 * w, 3, 2 * w, 1 + (k & 1)]); }   // a fir
    else { L.push([-4, 5, -4, 8, 6, 8, 1], [-5, 6, -3, 10, 4, 6, 2], [-3, 6, -5, 6, 4, 10, 2], [-3, 11, -3, 6, 2, 6, 3], [-2, 4, -2, 4, 2, 4, 3]); }
    return voxGeo(.3, leaf, L, 0, 0, 0);
  });
}
