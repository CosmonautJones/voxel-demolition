// Five powers added to the main sandbox. Each acts on the same voxel grid,
// structural solver and rigid bodies as the rest of the game: it removes or
// weakens material, and the solver decides what can no longer stand.
import * as THREE from 'three';
import {VS} from './constants.js';
import {W,LS,LG,damageSphere,scorch,delVox} from './world.js';
import {camera,scene} from './render.js';
import {chunks,solve,damageChunks,sliceBodies} from './physics.js';
import {puff,burst,collapseDust,fx,shed} from './fx.js';
import {boom,tone,sample,sampled,playGroan} from './audio.js';
import {S,hooks} from './state.js';
import {dig,surface} from './street.js';

// Weapon numbers follow the eleven built into the game.
export const POWERS=[
  {w:11,id:'bolt',name:'Lightning',cd:.55,aim:52,sight:[0x9fd2ff,3],note:'Strikes the point you aim at and a short channel behind it'},
  {w:12,id:'lance',name:'Rail lance',cd:3,aim:48,sight:[0xffd36a,2],note:'An orbital rod bores straight down through every floor'},
  {w:13,id:'quake',name:'Seismic charge',cd:6,aim:50,sight:[0xff9a3c,16],note:'Shakes out the ground floors around the point'},
  {w:14,id:'plasma',name:'Plasma charge',cd:1.4,aim:54,sight:[0xff5fd2,7],note:'A thermobaric sphere that throws what it frees'},
  {w:15,id:'slice',name:'Slicer',cd:.7,aim:56,sight:[0x62eaff,14],note:'A blade of light cuts everything across your view'}
];
export const POWER_BY_W=Object.fromEntries(POWERS.map(p=>[p.w,p]));
const events=[];
const group=new THREE.Group();
const glowMat=c=>new THREE.MeshBasicMaterial({color:c,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false,fog:false});
const cylinder=new THREE.CylinderGeometry(1,1,1,8,1,true);
const rod=new THREE.Mesh(cylinder,glowMat(new THREE.Color(6,5,3.2)));
const rodGlow=new THREE.Mesh(cylinder,glowMat(new THREE.Color(2.2,1.6,.6)));rodGlow.material.opacity=.25;
const bolts=new THREE.Group(),boltMat=glowMat(new THREE.Color(3,6,13));
const blade=new THREE.Mesh(new THREE.PlaneGeometry(1,1),glowMat(new THREE.Color(.5,2.6,3.4)));
blade.material.side=THREE.DoubleSide;
const light=new THREE.PointLight(0xffd8a0,0,70,1.6);
group.add(rod,rodGlow,bolts,blade,light);
rod.visible=rodGlow.visible=blade.visible=false;
const tmp=new THREE.Vector3(),tmp2=new THREE.Vector3(),UP=new THREE.Vector3(0,1,0);
let added=false;

function snd(name,vol,pos,fallback){if(!sample(name,vol,pos,.03))fallback?.();}
function shake(amount,at){
  const d=at?camera.position.distanceTo(at):0;
  S.shake=Math.max(S.shake,Math.min(.16,amount*.09/(1+d*.035)));
}
// Re-solve the region at once so pieces this blow releases exist now and
// can take its impulse. Wider damage is left to the per-tile solver.
function settle(x,z,reach,push){
  const start=chunks.length,r=Math.ceil(reach/VS),i=Math.floor(x/VS),j=Math.floor(z/VS);
  solve(true,{x0:Math.max(1,i-r),x1:Math.min(W.NX-2,i+r),z0:Math.max(1,j-r),z1:Math.min(W.NZ-2,j+r)});
  if(push)for(let k=start;k<chunks.length;k++)push(chunks[k]);
  S.structDirty=true;S.shadowDirty=true;
}
// Push the moving bodies near a point outward. Lighter pieces are thrown
// harder, and every push adds a little tumble.
function shove(x,y,z,radius,strength,lift=.3){
  for(const c of chunks){
    if(c.dead)continue;
    tmp.copy(c.mesh.position).sub(tmp2.set(x,y,z));
    const d=tmp.length();
    if(d>radius+c.r)continue;
    const f=Math.max(0,1-Math.max(0,d-c.r*.5)/radius);
    const dv=Math.min(strength*1.6,strength*f*Math.sqrt(9000/Math.max(60,c.mass)));
    if(dv<.05)continue;
    tmp.normalize().multiplyScalar(dv);tmp.y+=dv*lift;
    c.vel.add(tmp);c.rest=0;
    c.om.x+=(Math.random()-.5)*dv*.25;c.om.z+=(Math.random()-.5)*dv*.25;
  }
}
const zeros=()=>new Array(11).fill(0);
function blastFoes(x,y,z,r){hooks.npcBlast?.(x,y,z,r);hooks.titanHit?.(x,y,z,r);}

