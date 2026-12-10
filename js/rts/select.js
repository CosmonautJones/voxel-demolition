// ───────────────────────── drag-select: a box dragged on the screen takes the squads with a man inside it, of the
// side with more squads in it (blue on a tie). Formations: where each squad of a group goes for one map click.
import * as THREE from 'three';
import { camera } from '../render.js';
import { units } from './units.js';

const v = new THREE.Vector3();
export function boxSelect(x0, y0, x1, y1) {
  const [ax, bx] = x0 < x1 ? [x0, x1] : [x1, x0], [ay, by] = y0 < y1 ? [y0, y1] : [y1, y0];
  const got = [new Set(), new Set()];
  for (const u of units) if (u.alive) {
    v.set(u.x, u.y + .6, u.z).project(camera); if (v.z > 1) continue;
    const sx = (v.x + 1) / 2 * innerWidth, sy = (1 - v.y) / 2 * innerHeight;
    if (sx >= ax && sx <= bx && sy >= ay && sy <= by) got[u.team].add(u.grp);
  }
  return [...got[got[1].size > got[0].size ? 1 : 0]];
}

// one point per squad for a group sent to (x, z). from: each squad's start (its last point, else where it stands).
// line: 4 m apart across the leg from the group's centre, squads kept on their own side of it so paths don't cross;
// column: the same point for all, the nearest first. Returns [{ i, x, z, rank }] with i the index into from.
export function formation(from, x, z, form) {
  const n = from.length, cx = from.reduce((s, p) => s + p[0], 0) / n, cz = from.reduce((s, p) => s + p[1], 0) / n;
  let dx = x - cx, dz = z - cz; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
  const px = -dz, pz = dx;   // across the march
  if (form === 'column') {
    return from.map((p, i) => ({ i, d: Math.hypot(p[0] - x, p[1] - z) })).sort((a, b) => a.d - b.d).map((o, rank) => ({ i: o.i, x, z, rank }));
  }
  return from.map((p, i) => ({ i, s: (p[0] - cx) * px + (p[1] - cz) * pz })).sort((a, b) => a.s - b.s)
    .map((o, k) => { const off = (k - (n - 1) / 2) * 4; return { i: o.i, x: x + px * off, z: z + pz * off, rank: 0 }; });
}
