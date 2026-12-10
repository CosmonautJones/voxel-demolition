// Auto-fill plans: across 20 fills on each map, some squads get no route, some a flank and some a building to hold;
// no side sends more than 2 squads into buildings, every building is on the side's own half, every point is walkable
module.exports = async (page, t) => {
  const r = await page.evaluate(async () => {
    const A = RTS.actions, N = await import('./js/rts/nav.js'), S = await import('./js/rts/sites.js'), { MAP_M } = await import('./js/rts/config.js');
    const out = { none: [0, 0], flank: [0, 0], occ: [0, 0], tooMany: [], wrongHalf: [], badPts: [], fills: 0 };
    if (RTS.G.phase !== 'setup') A.edit();
    for (let m = 0; m < 3; m++) {
      A.setMap(m);
      for (let f = 0; f < 20; f++) {
        A.clearSide(0); A.clearSide(1); A.autofill(0); A.autofill(1); out.fills++;
        const per = [0, 0];
        for (const p of RTS.G.placements) {
          if (p.type === 'arty') continue;
          const pts = p.route || [], occ = p.occ ?? -1;
          if (occ >= 0) {
            per[p.team]++; out.occ[p.team]++;
            const s = S.sites[occ], cx = (s.x0 + s.x1) / 2;
            if ((p.team === 0) !== (cx < MAP_M / 2)) out.wrongHalf.push([m, p.team, cx]);
          } else if (pts.length) out.flank[p.team]++;
          else out.none[p.team]++;
          pts.forEach((q, i) => { if (!(occ >= 0 && i === pts.length - 1) && !N.canWalk(q[0], q[1])) out.badPts.push([m, p.type, q]); });
        }
        if (per[0] > 2 || per[1] > 2) out.tooMany.push([m, per]);
      }
    }
    return out;
  });
  t.ok(r.flank[0] >= 1 && r.flank[1] >= 1, `mixOfPlans: flanks blue ${r.flank[0]}, red ${r.flank[1]} over ${r.fills} fills`);
  t.ok(r.occ[0] >= 1 && r.occ[1] >= 1, `mixOfPlans: buildings taken blue ${r.occ[0]}, red ${r.occ[1]}`);
  t.ok(r.none[0] + r.none[1] >= 1, `mixOfPlans: ${r.none[0] + r.none[1]} squads with no route`);
  t.ok(!r.tooMany.length, `occupyLimit: at most 2 buildings per side per fill ${JSON.stringify(r.tooMany.slice(0, 3))}`);
  t.ok(!r.wrongHalf.length, `occupyLimit: every building on its side's own half ${JSON.stringify(r.wrongHalf.slice(0, 3))}`);
  t.ok(!r.badPts.length, `pointsWalkable: ${r.badPts.length} points off the walkable ground ${JSON.stringify(r.badPts.slice(0, 3))}`);
};
