// Snipers: a team of two that sees far and kills with one shot, outranges riflemen, stays put on a perch with no
// orders, fights from a house's windows, and comes at most once in an auto-filled army.
const SEED = `let q = 11; Math.random = () => { q |= 0; q = q + 0x6D2B79F5 | 0; let x = Math.imul(q ^ q >>> 15, 1 | q); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };`;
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
  const PUT = `(grp, x, z) => RTS.units.filter(u => u.grp === grp).forEach((u, i) => { u.x = x + (i % 3) * 1.1; u.z = z + (i / 3 | 0) * 1.1; u.y = 0; })`;

  // the card and the key
  await page.keyboard.press('Digit5');
  const card = await page.evaluate(() => ({ tool: RTS.ui.tool, n: document.querySelectorAll('#cards .card').length }));
  t.ok(card.tool === 'sniper' && card.n === 5, `sniperCard: key 5 picks ${card.tool}, ${card.n} cards`);

  // sniperOutranges: on the open line z = 46, snipers at x 10 and a red rifle squad holding at x 68
  let { grps } = await setup([['sniper', 0, 12, 40], ['rifle', 1, 85, 82, [[85, 83]]]]);
  const so = await page.evaluate(async ([grps, PUT, SEED]) => {
    const rnd = Math.random; eval(SEED); const put = eval(PUT);
    RTS.tick(1 / 30, 1); put(grps[0], 10, 46); put(grps[1], 68, 45);
    const R = await import('./js/rts/routes.js'); R.plans.get(grps[1]).pts = [[69, 46]];
    const sn = RTS.units.filter(u => u.grp === grps[0]), red = RTS.units.filter(u => u.grp === grps[1]);
    let first = -1;
    for (let k = 0; k < 20 * 30 && first < 0; k++) { RTS.tick(1 / 30, 1); if (red.some(u => !u.alive)) first = k / 30; }
    Math.random = rnd; return { first, hurt: sn.filter(u => u.hp < u.T.hp).length, dist: Math.min(...sn.map(u => Math.min(...red.map(e => Math.hypot(e.x - u.x, e.z - u.z))))) };
  }, [grps, PUT, SEED]);
  t.ok(so.first >= 0 && so.hurt === 0, `sniperOutranges: first red man down at ${so.first.toFixed(1)} s; snipers hurt ${so.hurt}; closest ${so.dist.toFixed(0)} m`);

  // oneShotKills: one round at a standing rifleman 40 m off on that clear line
  const ok = await page.evaluate(async () => {
    const U = await import('./js/rts/units.js'), red = RTS.units.find(u => u.team === 1 && u.alive);
    red.x = 50; red.z = 46; red.y = 0; red.hp = red.T.hp; red.cv = null; red.inCover = false; U.shots.length = 0;
    U.__test.fire('snipe', 0, 10, 1.45, 46, 50, U.__test.midH(red), 46, .006, null);
    for (let s = 0; s < 60 && U.shots.length; s++) U.__test.stepShots(1 / 60);
    return red.alive;
  });
  t.ok(!ok, 'oneShotKills: a rifleman hit by a sniper round at 40 m is dead');

  // sniperStaysPut: no orders, no enemy in sight for 30 s: the pair stay within 10 m of where they were set down
  ({ grps } = await setup([['sniper', 0, 12, 46], ['rifle', 1, 89, 86, [[89, 87]]]]));
  const sp = await page.evaluate(async ([grps, SEED]) => {
    const rnd = Math.random; eval(SEED);
    const sn = RTS.units.filter(u => u.grp === grps[0]), at = sn.map(u => [u.x, u.z]);
    for (let k = 0; k < 30; k++) RTS.tick(1 / 30, 30);
    Math.random = rnd; return sn.map((u, i) => Math.hypot(u.x - at[i][0], u.z - at[i][1]));
  }, [grps, SEED]);
  t.ok(sp.every(d => d <= 10), `sniperStaysPut: moved ${sp.map(d => d.toFixed(1)).join(', ')} m in 30 s`);

  // sniperAtWindow: sent into Old Town's tower at (25.6, 74.6), the pair take windows and hit a red man 45 m off
  // within 25 s (the Village house has no window with a clear view that far)
  const sw = await page.evaluate(async ([PUT, SEED]) => {
    const rnd = Math.random; eval(SEED); const put = eval(PUT);
    const A = RTS.actions, S = await import('./js/rts/sites.js'), R = await import('./js/rts/routes.js');
    if (RTS.G.phase !== 'setup') A.edit(); A.setMap(1); A.clearSide(0); A.clearSide(1);
    const site = S.sites.findIndex(s => Math.abs(s.x0 - 25.6) < .01 && Math.abs(s.z0 - 74.6) < .01);
    RTS.place('sniper', 0, 20, 72); RTS.G.placements.at(-1).occ = site;
    RTS.place('rifle', 1, 85, 82); RTS.G.placements.at(-1).route = [[85, 83]];
    A.fight(); const grps = RTS.G.placements.map(p => p.grp);
    RTS.tick(1 / 30, 1); put(grps[1], 43, 34); R.plans.get(grps[1]).pts = [[44, 35]];
    const sn = RTS.units.filter(u => u.grp === grps[0]), red = RTS.units.filter(u => u.grp === grps[1]); let hit = -1, slotted = 0;
    const hp = () => red.reduce((a, u) => a + Math.max(0, u.hp), 0); let hp0 = -1;   // red's health when the first sniper reached a window
    for (let k = 0; k < 25 * 30 && (hit < 0 || slotted < 2); k++) {
      RTS.tick(1 / 30, 1); slotted = Math.max(slotted, sn.filter(u => u.slot).length);
      if (hp0 < 0 && slotted) hp0 = hp(); else if (hit < 0 && hp0 >= 0 && hp() < hp0) hit = k / 30;
    }
    Math.random = rnd; return { site, hit, slotted, d: Math.min(...sn.map(u => Math.hypot(u.x - 44, u.z - 35))) };
  }, [PUT, SEED]);
  t.ok(sw.site >= 0 && sw.slotted === 2 && sw.hit >= 0, `sniperAtWindow: ${sw.slotted} snipers at windows of site ${sw.site}, a red man hit from a window at ${sw.hit.toFixed(1)} s, ${sw.d.toFixed(0)} m off`);

  // autofillOneSniper: twenty auto-filled armies a side: never two sniper teams, at least one with one
  const af = await page.evaluate(async (SEED) => {
    const A = RTS.actions, rnd = Math.random; eval(SEED); if (RTS.G.phase !== 'setup') A.edit();
    const n = [];
    for (let k = 0; k < 20; k++) for (const t of [0, 1]) { A.clearSide(t); RTS.autofill(t); n.push(RTS.G.placements.filter(p => p.team === t && p.type === 'sniper').length); }
    Math.random = rnd; return n;
  }, SEED);
  t.ok(Math.max(...af) <= 1 && af.some(v => v === 1), `autofillOneSniper: sniper teams per army ${af.join('')}`);
};
