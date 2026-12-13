const assert=require('node:assert/strict');
module.exports=async page=>{
  await page.setViewportSize({width:1000,height:600});
  await page.click('#openRift');
  const results=[];
  async function cut(a,b){
    await page.click('#riftReset');
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    // Observe the actual release event before the next integration step.
    await page.evaluate(()=>{
      document.querySelector('#riftField').addEventListener('pointerup',()=>{
        window.releaseSample=DEMO.chunks.filter(c=>!c.dead).map(c=>[
          c.n,...c.mesh.position.toArray(),...c.vel.toArray(),...c.om.toArray()
        ]);
      },{once:true});
    });
    await page.mouse.move(...a);await page.mouse.down();await page.mouse.move(...b);await page.mouse.up();
    return page.evaluate(()=>window.releaseSample);
  }
  for(const mode of ['Rift','Storm']){
    if(mode==='Storm')await page.click('#riftSwitch');
    const a=[200,420],b=[800,355];
    const forward=await cut(a,b),reverse=await cut(b,a);
    assert.ok(forward.some(c=>c[0]>100),mode+' released no large sections');
    assert.deepEqual(reverse,forward,mode+' release depends on gesture direction');
    assert.ok(forward.every(c=>c.slice(4).every(v=>Math.abs(v)<1e-8)),mode+' unearned velocity');
    results.push([mode,forward.length]);
  }
  await page.click('#riftExit');
  return results;
};
