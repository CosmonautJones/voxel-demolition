// Sites: every building records its footprint, doorways and window slots, and stops counting once it is flattened
module.exports = async (page, t) => {
  const r = await page.evaluate(async () => {
    const S = await import('./js/rts/sites.js'), N = { ...(await import('./js/rts/nav.js')), NC: (await import('./js/rts/config.js')).NC };
    const out = { maps: [] };
    const settle = async () => { for (let i = 0; i < 40; i++) RTS.tick(1 / 30, 3); return RTS.info().bodies; };
    for (const i of [0, 1, 2]) {
      RTS.actions.setMap(i);
      const bodies = await settle();
      if (i === 0) {   // from inside each house, an occupy field (doors on) reaches the open ground of the blue zone
        const F = new Float32Array(N.NC * N.NC), far = N.cellOf(8.5, 48.5); out.inWith = []; out.inWithout = [];
        for (const s of S.sites) if (s.kind === 'house') {
          const k = s.cells[s.cells.length >> 1], src = [k % N.NC + .5, (k / N.NC | 0) + .5];
          N.fillField(F, src, true); out.inWith.push(F[far] < 1e8);
          N.fillField(F, src, false); out.inWithout.push(F[far] < 1e8);
        }
      }
      out.maps.push({ i, bodies, n: S.sites.length, sites: S.sites.map(s => ({ w: s.x1 - s.x0, d: s.z1 - s.z0, doors: s.doors.length, slots: s.slots.length, cells: s.cells.length, kind: s.kind })) });
      if (i === 2) {
        out.barnAt = S.siteAt((250 + 18) / 5, (140 + 13) / 5);
        out.barnIs = S.sites.findIndex(s => s.kind === 'barn' && s.x0 === 50 && s.z0 === 28);
        out.none = S.siteAt(10, 10);
      }
    }
    // flatten a Village house: a seeded barrage of 54 howitzer shells over its footprint, floor to roof (six barely dent one)
    RTS.actions.setMap(0); await settle();
    const U = await import('./js/rts/units.js'), { WPN } = await import('./js/rts/config.js');
    const i = S.sites.findIndex(s => s.kind === 'house'), s = S.sites[i], cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
    out.aliveBefore = S.siteAlive(i);
    const rnd = Math.random; let q = 777; Math.random = () => { q |= 0; q = q + 0x6D2B79F5 | 0; let x = Math.imul(q ^ q >>> 15, 1 | q); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
    for (let k = 0; k < 54; k++) { U.blast(cx + (k % 3 - 1) * 2.2, [.5, 2.5, 4, 5.5, 7, 8.5][k / 9 | 0], cz + ((k / 3 | 0) % 3 - 1) * 2.2, WPN.arty, 1, null, null); RTS.tick(1 / 30, 4); }
    for (let k = 0; k < 120; k++) RTS.tick(1 / 30, 3);
    Math.random = rnd; N.navAll();
    out.aliveAfter = S.siteAlive(i); out.left = S.siteLeft(i);
    return out;
  });
  for (const m of r.maps) t.eq(m.bodies, 0, `mapsStillSettle: map ${m.i} has no falling bodies`);
  const v = r.maps[0], houses = v.sites.filter(s => s.kind === 'house');
  t.ok(v.n >= 12, `villageHousesOccupiable: Village has ${v.n} sites`);
  t.ok(houses.length >= 9 && houses.every(s => s.doors >= 1), `villageHousesOccupiable: every house has a door (${houses.map(s => s.doors)})`);
  t.ok(houses.every(s => s.slots >= 4), `villageHousesOccupiable: every house has at least 4 slots (${houses.map(s => s.slots)})`);
  t.ok(r.inWith.every(Boolean), `doorLetsSquadIn: every house connects to the outside through its door (${r.inWith})`);
  t.eq(r.inWithout.filter(Boolean).length, 0, 'huntersStayOut: without doors no house interior is reached');
  const barns = r.maps[2].sites.filter(s => s.kind === 'barn');
  t.ok(barns.length === 2 && barns.every(s => s.slots >= 3) && barns.some(s => s.slots >= 6), `barnHasSlots (doorways are not windows): ${barns.map(s => s.slots)}`);
  t.ok(barns.every(s => s.doors >= 1), `barns have doors: ${barns.map(s => s.doors)}`);
  t.ok(r.barnIs >= 0 && r.barnAt === r.barnIs, `siteAtFindsBarn: ${r.barnAt} = ${r.barnIs}`);
  t.eq(r.none, -1, 'siteAt in the open is -1');
  t.ok(r.aliveBefore && !r.aliveAfter, `siteDiesWhenFlattened: before ${r.aliveBefore}, after ${r.aliveAfter} (${(r.left * 100).toFixed(0)}% left)`);
};
