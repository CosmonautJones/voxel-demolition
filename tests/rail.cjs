// Remove the two piers below one carriage. The next span must keep its roof.
module.exports=async page=>{
  await page.click('#openStorm');
  const towers=await page.evaluate(async()=>(await import('./js/storm.js')).towerCount);
  await page.waitForFunction(n=>document.querySelector('#riftTime').textContent==='0 / '+n,towers);
  const result=await page.evaluate(async()=>{
    const {idx,W,delVox}=await import('./js/world.js');
    const {solve,chunks}=await import('./js/physics.js');
    const roof=x=>W.mat[idx(x,32,232)];
    const before=[roof(37),roof(70)];
    for(let x=22;x<55;x++)for(let z=227;z<=237;z++){
      const cell=idx(x,10,z);
      if(W.mat[cell])delVox(cell);
    }
    solve(true);
    let panes=0,lights=0;
    for(const c of chunks)for(let j=0;j<c.n;j++)if(c.M[j]===4){
      panes++;
      if(c.mesh.instanceColor.array[3*j+1]>.78)lights++;
    }
    return {panes,lights,before,after:[roof(37),roof(70)],largest:Math.max(0,...chunks.map(c=>c.n)),bad:DEMO.check().bad};
  });
  if(!result.panes||!result.lights||!result.before.every(Boolean)||result.after[0]||!result.after[1]||result.largest<400||result.bad)
    throw Error('Rail failure '+JSON.stringify(result));
  return result;
};
