// Buildings under fire: a blocked doorway closes; a squad whose way in is blocked gives up and hunts; a squad on its
// way in stops to fight a close enemy; survivors of a lost building get out; a building the enemy holds is not
// entered; changing map clears the orders given for the old one. The Village house at voxel (152, 140), door at z = 28 m.
module.exports = async (page, t) => {
  // a fresh Village with the given squads; returns the house's site index and the squads' groups
  const setup = (squads) => page.evaluate(async (squads) => {
    const A = RTS.actions, S = await import('./js/rts/sites.js'), { W } = await import('./js/world.js');
    for (const i of window.__laid || []) W.mat[i] = 0; window.__laid = [];   // concrete laid by a test has no rendered block, so a reset keeps it
    if (RTS.G.phase !== 'setup') A.edit(); A.setMap(0); A.edit(); A.clearSide(0); A.clearSide(1);
    const site = S.sites.findIndex(s => Math.abs(s.x0 - 30.4) < .01 && Math.abs(s.z0 - 28) < .01);
    for (const [type, team, x, z, route, occ] of squads) {
      if (!RTS.place(type, team, x, z)) throw new Error('cannot place ' + [type, x, z]);
      const p = RTS.G.placements.at(-1); if (route) p.route = route; if (occ) p.occ = site;
    }
    return { site, grps: RTS.G.placements.map(p => p.grp) };
  }, squads);
  // fill every doorway of the house with concrete, floor to lintel, and re-read those cells
  const blockDoors = (site) => page.evaluate(async (site) => {
    const S = await import('./js/rts/sites.js'), N = await import('./js/rts/nav.js'), { NC } = await import('./js/rts/config.js'), { W, idx } = await import('./js/world.js'), { CONC } = await import('./js/constants.js');
    for (const k of S.sites[site].doors) {
      const cx = k % NC, cz = k / NC | 0;
      for (let z = cz * 5; z < cz * 5 + 5; z++) for (let x = cx * 5; x < cx * 5 + 5; x++) for (let y = 1; y <= 9; y++) if (!W.mat[idx(x, y, z)]) { W.mat[idx(x, y, z)] = CONC; (window.__laid ||= []).push(idx(x, y, z)); }
      N.navAround(cx + .5, cz + .5, .5);
    }
    return S.sites[site].doors.length;
  }, site);
  const RED = [['rifle', 1, 85, 82, [[85, 83]]], ['rifle', 1, 85, 20, [[85, 21]]]];   // two red squads holding far off

  // doorwayBlockedClosesIt: once its doorways are filled, the occupy field from inside no longer reaches the open ground
  let { site } = await setup(RED);
  const nd = await blockDoors(site);
  const closed = await page.evaluate(async (site) => {
    const S = await import('./js/rts/sites.js'), N = await import('./js/rts/nav.js'), { NC } = await import('./js/rts/config.js');
    const s = S.sites[site], k = s.cells[s.cells.length >> 1], F = new Float32Array(NC * NC);
    N.fillField(F, [k % NC + .5, (k / NC | 0) + .5], true); return F[N.cellOf(8.5, 48.5)] >= 1e8;
  }, site);
  t.ok(nd >= 1 && closed, `doorwayBlockedClosesIt: ${nd} doorway(s) filled, open ground unreachable from inside: ${closed}`);

  // approachStuckGivesUp: sent into the house with its doorways blocked, the squad gives up and hunts
  let grps; ({ site, grps } = await setup([['rifle', 0, 12, 30, null, true], ...RED]));
  await blockDoors(site);
  const st = await page.evaluate(async (g) => {
    const R = await import('./js/rts/routes.js'); RTS.actions.fight();
    let k = 0; for (; k < 45 && R.plans.get(g)?.mode !== 'hunt' && R.plans.has(g); k++) RTS.tick(1 / 30, 30);
    return { mode: R.plans.get(g)?.mode ?? 'none', t: k };
  }, grps[0]);
  t.ok(st.mode === 'hunt' || st.mode === 'none', `approachStuckGivesUp: plan ${st.mode} after ${st.t} s`);

  // approachStopsToFight: on its way into the house, the squad stops to fight an enemy squad 7 m off
  ({ site, grps } = await setup([['rifle', 0, 12, 30, null, true], ...RED]));
  const fi = await page.evaluate(async (grps) => {
    const R = await import('./js/rts/routes.js'); RTS.actions.fight();
    RTS.units.filter(u => u.grp === grps[2]).forEach((u, i) => { u.x = 19 + (i % 2); u.z = 28 + i; u.hp = 1e9; });
    let fight = false; for (let k = 0; k < 8 * 30 && !fight; k++) { RTS.tick(1 / 30, 1); fight = R.plans.get(grps[0])?.mode === 'fight'; }
    return fight;
  }, grps);
  t.ok(fi, 'approachStopsToFight: the squad stopped to fight on its way in');

  // survivorsLeaveRoofless: blue holds the house, then its upper floor and roof are taken off; the men come out,
  // and the house's doorways become plain ground again
  ({ site, grps } = await setup([['rifle', 0, 12, 30, null, true], ...RED]));
  const sv = await page.evaluate(async ([site, grps]) => {
    const S = await import('./js/rts/sites.js'), N = await import('./js/rts/nav.js'), R = await import('./js/rts/routes.js'), { W, idx } = await import('./js/world.js'), { AIR } = await import('./js/constants.js');
    RTS.actions.fight();
    const men = RTS.units.filter(u => u.grp === grps[0]);
    for (let k = 0; k < 45 && men.filter(u => u.slot).length < 3; k++) RTS.tick(1 / 30, 30);
    const slotted = men.filter(u => u.slot).length;
    for (let z = 140; z < 140 + 40; z++) for (let x = 152; x < 152 + 40; x++) for (let y = 10; y < W.yUse; y++) W.mat[idx(x, y, z)] = AIR;
    const s = S.sites[site];
    for (let k = 0; k < 25 * 3; k++) { RTS.tick(1 / 30, 10); if (men.every(u => !u.alive || S.siteAt(u.x, u.z) !== site)) break; }
    return { slotted, dead: !S.siteAlive(site), out: men.filter(u => u.alive && S.siteAt(u.x, u.z) !== site).length, alive: men.filter(u => u.alive).length,
      mode: R.plans.get(grps[0])?.mode ?? 'none', doors: s.doors.filter(k => N.door[k]).length };
  }, [site, grps]);
  t.ok(sv.slotted >= 3 && sv.dead, `survivorsLeaveRoofless: ${sv.slotted} men were at windows, the roofless house no longer counts: ${sv.dead}`);
  t.ok(sv.alive > 0 && sv.out === sv.alive, `survivorsLeaveRoofless: ${sv.out} of ${sv.alive} survivors got out (plan ${sv.mode})`);
  t.ok(sv.doors === 0, `ruinedDoorsOpen: ${sv.doors} doorway cells still closed to hunters`);

  // enemyHeldHouseRefused: blue holds the house; a red squad sent into it from just outside its door never goes in
  ({ site, grps } = await setup([['rifle', 0, 12, 30, null, true], ['rifle', 1, 85, 30, null, true], ...RED]));
  const eh = await page.evaluate(async ([site, grps]) => {
    const S = await import('./js/rts/sites.js'), R = await import('./js/rts/routes.js'), N = await import('./js/rts/nav.js'); RTS.actions.fight();
    const blue = RTS.units.filter(u => u.grp === grps[0]), red = RTS.units.filter(u => u.grp === grps[1]);
    [...blue, ...red].forEach(u => { u.hp = 1e9; });
    red.forEach((u, i) => { u.x = 70 + i; u.z = 60; });   // out of the way while blue goes in
    for (let k = 0; k < 45 && blue.filter(u => u.slot).length < 3; k++) RTS.tick(1 / 30, 30);
    const s = S.sites[site], held = blue.filter(u => u.slot).length;
    red.forEach((u, i) => { u.x = 33 + i * .8; u.z = 24.5; });
    const pl = R.plans.get(grps[1]); if (pl) { pl.lx = red[0].x; pl.lz = red[0].z; }
    let inside = 0;
    for (let k = 0; k < 20 * 3; k++) { RTS.tick(1 / 30, 10); inside = Math.max(inside, red.filter(u => s.cells.includes(N.cellOf(u.x, u.z))).length); }
    return { held, inside, mode: R.plans.get(grps[1])?.mode ?? 'none' };
  }, [site, grps]);
  t.ok(eh.held >= 3 && eh.inside === 0, `enemyHeldHouseRefused: blue holds with ${eh.held}, red men that got in: ${eh.inside} (red plan ${eh.mode})`);

  // mapChangeClearsOrders: routes and building orders belong to the map they were drawn on
  const mc = await page.evaluate(async () => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMap(0); A.clearSide(0); A.clearSide(1);
    RTS.place('rifle', 0, 12, 30); const g = RTS.G.placements.at(-1).grp;
    A.addPoint(g, 18, 30); A.addPoint(g, 34, 32);
    const before = [RTS.G.placements.at(-1).route?.length, RTS.G.placements.at(-1).occ];
    A.setMap(1); const p = RTS.G.placements.find(q => q.team === 0);
    const after = p ? [p.route?.length ?? 0, p.occ ?? -1] : ['gone', -1];
    A.setMap(0); return { before, after };
  });
  t.ok(mc.before[0] === 2 && mc.before[1] >= 0 && (mc.after[0] === 0 || mc.after[0] === 'gone') && mc.after[1] === -1,
    `mapChangeClearsOrders: before ${mc.before}, after ${mc.after}`);
};