export function arsenalBusy(){return events.length>0||light.intensity>0;}
export function clearArsenal(){
  events.length=0;bolts.clear();rod.visible=rodGlow.visible=blade.visible=false;light.intensity=0;
}
export function prefetch(w){
  for(const n of ({11:['thunder','meteor'],12:['orbital_charge','rail_fall','nuke'],13:['quake','collapse','rubble'],14:['plasma','blast','boom2'],15:['slicer','beam']})[w]||[])sampled(n);
}
// Fire power w at the point hit, arriving along dir. charge runs 0 to 1.
export function firePower(w,hit,dir,charge=.5){
  if(!added){scene.add(group);added=true;}
  const p=POWER_BY_W[w];if(!p)return false;
  hit=hit.clone();hit.y=Math.max(.4,hit.y);
  if(p.id==='bolt')return bolt(hit,dir,charge);
  if(p.id==='lance'){events.push({kind:'lance',x:hit.x,z:hit.z,y:Math.min(W.yUse*VS+50,90),r:.9+.6*charge,charge,t:0,warn:.5});
    snd('orbital_charge',.7,hit,()=>tone('sawtooth',90,900,.45,.18,hit));sample('rail_fall',.6,hit,.02,1.3,0,true,1.1);return true;}
  if(p.id==='quake'){events.push({kind:'quake',x:hit.x,z:hit.z,radius:10+9*charge,charge,t:0,pulse:0,pulses:4+Math.round(charge*2)});
    snd('quake',.9,hit,()=>{snd('collapse',.5,hit,()=>boom(.8,120,3,hit,.01));tone('sine',38,22,2.6,.5,hit,.005);});return true;}
  if(p.id==='plasma'){events.push({kind:'plasma',p:hit.addScaledVector(dir,-.4),charge,t:0,fuse:.28});
    if(!sample('beep',.4,hit,.05,1.5,0,true))tone('square',1600,2400,.12,.08,hit);return true;}
  if(p.id==='slice')return slice(hit,dir);
  return false;
}

