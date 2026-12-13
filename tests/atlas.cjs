const assert=require('node:assert/strict');

module.exports=async p=>{
  await p.setViewportSize({width:1280,height:720});
  await p.click('#openStorm');
  const jump=async i=>{
    await p.keyboard.press('n');
    await p.click('#island'+i,{timeout:6000});
    return p.evaluate(async()=>{
      const {towerCount,countDown}=await import('./js/storm.js');
      const {atlas}=await import('./js/atlas.js');
      return {id:atlas.id,towerCount,down:countDown(),...DEMO.check()};
    });
  };
  await p.keyboard.press('n');
  await p.keyboard.press('Escape');
  await p.waitForSelector('#atlasChart',{state:'hidden'});
  const mark=await p.evaluate(async()=>{
    const {W,LS}=await import('./js/world.js');
    const {dig,surface}=await import('./js/street.js');
    dig(4,4,1.4);
    const cell=LS.cell[12345];
    W.hp[cell]=3;
    return {cell,height:surface(4,4)};
  });
  let towers=0,voxels=0;
  for(const i of [0,1,2,3,5,6,7,8,4]){
    const snap=await jump(i);
    assert.equal(snap.id,i);
    assert.equal(snap.down,0);
    assert.equal(snap.bad,0);
    assert.equal(snap.voxels,snap.table);
    towers+=snap.towerCount;voxels+=snap.voxels;
  }
  assert.equal(towers,502);
  assert.deepEqual(await p.evaluate(async i=>{
    const {W}=await import('./js/world.js');
    const {surface}=await import('./js/street.js');
    return [W.hp[i],surface(4,4)];
  },mark.cell),[3,mark.height]);
  await p.keyboard.press('f');
  await p.mouse.move(520,440);
  await p.mouse.down({button:'right'});
  await p.mouse.move(520,245,{steps:4});
  await p.mouse.up({button:'right'});
  await p.keyboard.down('Shift');
  await p.waitForFunction(()=>document.querySelector('#atlasOpen').textContent==='Solstice',null,{timeout:60000});
  await p.keyboard.up('Shift');
  assert.ok(await p.evaluate(async()=>(await import('./js/flight.js')).flight.active));
  return {towers,voxels};
};
