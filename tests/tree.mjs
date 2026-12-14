import assert from 'node:assert/strict';
import {createTree} from '../js/tree.js';

const n=2000,gravity=createTree(n);
const arrays=()=>Array.from({length:3},()=>new Float64Array(n));
const [x,y,z]=arrays(),m=new Float64Array(n);
const [ax,ay,az]=arrays();
const run=(count=n,eps=.04)=>gravity(count,x,y,z,m,ax,ay,az,eps);
assert.throws(()=>run(n+1),RangeError);
run(0);
ax[1]=4;run(1);
assert.equal(ax[0],0);
assert.equal(ax[1],4);
x[1]=2;m[0]=4;m[1]=12;
run(2,0);
assert.equal(ax[0],3);
assert.equal(ax[1],-1);
run(2,1);
assert.ok(Math.abs(ax[0]-24/5**1.5)<1e-12);
x.fill(0);m.fill(2);
run(128,0);
assert.ok(ax.slice(0,128).every(a=>a===0));
let seed=44;
function rand(){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return seed/4294967296;
}
for(let i=0;i<n;i++){
  x[i]=2*rand()-1;y[i]=2*rand()-1;z[i]=2*rand()-1;m[i]=.1+rand();
}
function verify(shape){
  run();
  const [rx,ry,rz]=arrays();
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
    const u=x[j]-x[i],v=y[j]-y[i],w=z[j]-z[i];
    const d=u*u+v*v+w*w+.04**2,f=1/(d*Math.sqrt(d));
    rx[i]+=m[j]*u*f;rx[j]-=m[i]*u*f;
    ry[i]+=m[j]*v*f;ry[j]-=m[i]*v*f;
    rz[i]+=m[j]*w*f;rz[j]-=m[i]*w*f;
  }
  let err=0,ref=0,px=0,py=0,pz=0,scale=0;
  for(let i=0;i<n;i++){
    err+=(rx[i]-ax[i])**2+(ry[i]-ay[i])**2+(rz[i]-az[i])**2;
    ref+=rx[i]**2+ry[i]**2+rz[i]**2;
    px+=m[i]*ax[i];py+=m[i]*ay[i];pz+=m[i]*az[i];
    scale+=m[i]*Math.hypot(ax[i],ay[i],az[i]);
  }
  const rms=Math.sqrt(err/ref),imbalance=Math.hypot(px,py,pz)/scale;
  console.log(shape,{rms,imbalance});
  assert.ok(imbalance<1e-12&&rms<.03);
  const copy=ax.slice();
  run(100);run();
  assert.deepEqual(ax,copy);
}
verify('cloud');
for(let j=0;j<10;j++)run();
const start=performance.now();
for(let j=0;j<60;j++){
  for(let i=0;i<n;i++)x[i]+=y[i]*.002;
  run();
}
console.log('ms per kick',(performance.now()-start)/60,n,'particles');
for(let i=0;i<n;i++){
  y[i]*=.06;z[i]*=.3;x[i]+=(i%3-1)*2.4;
}
verify('streams');
m[0]=1000;
verify('central mass');
