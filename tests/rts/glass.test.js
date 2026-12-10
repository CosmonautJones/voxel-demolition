// glassIsSeenThrough: the sight ray passes intact glass when asked to; plain rays (bullets) still stop on it
module.exports = async (page, t) => {
  const r = await page.evaluate(async () => {
    const { raycast, W, idx, addVox } = await import('./js/world.js'), { GLASS, VS } = await import('./js/constants.js');
    const gx = 20, gz = 20, gy = 7, x0 = (gx - 5) * VS, y = (gy + .5) * VS, z = (gz + .5) * VS;
    const i = idx(gx, gy, gz); if (!W.mat[i]) addVox(i, GLASS, 5, .5, .6, .7);
    return { plain: raycast(x0, y, z, 1, 0, 0, 3), pass: raycast(x0, y, z, 1, 0, 0, 3, 400, GLASS) };
  });
  t.ok(r.plain >= 0, 'glass blocks the plain ray');
  t.eq(r.pass, -1, 'glass is passed with pass=GLASS');
};
