// ───────────────────────── routes: a squad's planned waypoints, and the flow fields that lead it from one to the next
// A plan belongs to a squad (its group). The squad's leader is its first living man; the waypoint advances when he
// is within 2 m of it, or when he has been stuck (moved less than a metre in 6 s). After the last waypoint the squad
// holds, or occupies the building the route ends in. Squads without a route have no plan and hunt as before.
import { fillField, flowDirF, cellOf, canWalk, doorOpen, nav } from './nav.js';
import { NC, ZONES, ZZ } from './config.js';
import { sites, siteAt, siteAlive, claimSlot, freeSlots, retireDoors } from './sites.js';
import { seesFrom } from './units.js';

export const plans = new Map();
const cache = new Map();   // key cell*2 + doors -> { F, t, v }: flow fields toward waypoints, shared by every squad going there
let clock = 0, budget = 2, sweep = 0, now = 0, all = [];
const AGE = 3;   // a field is rebuilt at most every 3 s, and only when the ground has changed since

export function clearPlans() {
  plans.clear(); cache.clear();
  for (const s of sites) { s.holder[0] = s.holder[1] = null; for (const q of s.slots) q.by = null; }
}
const siteMid = s => [(s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2];

export function startPlans(placements, units) {
  plans.clear();
  for (const p of placements) {
    const pts = (p.route || []).map(q => [q[0], q[1]]), occ = p.occ ?? -1;
    if (p.grp < 0 || !pts.length && occ < 0) continue;
    const men = units.filter(u => u.grp === p.grp && u.alive); if (!men.length) continue;
    const L = men[0];
    const plan = { grp: p.grp, team: p.team, pts, occ, gid: p.gid ?? null, g0: p.g0 || 0, rank: p.rank || 0, wait: false, i: 0, mode: 'move', quiet: 0, stuck: 0, n0: men.length, leader: L, lx: L.x, lz: L.z, chk: 0 };
    const s = sites[occ];
    if (occ >= 0 && (!s || L.kind !== 'inf' || s.holder[p.team] !== null)) {   // only infantry go in, and one squad of a side per building
      plan.occ = -1; if (s && !pts.length) pts.push(siteMid(s));
    }
    if (plan.occ >= 0) s.holder[p.team] = p.grp;
    // the last waypoint of an occupy route is usually the building itself: the squad goes in from the one before
    plan.last = plan.occ >= 0 && pts.length && siteAt(pts.at(-1)[0], pts.at(-1)[1]) === plan.occ ? pts.length - 1 : pts.length;
    if (plan.i >= plan.last) plan.mode = plan.occ >= 0 ? 'occupy' : 'hold';
    plans.set(p.grp, plan); for (const u of men) u.plan = plan;
  }
}

function advance(plan) {
  plan.i++; plan.stuck = 0; plan.lx = plan.leader.x; plan.lz = plan.leader.z;
  if (plan.i >= plan.last) { plan.mode = plan.occ >= 0 ? 'occupy' : 'hold'; plan.quiet = 0; }
}
function giveUp(plan, units) {   // the building is gone (or the squad is): back to hunting
  const s = sites[plan.occ];
  if (s && s.holder[plan.team] === plan.grp) s.holder[plan.team] = null;
  for (const u of units) if (u.grp === plan.grp) { if (s) freeSlots(plan.occ, u); u.slot = u.slotQ = null; }
  plan.mode = 'hunt';
}

// where a side's enemy is: the middle of those it has seen in the last 5 s; with none, his deployment zone
export function threatPoint(team) {
  let x = 0, z = 0, n = 0;
  for (const e of all) if (e.alive && e.team !== team && now - e.spotT < 5) { x += e.x; z += e.z; n++; }
  if (n) return [x / n, z / n];
  const Z = ZONES[1 - team]; return [(Z[0] + Z[1]) / 2, (ZZ[0] + ZZ[1]) / 2];
}
// a man whose window has shown nothing for 5 s moves to a free one from which he would see an enemy
function shiftWindows(plan, s, dt) {
  for (const u of all) {
    if (u.grp !== plan.grp || !u.alive || !u.slot) continue;
    u.slotIdle = u.tgt && u.los ? 0 : (u.slotIdle || 0) + dt;
    if (u.slotIdle < 5) continue;
    u.slotIdle = 4;   // look again in a second
    const cand = [];
    for (const q of s.slots) {
      if (q.by !== null) continue;
      for (const e of all) {
        if (!e.alive || e.team === u.team) continue;
        const ex = e.x - q.x, ez = e.z - q.z, d = Math.hypot(ex, ez);
        if (d <= u.T.sight && (q.dx * ex + q.dz * ez) / (d || 1) > Math.cos(1.4)) cand.push([d, q, e]);
      }
    }
    cand.sort((a, b) => a[0] - b[0]);
    const hit = cand.slice(0, 6).find(([, q, e]) => seesFrom(q.x, q.z, e));   // the nearest few, by sight
    if (hit) { const q = hit[1]; u.slot.by = null; u.slot = null; q.by = u.id; u.slotQ = q; u.slotIdle = 0; }
  }
}
const doorMid = k => [k % NC + .5, (k / NC | 0) + .5];
// a spot against the wall beside the doorway cell k, on the side away from the enemy, for a man waiting to go in
function besideDoor(s, k, team) {
  const [cx, cz] = doorMid(k), alongX = Math.min(Math.abs(cz - s.z0), Math.abs(cz - s.z1)) < Math.min(Math.abs(cx - s.x0), Math.abs(cx - s.x1));
  const run = s.doors.map(doorMid).filter(([x, z]) => alongX ? Math.abs(z - cz) < .1 : Math.abs(x - cx) < .1).map(([x, z]) => alongX ? x : z);
  const lo = Math.min(...run) - .5, hi = Math.max(...run) + .5, [tx, tz] = threatPoint(team);
  const along = (alongX ? tx : tz) > (lo + hi) / 2 ? lo - 1.2 : hi + 1.2;
  const out = alongX ? (Math.abs(cz - s.z0) < Math.abs(cz - s.z1) ? s.z0 - .6 : s.z1 + .6) : (Math.abs(cx - s.x0) < Math.abs(cx - s.x1) ? s.x0 - .6 : s.x1 + .6);
  return alongX ? [along, out] : [out, along];
}

// group pace: a squad's progress is (waypoints done since the group's first) × 1000 less its leader's distance to the
// next one, plus 5 m a place in a column (the nearest goes first). A squad more than 6 m ahead of its group's
// slowest (of those marching with it) waits until it is within 3 m; in a column, a squad closer than 5 m a place
// behind the head waits until it is a metre further back than that.
const progress = p => (p.i - p.g0) * 1000 - Math.hypot(p.pts[p.i][0] - p.leader.x, p.pts[p.i][1] - p.leader.z) + p.rank * 5;
const paced = p => p.gid != null && p.mode === 'move' && p.i >= p.g0 && p.leader && p.leader.alive;
const slow = new Map(), head = new Map();   // per group: the slowest squad's progress; the column's head (rank, progress)
export function stepPlans(dt, units, t = 0) {
  clock += dt; budget = 2; now = t; all = units;
  slow.clear(); head.clear();
  for (const p of plans.values()) if (paced(p)) {
    const v = progress(p); if (!(slow.get(p.gid) <= v)) slow.set(p.gid, v);
    const h = head.get(p.gid); if (!h || p.rank < h[0]) head.set(p.gid, [p.rank, v - p.rank * 5]);
  }
  if ((sweep -= dt) <= 0) { sweep = 2; sites.forEach((s, i) => { if (!s.dead && s.doors.length && s.n0 && !siteAlive(i)) retireDoors(i); }); }   // lost buildings
  for (const plan of plans.values()) {
    let L = plan.leader;
    if (!L || !L.alive) {   // the next man takes over
      L = plan.leader = units.find(u => u.grp === plan.grp && u.alive) || null;
      if (!L) { if (plan.occ >= 0 && plan.mode !== 'hunt') giveUp(plan, units); plans.delete(plan.grp); continue; }
      plan.lx = L.x; plan.lz = L.z; plan.stuck = 0;
    }
    // pushing on: a squad on the move fires as it goes, and stops to fight only when an enemy it can see is within
    // 12 m or it has lost half its men (once). It goes on after 3 s with nothing in sight; a held point is given up
    // for hunting after 20 s with nothing in sight.
    let sight = false, close = false, alive = 0;
    for (const u of units) if (u.grp === plan.grp && u.alive) {
      alive++; const e = u.tgt;
      if (e && e.alive && u.los) { sight = true; if (Math.hypot(e.x - u.x, e.z - u.z) < 12) close = true; }
    }
    plan.quiet = sight ? 0 : plan.quiet + dt;
    if (plan.mode === 'fight') { if (plan.quiet >= 3) { plan.mode = plan.i < plan.last ? 'move' : plan.occ >= 0 ? 'occupy' : 'hold'; plan.stuck = 0; plan.lx = L.x; plan.lz = L.z; } continue; }
    if (plan.mode === 'hold') { if (plan.quiet >= 20) plan.mode = 'hunt'; continue; }
    if (plan.occ >= 0 && plan.mode !== 'hunt' && (plan.chk -= dt) <= 0) { plan.chk = .5; if (!siteAlive(plan.occ)) { retireDoors(plan.occ); giveUp(plan, units); continue; } }
    if (plan.mode === 'occupy') {
      const s = sites[plan.occ], k = cellOf(L.x, L.z);
      if (s.cells.includes(k) || s.doors.includes(k)) { shiftWindows(plan, s, dt); continue; }   // in: the windows are each man's business now
      // still on the way in. An enemy squad already inside keeps them out: they hold where they are and fight it from outside
      const foe = s.holder[1 - plan.team];
      if (foe !== null && units.some(u => u.grp === foe && u.alive && s.cells.includes(cellOf(u.x, u.z)))) { s.holder[plan.team] = null; plan.occ = -1; plan.mode = 'hold'; plan.quiet = 0; continue; }
    } else if (plan.mode !== 'move') continue;
    // the march's rules, on the way in as well; but within 8 m of the door the squad is committed: it goes in
    const halved = !plan.halved && alive < plan.n0 / 2;
    const committed = plan.mode === 'occupy' && sites[plan.occ].doors.some(k => { const [x, z] = doorMid(k); return Math.hypot(x - L.x, z - L.z) < 8; });
    if ((close || halved) && !committed) { if (halved) plan.halved = true; plan.mode = 'fight'; continue; }
    if (plan.mode === 'move') { const p = plan.pts[plan.i]; if (Math.hypot(p[0] - L.x, p[1] - L.z) < 2) { advance(plan); plan.wait = false; continue; } }
    if (plan.mode === 'move') {   // keeping pace with the group; waiting is not being stuck
      const lead = paced(plan) ? progress(plan) - slow.get(plan.gid) : 0, h = paced(plan) && head.get(plan.gid);
      // in a column, a squad also keeps 5 m a place behind the head: they string out rather than march abreast
      const behind = h && plan.rank > h[0] ? h[1] - (progress(plan) - plan.rank * 5) - (plan.rank - h[0]) * 5 : 1e9;
      plan.wait = lead > (plan.wait ? 3 : 6) || behind < (plan.wait ? 1 : 0);
      if (plan.wait) { plan.stuck = 0; plan.lx = L.x; plan.lz = L.z; continue; }
    }
    if (Math.hypot(L.x - plan.lx, L.z - plan.lz) >= 1) { plan.stuck = 0; plan.lx = L.x; plan.lz = L.z; }   // stuck: 6 s without getting a metre on
    else if ((plan.stuck += dt) >= 6) { if (plan.mode === 'occupy') giveUp(plan, units); else advance(plan); }   // a way in that is blocked: give it up and hunt
  }
}

export const planOf = u => u.plan && u.plan.mode !== 'hunt' && plans.get(u.grp) === u.plan ? u.plan : null;

// a flow field toward (x, z); doors: doorways count as walkable (squads sent into a building). Cached, at most two
// built a frame, each rebuilt at most every 3 s and only when the ground has changed; a stale one is used until its
// turn comes, and with none at all the caller walks straight.
export function fieldTo(x, z, doors) {
  const key = cellOf(x, z) * 2 + (doors ? 1 : 0); let c = cache.get(key);
  if (c && (clock - c.t < AGE || c.v === nav.ver)) { c.t = Math.max(c.t, clock - AGE); return c.F; }   // fresh, or the ground has not changed since
  if (budget <= 0) return c ? c.F : null;
  budget--;
  if (!c) {
    if (cache.size >= 48) { let old = null; for (const [k, v] of cache) if (!old || v.t < old[1].t) old = [k, v]; cache.delete(old[0]); c = { F: old[1].F, t: 0 }; }
    else c = { F: new Float32Array(NC * NC), t: 0 };
    cache.set(key, c);
  }
  fillField(c.F, [x, z], doors); c.t = clock; c.v = nav.ver;
  return c.F;
}

// which way a man on a route goes: true when out holds a direction, (0, 0) meaning wait here
const tmp = { x: 0, z: 0, d: 0 };
// a flow field toward every ground-floor cell of a building, through its doors
export function siteField(i) {
  const key = -1 - i; let c = cache.get(key);
  if (c && (clock - c.t < AGE || c.v === nav.ver)) { c.t = Math.max(c.t, clock - AGE); return c.F; }
  if (budget <= 0) return c ? c.F : null;
  budget--;
  if (!c) { c = { F: new Float32Array(NC * NC), t: 0 }; cache.set(key, c); }
  const src = []; for (const k of sites[i].cells) src.push(k % NC + .5, (k / NC | 0) + .5);
  fillField(c.F, src, true); c.t = clock; c.v = nav.ver; return c.F;
}
const steer = (u, x, z, out) => { const dx = x - u.x, dz = z - u.z, l = Math.hypot(dx, dz); if (l < .05) { out.x = out.z = 0; } else { out.x = dx / l; out.z = dz / l; } return l; };
// where men with no window wait inside a building: the cell furthest from every window, never a doorway
export function reserveOf(s) {
  if (!s.reserve) {
    let best = s.cells[0], bd = -1;
    for (const c of s.cells) { if (s.doors.includes(c)) continue; const x = c % NC + .5, z = (c / NC | 0) + .5; let d = 1e9; for (const q of s.slots) d = Math.min(d, Math.hypot(q.x - x, q.z - z)); if (d > bd) { bd = d; best = c; } }
    s.reserve = [best % NC + .5, (best / NC | 0) + .5];
  }
  return s.reserve;
}
function occupyDir(u, plan, out) {
  const s = sites[plan.occ], k = cellOf(u.x, u.z);
  if (u.slot) { out.x = out.z = 0; return true; }
  if (u.slotQ) {   // to the window he has: through the house by its field, the last metre straight
    const q = u.slotQ;
    if (k === q.k || Math.hypot(q.x - u.x, q.z - u.z) < 1.2) { if (steer(u, q.x, q.z, out) < .2) { u.x = q.x; u.z = q.z; u.slot = q; out.x = out.z = 0; } return true; }
    const F = fieldTo(q.x, q.z, true);
    if (F && F[k] < 1e8) { flowDirF(F, u.x, u.z, out, true); if (out.x || out.z) return true; }
    steer(u, q.x, q.z, out); return true;
  }
  if (s.cells.includes(k)) {   // inside: take the nearest free window, or wait away from the openings for one
    if (clock >= (u.slotTry || 0)) { u.slotTry = clock + 1; const [fx, fz] = threatPoint(plan.team), q = claimSlot(plan.occ, u, fx, fz); if (q) { u.slotQ = q; return occupyDir(u, plan, out); } }
    const r = reserveOf(s);
    if (steer(u, r[0], r[1], out) < .6) out.x = out.z = 0;
    return true;
  }
  const F = siteField(plan.occ);   // still outside: to the nearest door and in
  if (F && F[k] < 1e8) {
    flowDirF(F, u.x, u.z, out, true);
    // a man already in the doorway: wait against the wall beside it, not in front of it
    const blocked = c => all.some(m => m !== u && m.alive && Math.hypot(m.x - (c % NC + .5), m.z - ((c / NC | 0) + .5)) < .7);
    if (u.doorWait !== undefined && !blocked(u.doorWait)) u.doorWait = undefined;
    if (u.doorWait === undefined && !s.doors.includes(k)) { const nk = cellOf(u.x + out.x * .9, u.z + out.z * .9); if (s.doors.includes(nk) && blocked(nk)) u.doorWait = nk; }
    if (u.doorWait !== undefined) { const w = besideDoor(s, u.doorWait, plan.team); if (steer(u, w[0], w[1], out) < .4) out.x = out.z = 0; return true; }
    if (out.x || out.z) return true;
  }
  const m = siteMid(s); steer(u, m[0], m[1], out); return true;
}
// may he stand at (x, z)? Men sent into a building may also use doorways
export const walkable = (u, x, z) => canWalk(x, z) || !!(doorOpen[cellOf(x, z)] && planOf(u)?.mode === 'occupy');

export function routeDir(u, out) {
  const plan = planOf(u); if (!plan) return false;
  if (plan.mode === 'hold') { out.x = out.z = 0; return true; }   // holding the last point: stay, fight from here
  if (plan.mode === 'occupy') return occupyDir(u, plan, out);
  if (plan.mode !== 'move') return false;
  if (plan.wait) { out.x = out.z = 0; return true; }   // ahead of the group: wait for it
  const p = plan.pts[plan.i], F = fieldTo(p[0], p[1], false), L = plan.leader;
  if (F && L && L !== u && L.alive && F[cellOf(u.x, u.z)] < F[cellOf(L.x, L.z)] - 5) { out.x = out.z = 0; return true; }   // too far ahead: wait for him
  if (F && F[cellOf(u.x, u.z)] < 1e8) {
    flowDirF(F, u.x, u.z, tmp, false);
    if (tmp.x || tmp.z) { out.x = tmp.x; out.z = tmp.z; return true; }
  }
  const dx = p[0] - u.x, dz = p[1] - u.z, l = Math.hypot(dx, dz);   // no field, or it cannot reach him: straight at it
  if (l < .3) { out.x = out.z = 0; return true; }
  out.x = dx / l; out.z = dz / l; return true;
}