// ── Lightning: a forked bolt from above and a burst along the incoming ray.
function fork(from,to,r,segments){
  let a=from;
  for(let j=1;j<=segments;j++){
    const b=from.clone().lerp(to,j/segments);
    if(j!==segments){b.x+=Math.random()*3-1.5;b.z+=Math.random()*2-1;}
    const span=b.clone().sub(a),m=new THREE.Mesh(cylinder,boltMat);
    m.position.copy(a).lerp(b,.5);m.scale.set(r,span.length()+.06,r);
    m.quaternion.setFromUnitVectors(UP,span.normalize());bolts.add(m);
    if(segments>10&&j%5===0)fork(b,b.clone().add(tmp.set(Math.random()*12-6,-7,Math.random()*6-3)),r*.25,6);
    a=b;
  }
}
function bolt(hit,dir,charge){
  bolts.clear();fork(hit.clone().add(tmp2.set(-4,55,1)),hit,.12,26);
  events.push({kind:'flash',t:.45});
  light.position.copy(hit).addScaledVector(dir,-2);light.color.setRGB(.6,.8,1);light.intensity=5000;
  const {x,y,z}=hit,inner=hit.clone().addScaledVector(dir,1.1+.5*charge);
  damageSphere(x,y,z,2.1+.8*charge,700+600*charge,dir.x,dir.y,dir.z,1.8,true);
  damageSphere(inner.x,inner.y,inner.z,2.2+.9*charge,760+760*charge,dir.x,dir.y,dir.z,1.5,true);
  damageChunks(x,y,z,2.4,900,1.5,S.hitSeed,zeros(),zeros());
  blastFoes(x,y,z,2.6);
  scorch(x,y,z,1.2,3.2);
  for(let j=0;j<6;j++)puff(x+Math.sin(j),y,z+Math.cos(j),4,2,1.8);
  settle(x,z,8,c=>{
    const arm=hit.clone().sub(c.mesh.position);if(arm.length()>c.r+3)return;
    const imp=dir.clone().multiplyScalar(Math.min(9,(4.3+2.5*charge)*Math.sqrt(10000/Math.max(1,c.mass))));
    c.vel.add(imp);c.om.add(arm.cross(imp).multiplyScalar(1.6/(4+c.r*c.r)).clampLength(0,1.5));
  });
  shake(.5,hit);
  snd('thunder',1,hit,()=>{tone('sine',170,34,.6,.32,hit,.01);boom(.94,1500,1.8,hit,.01);});
  return true;
}

// ── Rail lance: a tungsten rod falls from orbit, bores through every floor
// on the way down and bursts at the ground.
function stepLance(e,dt){
  e.t+=dt;
  const x=e.x,z=e.z;
  light.position.set(x,Math.max(2,e.y-2),z);light.color.setRGB(1,.85,.6);
  if(e.t<e.warn){
    rodGlow.visible=true;rodGlow.position.set(x,60,z);rodGlow.scale.set(.05+.12*e.t,120,.05+.12*e.t);
    light.intensity=80*e.t;return false;
  }
  const from=e.y;e.y-=170*dt;
  const ground=surface(x,z),to=Math.max(ground,e.y);
  rod.visible=rodGlow.visible=true;
  rod.position.set(x,to+60,z);rod.scale.set(.18,120,.18);
  rodGlow.position.copy(rod.position);rodGlow.scale.set(e.r*.9,120,e.r*.9);
  light.intensity=1200;
  let broken=0;
  for(let y=Math.min(from,W.yUse*VS);y>to;y-=e.r*.8)broken+=damageSphere(x,y,z,e.r,1900+900*e.charge,0,-1,0,.6,true);
  damageChunks(x,(from+to)/2,z,Math.max(e.r,(from-to)/2),2000,.8,S.hitSeed,zeros(),zeros());
  if(broken){puff(x,to+1,z,3,e.r,2);if(Math.random()<.5)fx(x,to+.5,z,(Math.random()-.5)*4,6,(Math.random()-.5)*4,.4,.4,1,-3);}
  if(e.y>ground)return false;
  const g=ground+.4,p=new THREE.Vector3(x,g,z),ring=3.2+2.4*e.charge;
  damageSphere(x,g,z,ring,1500+800*e.charge,0,1,0,1.6,true);
  for(let k=0;k<10;k++){
    const a=k*Math.PI/5;
    damageSphere(x+Math.cos(a)*ring*1.25,g+.6,z+Math.sin(a)*ring*1.25,1.3+.5*e.charge,700+400*e.charge,Math.cos(a),0,Math.sin(a),1,true);
  }
  blastFoes(x,g,z,ring*1.6);
  dig(x,z,1.6+e.charge*1.4);scorch(x,g,z,ring*.6,ring*1.6);
  burst(x,g+.5,z,1+e.charge);collapseDust(x,g,z,1.3+e.charge,0,0);
  settle(x,z,ring*2+4,c=>{
    tmp.copy(c.mesh.position).sub(p);const d=tmp.length()+.5;
    c.vel.addScaledVector(tmp,Math.min(9,40/(d*d))/d);c.vel.y+=Math.min(6,30/(d*d));
  });
  shove(x,g,z,ring*3,7+5*e.charge,.6);shake(1.4,p);
  snd('nuke',.5,p,()=>boom(1,900,2.4,p,.01));boom(.9,260,2.2,p,.01);playGroan(1,p);
  rod.visible=false;e.after=.35;
  return true;
}

