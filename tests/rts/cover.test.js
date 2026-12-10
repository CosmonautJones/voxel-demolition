// Cover: the pose for a height, men taking cover behind a hedge, and cover that stops bullets without making men immune
module.exports = async (page, t) => {
  const pose = await page.evaluate(async () => { const C = await import('./js/rts/cover.js'); return [C.poseFor(.8), C.poseFor(1.3)]; });
  t.ok(pose[0].crouch && Math.abs(pose[0].eye - 1.02) < .01, `poseNumbers: low cover crouches, eye ${pose[0].eye}`);
  t.ok(!pose[1].crouch && Math.abs(pose[1].aim - 1.45) < .01, `poseNumbers: tall cover stands, aim ${pose[1].aim}`);

  // honest cover: one blue man, 20 m from a red rifle, in the open and then behind the 1 m garden wall at z 45.2 m
  const hits = await page.evaluate(async () => {
    const U = await import('./js/rts/units.js'), C = await import('./js/rts/cover.js'), { WPN } = await import('./js/rts/config.js');
    const A = RTS.actions; A.clearSide(0); A.clearSide(1);
    const rnd = Math.random; let s = 424242; Math.random = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let x = Math.imul(s ^ s >>> 15, 1 | s); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };   // the same 400 shots every run
    const shoot = (u, n) => {
      let hit = 0;
      for (let k = 0; k < n; k++) {
        const hp = u.hp = 1e9;
        U.__test.fire('bullet', 1, u.x, 1.02, u.z + 20, u.x, u.y + U.__test.midH(u), u.z, .028 + 20 * .0006, null);
        for (let s = 0; s < 40 && U.shots.length; s++) U.__test.stepShots(1 / 60);
        U.shots.length = 0; if (u.hp < hp) hit++;
      }
      return hit;
    };
    A.place('rifle', 0, 34.8, 50); const man = RTS.units.find(u => u.team === 0);
    for (const u of RTS.units) if (u !== man) u.alive = false;
    man.x = 10.5; man.z = 40.5; man.y = 0; man.cv = null; man.inCover = false;   // open field first
    const open = shoot(man, 200);
    man.x = 34.8; man.z = 44.95;
    const top = (await import('./js/rts/nav.js')).coverToward(man.x, man.z, man.x, man.z + 20);
    man.cv = { x: man.x, z: man.z, top, ...C.poseFor(top) }; man.inCover = true;
    const cover = shoot(man, 200);
    Math.random = rnd; A.clearSide(0); return { open, cover, top };
  });
  t.ok(hits.cover <= hits.open * .6, `coverIsHonest: behind the wall ${hits.cover}/200 hits, in the open ${hits.open}/200`);
  t.ok(hits.cover > 0, 'coverIsHonest: but he is not immune');

  // a blue squad by the west hedgerow, a red one 12 m beyond it: blue goes to ground behind the hedge
  await page.evaluate(() => { const A = RTS.actions; A.place('rifle', 0, 23.5, 31); A.place('rifle', 1, 38, 31); A.fight(); });
  let frac = 0, n = 0, dupAll = 0;
  for (let i = 0; i < 8; i++) {
    await page.evaluate(() => RTS.tick(1 / 30, 30));
    const r = await page.evaluate(() => {
      const blue = RTS.units.filter(u => u.team === 0 && u.alive), cells = new Set(); let dup = 0;
      for (const u of blue) if (u.inCover) { const k = (u.cv.x | 0) + ',' + (u.cv.z | 0); if (cells.has(k)) dup++; cells.add(k); }
      return { alive: blue.length, inCover: blue.filter(u => u.inCover && u.cv.top >= .5 && u.cv.top <= 1.5).length, dup };
    });
    if (i >= 2 && r.alive) { frac += r.inCover / r.alive; n++; } dupAll += r.dup;
  }
  const r = { dup: dupAll };
  t.ok(frac / n >= .5, `menTakeCoverBehindHedge: on average ${(100 * frac / n).toFixed(0)}% of the alive blue men are in cover`);
  t.eq(r.dup, 0, 'menTakeCoverBehindHedge: one man per cell');
};
