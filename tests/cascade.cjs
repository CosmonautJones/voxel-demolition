// Run in a browser with the web build loaded. Operate on a disposable test page.
module.exports = async page => page.evaluate(async () => {
  const {W,idx,delVox} = await import('./js/world.js');
  const {releaseBody,stepChunks} = await import('./js/physics.js');
  const {put,B} = await import('./js/buildings.js');
  const d = window.DEMO;
  const check = (value,msg) => {if (!value) throw Error(msg)};
  d.set({cine:false});
  function slab(edge) {
    d.setActivity(d.ACTV.findIndex(a=>a.name==='Sandbox'));
    B.PX=B.PZ=0;
    const cells=[];
    for(let x=20;x<=30;x++)for(let z=30;z<=32;z++) {
      if(x===edge || (edge===-2 && [20,21,30].includes(x))) put(x,0,z,d.ids.CONC);
      put(x,1,z,d.ids.CONC);
      const i=idx(x,1,z); W.sup[i]=-1; cells.push(i);
    }
    const body=releaseBody(cells,1);
    stepChunks(1/90);
    return body.om.z;
  }
  const spin=[slab(20),slab(30),slab(-1)];
  check(spin[0]<0 && spin[1]>0 && Math.abs(spin[0]+spin[1])<1e-5 && spin[2]===0,'support reactions '+spin);
  check(Math.abs(slab(-2))<1e-7,'asymmetric columns tipped a balanced slab');
  const start=()=>{d.setActivity(d.ACTV.findIndex(a=>a.name==='Cascade'));d.tick(.05)};
  const drop=i=>{
    for(const cell of d.mission.targets[i].cells)
      if(cell<d.NX*d.NZ && W.mat[cell]) delVox(cell);
    d.solve(true);
    for(let j=0;j<9;j++)d.tick(.05);
    check(!d.check().bad,'grid after tower '+i);
  };
  start();
  check(d.mission.targets.length===3 && !d.mission.chainEnd && !d.chunks.length,'unexpected spawn collapse');
  drop(0);
  check(d.mission.chainCount===1 && d.mission.chainEnd>10,'timer failed to start');
  drop(1);drop(2);
  check(d.mission.over && d.mission.win,'chain win');
  start();drop(2);
  for(let i=0;i<240&&!d.mission.over;i++)d.tick(.05);
  check(d.mission.over&&!d.mission.win,'timeout');
  start();
  check(!d.mission.chainCount&&!d.mission.chainEnd&&!d.mission.over,'retry');
  return {spin,chain:'win, timeout and retry passed'};
});
