// Routes: squads walk their waypoints in order, skip one they cannot reach, survive losing their leader,
// and squads without a route behave as they always have
module.exports = async (page, t) => {
  const setup = async (map, squads) => page.evaluate(async ([map, squads]) => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMap(map); A.clearSide(0); A.clearSide(1);
    for (const [type, team, x, z, route] of squads) { if (!RTS.place(type, team, x, z)) return 'cannot place ' + [type, x, z]; if (route) RTS.G.placements.at(-1).route = route; }
    A.fight(); return RTS.G.placements.map(p => p.grp);
  }, [map, squads]);

  // followsWaypointsInOrder: Farmland, blue rifles from (14, 20) by (30, 20) and (30, 40) to (45, 40); red holds far off behind the copse
  const g1 = await setup(2, [['rifle', 0, 14, 20, [[30, 20], [30, 40], [45, 40]]], ['rifle', 1, 85, 80, [[85, 82]]]]);
  t.ok(Array.isArray(g1), `placed: ${g1}`);
  const f = await page.evaluate(async grp => {
    const R = await import('./js/rts/routes.js'); const seen = [];
    for (let s = 0; s < 60; s++) {
      RTS.tick(1 / 30, 30); const p = R.plans.get(grp); if (!p) break;
      if (seen.at(-1)?.[0] !== p.i) seen.push([p.i, s]);
      if (p.mode !== 'move') break;
    }
    const p = R.plans.get(grp), L = p && p.leader;
    return { seen, mode: p && p.mode, d: L ? Math.hypot(L.x - 45, L.z - 40) : -1 };
  }, g1[0]);
  t.ok(f.seen.map(s => s[0]).join() === '0,1,2,3', `followsWaypointsInOrder: ${JSON.stringify(f.seen)}`);
  t.ok(f.mode === 'hold' && f.d >= 0 && f.d < 2.5, `followsWaypointsInOrder: holds at the last point, ${f.d.toFixed(2)} m from it`);

  // noRouteUnchanged: no plan, and the men walk the side's flow field
  const g2 = await setup(2, [['rifle', 0, 14, 50], ['rifle', 1, 85, 50]]);
  const n = await page.evaluate(async grp => {
    const R = await import('./js/rts/routes.js'), N = await import('./js/rts/nav.js');
    const men = RTS.units.filter(u => u.grp === grp), o = { x: 0, z: 0, d: 0 };
    let dots = 0, cnt = 0;
    for (let s = 0; s < 150; s++) {
      const was = men.map(u => [u.x, u.z, N.flowDir(0, u.x, u.z, o) && o.x, o.z]);
      RTS.tick(1 / 30, 1);
      men.forEach((u, i) => { const dx = u.x - was[i][0], dz = u.z - was[i][1], l = Math.hypot(dx, dz); if (l > .03 && (was[i][2] || was[i][3]) && !u.cv) { dots += (dx * was[i][2] + dz * was[i][3]) / l; cnt++; } });
    }
    return { plans: men.filter(u => R.planOf(u)).length, dot: dots / Math.max(1, cnt), cnt };
  }, g2[0]);
  t.eq(n.plans, 0, 'noRouteUnchanged: no plan');
  t.ok(n.cnt > 100 && n.dot > .7, `noRouteUnchanged: they walk the flow field (mean agreement ${n.dot.toFixed(2)} over ${n.cnt} steps)`);

  // stuckAdvances: the first waypoint is inside a Village house, which a squad not sent in cannot reach
  const g3 = await setup(0, [['rifle', 0, 22, 40, [[34.4, 41.6], [15, 30]]], ['rifle', 1, 85, 80, [[85, 82]]]]);
  const st = await page.evaluate(async grp => {
    const R = await import('./js/rts/routes.js'); let lastMove = 0, at = -1, px = null;
    for (let s = 0; s < 40; s++) {
      const p = R.plans.get(grp), L = p.leader;
      if (px && Math.hypot(L.x - px[0], L.z - px[1]) > .25) lastMove = s; px = [L.x, L.z];
      RTS.tick(1 / 30, 30);
      if (p.i >= 1) { at = s + 1; break; }
    }
    return { at, lastMove };
  }, g3[0]);
  t.ok(st.at > 0 && st.at - st.lastMove <= 8, `stuckAdvances: advanced at ${st.at} s, ${st.at - st.lastMove} s after the leader stopped`);

  // leaderDies: kill the leader on the march; a new one takes over within a second and the squad keeps moving
  const g4 = await setup(2, [['rifle', 0, 14, 20, [[60, 20]]], ['rifle', 1, 85, 80, [[85, 82]]]]);
  const ld = await page.evaluate(async grp => {
    const R = await import('./js/rts/routes.js'), U = await import('./js/rts/units.js');
    RTS.tick(1 / 30, 90);
    const p = R.plans.get(grp), old = p.leader; U.__test.kill(old);
    RTS.tick(1 / 30, 30);
    const L = p.leader, men = RTS.units.filter(u => u.grp === grp && u.alive), at = men.map(u => [u.x, u.z]);
    RTS.tick(1 / 30, 60);
    const v = men.reduce((s, u, i) => s + Math.hypot(u.x - at[i][0], u.z - at[i][1]), 0) / men.length / 2;
    return { changed: L !== old && L.alive, v };
  }, g4[0]);
  t.ok(ld.changed, 'leaderDies: a new leader within a second');
  t.ok(ld.v > .5, `leaderDies: the squad keeps moving at ${ld.v.toFixed(2)} m/s`);
};
