import assert from 'node:assert/strict';
import {createUniverse,encounter} from '../js/gravity.js';
function invariants(bodies){
  let m=0,x=0,y=0,z=0,E=0;
  for(let i=0;i<bodies.length;i++){
    const a=bodies[i];
    m+=a.m;x+=a.vx*a.m;y+=a.vy*a.m;z+=a.vz*a.m;
    E+=.5*a.m*(a.vx**2+a.vy**2+a.vz**2);
    for(let j=0;j<i;j++){
      const b=bodies[j];
      E-=a.m*b.m/Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
    }
  }
  return {m,x,y,z,E};
}
function conserved(a,b){
  assert.ok(Math.abs(a.m-b.m)<1e-6);
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<.001);
}
const sim=createUniverse();
const initial=invariants(sim.bodies);
assert.equal(sim.bodies.length,75);
assert.equal(sim.bodies.filter(b=>b.kind==='star').length,14);
const start=performance.now();
for(let i=0;i<12000;i++)sim.step(1/120);
const ms=(performance.now()-start)/12000;
const end=invariants(sim.bodies);
const drift=Math.abs((initial.E-end.E)/initial.E);
assert.ok(drift<1e-6,drift);
conserved(initial,end);
assert.equal(sim.events.length,0);
const checkpoint=JSON.parse(JSON.stringify(sim.snapshot()));
const run=()=>{
  assert.equal(sim.explode(1),false);
  assert.equal(sim.explode(2),true);
  assert.equal(sim.explode(8),true);
  assert.equal(sim.bodies[1].kind,'hole');
  for(let i=0;i<240;i++)sim.step(1/120);
  conserved(end,invariants(sim.bodies));
  return sim.snapshot();
};
const first=run();
const ref=sim.bodies;
assert.equal(sim.restore(checkpoint),true);
assert.equal(sim.events.length,0);
assert.equal(sim.bodies,ref);
assert.deepEqual(run(),first);
assert.equal(sim.restore({...checkpoint,bodies:[null]}),false);
assert.deepEqual(sim.snapshot(),first);
// Cross 200 units in one step with a radius much smaller than the path.
sim.bodies.length=0;
sim.spawn('rock',-100,0,0,24000);
sim.spawn('planet',0);
sim.step(1/120);
assert.equal(sim.events.at(-1).kind,'burst');
assert.equal(sim.bodies.length,8);
sim.bodies.length=0;
const hole=sim.spawn('hole',0);
sim.spawn('rock',-100,0,0,24000);
sim.step(1/120);
assert.equal(sim.events.at(-1).kind,'capture');
assert.equal(sim.bodies.length,1);
assert.ok(hole.vx>0);
while(sim.bodies.length<144)assert.ok(sim.spawn('planet',sim.bodies.length*30));
assert.equal(sim.spawn('rock'),null);
assert.equal(sim.explode(sim.bodies.at(-1).id),false);
console.log('PASS gravity',{steps:12000,relativeEnergyDrift:drift,msPerStep:ms});

const pair=createUniverse();
assert.ok(encounter(pair,42));
assert.equal(pair.bodies.length,128);
const m0=invariants(pair.bodies);
for(let i=0;i<4800;i++)pair.step(1/120);
conserved(m0,invariants(pair.bodies));
assert.ok(pair.bodies.every(b=>Number.isFinite(b.vx+b.y+b.z)));
console.log('PASS encounter',pair.bodies.length,pair.events.length);

for(const speed of [18,85]){
  const lab=createUniverse();
  lab.bodies.length=0;
  const world=lab.spawn('planet'),moon=lab.spawn('moon',4,0,0,-speed,1,0);
  moon.m=10;
  const before=invariants(lab.bodies),prior=lab.snapshot();
  for(let j=0;j<5;j++)lab.step(1/120);
  conserved(before,invariants(lab.bodies));
  assert.equal(prior.bodies[0].scars,undefined);
  if(speed===18){
    assert.ok(world.scars[0].x>.99);
    assert.ok(lab.bodies.length>2);
    const state=lab.snapshot();
    assert.ok(lab.restore(JSON.parse(JSON.stringify(state))));
    assert.deepEqual(lab.snapshot(),state);
  }else{
    assert.ok(lab.bodies.every(b=>b.kind==='rock'));
    assert.ok(lab.bodies.length>10);
  }
}
console.log('PASS partial and catastrophic impact mass, momentum and snapshots');

const fractured=createUniverse();
fractured.bodies.length=0;
const planet=fractured.spawn('planet',10,15,24,-3,5,9);
const prior=invariants(fractured.bodies);
assert.ok(fractured.explode(planet.id));
assert.equal(fractured.bodies.length,44);
conserved(prior,invariants(fractured.bodies));
const edgeCount=new Map();
for(const {shard} of fractured.bodies){
  const rim=shard.rim.map(p=>p.map(c=>Math.round(c*1e6)).join(','));
  for(let i=0;i<rim.length;i++){
    const key=[rim[i],rim[(i+1)%rim.length]].sort().join('|');
    edgeCount.set(key,(edgeCount.get(key)||0)+1);
  }
}
assert.ok([...edgeCount.values()].every(count=>count===2),'unpaired fracture edge');
const packed=JSON.parse(JSON.stringify(fractured.snapshot()));
assert.ok(fractured.restore(packed));
fractured.step(.3);
conserved(prior,invariants(fractured.bodies));
console.log('PASS closed crust mesh, shard save and conservation');
