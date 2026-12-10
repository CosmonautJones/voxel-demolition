// Nav grid: cover read from the blocks toward an enemy, fields on any array, door cells only for occupy fields
module.exports = async (page, t) => {
  const r = await page.evaluate(async () => {
    const N = { ...(await import('./js/rts/nav.js')), NC: (await import('./js/rts/config.js')).NC };
    const out = {};
    out.hedge = N.coverToward(25.5, 30.5, 40, 30.5);        // Village: the west hedgerow at x 26.4 m, no gap at z 30.5
    out.wall = N.coverToward(32.5, 44.95, 32.5, 60);        // the garden wall at z 45.2 m, 1 m high, from the alley behind it
    out.open = N.coverToward(10.5, 50.5, 40, 50.5);         // open field in the blue zone
    out.away = N.coverToward(25.5, 30.5, 10, 30.5);         // facing away from the hedge: nothing between him and the enemy
    const src = [12.5, 20.5, 80.5, 70.5, 50.5, 50.5], F = new Float32Array(N.NC * N.NC);
    N.buildField(0, src); N.fillField(F, src, false);
    let diff = 0; for (let k = 0; k < F.length; k++) if (F[k] !== N.field[0][k]) diff++;
    out.diff = diff;
    // a closed box of blocked cells with one open doorway into it (fields with doors use doorOpen, re-read with the cell)
    let blocked = -1; for (let k = 0; k < N.walk.length; k++) if (!N.walk[k] && k % N.NC > 2 && k % N.NC < N.NC - 3 && N.walk[k - 1] && N.walk[k + 1]) { blocked = k; break; }
    N.door[blocked] = 1; N.doorOpen[blocked] = 1;
    const x = blocked % N.NC, z = (blocked / N.NC) | 0;
    N.fillField(F, [x + 1.5, z + .5], true); out.withDoor = F[blocked];
    N.fillField(F, [x + 1.5, z + .5], false); out.without = F[blocked];
    N.door[blocked] = 0; N.doorOpen[blocked] = 0;
    // a 1-voxel brick wall: the west wall of the Village house at voxel x 156 (cell 31), and the hedge at x 26.4 m
    out.houseWall = N.walk[42 * N.NC + 31]; out.hedgeCell = N.walk[30 * N.NC + 26];
    return out;
  });
  t.ok(r.hedge >= 1.0 && r.hedge <= 1.5, `hedgeGivesCover: ${r.hedge}`);
  t.ok(r.wall >= .8 && r.wall <= 1.2, `lowWallGivesCover: ${r.wall}`);
  t.eq(r.open, 0, 'openFieldNoCover');
  t.eq(r.away, 0, 'cover only counts toward the enemy');
  t.eq(r.diff, 0, 'fieldsMatch: buildField equals fillField without doors');
  t.ok(r.withDoor < 1e8, `doorsOnlyWithFlag: a door cell is reached with doors (${r.withDoor})`);
  t.ok(r.without >= 1e8, 'doorsOnlyWithFlag: and not without');
  t.eq(r.houseWall, 0, 'wallsBlock: a cell a house wall runs through cannot be walked');
  t.eq(r.hedgeCell, 0, 'wallsBlock: nor one a hedge runs through');
};
