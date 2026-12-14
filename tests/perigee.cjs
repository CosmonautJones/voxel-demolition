const assert=require('node:assert/strict');
module.exports=async p=>{
  await p.click('#openSpace');await p.click('#openPerigee');await p.waitForSelector('#pgSky');
  const state=()=>p.evaluate(()=>({...document.querySelector('#perigee').dataset}));
  async function seek(n,time){
    await p.locator('#pgSeek').evaluate((el,n)=>{el.value=n;el.dispatchEvent(new Event('input'));},n);
    await p.waitForFunction(t=>Math.abs(+document.querySelector('#perigee').dataset.time-t)<1e-10,time);
    return state();
  }
  const counts=[];
  for(let i=0;i<3;i++){
    await p.click('#pgSite'+i);
    assert.equal((await seek(0,-.0016)).contacts,'0');
    assert.ok(+(await seek(1700,0)).contacts>0);
    const first=await seek(8000,.4);
    assert.ok(+first.released>0);
    assert.equal((await seek(0,-.0016)).released,'0');
    assert.deepEqual(await seek(8000,.4),first);
    counts.push(first.released);
  }
  await p.keyboard.press('r');await p.keyboard.press('Space');
  await p.waitForFunction(()=>+document.querySelector('#perigee').dataset.time>-.0015);
  await p.keyboard.press('Space');
  await p.keyboard.press('c');assert.equal(await p.textContent('#pgCamera'),'Contact');
  await p.keyboard.press('h');assert.ok(await p.isHidden('#pgPlay'));await p.keyboard.press('h');
  for(const [width,height] of [[320,568],[568,320],[1280,720]]){
    await p.setViewportSize({width,height});
    const hidden=await p.evaluate(()=>Array.from(document.querySelectorAll('#perigee button,#pgSeek')).filter(el=>{
      const r=el.getBoundingClientRect();
      return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)!==el;
    }).map(el=>el.id));
    assert.deepEqual(hidden,[],width+'x'+height+' controls '+hidden);
  }
  await p.click('#pgExit');await p.click('#openSpace');await p.click('#openPerigee');await p.waitForSelector('#pgSky');
  assert.deepEqual(await seek(8000,.4).then(s=>s.released),counts[0]);
  await p.keyboard.press('Escape');await p.waitForSelector('#openSpace');
  return counts;
};