// ── Seismic charge: pulses that break ground-floor columns and walls around
// the epicentre, more near it, so the buildings lose their footing.
function stepQuake(e,dt){
  e.t+=dt;
  const end=e.pulses*.42+1.2;
  S.shake=Math.max(S.shake,(.05+.03*e.charge)*Math.max(0,1-e.t/end));
  if(e.pulse>=e.pulses||e.t<e.pulse*.42)return e.t>end;
  e.pulse++;
  const fade=1-.35*(e.pulse-1)/e.pulses,n=Math.round(36+e.radius*2);
  for(let k=0;k<n;k++){
    const a=Math.random()*Math.PI*2,u=Math.sqrt(Math.random())*e.radius;
    const x=e.x+Math.cos(a)*u,z=e.z+Math.sin(a)*u,f=(1-u/e.radius)**.7*fade,g=surface(x,z);
    damageSphere(x,g+.4+Math.random()*2.4,z,1+.6*f,(520+620*e.charge)*f,0,.3,0,.7,true);
    if(k%9===0)collapseDust(x,g,z,.35+.5*f,0,0);
  }
  dig(e.x,e.z,.4+.3*e.pulse);
  const at=new THREE.Vector3(e.x,1,e.z);
  if(e.pulse===1){collapseDust(e.x,surface(e.x,e.z),e.z,1+e.charge,0,0);playGroan(1,at);}
  snd('rubble',.6,at,()=>boom(.5,180,1.4,at,.01));
  for(const c of chunks)if(!c.dead&&Math.hypot(c.mesh.position.x-e.x,c.mesh.position.z-e.z)<e.radius*1.4){
    c.vel.y+=1.2*fade;c.vel.x+=(Math.random()-.5)*1.4;c.vel.z+=(Math.random()-.5)*1.4;c.rest=0;
  }
  S.structDirty=true;S.shadowDirty=true;
  return false;
}

// ── Plasma charge: a short fuse, then a large sphere that frees, throws and
// scorches.
function stepPlasma(e,dt){
  e.t+=dt;
  light.position.copy(e.p);light.color.setRGB(1,.45,.9);
  if(e.t<e.fuse){light.intensity=300*Math.sin(e.t*60)**2;return false;}
  const {x,y,z}=e.p,R=3.6+3.4*e.charge;
  damageSphere(x,y,z,R,2400+1400*e.charge,0,0,0,2.4,true);
  damageSphere(x,y,z,R*1.5,700+500*e.charge,0,0,0,1.5,true);
  damageChunks(x,y,z,R,1600,2,S.hitSeed,zeros(),zeros());
  blastFoes(x,y,z,R*1.4);
  scorch(x,y,z,R*.7,R*1.7);
  if(y<R)dig(x,z,Math.min(3.2,(R-y)*.6));
  burst(x,y,z,1.4+1.4*e.charge);
  collapseDust(x,Math.max(surface(x,z),y-R),z,.8+e.charge,0,0);
  settle(x,z,R*2+4,c=>{
    tmp.copy(c.mesh.position).sub(e.p);const d=tmp.length()+.5;
    c.vel.addScaledVector(tmp,Math.min(14,(60+50*e.charge)/(d*d))/d);
    c.om.add(tmp2.set(Math.random()-.5,Math.random()-.5,Math.random()-.5).multiplyScalar(1.2));
  });
  shove(x,y,z,R*3.2,10+8*e.charge,.35);shake(1,e.p);
  light.intensity=2600;light.color.setRGB(1,.6,.9);
  snd('plasma',1,e.p,()=>snd('blast',.9,e.p,()=>boom(1,1400,1.8,e.p,.01)));boom(.8,320,2,e.p,.01);
  if(R>5)playGroan(1,e.p);
  e.after=.3;
  return true;
}

