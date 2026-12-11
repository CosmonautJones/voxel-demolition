// Test players for the campaign: each plays a job with what a player has (view angles to aim, the fire, bomb, roll,
// leap, dive and build-free commands, keys to move) and reports the result. They are not part of the game.
// Use: serve the folder, open the game, and in the console run
//   await import('./tests/players.js'); __run([() => __strike(3)]); then __read() until it says DONE.
// The loop steps the game itself with DEMO.tick, so it also runs in a hidden tab, and it yields with messages, not
// timers, which a hidden tab slows down. Jobs are numbered from 0 here.
//   __ring(0..2)  __through(2)   charges round or through a building        (First contract, Clean drop, Rush job)
//   __strike(3 | 5, { roll })    the jet jobs                                  (Strike, Stronghold)
//   __stomp(4)                   the war machine, leap and dive               (Rampage)
//   __defend(6, { hunt: true, rk: 1.5, guard: true, away: 11 })               (Last stand; lost 17 runs of 17 on 2026-12-11)
//   __defend(8, { rk: 1.5 })     __defend(10, { rk: 2 })                      (Quarantine, The long night)
//   __titan(weapon, part)  __sky()  __dawn()                                  (Titan, Skyline, Daybreak)
//   __day()                      Daybreak's titan fight alone: sirens and the dead are cleared by test hooks
import * as UI from '../js/ui.js';
import * as ST from '../js/state.js';
import * as MS from '../js/mission.js';
import * as VH from '../js/vehicles.js';
import * as V from 'three';
const yieldMsg = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); }), wait = async ms => { const t0 = performance.now(); do { await yieldMsg(); } while (performance.now() - t0 < ms); },   /* no timers: a hidden page's chained timers are slowed to one a second and then one a minute; messages are not */
  wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), S = ST.S, keys = ST.keys, dt = 1 / 60, v = new V.Vector3(), v2 = new V.Vector3();
const partPos = (P, o) => { o.set(0, P.cy, 0); return P.g.localToWorld(o); };
const parts = T => T.head ? 'h' + T.head.n + ' t' + T.torso.n + ' l' + T.legL.n + '/' + T.legR.n : 'not built';   // on a page where no titan has risen yet it has no parts
async function open(mi) { DEMO.set({ cine: false }); DEMO.setMission(mi); await wait(900); document.querySelector('#go').click(); await wait(300); }

// Titan (job 8), on foot with one weapon aimed at one part
window.__titan = async (weapon, part, opt = {}) => {
  await open(7); const M = DEMO.mission, T = DEMO.titan, pl = DEMO.pl; let t = 0, n = 0, hold = 0; S.weapon = weapon;
  while (!M.over && t < 120) {
    if (T.on && S.mode === 'foot') { partPos(T[part], v); const dx = v.x - pl.x, dz = v.z - pl.z, dy = v.y - (pl.y + 1.6), h = Math.hypot(dx, dz); pl.yaw = Math.atan2(-dx, -dz); pl.pitch = Math.atan2(dy, h); if (opt.strafe) { keys.KeyA = true; keys.KeyS = h < 30; keys.KeyW = h > 60; }
      if (t > 2 && (hold -= dt) <= 0) { S.weapon = weapon; UI.press(0); hold = opt.react ?? .35; } }
    DEMO.tick(dt); t += dt; if (weapon !== 7 && weapon !== 4) S.firing = false; if (!(++n % 600)) await wait(0);
  }
  for (const k in keys) keys[k] = false; S.firing = false;
  return ['titan', 'w' + weapon, part, opt.strafe ? 'strafe' : 'still', M.win ? 'WIN' : 'lost', M.t.toFixed(1), 'hp ' + T.hp, 'city ' + Math.round(M.targets[0].pct * 100), parts(T)].join(' ');
};

// Skyline (job 10): flies the jet at the titan and fires, breaks away, comes round; on foot after a crash it uses rockets
window.__sky = async (part = 'head') => {
  await open(9); const M = DEMO.mission, T = DEMO.titan, pl = DEMO.pl, J = VH.jet; let t = 0, n = 0, state = 0, brk = 0, hold = 0, downAt = -1, passes = 0;
  while (!M.over && t < 260) {
    if (T.on) { partPos(T[part], v);
      if (S.mode === 'jet') { const q = J.pos, dx = v.x - q.x, dz = v.z - q.z, dy = v.y - q.y, h = Math.hypot(dx, dz), want = Math.atan2(-dx, -dz);
        if (state === 0) { pl.yaw = want; pl.pitch = Math.max(-.6, Math.atan2(dy, h)); S.firing = h < 330 && Math.abs(wrap(J.yaw - want)) < .1; if (h < 120) { state = 1; brk = want + 1.3; passes++; } }
        else { S.firing = false; pl.yaw = h > 200 ? brk + .6 : brk; pl.pitch = q.y < 85 ? .45 : 0; if (h > 360) state = 0; }
      } else if (S.mode === 'foot') { if (downAt < 0) downAt = t; S.firing = false; const dx = v.x - pl.x, dz = v.z - pl.z, dy = v.y - (pl.y + 1.6), h = Math.hypot(dx, dz); pl.yaw = Math.atan2(-dx, -dz); pl.pitch = Math.atan2(dy, h); if ((hold -= dt) <= 0) { S.weapon = 1; UI.press(0); hold = .35; } }
    }
    DEMO.tick(dt); t += dt; if (S.mode === 'foot') S.firing = false; if (!(++n % 600)) await wait(0);
  }
  S.firing = false;
  return ['sky', part, M.win ? 'WIN' : 'lost', M.t.toFixed(1), 'hp ' + T.hp, 'passes ' + passes, 'jet down at ' + downAt.toFixed(0), 'hero ' + Math.round(DEMO.hero.hp), parts(T)].join(' ');
};

