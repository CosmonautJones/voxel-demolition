// Real cuts, then a fixed number of solver steps independent of render time.
const assert=require('node:assert/strict');
module.exports=async page=>{
  await page.setViewportSize({width:1280,height:720});
  await page.click('#openRift');
  const results=[];
  for(const city of [false,true]){
    if(city)await page.click('#riftSwitch');
    for(const slope of [-.52,0,.52]){
      await page.click('#riftReset');
      await page.evaluate(async city=>{
        const {storm}=await import('./js/storm.js'),{S}=await import('./js/state.js');
        const {chunks,stepChunks}=await import('./js/physics.js');
        Object.assign(storm,{cx:32,cz:32,cy:city?6:5,angle:0,tilt:0,range:1});
        S.shadowDirty=true;
        window.responseSample=null;
        document.querySelector('#riftField').addEventListener('pointerup',()=>{
          const body=chunks.filter(c=>!c.dead&&Math.abs(c.mesh.position.x-32)<3&&Math.abs(c.mesh.position.z-32)<4)
            .sort((a,b)=>b.n-a.n)[0];
          if(!body)return;
          const initial=body.n;
          for(let i=0;i<30;i++)stepChunks(1/90);
          const free=Math.abs(body.vel.x)+body.om.length();
          for(let i=30;i<52;i++)stepChunks(1/90);
          window.responseSample={free,vx:body.vel.x,spin:body.om.z,retained:body.dead?0:body.n/initial};
        },{once:true});
      },city);
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
      await page.mouse.move(250,360-slope*390);await page.mouse.down();
      await page.mouse.move(1030,360+slope*390);await page.mouse.up();
      const sample=await page.evaluate(()=>window.responseSample);
      const label=JSON.stringify({city,slope,sample});
      assert.ok(sample&&sample.free<1e-6&&sample.retained>.85,label);
      if(slope)assert.ok(sample.vx*Math.sign(slope)>.3&&sample.spin*Math.sign(slope)>.06,label);
      else assert.ok(Math.abs(sample.vx)<.18&&Math.abs(sample.spin)<.06,label);
      results.push([city?'Storm':'Rift',slope,+sample.vx.toFixed(2),+sample.spin.toFixed(2)]);
    }
  }
  return results;
};
