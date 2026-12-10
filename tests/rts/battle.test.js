// threeMapsPlay: an auto-filled battle on each map plays to its end (a win, or the five-minute stalemate) without page
// errors, and along the way some squad fires from a building's windows and at least 6 men take cover (not
// necessarily at once: men pushing on a route or holding a building do not look for cover)
module.exports = async (page, t) => {
  for (let m = 0; m < 3; m++) {
    const r = await page.evaluate(async (m) => {
      let s = 7001 + m * 31; Math.random = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let x = Math.imul(s ^ s >>> 15, 1 | s); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
      const A = RTS.actions; if (A.phase() !== 'setup') A.edit();
      A.setMap(m); A.clearSide(0); A.clearSide(1); RTS.autofill(0); RTS.autofill(1);
      const occPlans = RTS.G.placements.filter(p => (p.occ ?? -1) >= 0).length;
      A.fight();
      let slotted = 0, cover = 0, ticks = 0; const covered = new Set();
      while (A.phase() === 'battle' && ticks < 320 * 30) {
        RTS.tick(1 / 30, 30); ticks += 30;
        const live = RTS.units.filter(u => u.alive);
        slotted = Math.max(slotted, live.filter(u => u.slot).length);
        cover = Math.max(cover, live.filter(u => u.inCover).length); for (const u of live) if (u.inCover) covered.add(u);
      }   // no yield to the page inside the loop: its frame loop would advance the battle in real time and unseed it
      return { phase: A.phase(), time: RTS.G.time, win: RTS.G.win, occPlans, slotted, cover, covered: covered.size };
    }, m);
    t.ok(r.phase === 'over', `threeMapsPlay: map ${m} ended (${r.win === -2 ? 'stalemate' : r.win === -1 ? 'draw' : 'side ' + r.win + ' won'}) at ${r.time.toFixed(0)} s`);
    t.ok(r.slotted >= 1, `threeMapsPlay: map ${m}: ${r.occPlans} building plans, up to ${r.slotted} men at windows`);
    t.ok(r.covered >= 6, `threeMapsPlay: map ${m}: ${r.covered} men took cover, up to ${r.cover} at once`);
  }
};
