// ───────────────────────── routes: a squad's planned waypoints, and the flow fields that lead it from one to the next
// A plan belongs to a squad (its group). The squad's leader is its first living man; the waypoint advances when he
// is within 2 m of it, or when he has been stuck (moved less than a metre in 6 s). After the last waypoint the squad
// holds, or occupies the building the route ends in. Squads without a route have no plan and hunt as before.
import { fillField, flowDirF, cellOf } from './nav.js';
import { NC } from './config.js';

export const plans = new Map();
const cache = new Map();   // key cell*2 + doors -> { F, t }: flow fields toward waypoints, shared by every squad going there
let clock = 0, budget = 2;

export function clearPlans() { plans.clear(); cache.clear(); }

export function startPlans(placements, units) {
  plans.clear();
  for (const p of placements) {
    const pts = (p.route || []).map(q => [q[0], q[1]]), occ = p.occ ?? -1;
    if (p.grp < 0 || !pts.length && occ < 0) continue;
    const men = units.filter(u => u.grp === p.grp && u.alive); if (!men.length) continue;
    const L = men[0];
    const plan = { grp: p.grp, team: p.team, pts, occ, i: 0, mode: pts.length ? 'move' : occ >= 0 ? 'occupy' : 'hold', quiet: 0, stuck: 0, n0: men.length, leader: L, lx: L.x, lz: L.z };
    plans.set(p.grp, plan); for (const u of men) u.plan = plan;
  }
}

function advance(plan) {
  plan.i++; plan.stuck = 0; plan.lx = plan.leader.x; plan.lz = plan.leader.z;
  if (plan.i >= plan.pts.length) { plan.mode = plan.occ >= 0 ? 'occupy' : 'hold'; plan.quiet = 0; }
}

export function stepPlans(dt, units) {
  clock += dt; budget = 2;
  for (const plan of plans.values()) {
    let L = plan.leader;
    if (!L || !L.alive) {   // the next man takes over
      L = plan.leader = units.find(u => u.grp === plan.grp && u.alive) || null;
      if (!L) { plans.delete(plan.grp); continue; }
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
    if (plan.mode === 'fight') { if (plan.quiet >= 3) { plan.mode = 'move'; plan.stuck = 0; plan.lx = L.x; plan.lz = L.z; } continue; }
    if (plan.mode === 'hold') { if (plan.quiet >= 20) plan.mode = 'hunt'; continue; }
    if (plan.mode !== 'move') continue;
    const halved = !plan.halved && alive < plan.n0 / 2;
    if (close || halved) { if (halved) plan.halved = true; plan.mode = 'fight'; continue; }
    const p = plan.pts[plan.i];
    if (Math.hypot(p[0] - L.x, p[1] - L.z) < 2) { advance(plan); continue; }
    if (Math.hypot(L.x - plan.lx, L.z - plan.lz) >= 1) { plan.stuck = 0; plan.lx = L.x; plan.lz = L.z; }   // stuck: 6 s without getting a metre on
    else if ((plan.stuck += dt) >= 6) advance(plan);
  }
}

export const planOf = u => u.plan && u.plan.mode !== 'hunt' && plans.get(u.grp) === u.plan ? u.plan : null;

// a flow field toward (x, z); doors: doorways count as walkable (squads sent into a building). Cached, at most two
// built a frame; a stale one is used until its turn comes, and with none at all the caller walks straight.
export function fieldTo(x, z, doors) {
  const key = cellOf(x, z) * 2 + (doors ? 1 : 0); let c = cache.get(key);
  if (c && clock - c.t < 1.5) return c.F;
  if (budget <= 0) return c ? c.F : null;
  budget--;
  if (!c) {
    if (cache.size >= 24) { let old = null; for (const [k, v] of cache) if (!old || v.t < old[1].t) old = [k, v]; cache.delete(old[0]); c = { F: old[1].F, t: 0 }; }
    else c = { F: new Float32Array(NC * NC), t: 0 };
    cache.set(key, c);
  }
  fillField(c.F, [x, z], doors); c.t = clock;
  return c.F;
}

// which way a man on a route goes: true when out holds a direction, (0, 0) meaning wait here
const tmp = { x: 0, z: 0, d: 0 };
export function routeDir(u, out) {
  const plan = planOf(u); if (!plan) return false;
  if (plan.mode === 'hold') { out.x = out.z = 0; return true; }   // holding the last point: stay, fight from here
  if (plan.mode !== 'move') return false;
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
