// recordBaseline / withinBaseline: mean time of one battle step over a seeded battle on each map
const fs = require('fs'), path = require('path'), FILE = path.join(__dirname, 'baseline.json');
module.exports = async (page, t) => {
  const per = [];
  for (let m = 0; m < 3; m++) {
    const ms = await page.evaluate(async (m) => {
      let s = 1234567 + m; Math.random = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let x = Math.imul(s ^ s >>> 15, 1 | s); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
      const A = RTS.actions; if (A.phase() !== 'setup') A.edit();
      A.clearSide(0); A.clearSide(1); A.setMap(m); A.clearSide(0); A.clearSide(1);
      RTS.autofill(0); RTS.autofill(1); A.fight(); RTS.G.battleMs = 0; RTS.G.battleN = 0;
      for (let i = 0; i < 15; i++) { RTS.tick(1 / 30, 30); await new Promise(r => setTimeout(r, 0)); if (A.phase() !== 'battle') break; }
      return RTS.G.battleMs / Math.max(1, RTS.G.battleN);
    }, m);
    per.push(ms); t.log(`map ${m}: ${ms.toFixed(3)} ms per battle step`);
  }
  const mean = per.reduce((a, b) => a + b) / per.length;
  if (process.env.RECORD) { fs.writeFileSync(FILE, JSON.stringify({ stepBattleMs: +mean.toFixed(4), perMap: per.map(v => +v.toFixed(4)) }, null, 2) + '\n'); t.ok(true, `recorded baseline ${mean.toFixed(3)} ms`); return; }
  const base = JSON.parse(fs.readFileSync(FILE, 'utf8')).stepBattleMs;
  t.ok(mean <= base * 1.3, `mean step ${mean.toFixed(3)} ms within 1.3× baseline ${base} ms`);
};
