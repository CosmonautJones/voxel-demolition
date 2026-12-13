const assert=require('node:assert/strict');
module.exports=async p=>{
  const press=k=>p.keyboard.press(k);
  const voxels=()=>p.evaluate(()=>DEMO.stats().voxels);
  await p.click('#openStorm');await press('f');
  await p.waitForSelector('#power2');
  const original=await voxels();
  for(const g of [1.62,3.71,9.81]){
    await p.click('#gravityMode');
    assert.equal(await p.evaluate(async()=>(await import('./js/constants.js')).G),g);
  }
  await press('3');await press('Space');
  await p.evaluate(async()=>{
    window.pilot=(await import('./js/flight.js')).flight;
    window.lens=(await import('./js/render.js')).camera;
  });
  await p.waitForFunction(()=>{
    const c=pilot.body;
    return c?.tether&&c.age>.35&&c.mesh.position.distanceTo(c.tether)<.5;
  });
  const size=await p.evaluate(async()=>{
    window.grip=(await import('./js/flight.js')).flight.body;
    document.querySelector('#cast').addEventListener('pointerdown',()=>{window.launch=[!!grip.tether,grip.vel.z];},{once:true});
    return grip.n;
  });
  assert.ok(size>=5&&size<=525);
  await p.click('#cast');
  const launch=await p.evaluate(()=>window.launch);
  assert.ok(!launch[0]&&launch[1]<0,JSON.stringify(launch));
  await p.click('#gravityMode');await press('p');await p.click('#continueRun');
  await p.click('#riftReset');
  await p.waitForSelector('#power0');
  assert.equal(await p.textContent('#gravityMode'),'Earth');
  const resetCount=await voxels();
  await p.keyboard.down('Shift');
  await p.waitForFunction(()=>lens.position.z<43);
  await p.keyboard.up('Shift');
  assert.equal(resetCount,original);
  const through=resetCount-await voxels();assert.ok(through>0);
  for(const key of ['1','2']){
    await p.click('#riftReset');const baseline=await voxels();await press(key);
    await p.keyboard.down('Space');
    if(key==='2')await p.waitForFunction(()=>document.querySelector('#flightHud').textContent==='100%');
    await p.keyboard.up('Space');
    assert.ok(await voxels()<baseline);
    assert.equal(await p.evaluate(()=>DEMO.check().bad),0);
  }
  await press('f');await p.waitForSelector('#power0',{state:'hidden'});
  return {size,through};
};
