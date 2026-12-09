// Loose matter for the demolition engine: sand, water and lava that fall, flow and react, and fire that spreads
// through timber. It lives in the same voxel grid as the buildings, so it lands on floors, piles against walls and
// pours through holes, and the engine's solver treats it the way it treats rubble: it can prop up what sits on it and
// carries nothing sideways.
//
// Only cells that are awake are stepped. A grain is awake while it is moving; it goes to sleep when it cannot move,
// and wakes again when a cell beside or below it opens. So a settled pile costs nothing, however large.
//
// The engine hands in what this needs (E): ids {SAND, WATER, LAVA, WOOD, FUEL, CONC}, NY, VS, grid() -> {mat, NX, NZ},
// addVox(i, m, hp, r, g, b), delVox(i), moveVox(i, j), swapVox(i, j), tint(i, r, g, b), burnOut(i), unsettle(i),
// fx(x, y, z, vx, vy, vz, size, life, heat, up). Nothing here touches three.js or the page.
export function createMatter(E) {
  const { SAND, WATER, LAVA, WOOD, FUEL, CONC } = E.ids, NY = E.NY, VS = E.VS;
  const HZ = 40, LIMIT = 9000, DX = [1, -1, 0, 0], DZ = [0, 0, 1, -1], rnd = Math.random;
  let mat, NX = 0, NZ = 0, NXZ = 0, OFF = [0, 0, 0, 0], flag = new Uint8Array(0), next = [], acc = 0, facc = 0, tickN = 0, loose = 0;
  const burn = new Map();   // burning timber: cell -> seconds left

  function sync() {
    const g = E.grid(); mat = g.mat;
    if (g.NX !== NX || g.NZ !== NZ) { NX = g.NX; NZ = g.NZ; NXZ = NX * NZ; OFF = [1, -1, NX, -NX]; next.length = 0; burn.clear(); flag.fill(0); }
    if (flag.length < (NXZ * NY >> 3) + 1) flag = new Uint8Array((NXZ * NY >> 3) + 1);
  }
  const isLoose = m => m === SAND || m === WATER || m === LAVA;
  function wake(i) { const b = i >> 3, m = 1 << (i & 7); if (flag[b] & m) return; flag[b] |= m; next.push(i); }
  function opened(i) {   // cell i has just emptied: whatever loose matter could now move into it wakes
    if (!loose) return;
    const up = i + NXZ;
    if (up < mat.length) { if (isLoose(mat[up])) wake(up); for (let k = 0; k < 4; k++) if (isLoose(mat[up + OFF[k]])) wake(up + OFF[k]); }
    for (let k = 0; k < 4; k++) { const n = i + OFF[k]; if (n >= 0 && isLoose(mat[n])) wake(n); }
  }
  function go(i, j) { const above = i + NXZ; E.moveVox(i, j); if (above < mat.length && mat[above] && !isLoose(mat[above])) E.unsettle(i); opened(i); wake(j); }
  const pos = (i, o) => { o[0] = (i % NX + .5) * VS; o[1] = (((i / NXZ) | 0) + .5) * VS; o[2] = (((i / NX) | 0) % NZ + .5) * VS; return o; }, P = [0, 0, 0];
  function steam(i) { pos(i, P); for (let k = 0; k < 3; k++) E.fx(P[0], P[1], P[2], (rnd() - .5) * 1.5, 1.5 + rnd() * 2, (rnd() - .5) * 1.5, 1.2 + rnd(), 1.1, .12, 1.4); }

  // lava meets water: the water goes up as steam and the lava sets into stone, which is structure from then on
  function quench(lava, water) {
    steam(water); E.delVox(water); opened(water);
    const v = .16 + rnd() * .08; E.delVox(lava); E.addVox(lava, CONC, 100, v, v * .96, v * 1.05); opened(lava);
  }
  function fallOrSlide(i, x, z) {   // straight down, or down one of the four slopes; true if it moved
    if (i < NXZ) return false;
    const d = i - NXZ;
    if (!mat[d]) { go(i, d); return true; }
    const s0 = (rnd() * 4) | 0;
    for (let k = 0; k < 4; k++) {
      const q = (s0 + k) & 3, ax = x + DX[q], az = z + DZ[q]; if (ax < 1 || az < 1 || ax > NX - 2 || az > NZ - 2) continue;
      const s = i + OFF[q]; if (!mat[s] && !mat[s - NXZ]) { go(i, s - NXZ); return true; }
    }
    return false;
  }
  function sand(i) {
    const x = i % NX, z = ((i / NX) | 0) % NZ;
    if (fallOrSlide(i, x, z)) return;
    if (i >= NXZ && mat[i - NXZ] === WATER && (tickN & 1)) { E.swapVox(i, i - NXZ); wake(i); wake(i - NXZ); opened(i); }   // sand sinks through water
  }
  function liquid(i, m) {
    const x = i % NX, z = ((i / NX) | 0) % NZ;
    for (let k = 0; k < 6; k++) {   // reactions with what it touches
      const n = k < 4 ? i + OFF[k] : k === 4 ? i - NXZ : i + NXZ; if (n < 0 || n >= mat.length) continue; const mn = mat[n];
      if (m === LAVA) { if (mn === WATER) { quench(i, n); return; } if (mn === WOOD) ignite(n); else if (mn === FUEL) E.burnOut(n); }
      else if (mn === LAVA) { quench(n, i); return; }
    }
    if (m === LAVA && tickN % 3) { wake(i); return; }   // lava is slow
    if (fallOrSlide(i, x, z)) return;
    // Sideways: only where it can then drop, or when it is lying on its own kind, or has its own kind on top of it. So a
    // heap of liquid runs out into a pool one cell deep, and a pool one cell deep on the ground lies still.
    const up = i + NXZ, afloat = i >= NXZ && mat[i - NXZ] === m, pressed = up < mat.length && mat[up] === m, s0 = (rnd() * 4) | 0;
    for (let k = 0; k < 4; k++) {
      const q = (s0 + k) & 3, ax = x + DX[q], az = z + DZ[q]; if (ax < 1 || az < 1 || ax > NX - 2 || az > NZ - 2) continue;
      const s = i + OFF[q]; if (mat[s]) continue;
      const drop = s >= NXZ && !mat[s - NXZ]; if (!drop && !afloat && !pressed) continue;
      E.moveVox(i, s); if (up < mat.length && isLoose(mat[up])) wake(up);
      for (let j = 0; j < 4; j++) if (mat[i + OFF[j]] === m) wake(i + OFF[j]);   // its neighbours may follow
      if (drop || rnd() > .1) wake(s); return;                                   // a little is lost each step, so a surface comes to rest
    }
  }
  function sub() {
    tickN++; if (!next.length) return;
    const list = Int32Array.from(next).sort(); next = [];   // lowest first, so a column falls as one
    let n = list.length; if (n > LIMIT) { for (let k = LIMIT; k < n; k++) next.push(list[k]); n = LIMIT; }
    for (let k = 0; k < n; k++) {
      const i = list[k]; flag[i >> 3] &= ~(1 << (i & 7)); const m = mat[i];
      if (m === SAND) sand(i); else if (m === WATER || m === LAVA) liquid(i, m);
    }
  }

  function ignite(i) { if (mat[i] !== WOOD || burn.has(i) || burn.size > 2500) return; burn.set(i, 2.2 + rnd() * 3); E.tint(i, 1.7, .5 + rnd() * .3, .1); }
  function fireStep() {   // ten times a second: flames, spread to timber, set off fuel, go out under water, burn through
    const lit = [];
    for (const [i, t] of burn) {
      if (mat[i] !== WOOD) { burn.delete(i); continue; }
      let out = false;
      for (let k = 0; k < 6 && !out; k++) {
        const n = k < 4 ? i + OFF[k] : k === 4 ? i - NXZ : i + NXZ; if (n < 0 || n >= mat.length) continue; const mn = mat[n];
        if (mn === WATER) { steam(n); E.delVox(n); opened(n); E.tint(i, .1, .09, .08); out = true; }
        else if (mn === WOOD) { if (rnd() < .1) lit.push(n); } else if (mn === FUEL) E.burnOut(n);
      }
      if (out) { burn.delete(i); continue; }
      if (rnd() < .3) { pos(i, P); E.fx(P[0], P[1] + .1, P[2], (rnd() - .5) * .6, 1.2 + rnd() * 1.6, (rnd() - .5) * .6, .5 + rnd() * .5, .5, 1, 1); }
      if (t <= .1) { burn.delete(i); E.burnOut(i); } else burn.set(i, t - .1);
    }
    for (const n of lit) ignite(n);
  }

  const COL = [() => { const v = .82 + rnd() * .3; return [.78 * v, .6 * v, .34 * v]; }, () => [.03, .15 + rnd() * .06, .52 + rnd() * .12], () => [1.7, .3 + rnd() * .2, .04]];
  return {
    kinds: ['Sand', 'Water', 'Lava', 'Torch'],
    step(dt) {
      if (!loose && !burn.size) return; sync();
      acc = Math.min(acc + dt, 3 / HZ); while (acc >= 1 / HZ) { acc -= 1 / HZ; sub(); }
      if (burn.size) { facc += dt; if (facc >= .1) { facc = 0; fireStep(); } }
    },
    pour(kind, wx, wy, wz, n) {   // n grains of a kind (0 sand, 1 water, 2 lava) appear round a point and fall from there
      sync(); const m = [SAND, WATER, LAVA][kind], cx = Math.floor(wx / VS), cy = Math.floor(wy / VS), cz = Math.floor(wz / VS); let made = 0;
      for (let k = 0; k < n * 3 && made < n; k++) {
        const x = cx + ((rnd() * 3) | 0) - 1, y = cy + ((rnd() * 3) | 0), z = cz + ((rnd() * 3) | 0) - 1;
        if (x < 1 || z < 1 || x > NX - 2 || z > NZ - 2 || y < 0 || y > NY - 3) continue;
        const i = (y * NZ + z) * NX + x; if (mat[i]) continue;
        const c = COL[kind](); if (!E.addVox(i, m, kind ? 2 : 4, c[0], c[1], c[2])) return made;
        loose++; wake(i); made++;
      }
      return made;
    },
    igniteNear(wx, wy, wz, R, chance = 1) {   // set light to the timber inside a radius
      sync(); const cx = Math.floor(wx / VS), cy = Math.floor(wy / VS), cz = Math.floor(wz / VS), r = Math.ceil(R / VS), r2 = r * r; let lit = 0;
      for (let y = Math.max(0, cy - r); y <= Math.min(NY - 2, cy + r); y++) for (let z = Math.max(1, cz - r); z <= Math.min(NZ - 2, cz + r); z++) for (let x = Math.max(1, cx - r); x <= Math.min(NX - 2, cx + r); x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2 > r2) continue; const i = (y * NZ + z) * NX + x;
        if (mat[i] === WOOD && !burn.has(i) && rnd() < chance) { ignite(i); lit++; }
      }
      return lit;
    },
    fill(kind, x0, x1, y0, y1, z0, z1) {   // a block of loose matter put in place and left asleep, for a site that starts with a full silo or tank
      sync(); const m = [SAND, WATER, LAVA][kind]; let n = 0;
      for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const i = (y * NZ + z) * NX + x; if (mat[i]) continue; const c = COL[kind](); if (E.addVox(i, m, kind ? 2 : 4, c[0], c[1], c[2])) n++; }
      loose += n; return n;
    },
    adopt(i) { sync(); if (isLoose(mat[i])) { loose++; wake(i); } },   // a grain the engine put down itself (sand thrown by a blast, landing)
    colour: kind => COL[kind](),
    opened(i) { if (loose) opened(i); },
    wake(i) { if (isLoose(mat[i])) wake(i); },
    reset() { next.length = 0; burn.clear(); flag.fill(0); loose = 0; acc = facc = 0; },
    stats: () => ({ poured: loose, awake: next.length, burning: burn.size }),
  };
}
