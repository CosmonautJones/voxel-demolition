// Run in a fresh browser context. Verify user-visible transitions, not just
// the state of the simulation after a direct reset.
const assert=require('node:assert/strict');
module.exports=async page=>{
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width:1000,height:600});
  await page.click('[data-page=prefs]');
  const cine=page.locator('#oCine');
  await cine.click();
  const saved=await cine.getAttribute('aria-pressed');
  assert.equal(saved,'false');
  await page.reload();
  await page.waitForFunction(()=>window.DEMO);
  assert.equal(await cine.getAttribute('aria-pressed'),saved);
  await page.click('#openRift');
  await page.mouse.move(200,420);await page.mouse.down();await page.mouse.move(800,355);await page.mouse.up();
  await page.waitForFunction(()=>DEMO.chunks.length);
  const sample=()=>page.evaluate(()=>[document.querySelector('#riftTime').textContent,
    DEMO.stats().voxels,DEMO.chunks.map(c=>c.mesh.position.toArray())]);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#breakPanel[open]');
  const frozen=await sample();
  await page.waitForTimeout(400);
  assert.deepEqual(await sample(),frozen);
  await page.keyboard.press('Escape');
  await page.waitForFunction(t=>document.querySelector('#riftTime').textContent!==t,frozen[0]);
  await page.click('#pauseRun');await page.click('#retryRun');
  assert.equal((await sample())[0],'12.0');
  await page.click('#riftSwitch');
  await page.waitForFunction(()=>DEMO.stats().scene==='Storm');
  const initial=await sample();
  const clip=page.locator('#clip');
  if(await clip.isVisible()){
    await page.evaluate(()=>{
      const proto=HTMLCanvasElement.prototype;
      window.restoreCapture=()=>{delete proto.captureStream;Object.defineProperty(proto,'captureStream',descriptor)};
      const descriptor=Object.getOwnPropertyDescriptor(proto,'captureStream');
      proto.captureStream=()=>{throw Error('simulated failure')};
    });
    await clip.click();assert.equal(await clip.innerText(),'Retry clip');
    await page.evaluate(()=>window.restoreCapture());
    await clip.click();assert.equal(await clip.innerText(),'Save clip');
  }
  await page.mouse.click(500,215);
  await page.waitForSelector('#review:enabled');
  await page.waitForTimeout(600);
  if(await clip.isVisible()){
    const file=page.waitForEvent('download');
    await clip.click();
    const download=await file;
    assert.equal(await download.failure(),null);
    assert.ok(require('fs').statSync(await download.path()).size>500);
  }
  await page.click('#review');
  await page.keyboard.press('p');
  const cursor=()=>page.inputValue('#scrub');
  const at=await cursor();await page.waitForTimeout(350);assert.equal(await cursor(),at);
  await page.click('#continueRun');
  await page.evaluate(()=>{const s=document.querySelector('#scrub');s.value=0;s.dispatchEvent(new Event('input'))});
  await page.waitForTimeout(250);
  const frames=()=>page.evaluate(()=>DEMO.renderer.info.render.frame);
  const still=await frames();await page.waitForTimeout(300);
  assert.equal(await frames(),still,'paused replay kept rendering');
  await page.click('#zoomIn');await page.waitForFunction(f=>DEMO.renderer.info.render.frame>f,still);
  await page.click('#resumeFilm');
  await page.waitForTimeout(300);
  assert.deepEqual(await sample(),initial);
  await page.click('#pauseRun');await page.click('#leaveRun');
  await page.waitForSelector('#openStorm');
  assert.equal(await page.evaluate(()=>DEMO.check().bad),0);
  assert.deepEqual(errors,[]);
  return 'settings, pause, restart, capture failure recovery, replay and exit passed';
};
