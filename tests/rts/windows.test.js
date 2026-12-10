// Windows: a squad in a house fights it like soldiers. Men take the windows that face the enemy, shift to a window
// that shows him, duck below the sill between shots, and a squad near the door goes in rather than stopping outside.
// The Village house at voxel (152, 140): x 30.4-36.8, z 28-34.4 m, its door on the front (z = 28) wall at x 34-36.
module.exports = async (page, t) => {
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
  // put a squad's men somewhere, hard to kill; its plan (a held point) keeps them there
  const PUT = `(grp, x, z, hp) => RTS.units.filter(u => u.grp === grp).forEach((u, i) => { u.x = x + (i % 3) * 1.1; u.z = z + (i / 3 | 0) * 1.1; u.y = 0; u.hp = hp; })`;

  // noSlotInDoorway: a man at a window never stands in a doorway (he would block the way in, in the open)
  const nd = await page.evaluate(async () => {
    const A = RTS.actions, S = await import('./js/rts/sites.js'), N = await import('./js/rts/nav.js'); let bad = 0, n = 0;
    for (const m of [0, 1, 2]) { if (RTS.G.phase !== 'setup') A.edit(); A.setMap(m); for (const s of S.sites) for (const q of s.slots) { n++; if (s.doors.includes(q.k)) bad++; } }
    A.setMap(0); return { bad, n };
  });
  t.ok(nd.n > 50 && nd.bad === 0, `noSlotInDoorway: ${nd.bad} of ${nd.n} window slots stand in a doorway`);

  // windowsFaceEnemy: blue goes in from just outside the door while red stands west of the house: the west windows fill
  let { site, grps } = await setup([['rifle', 0, 12, 30, null, true], ['rifle', 1, 85, 82, [[85, 83]]]]);
  const wf = await page.evaluate(async ([grps, PUT]) => {
    const put = eval(PUT); RTS.tick(1 / 30, 1);
    put(grps[0], 34, 23, 1e9); put(grps[1], 19, 30, 1e9);
    const men = RTS.units.filter(u => u.grp === grps[0]);
    for (let k = 0; k < 25 && men.filter(u => u.slot).length < 6; k++) RTS.tick(1 / 30, 30);
    return { slotted: men.filter(u => u.slot).length, west: men.filter(u => u.slot && u.slot.dx < 0).length, faces: men.filter(u => u.slot).map(u => [u.slot.dx, u.slot.dz].join()) };
  }, [grps, PUT]);
  t.ok(wf.slotted >= 5 && wf.west === 3, `windowsFaceEnemy: ${wf.west} of the 3 west windows held, ${wf.slotted} men at windows (${wf.faces.join(' ')})`);

  // shiftsToBetterWindow: then red moves round to the east side: a man takes an east window within 12 s
  const sh = await page.evaluate(async ([grps, PUT]) => {
    const put = eval(PUT), men = RTS.units.filter(u => u.grp === grps[0]), east0 = men.filter(u => u.slot && u.slot.dx > 0).length;
    put(grps[1], 43.5, 30, 1e9); let at = -1;
    for (let k = 0; k < 12 * 30 && at < 0; k++) { RTS.tick(1 / 30, 1); if (men.some(u => u.slot && u.slot.dx > 0)) at = k / 30; }
    return { at, east0 };
  }, [grps, PUT]);
  t.ok(sh.east0 === 0 && sh.at >= 0, `shiftsToBetterWindow: ${sh.east0} at east windows before; a man at one ${sh.at.toFixed(1)} s after red moved`);

  // duckedIsHarderToHit: 120 rounds from 17 m at the height a man shows in the window, at him standing and ducked
  const hits = [];
  for (const duck of [false, true]) {
    ({ site, grps } = await setup([['rifle', 0, 12, 30, null, true], ['rifle', 1, 85, 82, [[85, 83]]]]));
    hits.push(await page.evaluate(async ([site, grps, duck]) => {
      const S = await import('./js/rts/sites.js'), U = await import('./js/rts/units.js');
      const q = S.sites[site].slots.find(q => q.dz < 0 && !S.sites[site].doors.includes(q.k));
      const men = RTS.units.filter(u => u.grp === grps[0]), u = men[0];
      men.slice(1).forEach(m => { m.x = 8; m.z = 60; });
      u.x = q.x; u.z = q.z; u.y = 0; u.slot = q; q.by = u.id; u.hp = 1e9; u.duck = duck; u.inCover = false; u.cv = null;
      let n = 0; const hp0 = u.hp;
      for (let k = 0; k < 120; k++) {
        U.shots.length = 0; const h = u.hp;
        U.__test.fire('bullet', 1, q.x, 1.45, 12, q.x, 1.45, q.z, .045, null);
        for (let s = 0; s < 30 && U.shots.length; s++) U.__test.stepShots(1 / 60);
        if (u.hp < h) n++;
      }
      return n;
    }, [site, grps, duck]));
  }
  t.ok(hits[0] >= 10 && hits[1] <= hits[0] * .25, `duckedIsHarderToHit: standing ${hits[0]} hits, ducked ${hits[1]}`);

  // commitsAtDoor: blue, sent in, is 6 m in front of the door with red 5 m behind it in the open: blue goes in, never stopping to fight
  ({ site, grps } = await setup([['rifle', 0, 12, 30, null, true], ['rifle', 1, 85, 82, [[85, 83]]]]));
  const cd = await page.evaluate(async ([site, grps, PUT]) => {
    const put = eval(PUT), S = await import('./js/rts/sites.js'), N = await import('./js/rts/nav.js'), R = await import('./js/rts/routes.js');
    RTS.tick(1 / 30, 1); put(grps[0], 34, 22, 1e9); put(grps[1], 34, 17, 1e9);
    const plan = R.plans.get(grps[0]), men = RTS.units.filter(u => u.grp === grps[0]), s = S.sites[site];
    let fought = false, inside = 0;
    for (let k = 0; k < 10 * 30; k++) { RTS.tick(1 / 30, 1); if (plan.mode === 'fight') fought = true; }
    inside = men.filter(u => s.cells.includes(N.cellOf(u.x, u.z))).length;
    return { fought, inside, mode: plan.mode };
  }, [site, grps, PUT]);
  t.ok(cd.inside >= 4 && !cd.fought, `commitsAtDoor: ${cd.inside} men inside after 10 s, stopped to fight: ${cd.fought} (now ${cd.mode})`);
};
