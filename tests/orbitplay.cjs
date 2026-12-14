const assert=require('node:assert/strict');
module.exports=async p=>{
  await p.setViewportSize({width:1280,height:720});
  await p.click('#openSpace');await p.click('#openPerigee');
  await p.click('#pgSite3');
  const state=()=>p.evaluate(()=>({...document.querySelector('#perigee').dataset}));
  const set=(id,v)=>p.locator('#pg'+id).evaluate((el,v)=>{
    el.value=v;
    for(const type of ['input','change'])el.dispatchEvent(new Event(type));
  },v);
  const inspect=async()=>{
    await set('Seek',8000);
    await p.waitForFunction(()=>+document.querySelector('#perigee').dataset.time===.4);
    return state();
  };
  await p.mouse.click(640,360);
  assert.match(await p.textContent('#pgGuide'),/Previewing/);
  await set('Mph',7500);
  await set('Count',1);
  const single=await inspect();
  assert.equal(single.contacts,'1');
  await set('Mph',32500);
  await set('Spread',.5);
  await set('Count',64);
  const dense=await inspect();
  assert.ok(+dense.contacts>1&&+dense.released>+single.released);
  await p.click('#pgReset');
  assert.deepEqual(await inspect(),dense);
  await p.click('#pgMix');
  for(const [width,height] of [[320,568],[568,320],[1280,720]]){
    await p.setViewportSize({width,height});
    const hidden=await p.evaluate(()=>Array.from(document.querySelectorAll('#perigee button,#perigee input')).filter(el=>{
      const r=el.getBoundingClientRect();
      return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)!==el;
    }).map(el=>el.id));
    assert.deepEqual(hidden,[],width+'x'+height+' controls '+hidden);
  }
  await p.keyboard.press('1');
  assert.ok(await p.isHidden('#pgLab'));
  await p.click('#pgExit');
  return {single,dense};
};
