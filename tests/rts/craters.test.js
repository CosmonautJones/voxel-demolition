// Craters: shells dig the ground. A crater is the expected size, hides a man lying low in it, slows men crossing it,
// is taken as cover, is never dug under a building, and dozens of them leave the battle step as cheap as before.
const SEED = `let q = 7; Math.random = () => { q |= 0; q = q + 0x6D2B79F5 | 0; let x = Math.imul(q ^ q >>> 15, 1 | q); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };`;
module.exports = async (page, t) => {
  // a blue rifle squad (moved where each case needs it) and a red one far off; open ground in the Village's west fields
  const setup = (route) => page.evaluate(async (route) => {
    const A = RTS.actions;
    if (RTS.G.phase !== 'setup') A.edit(); A.setMap(0); A.clearSide(0); A.clearSide(1);
    RTS.place('rifle', 0, 10, 50); if (route) RTS.G.placements.at(-1).route = route;
    RTS.place('rifle', 1, 85, 82); RTS.G.placements.at(-1).route = [[85, 83]];
    A.fight(); return RTS.G.placements.map(p => p.grp);
  }, route);

  // craterDigs: a howitzer round bursting on open ground
  await setup(null);
  const cd = await page.evaluate(async () => {
    const U = await import('./js/rts/units.js'), T = await import('./js/rts/terrain.js'), { WPN } = await import('./js/rts/config.js');
    U.blast(12, 0, 46, WPN.arty, 1, null, null);
    let r = 0; for (let s = 0; s < 3; s += .05) if (T.heightAt(12 + s, 46) < -.05) r = s;
    return { c: T.heightAt(12, 46), r, out: T.heightAt(14, 46), out2: T.heightAt(12, 48) };
  });
  t.ok(cd.c >= -.85 && cd.c <= -.5 && cd.r >= 1.4 && cd.r <= 2.2 && cd.out >= 0 && cd.out2 >= 0,
    `craterDigs: ${cd.c.toFixed(2)} m deep at the centre, ${cd.r.toFixed(2)} m to its edge, ${cd.out.toFixed(3)} / ${cd.out2.toFixed(3)} m 2 m out`);

  // craterHides: a man lying low in the crater can't be seen by a man on the open ground 20 m off; on flat ground he can
  const ch = await page.evaluate(async () => {
    const U = await import('./js/rts/units.js'), T = await import('./js/rts/terrain.js'), C = await import('./js/rts/cover.js');
    const blue = RTS.units.filter(u => u.team === 0), red = RTS.units.find(u => u.team === 1);
    const lie = (u, x, z) => { u.x = x; u.z = z; u.y = T.heightAt(x, z); u.cv = { x, z, top: .8, ...C.poseFor(.8) }; u.inCover = true; u.duck = true; };
    red.x = 32; red.z = 46; red.y = 0;
    lie(blue[0], 12, 46); const hid = !U.__test.los(red, blue[0]);
    lie(blue[1], 12, 50); red.z = 50; const seen = U.__test.los(red, blue[1]);
    return { hid, seen };
  });
  t.ok(ch.hid && ch.seen, `craterHides: hidden in the crater ${ch.hid}, seen on flat ground ${ch.seen}`);

  // craterAsCover: a man 2.5 m from the crater, fired on from 20 m, takes cover in it
  const cc = await page.evaluate(async () => {
    const T = await import('./js/rts/terrain.js'), C = await import('./js/rts/cover.js');
    const u = RTS.units.find(u => u.team === 0); u.x = 14.6; u.z = 46.4; u.cv = null; u.inCover = false;
    const c = C.findCover(u, 34, 46);
    return c ? { x: c.x, z: c.z, h: T.heightAt(c.x, c.z) } : null;
  });
  t.ok(cc && cc.h < -.3, `craterAsCover: cover found at ${cc && [cc.x, cc.z]}, ${cc && cc.h.toFixed(2)} m down`);

  // noDigUnderBuildings: a round bursting against the Village house's front wall leaves its floor alone
  const nb = await page.evaluate(async () => {
    const U = await import('./js/rts/units.js'), T = await import('./js/rts/terrain.js'), { WPN } = await import('./js/rts/config.js');
    U.blast(33.6, 0, 27.4, WPN.arty, 1, null, null);
    let worst = 0; for (let x = 30.4; x <= 36.8; x += .1) for (let z = 28; z <= 34.4; z += .1) worst = Math.max(worst, Math.abs(T.heightAt(x, z)));
    return { worst, outside: T.heightAt(33.6, 26.6) };
  });
  t.ok(nb.worst < 1e-6 && nb.outside < -.3, `noDigUnderBuildings: the floor moved ${nb.worst.toFixed(4)} m, the ground outside ${nb.outside.toFixed(2)} m`);

  // craterSlows: a squad crossing six craters takes longer than over flat ground
  const cross = async (dig) => {
    const grps = await setup([[25, 50]]);
    return page.evaluate(async ([grps, dig, SEED]) => {
      const U = await import('./js/rts/units.js'), R = await import('./js/rts/routes.js'), { WPN } = await import('./js/rts/config.js');
      const rnd = Math.random; eval(SEED);
      RTS.units.filter(u => u.grp === grps[0]).forEach((u, i) => { u.x = 10 + (i % 3) * .8; u.z = 49 + (i / 3 | 0) * .8; });
      if (dig) for (const x of [14, 17.5, 21]) for (const z of [48.3, 51.7]) U.blast(x, 0, z, WPN.arty, 1, null, null);
      const N = await import('./js/rts/nav.js'), plan = R.plans.get(grps[0]); let at = -1;
      const pace = [[0, 0], [0, 0]];   // [metres, seconds] walked by the leader on flat and on churned ground
      for (let k = 0; k < 30 * 30 && at < 0; k++) {
        const L = plan.leader, x = L.x, z = L.z, r = N.rough[N.cellOf(x, z)];
        RTS.tick(1 / 30, 1); if (plan.mode !== 'move') { at = k / 30; break; }
        const c = r > .6 ? 1 : r === 0 ? 0 : -1; if (c >= 0 && L === plan.leader) { pace[c][0] += Math.hypot(L.x - x, L.z - z); pace[c][1] += 1 / 30; }
      }
      Math.random = rnd; return { at, flat: pace[0][0] / pace[0][1], churned: pace[1][1] > .3 ? pace[1][0] / pace[1][1] : null };
    }, [grps, dig, SEED]);
  };
  const flat = (await cross(false)).at, rough = await cross(true);
  t.ok(flat > 0 && rough.at >= flat * 1.15, `craterSlows: ${flat.toFixed(1)} s over flat ground, ${rough.at.toFixed(1)} s across the craters`);
  t.ok(rough.churned !== null && rough.churned <= rough.flat * .88, `craterSlows: the leader walks ${rough.flat.toFixed(2)} m/s on flat ground, ${rough.churned?.toFixed(2)} m/s on churned`);

  // manyCratersCheap: forty rounds that dig craters leave the battle stepping as fast as forty that don't
  const steps = [];
  for (const crater of [false, true]) {
    await setup(null);
    steps.push(await page.evaluate(async ([crater, SEED]) => {
      const U = await import('./js/rts/units.js'), { WPN } = await import('./js/rts/config.js');
      const rnd = Math.random; eval(SEED);
      const w = crater ? WPN.arty : { ...WPN.arty, crater: null };
      const t0 = performance.now(); for (let k = 0; k < 40; k++) U.blast(30 + (k % 8) * 4, 0, 10 + (k / 8 | 0) * 4, w, 1, null, null); const blasts = performance.now() - t0;
      for (let k = 0; k < 30; k++) RTS.tick(1 / 30, 1);
      const t1 = performance.now(); for (let k = 0; k < 120; k++) RTS.tick(1 / 30, 1);
      Math.random = rnd; return { blasts, step: (performance.now() - t1) / 120 };
    }, [crater, SEED]));
  }
  t.ok(steps[1].step <= steps[0].step * 1.3 + .05 && steps[1].blasts <= steps[0].blasts * 1.5 + 10,
    `manyCratersCheap: a step takes ${steps[0].step.toFixed(3)} ms after forty plain blasts, ${steps[1].step.toFixed(3)} ms after forty craters; the blasts ${steps[0].blasts.toFixed(0)} / ${steps[1].blasts.toFixed(0)} ms`);
};
