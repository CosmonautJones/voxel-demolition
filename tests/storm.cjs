// Use a fresh page with the web build ready. One input must cause secondary
// damage, without a city-wide slice or scripted failure of a second tower.
module.exports=async page=>{
  const check=(ok,msg)=>{if(!ok)throw Error(msg)};
  await page.setViewportSize({width:1152,height:648});
  await page.click('#openStorm');
  const towers=await page.evaluate(async()=>(await import('./js/storm.js')).towerCount);
  await page.waitForFunction(n=>document.querySelector('#riftTime').textContent==='0 / '+n,towers);
  const initial=await page.evaluate(()=>[DEMO.stats().voxels,DEMO.chunks.length,DEMO.check().bad]);
  check(initial[0]>310000 && !initial[1] && !initial[2],'unstable spawn '+initial);
  await page.mouse.move(480,300);
  await page.mouse.down({button:'right'});
  await page.mouse.move(560,340);
  await page.mouse.up({button:'right'});
  const view=()=>page.evaluate(async()=>{const {storm}=await import('./js/storm.js');return storm.angle;});
  check(Math.abs(await view()-.33)>.1 && await page.evaluate(()=>!DEMO.chunks.length),'orbit disturbed city');
  await page.keyboard.press('Home');
  check(await view()===.33,'camera reset');
  await page.click('#riftStress');
  await page.waitForFunction(()=>DEMO.stressStats().nonZero>0);
  await page.click('#riftStress');
  await page.mouse.move(575,246);await page.mouse.down();
  await page.waitForTimeout(1100);await page.mouse.up();
  await page.waitForFunction(()=>parseInt(document.querySelector('#riftTime').textContent)>=2,null,{timeout:35000});
  const result=await page.evaluate(async()=>{
    const {collapse}=await import('./js/physics.js');
    const {bed}=await import('./js/street.js');
    return {...collapse,excavated:bed.depth,down:parseInt(document.querySelector('#riftTime').textContent),bad:DEMO.check().bad};
  });
  check(result.hits>0 && result.crushed>0 && !result.bad,'contact failure '+JSON.stringify(result));
  await page.click('#review');
  await page.evaluate(()=>{const r=document.querySelector('#scrub');r.value=0;r.dispatchEvent(new Event('input'))});
  await page.click('#resumeFilm');
  await page.waitForTimeout(250);
  const after=await page.evaluate(()=>[DEMO.stats().voxels,DEMO.chunks.length,DEMO.check().bad]);
  check(String(initial)===String(after),'rewind '+after);
  // A high strike need not deform terrain. An exposed street hit must.
  const depth=await page.evaluate(async()=>{
    const {camera}=await import('./js/render.js'),{strikeCity}=await import('./js/storm.js');
    const {bed}=await import('./js/street.js');
    camera.position.set(4,10,4);
    strikeCity(camera.position.clone().set(0,-1,0));
    return bed.depth;
  });
  check(depth>0,'street impact failed');
  await page.click('#riftExit');
  return {initial,result,after};
};
