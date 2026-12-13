const assert=require('node:assert/strict');

// The outer districts must be simulated geometry. Exercise them with actual
// flight controls, a vertical strike on a roof and an independent street hit.
module.exports=async p=>{
  await p.setViewportSize({width:1280,height:720});
  await p.click('#openStorm');
  const initial=await p.evaluate(async()=>{
    const {W,LS}=await import('./js/world.js');
    const {towerCount,countDown,storm}=await import('./js/storm.js');
    const {VS}=await import('./js/constants.js');
    const {camera}=await import('./js/render.js');
    const counts=[0,0,0,0];
    for(let j=0;j<LS.m.count;j++){
      const i=LS.cell[j];
      if(i<20*W.NXZ)continue;
      const x=i%W.NX,z=Math.floor(i/W.NX)%W.NZ;
      counts[Number(x>=320)+2*Number(z>=320)]++;
    }
    window.districtCamera=camera;
    window.quadrant=()=>Number(storm.cx>=64)+2*Number(storm.cz>=64);
    return {extent:[W.NX*VS,W.NZ*VS],counts,towerCount,down:countDown(),...DEMO.check()};
  });
  assert.deepEqual(initial.extent,[128,128]);
  assert.ok(initial.towerCount>=60&&initial.counts.every(n=>n>10000),JSON.stringify(initial));
  assert.equal(initial.down,0);assert.equal(initial.bad,0);
  assert.equal(initial.voxels,initial.table);
  const seen=[await p.evaluate(()=>quadrant())];
  for(let i=0;i<4;i++){
    await p.click('#districtJump');
    seen.push(await p.evaluate(()=>quadrant()));
  }
  assert.equal(new Set(seen).size,4,JSON.stringify(seen));
  assert.equal(seen[0],seen[4]);
  assert.equal(await p.evaluate(()=>DEMO.stats().voxels),initial.voxels);
  await p.click('#homeView');
  await p.keyboard.press('f');
  await p.waitForSelector('#power0');
  const terrace=()=>p.evaluate(async()=>{
    const {idx,W}=await import('./js/world.js');
    let n=0;
    for(let z=360;z<=407;z++)for(let y=41;y<=53;y++)for(let x=153;x<=167;x++)
      n+=!!W.mat[idx(x,y,z)];
    return n;
  });
  const before=await terrace();
  assert.ok(before>100,'missing Terrace tower');
  // A half turn from the flight spawn points at the far side of the old border.
  await p.mouse.move(240,350);await p.mouse.down({button:'right'});
  await p.mouse.move(938,350,{steps:6});await p.mouse.up({button:'right'});
  await p.keyboard.down('Shift');
  try{
    await p.waitForFunction(()=>districtCamera.position.z>82);
  }finally{await p.keyboard.up('Shift');}
  const through=before-await terrace();
  assert.ok(through>30,'boost crossed the new district without breaching the facade');
  await p.click('#riftReset');
  const outer=await p.evaluate(async()=>{
    const {W,colTop,idx}=await import('./js/world.js');
    const {VS}=await import('./js/constants.js');
    const {strikeCity}=await import('./js/storm.js');
    const {surface}=await import('./js/street.js');
    const dir=districtCamera.position.clone().set(0,-1,0);
    let roof,street;
    for(let z=400;z<600&&(!roof||!street);z+=2)for(let x=400;x<600;x+=2){
      const y=colTop(x,z);
      if(!roof&&y>45)roof={x,y,z};
      if(!street&&!y)street={x,z};
    }
    if(!roof||!street)throw Error('outer district has no usable roof or open ground');
    const strike=({x,z})=>{
      districtCamera.position.set((x+.5)*VS,60,(z+.5)*VS);
      return strikeCity(dir);
    };
    const cell=idx(roof.x,roof.y,roof.z),old=W.mat[cell];
    const roofBroken=strike(roof)&&!!old&&!W.mat[cell];
    const {x,z}=street,h=()=>surface((x+.5)*VS,(z+.5)*VS);
    const ground=h(),hit=strike(street);
    return {roofBroken,ground,hit,crater:h(),downtown:surface(4,4),...DEMO.check()};
  });
  assert.ok(outer.roofBroken&&outer.hit&&outer.ground===1&&outer.crater<1,JSON.stringify(outer));
  assert.equal(outer.downtown,1);assert.equal(outer.bad,0);assert.equal(outer.table,outer.voxels);
  await p.click('#riftReset');
  const restored=await p.evaluate(async()=>{
    const {bed}=await import('./js/street.js');
    return [DEMO.stats().voxels,bed.depth,DEMO.check().bad];
  });
  assert.deepEqual(restored,[initial.voxels,0,0]);
  await p.click('#riftSwitch');
  assert.equal(await p.evaluate(()=>DEMO.stats().scene),'Rift');
  assert.equal(await p.evaluate(()=>DEMO.check().bad),0);
  return {towers:initial.towerCount,seen,through,crater:outer.crater};
};
