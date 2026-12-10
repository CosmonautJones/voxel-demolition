// Drag-select and formations (setup only): a dragged box takes the squads of the side with more inside it; a map
// click with several selected gives each squad its own point, 4 m apart across the march (a line), or all the same
// point (a column, after G); a group keeps pace; a building click sends one infantry squad in and the rest outside;
// group routes survive Edit and Rematch.
module.exports = async (page, t) => {
  const scr = (x, z, y = 0) => page.evaluate(([x, y, z]) => RTS.toScreen(x, y, z), [x, y, z]);
  const fresh = async () => page.evaluate(() => {
    const A = RTS.actions; if (RTS.G.phase !== 'setup') A.edit(); A.setMap(0); A.clearSide(0); A.clearSide(1); RTS.ui.sel = null; RTS.ui.team = 0; RTS.ui.form = 'line';
    Object.assign(RTS.cam, { tx: 38, gx: 38, tz: 44, gz: 44, dist: 100, gdist: 100, yaw: 0, gyaw: 0, pitch: 1.2, gpitch: 1.2 });
  });
  await fresh(); await page.waitForTimeout(400);

  // boxSelects: three blue squads and one red inside a real mouse drag
  const g = await page.evaluate(() => {
    for (const [x, z] of [[20, 30], [20, 40], [20, 50]]) RTS.place('rifle', 0, x, z);
    RTS.place('rifle', 1, 73, 40); RTS.place('rifle', 1, 85, 70);
    return RTS.G.placements.map(p => p.grp);
  });
  const a = await scr(16, 24), b = await scr(76, 55);
  await page.mouse.move(a[0], a[1]); await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(a[0] + (b[0] - a[0]) * k / 8, a[1] + (b[1] - a[1]) * k / 8);
  const boxShown = await page.evaluate(() => { const e = document.getElementById('box'); return !!e && !e.hidden && e.offsetWidth > 50; });
  await page.mouse.up(); await page.waitForTimeout(60);
  const sel = await page.evaluate(() => ({ group: [...(RTS.ui.group || [])].sort((a, b) => a - b), n: RTS.G.placements.length, box: !document.getElementById('box')?.hidden }));
  t.ok(boxShown && JSON.stringify(sel.group) === JSON.stringify(g.slice(0, 3)) && sel.n === 5 && !sel.box,
    `boxSelects: box drawn ${boxShown}, selected ${JSON.stringify(sel.group)} (want ${JSON.stringify(g.slice(0, 3))}), placements ${sel.n}, box gone ${!sel.box}`);

  // lineOffsets: a click at (40, 50) gives the three squads three points 4 m apart, across the march from their centre
  const c = await scr(40, 50); await page.mouse.click(c[0], c[1]); await page.waitForTimeout(60);
  const ln = await page.evaluate(g => {
    const pts = g.map(k => RTS.actions.placementOf(k).route?.at(-1)).filter(Boolean);
    return { pts, gids: g.map(k => RTS.actions.placementOf(k).gid) };
  }, g.slice(0, 3));
  const lineOk = (() => {
    if (ln.pts.length !== 3) return false;
    const P = [...ln.pts].sort((p, q) => p[1] - q[1] || p[0] - q[0]), d = [Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]), Math.hypot(P[2][0] - P[1][0], P[2][1] - P[1][1])];
    const ux = 40 - 20, uz = 50 - 40, L = Math.hypot(ux, uz), ax = P[2][0] - P[0][0], az = P[2][1] - P[0][1];
    const cos = Math.abs(ax * ux + az * uz) / L / Math.hypot(ax, az), mid = Math.hypot(P[1][0] - 40, P[1][1] - 50);
    return d.every(v => Math.abs(v - 4) < .3) && cos < .1 && mid < 1;
  })();
  t.ok(lineOk && ln.gids[0] != null && ln.gids.every(v => v === ln.gids[0]), `lineOffsets: points ${JSON.stringify(ln.pts.map(p => p.map(v => +v.toFixed(2))))}, gids ${JSON.stringify(ln.gids)}`);

  // columnMode: after G, the same click gives every squad the same point
  await page.keyboard.press('KeyG');
  const c2 = await scr(40, 47); await page.mouse.click(c2[0], c2[1]); await page.waitForTimeout(60);
  const col = await page.evaluate(g => ({ form: RTS.ui.form, pts: g.map(k => RTS.actions.placementOf(k).route?.at(-1)), n: g.map(k => RTS.actions.placementOf(k).route?.length) }), g.slice(0, 3));
  const same = col.pts.every(p => p && Math.hypot(p[0] - col.pts[0][0], p[1] - col.pts[0][1]) < .01) && Math.hypot(col.pts[0][0] - 40, col.pts[0][1] - 47) < 1;
  t.ok(col.form === 'column' && same && col.n.every(v => v === 2), `columnMode: form ${col.form}, points ${JSON.stringify(col.pts)}, route lengths ${col.n}`);

  // groupPace: three rifle squads 6 m apart march to a line 25 to 37 m off; after the first 12 s their leaders'
  // progress never differs by more than 8 m, and all three get there
  await fresh();
  const gp = await page.evaluate(() => {
    const A = RTS.actions, R = RTS.G;
    for (const [x, z] of [[8, 34], [14, 40], [20, 46]]) RTS.place('rifle', 0, x, z);
    RTS.place('rifle', 1, 89, 86);
    const gs = R.placements.filter(p => p.team === 0).map(p => p.grp);
    const res = A.addGroupPoint(gs, 45, 40, 'line');
    A.fight();
    const P = gs.map(k => A.placementOf(k).route[0]), prog = () => gs.map((k, i) => { const L = RTS.units.find(u => u.grp === k && u.alive); return -Math.hypot(P[i][0] - L.x, P[i][1] - L.z); });
    const s0 = prog(), sp0 = Math.max(...s0) - Math.min(...s0);
    let worst = 0, there = -1;
    for (let k = 0; k < 60 * 30 && there < 0; k++) {
      RTS.tick(1 / 30, 1); const s = prog();
      if (k > 12 * 30) worst = Math.max(worst, Math.max(...s) - Math.min(...s));
      if (s.every(v => v > -3)) there = k / 30;
    }
    return { res, sp0, worst, there };
  });
  t.ok(gp.res === 'ok' && gp.sp0 >= 10 && gp.worst <= 8 && gp.there > 0, `groupPace: ${gp.res}, spread at the start ${gp.sp0.toFixed(1)} m, worst after 12 s ${gp.worst.toFixed(1)} m, all there at ${gp.there.toFixed(1)} s`);

  // buildingWithGroup: a rifle squad and a tank, the house at (33.6, 31.2): the riflemen go in, the tank waits outside
  await fresh();
  const bw = await page.evaluate(async () => {
    const A = RTS.actions, S = await import('./js/rts/sites.js');
    RTS.place('rifle', 0, 16, 38); RTS.place('tank', 0, 14, 60); RTS.place('rifle', 1, 82, 50);
    const [r, k] = RTS.G.placements.filter(p => p.team === 0);
    const res = A.addGroupPoint([r.grp, k.grp], 33.6, 31.2, 'line'), site = S.siteAt(33.6, 31.2), tp = k.route?.at(-1);
    return { res, site, rocc: r.occ, kocc: k.occ ?? -1, tp, tsite: tp ? S.siteAt(tp[0], tp[1]) : null, td: tp ? Math.hypot(tp[0] - 33.6, tp[1] - 31.2) : null };
  });
  t.ok(bw.res === 'occupy' && bw.site >= 0 && bw.rocc === bw.site && bw.kocc < 0 && bw.tp && bw.tsite < 0 && bw.td < 14,
    `buildingWithGroup: ${bw.res}; riflemen hold ${bw.rocc} (site ${bw.site}); tank's point ${JSON.stringify(bw.tp)} is in site ${bw.tsite}, ${bw.td?.toFixed(1)} m from the house`);

  // groupRoutesSurviveRematch: routes, building orders and group ids come back; the selection does not
  const rm = await page.evaluate(async () => {
    const A = RTS.actions, R = await import('./js/rts/routes.js'), snap = () => JSON.stringify(RTS.G.placements.map(p => [p.route, p.occ ?? -1, p.gid ?? null]));
    const before = snap(); RTS.ui.group = RTS.G.placements.filter(p => p.team === 0).map(p => p.grp);
    A.fight(); RTS.tick(1 / 30, 10); RTS.G.endT = 3.1; RTS.tick(1 / 30, 10);
    A.edit(); const afterEdit = snap(), gEdit = RTS.ui.group.length;
    RTS.ui.group = RTS.G.placements.filter(p => p.team === 0).map(p => p.grp);
    A.rematch(); const afterRematch = snap(), gRe = RTS.ui.group.length;
    const blue = RTS.G.placements.filter(p => p.team === 0), plansGid = blue.map(p => R.plans.get(p.grp)?.gid ?? null);
    return { before, afterEdit, afterRematch, gEdit, gRe, gid: blue[0].gid, plansGid };
  });
  t.ok(rm.afterEdit === rm.before && rm.afterRematch === rm.before && rm.gid != null && rm.plansGid.every(v => v === rm.gid) && !rm.gEdit && !rm.gRe,
    `groupRoutesSurviveRematch: ${rm.before} / ${rm.afterEdit} / ${rm.afterRematch}; plan gids ${JSON.stringify(rm.plansGid)} (${rm.gid}); selection after Edit ${rm.gEdit}, after Rematch ${rm.gRe}`);
};
