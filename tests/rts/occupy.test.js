// Occupy: a squad sent into a house takes its window slots and fires out of them; a second squad of the same side is
// refused; a squad whose house is flattened on the way goes hunting; squads not sent in never stand in a doorway
const SEED = `let q = 99; Math.random = () => { q |= 0; q = q + 0x6D2B79F5 | 0; let x = Math.imul(q ^ q >>> 15, 1 | q); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };`;
module.exports = async (page, t) => {
  // Village: the house built at voxel (152, 140), its front (door) wall at z = 28 m
  const setup = (squads) => page.evaluate(async (squads) => {
    const A = RTS.actions, S = await import('./js/rts/sites.js');
    if (RTS.G.phase !== 'setup') A.edit(); A.setMap(0); A.clearSide(0); A.clearSide(1);
    const site = S.sites.findIndex(s => Math.abs(s.x0 - 30.4) < .01 && Math.abs(s.z0 - 28) < .01);
    for (const [type, team, x, z, route, occ] of squads) {
      if (!RTS.place(type, team, x, z)) throw new Error('cannot place ' + [type, x, z]);
      const p = RTS.G.placements.at(-1); if (route) p.route = route; if (occ) p.occ = site;
    }
    A.fight(); return { site, grps: RTS.G.placements.map(p => p.grp) };
  }, squads);

  // squadTakesHouse, then firesOutOfWindows: red holds far off until blue is in, then a red squad is put 20 m in front
  let { site, grps } = await setup([['rifle', 0, 12, 30, null, true], ['rifle', 1, 85, 82, [[85, 83]]], ['rifle', 1, 85, 20, [[85, 21]]]]);
  t.ok(site >= 0, `the house is site ${site}`);
  const a = await page.evaluate(async ([site, grps]) => {
    const S = await import('./js/rts/sites.js'), N = await import('./js/rts/nav.js'), U = await import('./js/rts/units.js'), { W, idx } = await import('./js/world.js'), { GLASS } = await import('./js/constants.js');
    const s = S.sites[site], men = RTS.units.filter(u => u.grp === grps[0]);
    let inT = -1;
    for (let k = 0; k < 45 && inT < 0; k++) { RTS.tick(1 / 30, 30); if (men.filter(u => u.slot).length >= 4) inT = k + 1; }
    const slotted = men.filter(u => u.slot), inCells = slotted.every(u => s.cells.includes(N.cellOf(u.x, u.z)));
    const glass = () => { let n = 0; for (let x = 152; x < 184; x++) for (let y = 1; y < 15; y++) if (W.mat[idx(x, y, 140)] === GLASS) n++; return n; };
    const g0 = glass(), red = RTS.units.filter(u => u.grp === grps[2]);
    red.forEach((u, i) => { u.x = 31 + i * 1.1; u.z = 8; u.y = 0; });
    const seen = new WeakSet(); let rounds = 0;
    for (let k = 0; k < 20 * 30; k++) { RTS.tick(1 / 30, 1); for (const sh of U.shots) if (!seen.has(sh)) { seen.add(sh); if (sh.team === 0) rounds++; } }
    return { inT, slotted: slotted.length, inCells, holder: s.holder[0] === grps[0], g0, g1: glass(), rounds };
  }, [site, grps]);
  t.ok(a.inT > 0, `squadTakesHouse: ${a.slotted} men in window slots after ${a.inT} s`);
  t.ok(a.slotted > 0 && a.inCells, 'squadTakesHouse: every slotted man stands in a cell of the house');
  t.ok(a.holder, 'squadTakesHouse: the house is held by the squad');
  t.ok(a.g1 < a.g0, `firesOutOfWindows: front glass ${a.g0} -> ${a.g1}`);
  t.ok(a.rounds >= 6, `firesOutOfWindows: blue fired ${a.rounds} rounds`);

  // sameSideRefused: two blue squads sent into the same house
  ({ site, grps } = await setup([['rifle', 0, 12, 30, null, true], ['rifle', 0, 12, 50, null, true], ['rifle', 1, 85, 82, [[85, 83]]]]));
  const r = await page.evaluate(async grps => { const R = await import('./js/rts/routes.js'); return [R.plans.get(grps[0])?.occ, R.plans.get(grps[1])?.occ, R.plans.get(grps[1])?.pts.length]; }, grps);
  t.ok(r[0] === site && r[1] === -1 && r[2] >= 1, `sameSideRefused: first ${r[0]}, second ${r[1]} with ${r[2]} plain waypoint(s)`);

  // siteGoneMidRoute: the house is flattened while the squad is still on its way
  ({ site, grps } = await setup([['rifle', 0, 8, 12, [[20, 14]], true], ['rifle', 1, 85, 82, [[85, 83]]]]));
  const g = await page.evaluate(async ([site, grps, SEED]) => {
    const S = await import('./js/rts/sites.js'), R = await import('./js/rts/routes.js'), U = await import('./js/rts/units.js'), { WPN } = await import('./js/rts/config.js');
    const rnd = Math.random; eval(SEED);
    const s = S.sites[site], cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2, plan = R.plans.get(grps[0]);
    for (let k = 0; k < 54; k++) U.blast(cx + (k % 3 - 1) * 2.2, [.5, 2.5, 4, 5.5, 7, 8.5][k / 9 | 0], cz + ((k / 3 | 0) % 3 - 1) * 2.2, WPN.arty, 1, null, null);
    let dead = -1, hunt = -1, dist = 0;
    for (let k = 0; k < 15 * 30 && hunt < 0; k++) {
      RTS.tick(1 / 30, 1);
      if (dead < 0 && !S.siteAlive(site)) { dead = k / 30; dist = Math.hypot(plan.leader.x - cx, plan.leader.z - cz); }
      if (plan.mode === 'hunt') hunt = k / 30;
    }
    Math.random = rnd;
    return { dead, hunt, dist, planOf: RTS.units.filter(u => u.grp === grps[0] && R.planOf(u)).length };
  }, [site, grps, SEED]);
  t.ok(g.dead >= 0 && g.hunt >= 0 && g.hunt - g.dead <= 1.5, `siteGoneMidRoute: dead at ${g.dead.toFixed(2)} s with the squad ${g.dist.toFixed(1)} m off, hunting at ${g.hunt.toFixed(2)} s`);
  t.ok(g.dist > 8 && g.planOf === 0, 'siteGoneMidRoute: it was still on its way, and its men now have no plan');

  // hunterIgnoresDoors: thirty seconds of an ordinary battle; nobody without an order to go in stands in a doorway
  // (auto-fill sends some squads into buildings: their men walk through doorways, the rest must not)
  const h = await page.evaluate(async () => {
    const A = RTS.actions, N = await import('./js/rts/nav.js'), R = await import('./js/rts/routes.js'); A.edit(); A.setMap(0); A.clearSide(0); A.clearSide(1); A.autofill(0); A.autofill(1); A.fight();
    let bad = 0, checks = 0;
    for (let k = 0; k < 30 * 3; k++) { RTS.tick(1 / 30, 10); for (const u of RTS.units) if (u.alive && u.kind === 'inf' && R.planOf(u)?.mode !== 'occupy') { checks++; if (N.door[N.cellOf(u.x, u.z)]) bad++; } }
    return { bad, checks };
  });
  t.ok(h.checks > 1000 && h.bad === 0, `hunterIgnoresDoors: ${h.bad} of ${h.checks} looks found a hunter in a doorway`);
};
