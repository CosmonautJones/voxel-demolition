// Runs Voxel Front's in-browser tests: node tests/rts/run.js <name> [<name> ...]
// Each tests/rts/<name>.test.js exports async (page, t); see README.md.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../..'), THREE_DIR = process.env.THREE_DIR;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mp3': 'audio/mpeg', '.jpg': 'image/jpeg', '.json': 'application/json' };
const srv = http.createServer((q, r) => {
  const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' }); r.end(d); });
});

(async () => {
  const names = process.argv.slice(2);
  if (!names.length) { console.log('usage: node tests/rts/run.js <name> [...]'); process.exit(2); }
  await new Promise(r => srv.listen(0, r)); const port = srv.address().port;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  let fails = 0, passes = 0;
  for (const name of names) {
    const page = await browser.newPage({ viewport: { width: +process.env.W || 1280, height: +process.env.H || 720 }, deviceScaleFactor: +process.env.DPR || 1 });
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); if (process.env.VERBOSE) console.log('  [page]', m.text()); });
    if (THREE_DIR) await page.route(/cdn\.jsdelivr\.net\/npm\/three@0\.160\.0\/(.*)/, rt => rt.fulfill({ path: path.join(THREE_DIR, rt.request().url().split('three@0.160.0/')[1]), contentType: 'text/javascript' }));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, rt => rt.abort());
    await page.goto(`http://localhost:${port}/rts.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.RTS, null, { timeout: 120000 });
    const t = {
      name,
      ok(c, msg) { if (c) { passes++; console.log(`PASS ${name}: ${msg}`); } else { fails++; console.log(`FAIL ${name}: ${msg}`); } },
      eq(a, b, msg) { this.ok(a === b, `${msg} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`); },
      log(...a) { console.log(`     ${name}:`, ...a); },
    };
    try { await require(path.join(__dirname, `${name}.test.js`))(page, t); }
    catch (e) { fails++; console.log(`FAIL ${name}: threw ${e.message.split('\n')[0]}`); }
    if (errs.length) { fails++; console.log(`FAIL ${name}: page errors:\n  ${errs.slice(0, 5).join('\n  ')}`); }
    await page.close();
  }
  console.log(`\n${passes} passed, ${fails} failed`);
  await browser.close(); srv.close(); process.exit(fails ? 1 : 0);
})();
