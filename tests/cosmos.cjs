const assert=require('node:assert/strict');
module.exports=async p=>{
  await p.setViewportSize({width:1152,height:648});
  await p.click('#openCosmos');
  const worlds=async()=>Number(await p.getAttribute('#cosmos','data-worlds'));
  await p.waitForSelector('#cosmosField');
  assert.equal(await worlds(),6);
  await p.click('#cosmosSlow');
  assert.equal(await p.getAttribute('#cosmosSlow','aria-pressed'),'true');
  await p.keyboard.press('2');await p.mouse.click(500,290);
  assert.match(await p.textContent('#cosmosEvent'),/Gravity/i);
  await p.click('#cosmosReset');await p.click('#cosmosPower2');
  await p.mouse.click(576,324);
  await p.waitForFunction(()=>Number(document.getElementById('cosmos').dataset.fragments)>100);
  await p.waitForFunction(()=>document.getElementById('cosmos').dataset.worlds==='0');
  const pieces=Number(await p.getAttribute('#cosmos','data-fragments'));
  assert.equal(await worlds(),0);
  await p.setViewportSize({width:320,height:568});
  await p.keyboard.press('g');
  assert.equal(await p.getAttribute('#cosmos','data-view'),'galaxy');
  for(const i of [1,2,3]){
    await p.click('#cosmosSystem'+i);
    assert.equal(await p.getAttribute('#cosmos','data-system'),['Helion','Borealis','Pyra','Viridia'][i]);
    assert.equal(await worlds(),6);
    await p.click('#cosmosGalaxy');
  }
  await p.keyboard.press('1');
  assert.equal(await worlds(),0);
  await p.click('#cosmosReset');assert.equal(await worlds(),6);
  await p.click('#cosmosFocus');await p.waitForTimeout(400);
  await p.click('#cosmosPower0');await p.mouse.click(160,284);
  assert.match(await p.textContent('#cosmosEvent'),/integrity/i);
  await p.click('#cosmosExit');await p.waitForSelector('#openCosmos');
  await p.click('#openCosmos');await p.waitForSelector('#cosmosField');
  await p.keyboard.press('Escape');await p.waitForSelector('#openStorm');
  return {pieces};
};
