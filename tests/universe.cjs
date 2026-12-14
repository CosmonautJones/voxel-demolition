const assert=require('node:assert/strict');
module.exports=async p=>{
  await p.setViewportSize({width:1280,height:720});
  await p.click('#openSpace');await p.click('#openUniverse');
  await p.waitForSelector('#uSky');
  const state=()=>p.evaluate(()=>({...document.querySelector('#universe').dataset}));
  const size=n=>p.waitForFunction(n=>+document.querySelector('#universe').dataset.bodies===n,n);
  const focus=name=>p.waitForFunction(name=>document.querySelector('#universe').dataset.focus===name,name);
  await size(75);
  await p.waitForFunction(()=>+document.querySelector('#universe').dataset.time>.5);
  await p.keyboard.press('Space');await p.waitForTimeout(500);
  const still=await state();await p.waitForTimeout(350);
  assert.equal((await state()).time,still.time);
  await p.click('#uSave');
  await p.click('#uTool1');await p.mouse.click(840,320);await size(76);
  await p.click('#uTool2');await p.mouse.move(735,420);await p.mouse.down();
  await p.mouse.move(820,460,{steps:4});await p.mouse.up();await size(77);
  await p.click('#uLoad');await size(75);
  await p.click('#uEncounter');await size(128);
  await p.click('#uBack');await size(75);
  await p.click('#uNew');
  await p.keyboard.press('f');await focus('star');
  await p.waitForTimeout(2200);await p.keyboard.press('Space');
  await p.keyboard.press('6');await p.mouse.click(640,360);
  await focus('hole');await size(89);
  await p.click('#uNew');
  await p.click('#uWorld');await focus('planet');
  await p.click('#uWide');await focus('galaxy');
  for(const [width,height] of [[320,568],[568,320],[844,390],[1280,720]]){
    await p.setViewportSize({width,height});
    const covered=await p.evaluate(()=>Array.from(document.querySelectorAll('#universe button')).filter(el=>{
      if(!el.offsetWidth)return false;
      const r=el.getBoundingClientRect();
      return r.left<0||r.right>innerWidth+1||!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }).map(el=>el.id));
    assert.deepEqual(covered,[],String(width)+' '+covered);
  }
  await p.click('#uExit');await p.waitForSelector('#openSpace');
  await p.click('#openSpace');await p.click('#openUniverse');await p.waitForSelector('#uSky');
  await p.keyboard.press('Escape');await p.waitForSelector('#openSpace');
  return 'pause, spawn, save, rewind, stellar remnant, encounter, responsive controls and re-entry';
};
