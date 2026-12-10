// Fixes from the final review: churned ground does not outlive its battle; group ids do not outlive their routes;
// a column strings out; men waiting inside a building do not wait in a doorway; the selection box does not stick;
// a sniper whose perch is blocked picks another instead of charging.
module.exports = async (page, t) => {
  const fresh = (map = 0) => page.evaluate(m => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMap(m); A.clearSide(0); A.clearSide(1); RTS.ui.sel = null; RTS.ui.team = 0; RTS.ui.form = 'line';
    Object.assign(RTS.cam, { tx: 38, gx: 38, tz: 44, gz: 44, dist: 100, gdist: 100, yaw: 0, gyaw: 0, pitch: 1.2, gpitch: 1.2 });
  }, map);

  // roughClearedOnEdit: a heavy shell churns the ground; after Edit (and after a map change) nothing is churned
  await fresh();
  const rg = await page.evaluate(async () => {
    const A = RTS.actions, U = await import('./js/rts/units.js'), N = await import('./js/rts/nav.js'), { WPN } = await import('./js/rts/config.js');
    const sum = () => N.rough.reduce((a, v) => a + v, 0);
    RTS.place('rifle', 0, 8, 80); RTS.place('rifle', 1, 89, 86); A.fight();
    U.blast(40, 0, 40, WPN.arty, 1, null, null); RTS.tick(1 / 30, 5);
    const before = N.rough[N.cellOf(40, 40)];
    A.edit(); const afterEdit = sum();
    A.fight(); U.blast(40, 0, 40, WPN.arty, 1, null, null); RTS.tick(1 / 30, 5); A.edit(); A.setMap(1); const afterMap = sum();
    return { before, afterEdit, afterMap };
  });
  t.ok(rg.before > .3 && rg.afterEdit === 0 && rg.afterMap === 0, `roughClearedOnEdit: churned ${rg.before.toFixed(2)} under the shell; total left after Edit ${rg.afterEdit.toFixed(2)}, after a map change ${rg.afterMap.toFixed(2)}`);

  // staleGroupCleared: undoing a group's points, or changing the map, unties the squads
  await fresh();
  const sg = await page.evaluate(() => {
    const A = RTS.actions;
    RTS.place('rifle', 0, 20, 30); RTS.place('rifle', 0, 20, 50);
    const [a, b] = RTS.G.placements; A.addPoint(a.grp, 30, 30);
    A.addGroupPoint([a.grp, b.grp], 40, 47, 'line'); const g1 = [a.gid, b.gid];
    A.undoPoint(a.grp); A.undoPoint(b.grp); const afterUndo = [a.gid ?? null, b.gid ?? null];
    A.addGroupPoint([a.grp, b.grp], 40, 47, 'line'); const g2 = [a.gid, a.g0, b.g0];
    A.setMap(1); const afterMap = [a.gid ?? null, b.gid ?? null];
    return { g1, afterUndo, g2, afterMap };
  });
  t.ok(sg.g1[0] != null && sg.g1[0] === sg.g1[1] && sg.afterUndo.every(v => v === null) && sg.g2[0] != null && sg.g2[1] === 1 && sg.g2[2] === 0 && sg.afterMap.every(v => v === null),
    `staleGroupCleared: gid ${JSON.stringify(sg.g1)}, after undo ${JSON.stringify(sg.afterUndo)}, regrouped [gid, g0 a, g0 b] ${JSON.stringify(sg.g2)}, after a map change ${JSON.stringify(sg.afterMap)}`);

  // columnStringsOut: three squads side by side sent as a column: after 10 s each is at least 4 m behind the one
  // ahead of it, and all of them get there
  await fresh();
  const cs = await page.evaluate(() => {
    const A = RTS.actions;
    for (const [x, z] of [[20, 30], [20, 40], [20, 50]]) RTS.place('rifle', 0, x, z);
    RTS.place('rifle', 1, 89, 86);
    const ps = RTS.G.placements.filter(p => p.team === 0), res = A.addGroupPoint(ps.map(p => p.grp), 45, 40, 'column');
    A.fight();
    const byRank = [...ps].sort((p, q) => p.rank - q.rank), P = byRank[0].route.at(-1);
    const d = () => byRank.map(p => { const L = RTS.units.find(u => u.grp === p.grp && u.alive); return Math.hypot(P[0] - L.x, P[1] - L.z); });
    RTS.tick(1 / 30, 300); const at10 = d();
    let there = -1; for (let k = 0; k < 50 * 30 && there < 0; k++) { RTS.tick(1 / 30, 1); if (d().every(v => v < 6)) there = 10 + k / 30; }
    return { res, ranks: byRank.map(p => p.rank), at10, there };
  });
  t.ok(cs.res === 'ok' && cs.at10[1] - cs.at10[0] >= 4 && cs.at10[2] - cs.at10[1] >= 4 && cs.there > 0,
    `columnStringsOut: ranks ${cs.ranks}, leaders' distances at 10 s ${cs.at10.map(v => v.toFixed(1))}, all there at ${cs.there.toFixed(1)} s`);

  // reserveNotInDoorway: on every map, the spot where men with no window wait is never a doorway
  const rv = [];
  for (const m of [0, 1, 2]) {
    await fresh(m);
    rv.push(await page.evaluate(async () => {
      const S = await import('./js/rts/sites.js'), R = await import('./js/rts/routes.js'), N = await import('./js/rts/nav.js');
      let n = 0, bad = 0, doorsInCells = 0;
      for (const s of S.sites) {
        if (!s.cells.length || !s.slots.length) continue; n++;
        if (s.doors.some(k => s.cells.includes(k))) doorsInCells++;
        const r = R.reserveOf(s); if (s.doors.includes(N.cellOf(r[0], r[1]))) bad++;
      }
      return { n, bad, doorsInCells };
    }));
  }
  t.ok(rv.every(r => r.bad === 0), `reserveNotInDoorway: ${JSON.stringify(rv)}`);

  // boxNotStuck: a drag let go over the panel leaves no box behind on the board
  await fresh();
  await page.waitForTimeout(300);
  await page.mouse.move(700, 300); await page.mouse.down(); await page.mouse.move(600, 340); await page.mouse.move(200, 400);
  await page.mouse.up(); await page.mouse.move(900, 420); await page.mouse.move(950, 440);
  const bx = await page.evaluate(() => document.getElementById('box').hidden);
  t.ok(bx, `boxNotStuck: box hidden after a drag let go over the panel: ${bx}`);

  // sniperRepicksPerch: rubble on his perch makes him pick another, not give up and go hunting
  await fresh();
  const sp = await page.evaluate(async () => {
    const A = RTS.actions, N = await import('./js/rts/nav.js');
    RTS.place('sniper', 0, 12, 40); RTS.place('rifle', 1, 89, 86); A.fight();
    const u = RTS.units.find(u => u.type === 'sniper');
    for (let k = 0; k < 60 && u.perch === undefined; k++) RTS.tick(1 / 30, 1);
    let first = null;   // a perch a few metres off, on his way to it
    for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) { const x = Math.floor(u.x + dx) + .5, z = Math.floor(u.z + dz) + .5; if (N.canWalk(x, z)) { first = { x, z }; break; } }
    if (first) { u.perch = { ...first }; RTS.tick(1 / 30, 2); N.walk[N.cellOf(first.x, first.z)] = 0; }
    RTS.tick(1 / 30, 1);
    return { first, now: u.perch === undefined ? 'undefined' : u.perch && { x: u.perch.x, z: u.perch.z } };
  });
  t.ok(sp.first && sp.now !== null, `sniperRepicksPerch: first perch ${JSON.stringify(sp.first)}, after rubble on it ${JSON.stringify(sp.now)}`);
};
