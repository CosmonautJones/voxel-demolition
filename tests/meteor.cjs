const assert=require('node:assert/strict');
module.exports=async p=>{
  await p.setViewportSize({width:1280,height:720});
  await p.click('#openSpace');await p.click('#openWorlds');await p.waitForSelector('#uSky');
  const scars=n=>p.waitForFunction(n=>+document.querySelector('#universe').dataset.scars===n,n);
  const paint=async()=>{
    await p.mouse.move(495,295);await p.mouse.down();
    await p.mouse.move(767,380,{steps:17});await p.mouse.up();
    await p.waitForFunction(()=>+document.querySelector('#universe').dataset.scars>=4);
  };
  await paint();
  await p.click('#uUndo');await scars(0);
  assert.equal(await p.textContent('#uPause'),'Play');
  await p.click('#uReplay');
  await p.waitForFunction(()=>+document.querySelector('#universe').dataset.scars>=4);
  await p.keyboard.press('h');assert.ok(await p.isHidden('#uDrop'));
  await p.keyboard.press('h');await p.click('#uUndo');await scars(0);
  await p.mouse.click(650,345);await scars(1);
  await p.click('#uSave');await p.click('#uNew');await p.click('#uLoad');await scars(1);
  await p.click('#uEdit');await p.selectOption('#uBody','Planet');
  await p.selectOption('#uSpeed','Extreme');await p.click('#uDrop');
  await p.waitForFunction(()=>+document.querySelector('#universe').dataset.bodies>=40);
  await p.click('#uUndo');await scars(1);
  await p.click('#uReplay');
  await p.waitForFunction(()=>+document.querySelector('#universe').dataset.bodies>=40);
  await p.click('#uExit');
  return 'paint, retry, replay, hide, save and fracture';
};