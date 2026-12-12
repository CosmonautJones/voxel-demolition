// Run against the web build on a disposable Playwright page.
module.exports = page => page.evaluate(async () => {
  const {W,idx,raycast,rayLong,damageSphere} = await import('./js/world.js');
  const {releaseBody,stepChunks,stamp} = await import('./js/physics.js');
  const {put,B} = await import('./js/buildings.js');
  const check=(ok,msg)=>{if(!ok) throw Error(msg)};
  const close=(a,b)=>Math.abs(a-b)<.0001;
  const d=window.DEMO;
  d.setActivity(d.ACTV.findIndex(a=>a.name==='Sandbox'));
  B.PX=B.PZ=0;
  const cells=[];
  for(let x=20;x<27;x++){
    put(x,55,30,d.ids.CONC);
    cells.push(idx(x,55,30));
  }
  const c=releaseBody(cells,1);
  stepChunks(1/60);
  check(c.mesh.parent && c.mesh.visible && c.mesh.count===7 && c.vel.y<0,'visible falling mesh');
  const {position:p,rotation}=c.mesh;
  rotation.y=Math.PI/6;
  const x=p.x,y=p.y,z=p.z;
  const ray=(fn,len)=>fn(x,y,z+2,0,0,-1,len);
  const expected=2-.2/Math.sqrt(3);
  check(close(ray(rayLong,4),expected)&&close(ray(raycast,4),expected),'rotated surface');
  check(ray(raycast,1.8)===-1,'segment length');
  put(23,55,35,d.ids.CONC);
  check(close(ray(rayLong,4),z+2-7.2),'nearer static wall');
  put(23,55,35,0);
  const mass=c.mass,hp=c.H[3];
  damageSphere(x,y,z,.13,5,0,0,-1);
  check(c.H[3]<hp&&c.n===7,'partial damage');
  check(damageSphere(x,y,z,.18,1000,0,0,-1)===1,'remove centre');
  check(c.mesh.count===6 && c.mass<mass && ray(rayLong,4)===-1,'hole through moving body');
  const end=.3*Math.sqrt(3);
  damageSphere(x+end,y,z-.3,.16,1000,0,0,-1);
  check(c.n===5 && close(rayLong(x-end,y,z+.3+2,0,0,-1,4),expected),'survivor drift');
  rotation.y=0; p.set(-5,12,-5);
  check(rayLong(-5+c.L[0],12,-4,0,0,-1,2)>0,'outside grid');
  p.set(4.58,11.1,6.1);
  stamp(c);
  check(c.dead && !c.mesh.parent && W.mat[idx(20,55,30)],'settled');
  check(ray(raycast,4)<0,'no ghost hits');
  const second=releaseBody([idx(20,55,30)],1);
  check(second.n===1,'restored voxel');
  damageSphere(4.1,11.1,6.1,.15,1000,0,0,-1);
  check(second.dead && !second.mesh.parent,'fully destroyed');
  return 'airborne collision and damage passed';
});
