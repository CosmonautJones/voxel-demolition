// Real pointer hits on three elevations of the same eastern tower.
module.exports=async page=>{
  const check=(ok,message)=>{if(!ok)throw Error(message)};
  await page.setViewportSize({width:1152,height:648});
  await page.click('#openStorm');
  const results=[];
  for(const h of [15,9,3]){
    await page.click('#riftReset');
    await page.evaluate(async h=>{
      const {storm}=await import('./js/storm.js');
      const {S}=await import('./js/state.js');
      // Stand in the gap between the tower and the shop.
      Object.assign(storm,{cx:45,cz:32,cy:h,angle:Math.PI/2,tilt:0,range:9/52});
      S.shadowDirty=true;
    },h);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await page.waitForFunction(async h=>{
      const {camera}=await import('./js/render.js');
      return Math.abs(camera.position.x-54)<.001&&Math.abs(camera.position.y-h)<.001;
    },h);
    const sample=()=>page.evaluate(async()=>{
      const {idx,W}=await import('./js/world.js');
      return [3,9,15].map(y=>{
        let n=0;
        for(let j=y*5-3;j<=y*5+3;j++)for(let x=247;x<265;x++)for(let z=151;z<169;z++)n+=!!W.mat[idx(x,j,z)];
        return n;
      });
    });
    const before=await sample();
    await page.mouse.click(576,324);
    const after=await sample(),target=(h-3)/6;
    check(after[target]<before[target]*.6,'missed floor '+h);
    check(before.slice(0,target).every((n,i)=>n===after[i]),'lower floor changed '+h);
    results.push({h,before,after});
  }
  await page.click('#riftSwitch');
  await page.click('#orbitMode');
  await page.mouse.move(320,300);await page.mouse.down();await page.mouse.move(470,360);await page.mouse.up();
  await page.click('#orbitMode');
  const read=()=>page.evaluate(async()=>{const {storm}=await import('./js/storm.js');return [storm.angle,storm.tilt,document.querySelector('#riftTime').textContent]});
  const moved=await read();
  check(Math.abs(moved[0]-.27)>.5&&moved[1]>.1&&moved[2]==='12.0','orbit spent cut or failed');
  await page.click('#homeView');
  check((await read())[0]===.27,'Rift view reset failed');
  await page.click('#riftExit');
  return results;
};
