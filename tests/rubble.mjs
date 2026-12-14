import assert from 'node:assert/strict';
import {rubble,capacity} from '../js/rubble.js';
const sim=rubble();
function check(s){
  let mass=0,x=0,y=0,z=0,u=0,v=0,w=0;
  for(let i=0;i<s.n;i++){
    const m=s.m[i];
    mass+=m;x+=m*s.x[i];y+=m*s.y[i];z+=m*s.z[i];
    u+=m*s.vx[i];v+=m*s.vy[i];w+=m*s.vz[i];
    assert.ok(s.r[i]>0&&s.heat[i]>=0&&s.heat[i]<=1);
  }
  assert.ok(Math.abs(mass-s.mass)<1e-7);
  assert.ok(Math.hypot(x,y,z)<1e-6);
  assert.ok(Math.hypot(u,v,w)<1e-6);
}
function evolve(n){
  const start=performance.now();
  for(let i=0;i<n;i++)sim.step();
  check(sim);
  console.log(sim.n,sim.bonds,sim.contacts,'ms/tick',(performance.now()-start)/n);
}
evolve(20);
assert.ok(sim.bonds>.9*sim.original);
sim.pulse('burst');
assert.equal(sim.bonds,0);
assert.ok(sim.n>=2*sim.initial);
evolve(45);
function spread(){
  let sum=0;
  for(let i=0;i<sim.n;i++)sum+=sim.m[i]*(sim.x[i]**2+sim.y[i]**2+sim.z[i]**2);
  return Math.sqrt(sum/sim.mass);
}
const size=spread(),hits=sim.contacts;
sim.recall();
evolve(60);
assert.ok(spread()<size*.75);
assert.ok(sim.contacts>hits);
sim.pulse('burst');
evolve(10);
assert.ok(sim.n<=capacity);
assert.equal(sim.fractures,sim.n-sim.initial);
console.log('PASS fragment mass, momentum, barycentre, collisions, capacity');