// ── Slicer: the plane through your eye that contains the aim and your right
// hand cuts everything within reach of the aim point. Look up or down to
// tilt it. The cut removes material and supplies no momentum.
const plane=new THREE.Plane(),point=new THREE.Vector3();
function slice(hit,dir){
  const reach=16,width=.3,right=tmp.set(1,0,0).applyQuaternion(camera.quaternion);
  plane.setFromNormalAndCoplanarPoint(tmp2.crossVectors(right,dir).normalize(),hit);
  if(plane.normal.y<0)plane.negate();
  let n=sliceBodies(plane,width);
  const r2=reach*reach;
  for(const layer of [LS,LG])for(let j=layer.m.count-1;j>=0;j--){
    const i=layer.cell[j],x=(i%W.NX+.5)*VS,y=(Math.floor(i/W.NXZ)+.5)*VS,z=(Math.floor(i/W.NX)%W.NZ+.5)*VS;
    if((x-hit.x)**2+(y-hit.y)**2+(z-hit.z)**2>r2)continue;
    if(Math.abs(plane.distanceToPoint(point.set(x,y,z)))>width)continue;
    if(n%11===0){shed(i,4,0,1,0,.8);fx(x,y,z,Math.random()*6-3,Math.random()*4,3,.19,.38,1,-7);}
    if(n%97===0)puff(x,y,z,3,1,.75);
    delVox(i);n++;
  }
  if(!n)return false;
  const start=chunks.length;
  settle(hit.x,hit.z,reach+6);
  // Newly released bodies above the cut bear against its lower face.
  if(plane.normal.y>.08){
    const face={normal:plane.normal.clone(),offset:plane.constant+width};
    for(let j=start;j<chunks.length;j++){
      const c=chunks[j],d=plane.distanceToPoint(c.mesh.position);
      if(c.n>=80&&d>width&&d<=c.r+width)c.face=face;
    }
  }
  blade.visible=true;blade.position.copy(hit);
  blade.quaternion.setFromUnitVectors(tmp.set(0,0,1),plane.normal);blade.scale.set(reach*2,reach*2,1);
  blade.material.opacity=.7;events.push({kind:'blade',t:.35});
  snd('slicer',.85,hit,()=>{tone('sine',1350,65,.35,.17,hit);boom(.48,280,.85,hit);});
  return true;
}

export function stepArsenal(dt){
  if(!dt)return;
  for(let k=0;k<events.length;k++){
    const e=events[k];
    if(e.kind==='flash'||e.kind==='blade'){
      e.t-=dt;
      if(e.kind==='flash')bolts.visible=e.t>.2||(e.t>.08&&e.t<.14);
      else blade.material.opacity=Math.max(0,e.t*2);
      if(e.t<=0){if(e.kind==='flash')bolts.clear();else blade.visible=false;events.splice(k--,1);}
      continue;
    }
    if(e.after!==undefined){e.after-=dt;if(e.after<=0)events.splice(k--,1);continue;}
    const done=e.kind==='lance'?stepLance(e,dt):e.kind==='quake'?stepQuake(e,dt):stepPlasma(e,dt);
    if(done&&e.after===undefined)events.splice(k--,1);
  }
  if(!events.some(e=>e.kind==='lance'&&e.after===undefined))rod.visible=rodGlow.visible=false;
  if(light.intensity>0)light.intensity=Math.max(0,light.intensity-dt*(light.intensity>600?7000:1000));
}