// Daybreak (job 12): sirens broken and the dead cleared by test hooks, then the war machine walks up to the nearer leg and punches it
window.__day = async (opt = {}) => {
  await open(11); const M = DEMO.mission, T = DEMO.titan, pl = DEMO.pl; let t = 0, n = 0, born = -1, presses = 0, minHp = 100;
  while (!M.over && t < (opt.max || 200)) {
    if (!(n % 60)) { if (t < 20) for (const tg of M.targets) if (!tg.done) for (const y of [1.5, 4, 7, 10]) DEMO.explode(tg.cx, y, tg.cz, 2.2); for (let i = MS.getNpcN() - 1; i >= 0; i--) { const q = DEMO.npc()[i]; if (q) DEMO.npcKill(i, q.x, q.z, 1, 3, q.x, 1.6, q.z); } }
    if (T.on) { if (born < 0) born = t; const A = T.legL, B = T.legR; partPos(A, v); partPos(B, v2); const P = (!B.n || (A.n && Math.hypot(v.x - pl.x, v.z - pl.z) < Math.hypot(v2.x - pl.x, v2.z - pl.z))) ? v : v2; const dx = P.x - pl.x, dz = P.z - pl.z, dy = P.y - (pl.y + 5.6), h = Math.hypot(dx, dz); pl.yaw = Math.atan2(-dx, -dz); pl.pitch = Math.atan2(dy, h); keys.KeyW = h > 4.5; if (h < 8) { UI.press(0); presses++; } }
    DEMO.tick(dt); t += dt; n++; if (DEMO.hero.hp < minHp) minHp = DEMO.hero.hp; if (!(n % 600)) await wait(0);
  }
  keys.KeyW = false; S.firing = false;
  return ['daybreak', M.win ? 'WIN' : (M.over ? 'LOST' : 'timeout'), 't ' + M.t.toFixed(1), 'titan at ' + born.toFixed(0), 'fight ' + (t - born).toFixed(0) + ' s', 'hp ' + T.hp, 'hero min ' + Math.round(minHp), parts(T)].join(' ');
};

window.__run = async list => { window.__out = []; window.__done = false; for (const f of list) { try { window.__out.push(await f()); } catch (e) { window.__out.push('TEST PLAYER CRASHED: ' + e.message); } await wait(50); } window.__done = true; };
window.__read = () => (window.__done ? 'DONE\n' : 'running: job t=' + DEMO.mission.t.toFixed(0) + ' titan hp ' + DEMO.titan.hp + '\n') + window.__out.join('\n');

