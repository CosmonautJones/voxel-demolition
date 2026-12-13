// A sweep is a segment in world space. Resolve both ends before any material
// moves, then sample by distance so slow frames can't skip a thin wall.
import * as THREE from 'three';
import {camera,scene} from './render.js';
import {citySpan,dig,surface} from './street.js';
import {damageSphere,rayLong} from './world.js';
import {chunks} from './physics.js';
import {fx,puff} from './fx.js';
import {tone,boom} from './audio.js';
import {S} from './state.js';

const V=THREE.Vector3,up=new V(0,1,0),head=new V(),radial=new V();
const sun=new THREE.Group(),lamp=new THREE.PointLight(0xff9230,0,26);
const gold=new THREE.Color(4,.98,.16),white=new THREE.Color(7,5,2);
function add(shape,color,alpha){
  const m=new THREE.Mesh(shape,new THREE.MeshBasicMaterial({color,transparent:true,opacity:alpha,
    blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,toneMapped:false}));
  sun.add(m);return m;
}
const core=add(new THREE.CylinderGeometry(.42,.24,185,12,1,true),white,.9);
const sheath=add(new THREE.CylinderGeometry(1.3,.7,185,16,1,true),gold,.085);
core.position.y=sheath.position.y=92.5;
const star=add(new THREE.IcosahedronGeometry(1,2),white,.85);
const ring=add(new THREE.RingGeometry(.965,1,80),gold,.45);
ring.rotation.x=-Math.PI/2;
const corona=add(new THREE.SphereGeometry(1,16,10),gold,.08);
const mirrors=Array.from({length:6},()=>add(new THREE.CylinderGeometry(.08,.026,1,5),gold,.5));
sun.add(lamp);
const trail=Array.from({length:12},()=>{
  const m=add(new THREE.TorusGeometry(1,.025,6,48),gold,0);
  m.rotation.x=Math.PI/2;return m;
});
const wings=[-1,1].map(side=>{
  const ray=add(core.geometry,white,.62);
  const glow=add(sheath.geometry,gold,.055);
  const tip=add(star.geometry,gold,.87);
  return {side,ray,glow,tip,offset:new V()};
});
let shot=null;
export const solar={sun,get active(){return !!shot;}};
export function stopSolar(){
  shot=null;sun.removeFromParent();lamp.intensity=0;
}
function target(dir,level=1){
  const p=camera.position;
  let t=rayLong(p.x,p.y,p.z,dir.x,dir.y,dir.z,500);
  if(t<0)t=(level-p.y)/dir.y;
  if(!(t>0&&t<500))return null;
  const point=p.clone().addScaledVector(dir,t);
  if(Math.min(point.x,point.z,citySpan-point.x,citySpan-point.z)<0)return null;
  point.y=Math.max(1,point.y);
  return point;
}
export function ignite(start,end,linked=false){
  if(shot)return false;
  const a=target(start);
  if(!a)return false;
  const b=end?target(end,a.y):new V(a.x,1,a.z);
  if(!b)return false;
  const length=a.distanceTo(b);
  const normal=new V(b.z-a.z,0,a.x-b.x);
  if(normal.lengthSq()<.001)normal.set(1,0,0).applyQuaternion(camera.quaternion);
  normal.y=0;normal.normalize();
  const count=Math.max(1,Math.ceil(length/1.5)),duration=Math.max(.48,length/23);
  restoreSolar({a,b,normal,linked,age:0,next:0,count,duration,broken:0});
  tone('sine',132,810,.42,.21,a,.01);
  S.shadowDirty=true;
  return true;
}
// Endpoints and normal are immutable. Store only the progress counters per
// frame. Scrubbing never runs damage, audio or impulse code.
export function saveSolar(){return shot?{...shot}:null;}
export function restoreSolar(state){
  if(!state){stopSolar();return;}
  shot={...state};
  const {normal,linked}=shot;
  for(const m of wings){
    m.offset.copy(normal).multiplyScalar(m.side*5.2);
    m.ray.visible=m.glow.visible=m.tip.visible=linked;
    m.ray.position.copy(m.offset);m.ray.position.y=92.5;
    m.glow.position.copy(m.ray.position);m.tip.position.copy(m.offset);
  }
  for(const m of trail)m.visible=false;
  if(!sun.parent)scene.add(sun);
  drawSolar(shot,0);
}
function burn(p,i){
  const {x,y,z}=p;
  const n=damageSphere(x,y,z,3.55,1580,0,-1,0,2.5,true);
  if(y<3.8)dig(x,z,3.9-y*.52);
  if(n||y<2){
    puff(x,y,z,4,1.6,1.2);
    for(let k=0;k<17;k++){
      const a=k*2.4+i,r=4+Math.random()*10;
      fx(x,y,z,Math.cos(a)*r,3+Math.random()*11,Math.sin(a)*r,.11,.72,1,-10);
    }
  }
  // Blast pressure couples to nearby loose sections. Heavy pieces accelerate less.
  for(const c of chunks){
    if(c.dead||c.tether)continue;
    radial.copy(c.mesh.position).sub(p);
    const gap=Math.max(0,radial.length()-c.r);
    if(gap>=7)continue;
    const impulse=2.8*(1-gap/7)**2/Math.sqrt(1+c.mass/1200);
    c.vel.addScaledVector(radial.normalize(),impulse);
  }
  const m=trail[i%trail.length];
  m.visible=true;m.userData.life=1;m.userData.origin=p.clone();
  if(i===0||i%9===0)boom(i===0?.95:.42,720,1.1,p,.015);
  return n;
}
export function stepSolar(dt,storm){
  const s=shot;if(!s)return;
  s.age+=dt;
  const t=s.age-.4;
  const u=THREE.MathUtils.clamp(t/s.duration,0,1);
  const end=Math.floor(u*s.count);
  if(t>=0){
    for(;s.next<=end;s.next++){
      head.lerpVectors(s.a,s.b,s.next/s.count);
      s.broken+=burn(head,s.next);
      if(s.linked)for(const m of wings){
        const {x,y,z}=radial.copy(head).add(m.offset);
        if(Math.min(x,z,citySpan-x,citySpan-z)<0)continue;
        s.broken+=damageSphere(x,y,z,2.55,1270,0,-1,0,1.9,true);
        if(y<3)dig(x,z,2.4);
      }
      storm.shake=Math.max(storm.shake,.095);
    }
  }
  drawSolar(s,dt);
  if(t>s.duration+.7){const n=s.broken;stopSolar();return n;}
}
function drawSolar(s,dt){
  const t=s.age-.4,u=THREE.MathUtils.clamp(t/s.duration,0,1);
  const power=t<0?.09+.16*(1+t/.4):Math.max(0,1-4*Math.max(0,t-s.duration));
  sun.position.lerpVectors(s.a,s.b,u);
  const w=power*(1+.09*Math.sin(t*80));
  core.scale.x=core.scale.z=sheath.scale.x=sheath.scale.z=w;
  if(s.linked)for(const m of wings){
    m.ray.scale.set(w*.7,1,w*.7);m.glow.scale.set(w*.85,1,w*.85);m.tip.scale.setScalar(w*.87);
  }
  lamp.intensity=power*1450;lamp.position.y=2;
  star.scale.setScalar(w*1.16);corona.scale.setScalar(w*3.3);
  ring.scale.setScalar(t<0?1-t*11:2.8+Math.sin(t*13)*.24);
  ring.material.opacity=t<0?.8:power*.36;
  ring.position.y=surface(sun.position.x,sun.position.z)+.09-sun.position.y;
  for(let i=0;i<mirrors.length;i++){
    const m=mirrors[i],a=i*Math.PI/3+t*.6;
    radial.set(Math.cos(a)*32,150,Math.sin(a)*32);
    m.position.copy(radial).multiplyScalar(.5);
    m.scale.set(w,radial.length(),w);m.quaternion.setFromUnitVectors(up,radial.normalize());
  }
  for(const m of trail)if(m.visible){
    const life=m.userData.life-=dt*1.5;
    m.visible=life>0;m.position.copy(m.userData.origin).sub(sun.position);
    m.scale.setScalar(1+8*(1-life));m.material.opacity=life*life*.45;
  }
}
