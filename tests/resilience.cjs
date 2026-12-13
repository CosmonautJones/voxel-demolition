// A tap must leave a damaged frame. A suspended test floor must fail on
// elapsed overload, not the number of times a frame happens to be solved.
const assert=require('node:assert/strict');
module.exports=async p=>{
  await p.click('#openStorm');await p.keyboard.press('f');
  const result=await p.evaluate(async()=>{
    const {W,idx,addVox,delVox}=await import('./js/world.js');
    const {solve,advanceLoad,saveLoad,restoreLoad}=await import('./js/physics.js');
    const {camera}=await import('./js/render.js');
    const {strikeCity}=await import('./js/storm.js');
    const {HP0,BRICK,CONC,STEEL,setGravity}=await import('./js/constants.js');
    function frame(){
      let n=0;
      for(let y=42;y<54;y++)for(let x=150;x<170;x++)for(let z=246;z<266;z++)
        n+=W.mat[idx(x,y,z)]===STEEL;
      return n;
    }
    const before=frame();
    strikeCity(camera.getWorldDirection(camera.position.clone()));
    const after=frame();
    const put=(x,y,z,m)=>{
      const v=idx(x,y,z);
      if(W.mat[v])delVox(v);
      addVox(v,m,HP0[m],.5,.5,.5);
    };
    const v=idx(25,10,25);
    for(let y=0;y<=10;y++)put(25,y,25,y===10?BRICK:CONC);
    for(let y=11;y<17;y++)for(let x=20;x<=30;x++)for(let z=20;z<=30;z++)put(x,y,z,CONC);
    const check=()=>solve(true,{x0:20,x1:30,z0:20,z1:30});
    check();advanceLoad(.04);check();check();
    const saved=saveLoad(),delay=saved.find(a=>a[0]===v)?.[2];
    setGravity(1.62);check();advanceLoad(2);check();
    const savedByUnloading=!!W.mat[v]&&!saveLoad().some(a=>a[0]===v);
    setGravity(9.81);restoreLoad(saved);advanceLoad(delay-.01);check();
    const held=!!W.mat[v];
    advanceLoad(.02);check();
    return {before,after,delay,savedByUnloading,held,failed:!W.mat[v],bad:DEMO.check().bad};
  });
  assert.ok(result.after>result.before*.5&&result.after<result.before,JSON.stringify(result));
  assert.ok(result.delay>0&&result.savedByUnloading&&result.held&&result.failed&&!result.bad,JSON.stringify(result));
  return result;
};