// Jobs 1 to 3 and the like: runs a ring round a target's footprint, plants charges with the E key at two heights at each stop, backs off, presses Q; again if it still stands
window.__ring = async (mi, ti = 0, opt = {}) => {
  await open(mi); const WM = await import('../js/world.js'), Wd = WM.W, M = DEMO.mission, pl = DEMO.pl, VS = DEMO.VS;
  if (!UI.active()) S.freeLook = true;
  const tg = M.targets[ti]; let x0 = 1e9, x1 = -1, z0 = 1e9, z1 = -1; for (const c of tg.cells) { const x = c % Wd.NX, z = ((c / Wd.NX) | 0) % Wd.NZ; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  x0 *= VS; x1 = (x1 + 1) * VS; z0 *= VS; z1 = (z1 + 1) * VS; const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, off = opt.off ?? 1.6, per = opt.per ?? 3;
  const stops = []; const side = (ax, az, bx, bz, nx, nz) => { const L = Math.hypot(bx - ax, bz - az), k = Math.max(1, Math.round(L / per)); for (let i = 0; i < k; i++) { const u = (i + .5) / k; stops.push([ax + (bx - ax) * u + nx * off, az + (bz - az) * u + nz * off, -nx, -nz]); } };
  side(x0, z0, x1, z0, 0, -1); side(x1, z0, x1, z1, 1, 0); side(x1, z1, x0, z1, 0, 1); side(x0, z1, x0, z0, -1, 0);
  // start at the stop nearest the player
  let s0 = 0, bd = 1e9; stops.forEach((p, i) => { const d = Math.hypot(p[0] - pl.x, p[1] - pl.z); if (d < bd) { bd = d; s0 = i; } });
  let t = 0, n = 0, planted = 0, rings = 0; const log = [], pause = opt.pause ?? .45;
  const step = async () => { DEMO.tick(dt); t += dt; if (!(++n % 600)) await wait(0); };
  const goto = async (x, z, lim = 20) => { const t0 = t; keys.KeyW = keys.ShiftLeft = true; while (!M.over && t - t0 < lim) { const dx = x - pl.x, dz = z - pl.z; if (Math.hypot(dx, dz) < .7) break; pl.yaw = Math.atan2(-dx, -dz); pl.pitch = 0; await step(); } keys.KeyW = keys.ShiftLeft = false; };
  const idle = async s => { const t0 = t; while (!M.over && t - t0 < s) await step(); };
  while (!M.over && rings < (opt.rings ?? 3) && t < 300) {
    for (let k = 0; k < stops.length && !M.over; k++) { const p = stops[(s0 + k) % stops.length]; await goto(p[0], p[1]); pl.yaw = Math.atan2(-p[2], -p[3]); for (const pitch of [-.1, -.75]) { pl.pitch = pitch; await idle(pause); UI.command('KeyE'); planted++; } }
    const far = stops[(s0 + stops.length - 1) % stops.length]; await goto(far[0] - far[2] * 9, far[1] - far[3] * 9, 4);
    UI.command('KeyQ'); const tq = M.t; let last = -1, calm = 0; while (!M.over && calm < 4 && M.t - tq < 25) { await idle(.5); if (Math.abs(tg.pct - last) < .002) calm += .5; else calm = 0; last = tg.pct; }
    log.push('ring ' + (++rings) + ': fired at ' + tq.toFixed(0) + ' s, ' + Math.round(tg.pct * 100) + '% down by ' + M.t.toFixed(0) + ' s');
  }
  for (const k in keys) keys[k] = false; await idle(8);
  return ['job ' + (mi + 1), M.win ? 'WIN' : (M.over ? 'LOST' : 'not finished'), 'at ' + M.t.toFixed(1) + ' s', 'charges ' + planted, 'targets ' + M.targets.map(q => q.name + ' ' + Math.round(q.pct * 100) + '%').join(', '), 'box ' + [x1 - x0, z1 - z0].map(q => q.toFixed(0)).join('x') + ' m, ' + stops.length + ' stops', log.join('; '), document.getElementById('res').innerText.replace(/\s+/g, ' ').slice(0, 70)].join(' | ');
};

// Goes through a building along its long axis: walks, hammers a way through whatever stops it, plants a charge to each side every couple of metres, comes out the far end and fires
window.__through = async (mi, ti = 0, opt = {}) => {
  await open(mi); const WM = await import('../js/world.js'), Wd = WM.W, M = DEMO.mission, pl = DEMO.pl, VS = DEMO.VS;
  if (!UI.active()) S.freeLook = true;
  const tg = M.targets[ti]; let x0 = 1e9, x1 = -1, z0 = 1e9, z1 = -1; for (const c of tg.cells) { const x = c % Wd.NX, z = ((c / Wd.NX) | 0) % Wd.NZ; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  x0 *= VS; x1 = (x1 + 1) * VS; z0 *= VS; z1 = (z1 + 1) * VS; const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, alongX = x1 - x0 >= z1 - z0;
  let t = 0, n = 0, planted = 0, swings = 0; const log = [];
  const step = async () => { DEMO.tick(dt); t += dt; if (!(++n % 600)) await wait(0); };
  const idle = async s => { const t0 = t; while (!M.over && t - t0 < s) await step(); };
  const goto = async (x, z, lim = 20) => { const t0 = t; keys.KeyW = keys.ShiftLeft = true; while (!M.over && t - t0 < lim) { const dx = x - pl.x, dz = z - pl.z; if (Math.hypot(dx, dz) < .7) break; pl.yaw = Math.atan2(-dx, -dz); pl.pitch = 0; await step(); } keys.KeyW = keys.ShiftLeft = false; };
  const lanes = opt.lanes || [0];
  for (let li = 0; li < lanes.length && !M.over; li++) {
    const o = lanes[li], fwd = li % 2 === 0, a = alongX ? [fwd ? x0 - 1.6 : x1 + 1.6, cz + o] : [cx + o, fwd ? z0 - 1.6 : z1 + 1.6], b = alongX ? [fwd ? x1 + 1.6 : x0 - 1.6, cz + o] : [cx + o, fwd ? z1 + 1.6 : z0 - 1.6];
    await goto(a[0], a[1], 25); const want = Math.atan2(-(b[0] - a[0]), -(b[1] - a[1])); let mark = 0, lastX = pl.x, lastZ = pl.z, stuckT = 0; const t0 = t;
    while (!M.over && t - t0 < (opt.laneMax || 45)) {
      const left = Math.hypot(b[0] - pl.x, b[1] - pl.z); if (left < .8) break;
      pl.yaw = Math.atan2(-(b[0] - pl.x), -(b[1] - pl.z)); pl.pitch = 0; keys.KeyW = true; await idle(.25);
      const moved = Math.hypot(pl.x - lastX, pl.z - lastZ); lastX = pl.x; lastZ = pl.z;
      if (moved < .25) { keys.KeyW = false; S.weapon = 0; S.power = 4; for (const p of [.25, -.2, -.65]) { pl.yaw = want; pl.pitch = p; UI.press(0); swings++; await idle(.34); } if ((stuckT += 1) > 3) { keys.Space = true; await idle(.1); keys.Space = false; } } else stuckT = 0;
      const gone = Math.hypot(pl.x - a[0], pl.z - a[1]);
      if (gone - mark > (opt.every || 2.2)) { mark = gone; keys.KeyW = false; for (const sgn of [1, -1]) { pl.yaw = want + sgn * Math.PI / 2; pl.pitch = -.45; await idle(.3); const c0 = DEMO.stats().charges; UI.command('KeyE'); planted++; } }
    }
    keys.KeyW = false; log.push('lane ' + (li + 1) + ' took ' + (t - t0).toFixed(0) + ' s');
  }
  const out = alongX ? [pl.x + (pl.x > cx ? 9 : -9), pl.z] : [pl.x, pl.z + (pl.z > cz ? 9 : -9)]; await goto(out[0], out[1], 5);
  UI.command('KeyQ'); const tq = M.t; let last = -1, calm = 0; while (!M.over && calm < 5 && M.t - tq < 30) { await idle(.5); if (Math.abs(tg.pct - last) < .002) calm += .5; else calm = 0; last = tg.pct; }
  for (const k in keys) keys[k] = false; await idle(6);
  return ['job ' + (mi + 1) + ' through', M.win ? 'WIN' : (M.over ? 'LOST' : 'not finished'), 'at ' + M.t.toFixed(1) + ' s', 'fired at ' + tq.toFixed(0) + ' s', 'E presses ' + planted, 'swings ' + swings, 'targets ' + M.targets.map(q => q.name + ' ' + Math.round(q.pct * 100) + '%').join(', '), log.join('; ')].join(' | ');
};

// Jet jobs (Strike is job 4, Stronghold job 6): dives on the nearest standing target, fires in the dive and bombs close in, pulls away, comes round. Shot down, it calls a new jet with F
window.__strike = async (mi, opt = {}) => {
  await open(mi); const M = DEMO.mission, pl = DEMO.pl, J = VH.jet, H = DEMO.hero; if (!UI.active()) S.freeLook = true;
  let t = 0, n = 0, state = 0, brk = 0, passes = 0, crashes = 0, minHp = 100, rolls = 0, cur = null, was = S.mode, bombT = 0, footT = 0, bombs = 0; const doneAt = {};
  while (!M.over && t < (opt.max || 600)) {
    for (const q of M.targets) if (q.done && !(q.name in doneAt)) doneAt[q.name] = Math.round(M.t);
    if (was === 'jet' && S.mode !== 'jet') crashes++; was = S.mode;
    if (S.mode === 'jet') {
      const q = J.pos; if (!cur || cur.done) { cur = null; let bd = 1e9; for (const g of M.targets) if (!g.done) { const d = Math.hypot(g.cx - q.x, g.cz - q.z); if (d < bd) { bd = d; cur = g; } } if (cur) { state = bd < 220 ? 1 : 0; brk = J.yaw; } }
      if (cur) { const dx = cur.cx - q.x, dz = cur.cz - q.z, ty = Math.min(cur.cy ?? 3, opt.aimY ?? 3.5), dy = ty - q.y   /* a mast can put the middle of a target above its roof */, h = Math.hypot(dx, dz), want = Math.atan2(-dx, -dz);
        if (state === 0) { pl.yaw = want; pl.pitch = Math.max(-.55, Math.atan2(dy, h)); const on = Math.abs(wrap(J.yaw - want)) < .08 && Math.abs(J.pitch - pl.pitch) < .1; S.firing = on && h < 340; bombT -= dt; if (on && h < 170 && bombT <= 0) { UI.command('Space'); bombT = .85; bombs++; } if (h < 85 || q.y < ty + 14) { state = 1; brk = want + (opt.turn ?? 1.2); passes++; } }
        else { S.firing = false; pl.yaw = brk; pl.pitch = q.y < 60 ? .4 : 0; if (h > 300) state = 0; }
        if (opt.roll && H.lockT > 0 && J.rollCd <= 0 && J.rollT <= 0) { UI.command('ShiftLeft'); rolls++; }
      } else S.firing = false;
    } else if (S.mode === 'foot') { S.firing = false; if ((footT += dt) > 1.5) { UI.command('KeyF'); footT = 0; } }
    DEMO.tick(dt); t += dt; if (H.hp < minHp) minHp = H.hp; if (!(++n % 600)) await wait(0);
  }
  S.firing = false; for (let i = 0; i < 240; i++) DEMO.tick(dt);
  return ['job ' + (mi + 1) + ' jet' + (opt.roll ? ' rolling' : ''), M.win ? 'WIN' : (M.over ? 'LOST' : 'timeout'), 'at ' + M.t.toFixed(1) + ' s', 'passes ' + passes, 'bombs ' + bombs, 'rolls ' + rolls, 'shot down ' + crashes, 'hull min ' + Math.round(minHp), 'targets ' + M.targets.map(q => q.name + ' ' + Math.round(q.pct * 100) + '%' + (q.name in doneAt ? ' @' + doneAt[q.name] : '')).join(', '), document.getElementById('res').innerText.replace(/\s+/g, ' ').slice(0, 80)].join(' | ');
};

// War machine jobs (Rampage is job 5): walks at the nearest standing target and punches when close or stopped by it
window.__rampage = async (mi, opt = {}) => {
  await open(mi); const M = DEMO.mission, pl = DEMO.pl, H = DEMO.hero; if (!UI.active()) S.freeLook = true;
  let t = 0, n = 0, presses = 0, minHp = 100, cur = null, lx = pl.x, lz = pl.z, still = 0, hold = 0; const doneAt = {};
  while (!M.over && t < (opt.max || 300)) {
    for (const q of M.targets) if (q.done && !(q.name in doneAt)) doneAt[q.name] = Math.round(M.t);
    if (!cur || cur.done) { cur = null; let bd = 1e9; for (const g of M.targets) if (!g.done) { const d = Math.hypot(g.cx - pl.x, g.cz - pl.z); if (d < bd) { bd = d; cur = g; } } }
    if (cur && S.mode === 'brute') { const dx = cur.cx - pl.x, dz = cur.cz - pl.z, h = Math.hypot(dx, dz), dy = Math.min(cur.cy ?? 4, 9) - (pl.y + 5.6); pl.yaw = Math.atan2(-dx, -dz); pl.pitch = Math.max(-.9, Math.atan2(dy, Math.max(h, 3))); keys.KeyW = h > 2.5; keys.ShiftLeft = h > 14;
      if (!(n % 15)) { const mv = Math.hypot(pl.x - lx, pl.z - lz); lx = pl.x; lz = pl.z; still = mv < .12 ? still + 1 : 0; }
      if ((h < 9 || still > 1) && (hold -= dt) <= 0) { UI.press(opt.alt && presses % 3 === 2 ? 2 : 0); presses++; hold = opt.react ?? .3; } }
    DEMO.tick(dt); t += dt; n++; if (H.hp < minHp) minHp = H.hp; if (!(n % 600)) await wait(0);
  }
  for (const k in keys) keys[k] = false; for (let i = 0; i < 240; i++) DEMO.tick(dt);
  return ['job ' + (mi + 1) + ' machine', M.win ? 'WIN' : (M.over ? 'LOST' : 'timeout'), 'at ' + M.t.toFixed(1) + ' s', 'presses ' + presses, 'hull min ' + Math.round(minHp), 'targets ' + M.targets.map(q => q.name + ' ' + Math.round(q.pct * 100) + '%' + (q.name in doneAt ? ' @' + doneAt[q.name] : '')).join(', '), document.getElementById('res').innerText.replace(/\s+/g, ' ').slice(0, 80)].join(' | ');
};

// War machine, played the way its moves invite: walks through the nearest standing target, and every few metres jumps (Space) and dives (second button in the air)
window.__stomp = async (mi, opt = {}) => {
  await open(mi); const WM = await import('../js/world.js'), Wd = WM.W, M = DEMO.mission, pl = DEMO.pl, H = DEMO.hero, VS = DEMO.VS; if (!UI.active()) S.freeLook = true;
  const box = tg => { if (tg.box) return tg.box; let x0 = 1e9, x1 = -1, z0 = 1e9, z1 = -1; for (const c of tg.cells) { const x = c % Wd.NX, z = ((c / Wd.NX) | 0) % Wd.NZ; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; } const pts = [], g = opt.grid ?? 5; for (let z = z0 * VS + 2, r = 0; z < (z1 + 1) * VS; z += g, r++) { const row = []; for (let x = x0 * VS + 2; x < (x1 + 1) * VS; x += g) row.push([x, z]); if (r % 2) row.reverse(); pts.push(...row); } if (!pts.length) pts.push([tg.cx, tg.cz]); return tg.box = { pts, i: 0 }; };
  let t = 0, n = 0, jumps = 0, dives = 0, minHp = 100, cur = null, air = false, dove = false; const doneAt = {};
  while (!M.over && t < (opt.max || 300)) {
    for (const q of M.targets) if (q.done && !(q.name in doneAt)) doneAt[q.name] = Math.round(M.t);
    if (!cur || cur.done) { cur = null; let bd = 1e9; for (const g of M.targets) if (!g.done) { const d = Math.hypot(g.cx - pl.x, g.cz - pl.z); if (d < bd) { bd = d; cur = g; } } }
    keys.Space = false;
    if (cur && S.mode === 'brute') { const b = box(cur), p = b.pts[b.i % b.pts.length], dx = p[0] - pl.x, dz = p[1] - pl.z, h = Math.hypot(dx, dz); pl.yaw = Math.atan2(-dx, -dz); pl.pitch = -.3; keys.KeyW = h > 1.2;
      if (pl.ground) { if (air && dove) b.i++; air = dove = false; if (h < (opt.near ?? 3.5)) { keys.Space = true; jumps++; } }
      else { air = true; if (!dove && pl.vy < (opt.apex ?? 4)) { UI.press(2); dove = true; dives++; } } }
    DEMO.tick(dt); t += dt; n++; if (H.hp < minHp) minHp = H.hp; if (!(n % 600)) await wait(0);
  }
  for (const k in keys) keys[k] = false; for (let i = 0; i < 240; i++) DEMO.tick(dt);
  return ['job ' + (mi + 1) + ' machine, jump and dive', M.win ? 'WIN' : (M.over ? 'LOST' : 'timeout'), 'at ' + M.t.toFixed(1) + ' s', 'jumps ' + jumps, 'dives ' + dives, 'hull min ' + Math.round(minHp), 'targets ' + M.targets.map(q => q.name + ' ' + Math.round(q.pct * 100) + '%' + (q.name in doneAt ? ' @' + doneAt[q.name] : '')).join(', '), document.getElementById('res').innerText.replace(/\s+/g, ' ').slice(0, 80)].join(' | ');
};

// Wave defence on foot (Last stand 7, Quarantine 9, The long night 11): turns at a limited rate onto the nearest enemy with a little aim error, machine gun at range, shotgun close in, rockets at tanks and far groups, backs away when crowded. It builds nothing
window.__defend = async (mi, opt = {}) => {
  await open(mi); const M = DEMO.mission, pl = DEMO.pl, H = DEMO.hero; if (!UI.active()) S.freeLook = true;
  const canRk = !M.c || M.c.w.includes(1), log = []; let airT = 0, strikes = 0, titanMin = 1e9, lastRk = -99, rkPrev = 0, walked = 0, titanT = 0, t = 0, n = 0, minHp = 100, shotsMg = 0, shotsSg = 0, rk = 0, hold = 0, rkT = 0, peak = 0, err = 0, errT = 0, lastN = 0, gone = 0, maxWave = 0; const turn = opt.turn ?? 5, home = [pl.x, pl.z], waveAt = []; if (opt.away && M.hq && M.hq.cx != null) { home[0] = M.hq.cx + 3; home[1] = M.hq.cz + opt.away; opt.home = true; }
  while (!M.over && t < (opt.max || 1100)) {
    const a = DEMO.npc(), vs = DEMO.vehicles || []; if (a.length < lastN) gone += lastN - a.length; lastN = a.length; if (a.length > peak) peak = a.length; if ((M.wave | 0) > maxWave) { maxWave = M.wave | 0; waveAt.push(Math.round(M.t) + (M.targets[0] ? ':' + Math.round(M.targets[0].pct * 100) + '%' : '')); }
    let best = null, bd = 1e9, bs = 1e9, urgent = false; for (const q of a) { const d = Math.hypot(q.x - pl.x, q.z - pl.z), atHq = M.hq && M.hq.cx != null && Math.hypot(q.x - M.hq.cx, q.z - M.hq.cz) < 11, sc = d - (opt.guard && (atHq || q.role === 4) && d < 60 ? 100 : 0); if (sc < bs) { bs = sc; bd = d; best = q; urgent = sc < d; } } const nearHq = best && M.hq && M.hq.cx != null && Math.hypot(best.x - M.hq.cx, best.z - M.hq.cz) < 13;
    let tank = null, td = 1e9; for (const v of vs) { if (!v.g || v.hp <= 0) continue; const p = v.g.position, d = Math.hypot(p.x - pl.x, p.z - pl.z); if (d < td) { td = d; tank = p; } }
    keys.KeyS = keys.KeyW = keys.KeyA = keys.KeyD = keys.ShiftLeft = false; rkT -= dt; hold -= dt; if ((errT -= dt) <= 0) { err = (Math.random() - .5) * (opt.err ?? .05); errT = .4; }
    const hq = M.hq, T = DEMO.titan, clear = (ax, az) => { if (!hq || hq.cx == null) return true; if (opt.away && Math.hypot(pl.x - hq.cx, pl.z - hq.cz) < 9) return false; const ux = ax - pl.x, uz = az - pl.z, L2 = ux * ux + uz * uz || 1, k = ((hq.cx - pl.x) * ux + (hq.cz - pl.z) * uz) / L2; return k <= .02 || k >= 1 || Math.hypot(pl.x + ux * k - hq.cx, pl.z + uz * k - hq.cz) > (opt.hqR ?? 10); };   /* only when the headquarters lies between */
    let crowd = 0; for (const q of a) if (Math.hypot(q.x - pl.x, q.z - pl.z) < 30) crowd++;
    const big = T.on && T.hp > 0 && (bd > 12 || !best) && (opt.titanFirst || crowd < (opt.crowd ?? 5)); if (big) { const air = airT <= 0 && M.c && M.c.w.includes(2); if (air) v.copy(T.root.position).setY(.2); else partPos(T.head, v); const dx = v.x - pl.x, dz = v.z - pl.z, h = Math.hypot(dx, dz); pl.yaw = Math.atan2(-dx, -dz); pl.pitch = Math.atan2(v.y - (pl.y + 1.6), h); keys.KeyW = h > 75; keys.KeyS = h < 45; keys.ShiftLeft = h < 30; S.firing = false; if (hold <= 0) { if (air) { S.weapon = 2; UI.press(0); strikes++; airT = opt.air ?? 6; } else { S.weapon = 1; UI.press(0); rk++; } hold = .4; } titanT += dt; if (T.hp < titanMin) titanMin = T.hp; } airT -= dt;
    const useTank = !big && tank && td < 90 && (bd > 14 || !best) && rkT <= 0 && clear(tank.x, tank.z), tx = useTank ? tank.x : best ? best.x : 0, ty = useTank ? tank.y + 1 : best ? best.y + 1.2 : 0, tz = useTank ? tank.z : best ? best.z : 0, d = useTank ? td : bd;
    const hidden = !big && tank && td < 120 && (bd > 14 || !best) && !clear(tank.x, tank.z);
    if (opt.idle) { S.firing = false; } else if (big) { } else if (opt.hunt && tank && td < 160 && !urgent && (bd > 9 || !best) && S.mode === 'foot') { const dx = tank.x - pl.x, dz = tank.z - pl.z, wy = Math.atan2(-dx, -dz), wp = Math.atan2(tank.y + 1 - (pl.y + 1.6), Math.max(td, .5)), lim = turn * dt; pl.yaw += Math.max(-lim, Math.min(lim, wrap(wy - pl.yaw))); pl.pitch += Math.max(-lim, Math.min(lim, wp - pl.pitch)); S.firing = false; keys.KeyW = keys.ShiftLeft = td > (opt.hunt === true ? 28 : opt.hunt); if (!clear(tank.x, tank.z)) { keys.KeyD = true; keys.KeyW = td > 12; } walked += dt;   /* blocked by the headquarters: round it, not stand */ if (td < 85 && rkT <= 0 && clear(tank.x, tank.z) && Math.abs(wrap(wy - pl.yaw)) < .05 && Math.abs(wp - pl.pitch) < .06) { S.weapon = 1; UI.press(0); rk++; rkT = .55; } }
    else if (hidden && S.mode === 'foot') { S.firing = false; pl.yaw = Math.atan2(-(tank.x - pl.x), -(tank.z - pl.z)); pl.pitch = 0; keys.KeyD = true; keys.KeyW = td > 40; walked += dt; }   /* the headquarters is in the way: go round it */
    else if ((useTank || (best && bd < (opt.range ?? 70))) && S.mode === 'foot') {
      const dx = tx - pl.x, dz = tz - pl.z, wy = Math.atan2(-dx, -dz) + err, wp = Math.atan2(ty - (pl.y + 1.6), Math.max(d, .5)), dy = wrap(wy - pl.yaw), dp = wp - pl.pitch, lim = turn * dt;
      pl.yaw += Math.max(-lim, Math.min(lim, dy)); pl.pitch += Math.max(-lim, Math.min(lim, dp));
      const on = Math.abs(wrap(wy - pl.yaw)) < .06 && Math.abs(wp - pl.pitch) < .08;
      if (useTank) { S.firing = false; if (on) { S.weapon = 1; UI.press(0); rk++; rkT = 1.2; } }
      else if (opt.rk && canRk && !nearHq && bd > 16 && bd < 45 && rkT <= 0 && clear(tx, tz)) { S.firing = false; if (on) { S.weapon = 1; UI.press(0); rk++; rkT = opt.rk; } }
      else if (bd < 9 && !nearHq) { S.firing = false; if (on && hold <= 0) { S.weapon = 8; UI.press(0); shotsSg++; hold = .35; } }
      else if (on) { S.weapon = 10; if (!S.firing) shotsMg++; UI.press(0); } else S.firing = false;
      if (best && bd < 7) { keys.KeyS = true; keys.KeyA = (n >> 7) & 1; } else if (urgent && !useTank && bd > 28) keys.KeyW = keys.ShiftLeft = true;
    } else { S.firing = false; const hx = home[0] - pl.x, hz = home[1] - pl.z; if (opt.home && Math.hypot(hx, hz) > 4 && S.mode === 'foot') { pl.yaw = Math.atan2(-hx, -hz); pl.pitch = 0; keys.KeyW = true; } }
    const hq0 = M.targets[0] ? M.targets[0].pct : 0; if (rk > rkPrev) { lastRk = t; rkPrev = rk; } DEMO.tick(dt); t += dt; n++; if (M.hq && M.hq.cx != null && M.targets[0] && M.targets[0].pct - hq0 > .004 && log.length < 14) log.push('t' + M.t.toFixed(1) + ' hq+' + ((M.targets[0].pct - hq0) * 100).toFixed(1) + ' since my rocket ' + (t - lastRk).toFixed(1) + 's me-hq ' + Math.hypot(pl.x - M.hq.cx, pl.z - M.hq.cz).toFixed(0) + 'm tanks ' + vs.filter(q => q.hp > 0).map(q => Math.hypot(q.g.position.x - M.hq.cx, q.g.position.z - M.hq.cz).toFixed(0) + 'm').join('/') + ' aim yaw ' + pl.yaw.toFixed(2) + ' to hq ' + Math.atan2(-(M.hq.cx - pl.x), -(M.hq.cz - pl.z)).toFixed(2) + ' men near hq ' + a.filter(q => Math.hypot(q.x - M.hq.cx, q.z - M.hq.cz) < 8).length); if (H.hp < minHp) minHp = H.hp; if (!(n % 300)) await wait(0);
  }
  window.__hqlog = log; for (const k in keys) keys[k] = false; S.firing = false; for (let i = 0; i < 180; i++) DEMO.tick(dt);
  const T0 = DEMO.titan;
  return ['job ' + (mi + 1) + ' defender', M.win ? 'WIN' : (M.over ? 'LOST' : 'timeout'), 'at ' + M.t.toFixed(0) + ' s', 'wave ' + M.wave + ' (starts ' + waveAt.join(',') + ')', 'enemies gone ' + gone + ', most at once ' + peak, 'bursts ' + shotsMg + ', shotgun ' + shotsSg + ', rockets ' + rk, 'health min ' + Math.round(minHp) + ' end ' + Math.round(H.hp), 'tanks wrecked ' + M.wrecks + ', walked round ' + walked.toFixed(0) + ' s', 'titan fought ' + titanT.toFixed(0) + ' s, airstrikes ' + strikes + ', its health ' + (T0.on ? T0.hp : 'gone') + ' ' + parts(T0), 'squad up ' + (DEMO.mates || []).filter(m => m.st === 0).length + '/' + (DEMO.mates || []).length, 'targets ' + M.targets.map(q => q.name + ' ' + Math.round(q.pct * 100) + '%').join(', '), document.getElementById('res').innerText.replace(/\s+/g, ' ').slice(0, 90)].join(' | ');
};

// Daybreak (job 12) from start to finish with nothing but the machine's moves: leaps and dives on each siren, walks through the dead, then walks up to the titan's nearer leg and punches it
window.__dawn = async (opt = {}) => {
  await open(11); const M = DEMO.mission, T = DEMO.titan, pl = DEMO.pl, H = DEMO.hero; if (!UI.active()) S.freeLook = true;
  let t = 0, n = 0, jumps = 0, dives = 0, punches = 0, minHp = 100, cur = null, air = false, dove = false, born = -1, hold = 0; const doneAt = {};
  while (!M.over && t < (opt.max || 480)) {
    for (const q of M.targets) if (q.done && !(q.name in doneAt)) doneAt[q.name] = Math.round(M.t);
    if (!cur || cur.done) { cur = null; let bd = 1e9; for (const g of M.targets) if (!g.done) { const d = Math.hypot(g.cx - pl.x, g.cz - pl.z); if (d < bd) { bd = d; cur = g; } } }
    for (const k in keys) keys[k] = false; hold -= dt;
    if (S.mode === 'brute') {
      if (cur) { const dx = cur.cx - pl.x, dz = cur.cz - pl.z, h = Math.hypot(dx, dz); pl.yaw = Math.atan2(-dx, -dz); pl.pitch = -.3; keys.KeyW = h > 1.2;
        if (pl.ground) { air = dove = false; if (h < (opt.near ?? 4)) { keys.Space = true; jumps++; } }
        else { air = true; if (!dove && pl.vy < 4) { UI.press(2); dove = true; dives++; } } }
      else if (T.on && T.hp > 0) { if (born < 0) born = t; const A = T.legL, B = T.legR; partPos(A, v); partPos(B, v2); const P = (!B.n || (A.n && Math.hypot(v.x - pl.x, v.z - pl.z) < Math.hypot(v2.x - pl.x, v2.z - pl.z))) ? v : v2; const dx = P.x - pl.x, dz = P.z - pl.z, h = Math.hypot(dx, dz); pl.yaw = Math.atan2(-dx, -dz); pl.pitch = Math.atan2(P.y - (pl.y + 5.6), h); keys.KeyW = h > 4.5; if (h < 8 && hold <= 0) { UI.press(0); punches++; hold = .25; } }
    }
    DEMO.tick(dt); t += dt; n++; if (H.hp < minHp) minHp = H.hp; if (!(n % 600)) await wait(0);
  }
  for (const k in keys) keys[k] = false; S.firing = false; for (let i = 0; i < 240; i++) DEMO.tick(dt);
  return ['job 12 machine, start to finish', M.win ? 'WIN' : (M.over ? 'LOST' : 'timeout'), 'at ' + M.t.toFixed(0) + ' s', 'jumps ' + jumps + ', dives ' + dives + ', punches ' + punches, 'titan came at ' + born.toFixed(0) + ' s, health ' + T.hp + ' ' + parts(T), 'hull min ' + Math.round(minHp), 'sirens ' + M.targets.map(q => q.name + ' ' + Math.round(q.pct * 100) + '%' + (q.name in doneAt ? ' @' + doneAt[q.name] : '')).join(', '), document.getElementById('res').innerText.replace(/\s+/g, ' ').slice(0, 90)].join(' | ');
};
