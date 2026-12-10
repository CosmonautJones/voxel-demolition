// threeMapsPlay: an auto-filled battle on each map plays to its end (a win, or the five-minute stalemate) without page
// errors; across the three, squads fire from buildings' windows and men take cover (not
// necessarily at once: men pushing on a route or holding a building do not look for cover)
module.exports = async (page, t) => {
  const res = [];
  for (let m = 0; m < 3; m++) {
    const r = await page.evaluate(async (m) => {
      let s = 7001 + m * 31; Math.random = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let x = Math.imul(s ^ s >>> 15, 1 | s); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
      const A = RTS.actions; if (A.phase() !== 'setup') A.edit();
      A.setMap(m); A.clearSide(0); A.clearSide(1); RTS.autofill(0); RTS.autofill(1);
      const occPlans = RTS.G.placements.filter(p => (p.occ ?? -1) >= 0).length;
      A.fight();
      let slotted = 0, cover = 0, ticks = 0; const covered = new Set();
      while (A.phase() === 'battle' && ticks < 320 * 30) {
        RTS.tick(1 / 30, 1); ticks++;   // looked at every step: a man may be in cover for only a moment
        const live = RTS.units.filter(u => u.alive);
        slotted = Math.max(slotted, live.filter(u => u.slot).length);
        cover = Math.max(cover, live.filter(u => u.inCover).length); for (const u of live) if (u.inCover) covered.add(u);
      }   // no yield to the page inside the loop: its frame loop would advance the battle in real time and unseed it
      return { phase: A.phase(), time: RTS.G.time, win: RTS.G.win, occPlans, slotted, cover, covered: covered.size };
    }, m);
    t.ok(r.phase === 'over', `threeMapsPlay: map ${m} ended (${r.win === -2 ? 'stalemate' : r.win === -1 ? 'draw' : 'side ' + r.win + ' won'}) at ${r.time.toFixed(0)} s`);
    t.ok(r.covered >= 2, `threeMapsPlay: map ${m}: ${r.covered} men took cover, up to ${r.cover} at once; ${r.occPlans} building plans, up to ${r.slotted} men at windows`);
    res.push(r);
  }
  // the battles are not exactly repeatable (sound and the physics solver look at the clock), so what a whole battle
  // shows is judged over the three: windows held in at least two, at least 6 men in cover in at least two
  t.ok(res.filter(r => r.slotted >= 1).length >= 2, `threeMapsPlay: men at windows in ${res.filter(r => r.slotted >= 1).length} of 3 battles`);
  t.ok(res.filter(r => r.covered >= 6).length >= 2, `threeMapsPlay: 6 or more men took cover in ${res.filter(r => r.covered >= 6).length} of 3 battles`);
};
