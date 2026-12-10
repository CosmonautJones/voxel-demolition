// Planning UI: the Route tool on the real canvas. Select a squad, click waypoints, right click to undo, click a
// house to occupy it; points snap to walkable ground; routes survive Edit and Rematch; the route marks are drawn.
module.exports = async (page, t) => {
  const at = async (x, z, y = 0) => {   // where a world point is on screen, with the camera held over the west of the village
    const p = await page.evaluate(([x, y, z]) => RTS.toScreen(x, y, z), [x, y, z]);
    if (!(p[0] > 330 && p[0] < 1260 && p[1] > 90 && p[1] < 640)) throw new Error(`(${x}, ${z}) is off the clear part of the screen at ${p}`);
    return p;
  };
  const click = async (x, z, button = 'left', y = 0) => { const p = await at(x, z, y); await page.mouse.click(p[0], p[1], { button }); await page.waitForTimeout(60); };
  const st = () => page.evaluate(() => { const p = RTS.G.placements[0]; return { sel: RTS.ui.sel, tool: RTS.ui.tool, route: p && (p.route || []).map(q => q.map(v => +v.toFixed(2))), occ: p ? p.occ ?? -1 : null, grp: p && p.grp, n: RTS.G.placements.length }; });

  await page.evaluate(() => {
    const A = RTS.actions; A.setMap(0); A.clearSide(0); A.clearSide(1);
    RTS.place('rifle', 0, 16, 38); RTS.place('rifle', 1, 82, 50);
    Object.assign(RTS.cam, { tx: 26, gx: 26, tz: 36, gz: 36, dist: 46, gdist: 46, yaw: -.62, gyaw: -.62, pitch: .86, gpitch: .86 });
  });
  await page.waitForTimeout(400);

  // selectAndAddPoints
  await page.keyboard.press('Digit5');
  let s = await st(); t.eq(s.tool, 'route', 'key 5 picks the Route tool');
  await click(16, 38, 'left', .9);
  s = await st(); t.eq(s.sel, s.grp, 'selectAndAddPoints: clicking the squad selects it');
  for (const [x, z] of [[20, 42], [24, 40], [22, 34]]) await click(x, z);
  s = await st(); t.eq(s.route.length, 3, `selectAndAddPoints: three points ${JSON.stringify(s.route)}`);

  // rightClickUndoes
  await click(30, 30, 'right'); s = await st(); t.eq(s.route.length, 2, 'rightClickUndoes: one right click takes off the last point');
  await click(30, 30, 'right'); await click(30, 30, 'right'); s = await st();
  t.ok(s.route.length === 0 && s.sel === s.grp, `rightClickUndoes: two more leave none, still selected (${s.route.length})`);
  await click(30, 30, 'right'); s = await st(); t.eq(s.sel, null, 'rightClickUndoes: one more deselects');
  t.eq(s.n, 2, 'rightClickUndoes: and nothing was removed');

  // clickHouseOccupies: the house at voxel (152, 140), centre (33.6, 31.2)
  await click(16, 38, 'left', .9); await click(20, 34); await click(33.6, 31.2);
  s = await st();
  const site = await page.evaluate(async () => (await import('./js/rts/sites.js')).siteAt(33.6, 31.2));
  t.ok(site >= 0 && s.occ === site && s.sel === null, `clickHouseOccupies: occ ${s.occ} (site ${site}), selection ${s.sel}, route ${JSON.stringify(s.route)}`);

  // waypointSnaps: the west hedge at x 26.4 m; and a point no one can reach is refused
  const w = await page.evaluate(async () => {
    const N = await import('./js/rts/nav.js'), A = RTS.actions, g = RTS.G.placements[0].grp;
    A.undoPoint(g); A.undoPoint(g); A.undoPoint(g);
    const r = A.addPoint(g, 26.5, 30.5), p = RTS.G.placements[0].route.at(-1);
    return { r, p, walk: N.canWalk(p[0], p[1]), far: A.addPoint(g, -20, -20) };
  });
  t.ok(w.r === 'ok' && w.walk && Math.hypot(w.p[0] - 26.5, w.p[1] - 30.5) <= 3, `waypointSnaps: hedge click stored at ${w.p} (${w.r})`);
  t.eq(w.far, 'refused', 'waypointSnaps: a point off the board is refused');

  // routesSurviveRematch
  const r = await page.evaluate(async () => {
    const A = RTS.actions, before = JSON.stringify(RTS.G.placements.map(p => [p.route, p.occ]));
    A.fight(); RTS.tick(1 / 30, 10); RTS.G.endT = 3.1; RTS.tick(1 / 30, 10);
    const over = RTS.G.phase; A.edit(); const afterEdit = JSON.stringify(RTS.G.placements.map(p => [p.route, p.occ]));
    A.rematch(); const afterRematch = JSON.stringify(RTS.G.placements.map(p => [p.route, p.occ]));
    A.edit(); A.clearSide(0);
    return { over, before, afterEdit, afterRematch, left: RTS.G.placements.length };
  });
  t.eq(r.over, 'over', 'routesSurviveRematch: the battle was ended');
  t.ok(r.afterEdit === r.before && r.afterRematch === r.before, `routesSurviveRematch: ${r.before} / ${r.afterEdit} / ${r.afterRematch}`);
  t.eq(r.left, 1, 'routesSurviveRematch: removing the squad drops its placement and route');

  // markersDrawn: two blue squads with routes, one of them into a house
  const m = await page.evaluate(async () => {
    const A = RTS.actions, RD = await import('./js/rts/routedraw.js'), S = await import('./js/rts/sites.js');
    RTS.place('rifle', 0, 16, 38); RTS.place('tank', 0, 14, 60);
    const [a, b] = RTS.G.placements.filter(p => p.team === 0);
    A.addPoint(a.grp, 22, 40); A.addPoint(a.grp, 33.6, 31.2); A.addPoint(b.grp, 24, 62); A.addPoint(b.grp, 24, 72); A.addPoint(b.grp, 30, 76);
    RD.drawRoutes(RTS.G.placements, null, 1);
    const n = (L) => Math.max(1, Math.floor((L + .4) / .9)), segs = p => { let c = 0, px = p.x, pz = p.z; for (const [x, z] of p.route) { c += n(Math.hypot(x - px, z - pz)); px = x; pz = z; } return c; };
    let dashes = segs(a) + segs(b);
    const s = S.sites[a.occ]; if (s) dashes += 2 * n(s.x1 - s.x0) + 2 * n(s.z1 - s.z0);
    return { want: dashes + a.route.length + b.route.length, got: RD.counts(), occ: a.occ };
  });
  t.ok(m.occ >= 0 && m.got.dashes + m.got.markers === m.want, `markersDrawn: ${JSON.stringify(m.got)}, expected ${m.want} instances`);

  // thumbsMatchTeam: red's unit portraits show no blue uniforms, blue's no red ones (each portrait is its own model alone)
  const th = await page.evaluate(async () => {
    const tint = async (src) => {   // pixels of strong blue and strong red
      const im = new Image(); im.src = src; await im.decode();
      const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data; let blue = 0, red = 0;
      for (let i = 0; i < d.length; i += 4) { const r = d[i], gr = d[i + 1], b = d[i + 2]; if (b > 110 && b > r + 50 && b > gr + 20) blue++; if (r > 130 && r > b + 60 && r > gr + 50) red++; }
      return { blue, red };
    };
    const out = {};
    for (const team of [0, 1]) {
      document.querySelector(`#sides button[data-team="${team}"]`).click();
      for (const img of document.querySelectorAll('#cards .card img')) { const k = img.closest('.card').dataset.tool; if (k !== 'route') out[team + k] = await tint(img.src); }
    }
    document.querySelector('#sides button[data-team="0"]').click();
    return out;
  });
  const wrong = Object.entries(th).filter(([k, v]) => k[0] === '1' ? v.blue > 15 : v.red > 15);
  t.ok(Object.keys(th).length === 8 && !wrong.length, `thumbsMatchTeam: ${JSON.stringify(wrong.length ? wrong : th)}`);
};
