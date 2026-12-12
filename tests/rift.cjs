// Playwright test for the web build, run on a disposable page with DEMO ready.
module.exports = async page => {
  const result=await page.evaluate(async()=>{
    const {idx,damageSphere}=await import('./js/world.js');
    const {releaseBody,stepChunks,chunks}=await import('./js/physics.js');
    const {put,B}=await import('./js/buildings.js');
    const d=window.DEMO;
    const check=(ok,msg)=>{if(!ok)throw Error(msg)};
    function beam(m) {
      d.setActivity(d.ACTV.findIndex(a=>a.name==='Sandbox'));
      B.PX=B.PZ=0;
      const cells=[];
      for(let x=20;x<=36;x++){put(x,55,30,m);cells.push(idx(x,55,30));}
      return releaseBody(cells,1);
    }
    const steel=beam(d.ids.STEEL).fractureSpeed;
    const brick=beam(d.ids.BRICK).fractureSpeed;
    const c=beam(d.ids.CONC);
    check(steel>c.fractureSpeed && c.fractureSpeed>brick,'material ordering');
    c.om.z=1; c.vel.set(0,-2,0);
    const m=c.mass;
    damageSphere(5.7,11.1,6.1,.12,1000,0,0,-1);
    stepChunks(1/90);
    check(c.dead && chunks.length===2 && chunks.every(p=>p.n===8),'independent pieces');
    check(Math.abs(chunks[0].mass+chunks[1].mass-m*16/17)<1e-4,'mass');
    check(Math.abs(Math.abs(chunks[0].vel.y-chunks[1].vel.y)-1.8)<.01,'inherited spin');
    return {steel,brick,split:chunks.map(c=>c.n)};
  });
  await page.setViewportSize({width:1000,height:600});
  await page.click('#openRift');
  await page.waitForFunction(()=>document.querySelector('#riftTime').textContent==='12.0');
  if(await page.evaluate(()=>DEMO.chunks.length))throw Error('premature collapse');
  await page.click('#riftSpeed');
  await page.mouse.move(200,420); await page.mouse.down(); await page.mouse.move(800,355); await page.mouse.up();
  await page.waitForFunction(()=>DEMO.chunks.length>0 && document.querySelector('#riftPips').textContent==='◆◆◇');
  await page.click('#riftReset');
  if(await page.evaluate(()=>DEMO.chunks.length || DEMO.check().bad))throw Error('restart');
  await page.click('#riftExit');
  if(await page.evaluate(()=>DEMO.stats().scene!=='Sandbox'))throw Error('menu restore');
  return result;
};
