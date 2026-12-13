// One steel slab and the same concrete facade. Changing the direction of
// motion, or the order of the slab's voxels, must not invent compression.
const assert=require('node:assert/strict');
module.exports=async page=>{
  await page.click('#openStorm');
  const result=await page.evaluate(async()=>{
    const {W,idx}=await import('./js/world.js');
    const {releaseBody,stepChunk,collapse,clearCollapse}=await import('./js/physics.js');
    const {put,B}=await import('./js/buildings.js');
    const {CONC,STEEL,VS,G}=await import('./js/constants.js');
    B.PX=B.PZ=0;
    // A repeatable contact well above the skyline, independent of street layout.
    const trial=(vx,vz,reverse=false)=>{
      clearCollapse();
      const cells=[],wall=[];
      for(let y=245;y<277;y++)for(let z=24;z<56;z++){
        put(50,y,z,CONC);
        wall.push(idx(50,y,z));
        if(y>=256&&y<266&&z>=35&&z<45){
          put(40,y,z,STEEL);
          cells.push(idx(40,y,z));
        }
      }
      const body=releaseBody(reverse?cells.reverse():cells,1);
      body.mesh.position.x+=10*VS-.065;
      const dt=1/90;
      body.vel.set(vx,G*dt,vz);
      stepChunk(body,dt);
      const lost=wall.filter(i=>!W.mat[i]);
      return {lost:lost.length,crush:collapse.crushed,center:lost.length?
        lost.reduce((sum,i)=>sum+(Math.floor(i/W.NX)%W.NZ),0)/lost.length:0};
    };
    return {slide:trial(0,12),graze:trial(1,12),separate:trial(-12,0),hit:trial(12,0),reversed:trial(12,0,true)};
  });
  assert.equal(result.slide.lost,0,JSON.stringify(result));
  assert.equal(result.graze.lost,0,JSON.stringify(result));
  assert.equal(result.separate.lost,0,JSON.stringify(result));
  assert.ok(result.hit.crush>0,JSON.stringify(result));
  assert.ok(Math.abs(result.hit.center-39.5)<1,JSON.stringify(result));
  assert.ok(Math.abs(result.hit.center-result.reversed.center)<.3,JSON.stringify(result));
  return result;
};
