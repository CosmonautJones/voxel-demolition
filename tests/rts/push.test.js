// Push on: a squad on a route fires on the move past an enemy 20 m off, stops to fight one at 8 m, goes on once
// it is quiet again, and a squad holding a point goes hunting after 20 s with nothing seen
module.exports = async (page, t) => {
  // blue rifles march north along x = 8 on Farmland; red rifles are put at (rx, 46..54) and hold there.
  // Both sides are made very tough, so the numbers measure behaviour rather than who wins.
  const setup = (rx, route) => page.evaluate(([rx, route]) => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMap(2); A.clearSide(0); A.clearSide(1);
    if (!RTS.place('rifle', 0, 8, 12) || !RTS.place('rifle', 1, 85, 50)) throw new Error('cannot place');
    RTS.G.placements[0].route = route; RTS.G.placements[1].route = [[rx, 50]];
    if (!RTS.place('rifle', 1, 85, 82)) throw new Error('cannot place the far red squad'); RTS.G.placements.at(-1).route = [[85, 83]];   // far off, so the battle goes on when the near squad falls
    A.fight();
    const P = RTS.G.placements, red = RTS.units.filter(u => u.grp === P[1].grp);
    red.forEach((u, i) => { u.x = rx + (i % 2) * .8; u.z = 47 + i * 1.2; });
    for (const u of RTS.units) u.hp = 1e5;
    return [P[0].grp, P[1].grp];
  }, [rx, route]);
  const speed = 2.7;

  // pushesPastContact: red 20 m off at x = 28
  let [bg] = await setup(28, [[8, 88]]);
  const p = await page.evaluate(async bg => {
    const R = await import('./js/rts/routes.js'), U = await import('./js/rts/units.js');
    const men = RTS.units.filter(u => u.grp === bg), plan = R.plans.get(bg), seen = new WeakSet();
    let level = 0, dist = 0, rounds = 0, modes = new Set();
    for (let s = 0; s < 40 * 30; s++) {
      const at = men.map(u => [u.x, u.z]);
      RTS.tick(1 / 30, 1);
      for (const sh of U.shots) if (!seen.has(sh)) { seen.add(sh); if (sh.team === 0 && Math.abs(plan.leader.z - 50) < 13.5) rounds++; }
      if (Math.abs(plan.leader.z - 50) < 13.5) { level++; modes.add(plan.mode); men.forEach((u, i) => { dist += Math.hypot(u.x - at[i][0], u.z - at[i][1]); }); }
      if (plan.leader.z > 70) break;
    }
    return { v: dist / men.length / (level / 30), secs: level / 30, rounds, modes: [...modes] };
  }, bg);
  t.ok(p.secs > 7 && p.v >= .6 * speed, `pushesPastContact: ${p.v.toFixed(2)} m/s over the ${p.secs.toFixed(1)} s level with them (modes ${p.modes})`);
  t.ok(p.rounds >= 6, `pushesPastContact: blue fired ${p.rounds} rounds on the move`);

  // stopsWhenClose and resumesWhenQuiet: red 8 m off at x = 16
  [bg] = await setup(16, [[8, 88]]);
  const c = await page.evaluate(async bg => {
    const R = await import('./js/rts/routes.js'), U = await import('./js/rts/units.js');
    const men = RTS.units.filter(u => u.grp === bg), plan = R.plans.get(bg), out = {};
    let sightT = -1, fightT = -1;
    for (let s = 0; s < 40 * 30 && fightT < 0; s++) {
      RTS.tick(1 / 30, 1);
      if (sightT < 0 && men.some(u => u.tgt && u.los && Math.hypot(u.tgt.x - u.x, u.tgt.z - u.z) < 12)) sightT = s / 30;   // an enemy in sight within 12 m
      if (plan.mode === 'fight') fightT = s / 30;
    }
    out.sightT = sightT; out.fightT = fightT;
    RTS.tick(1 / 30, 30);
    const at = men.map(u => [u.x, u.z]); RTS.tick(1 / 30, 120);
    out.v = men.reduce((a, u, i) => a + Math.hypot(u.x - at[i][0], u.z - at[i][1]), 0) / men.length / 4;
    const rg = RTS.G.placements[1].grp; for (const u of RTS.units) if (u.grp === rg) U.__test.kill(u);
    let back = -1;
    for (let s = 0; s < 6 * 30 && back < 0; s++) { RTS.tick(1 / 30, 1); if (plan.mode === 'move') back = s / 30; }
    out.back = back;
    return out;
  }, bg);
  t.ok(c.sightT >= 0 && c.fightT >= 0 && c.fightT - c.sightT <= 1, `stopsWhenClose: saw them within 12 m at ${c.sightT.toFixed(2)} s, fighting at ${c.fightT.toFixed(2)} s`);
  t.ok(c.v < .3, `stopsWhenClose: ${c.v.toFixed(2)} m/s while red lives`);
  t.ok(c.back >= 0 && c.back <= 4, `resumesWhenQuiet: moving again ${c.back.toFixed(2)} s after red fell`);

  // holdThenHunt: a short route into empty country; red holds far off in the other corner
  const h = await page.evaluate(async () => {
    const A = RTS.actions; A.edit(); A.setMap(2); A.clearSide(0); A.clearSide(1);
    if (!RTS.place('rifle', 0, 10, 12) || !RTS.place('rifle', 1, 85, 82)) throw new Error('cannot place');
    RTS.G.placements[0].route = [[13, 16]]; RTS.G.placements[1].route = [[85, 83]];
    A.fight();
    const R = await import('./js/rts/routes.js'), plan = R.plans.get(RTS.G.placements[0].grp);
    let holdT = -1, huntT = -1;
    for (let s = 0; s < 40 * 30 && huntT < 0; s++) {
      RTS.tick(1 / 30, 3); const m = plan.mode;
      if (holdT < 0 && m === 'hold') holdT = s / 10;
      if (m === 'hunt') huntT = s / 10;
    }
    return { holdT, huntT };
  });
  t.ok(h.holdT >= 0 && h.huntT >= 0 && Math.abs(h.huntT - h.holdT - 20) <= 1.5, `holdThenHunt: hold at ${h.holdT} s, hunt at ${h.huntT} s`);
};
