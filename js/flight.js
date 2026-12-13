// Storm's first-person rig. All powers act on the existing world and bodies.
import {islandNames} from './boroughs.js';
import {atlas} from './atlas.js';
import * as THREE from 'three';
import {camera,scene} from './render.js';
import {S} from './state.js';
import {INV,G,setGravity,NY} from './constants.js';
import {W,idx,gridLong,damageSphere,scorch,NB} from './world.js';
import {releaseBody,rayChunks,chunks,solve} from './physics.js';
import {audioInit,tone,boom} from './audio.js';
import {surface,dig,citySpan} from './street.js';
import {puff,fx} from './fx.js';

const $=id=>document.getElementById(id);
const vec=()=>new THREE.Vector3(),clamp=THREE.MathUtils.clamp;
const pos=vec(),velocity=vec(),forward=vec(),right=vec(),wish=vec(),target=vec(),dir=vec(),origin=vec(),up=new THREE.Vector3(0,1,0);
const rig=new THREE.Group(),shine=new THREE.PointLight(0xff7234,0,8);
const cylinder=new THREE.CylinderGeometry(1,1,1,10),ball=new THREE.SphereGeometry(1,24,14);
function glow(geo,color,opacity=1){
  const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color,blending:THREE.AdditiveBlending,
    transparent:true,opacity,depthWrite:false,toneMapped:false}));
  rig.add(m);m.visible=false;return m;
}
const core=new THREE.Color(5,2,.8),red=new THREE.Color(3,.16,.025),ice=new THREE.Color(.1,1.8,4);
const rays=[glow(cylinder,core),glow(cylinder,red,.24),glow(cylinder,core),glow(cylinder,red,.24)];
const orb=glow(ball,ice),halo=glow(ball,ice,.16);
const hoops=[0,1,2].map(()=>glow(new THREE.TorusGeometry(1,.014,6,64),ice,.68));
const keys=new Set(),names=['Twin rays','Pulse','Magnet'];
export const flight={active:false,power:0,body:null};
let yaw=0,pitch=0,drag=null,casting=false,charge=0,life=0,cool=0,shake=0,elapsed=0,hitTimer=0;

const gravities=[['Earth',9.81],['Moon',1.62],['Mars',3.71]];
export function gravity(g){
  setGravity(g);
  $('gravityMode').textContent=gravities.find(v=>v[1]===g)?.[0]||'Earth';
}
function detach(){
  if(flight.body){flight.body.tether=null;flight.body.clearFrom=null;}
  flight.body=null;
}
function select(i){
  detach();casting=false;charge=life=0;flight.power=i;
  for(let j=0;j<3;j++)$('power'+j).setAttribute('aria-pressed',String(i===j));
  $('rift').style.setProperty('--power',['#ff986e','#85eaff','#cfadff'][i]);
  $('cast').textContent=['Fire','Charge','Pull'][i];
}
export function halt(){
  drag=null;casting=false;keys.clear();velocity.set(0,0,0);life=charge=0;
  for(const m of rig.children)m.visible=false;
  shine.intensity=0;
}
export function fly(on,district=0,power=0){
  halt();detach();flight.active=on;
  $('rift').classList.toggle('flying',on);
  $('fly').setAttribute('aria-pressed',String(on));$('fly').textContent=on?'Orbit':'Fly';
  if(on){
    audioInit();scene.add(rig,shine);pos.set(32+(district%2)*64,district===3?18:9.5,60+(district>=2?64:0));
    yaw=pitch=shake=elapsed=cool=hitTimer=0;select(power);pose();
  }else scene.remove(rig,shine);
  S.shadowDirty=true;
}
function pose(){
  camera.position.copy(pos);
  camera.rotation.set(pitch+shake*Math.sin(elapsed*67),yaw,shake*.5*Math.cos(elapsed*51),'YXZ');
  camera.updateMatrixWorld();camera.getWorldDirection(forward);right.crossVectors(forward,up).normalize();
}
function aim(pick=null){
  dir.copy(forward);
  const grid=gridLong(pos.x,pos.y,pos.z,dir.x,dir.y,dir.z,citySpan*1.6);
  const distance=rayChunks(pos.x,pos.y,pos.z,dir.x,dir.y,dir.z,citySpan*1.6,grid,pick);
  target.copy(pos).addScaledVector(dir,distance<0?citySpan*1.6:distance+.03);
  if(target.y<1&&dir.y<0)target.copy(pos).addScaledVector(dir,(1-pos.y)/dir.y);
  return distance;
}
function line(m,a,b,r){
  m.position.copy(a).lerp(b,.5);
  wish.subVectors(b,a);m.scale.set(r,wish.length(),r);
  m.quaternion.setFromUnitVectors(up,wish.normalize());m.visible=true;
}
function flash(at,color,intensity){
  shine.position.copy(at);shine.color.copy(color);shine.intensity=intensity;
}
function blast(strength){
  const distance=aim(),radius=1.45+strength*2.85;
  life=.19;shake=.012+strength*.023;
  tone('sine',220,32,.48,.24);
  if(distance<0)return;
  damageSphere(target.x,target.y,target.z,radius,590+strength*560,dir.x,dir.y,dir.z,2.6,true);
  scorch(target.x,target.y,target.z,radius*.7,radius*1.28);
  if(target.y<1+radius)dig(target.x,target.z,Math.max(.1,radius+1-target.y));
  for(const c of chunks){
    const push=wish.subVectors(c.mesh.position,target),d=push.length();
    if(!c.dead&&d<c.r+radius*1.6)c.vel.addScaledVector(push.normalize(),Math.min(18,340/Math.sqrt(c.mass))*strength);
  }
  flash(target,ice,300+strength*850);boom(.85,920,1.3,target,.014);
  puff(target.x,target.y,target.z,18,radius,2.2);S.shadowDirty=true;
}
// Grow only through face-connected cells around the point actually hit.
function extract(){
  const x=Math.floor(target.x*INV),y=Math.floor(target.y*INV),z=Math.floor(target.z*INV);
  if(x<1||x>=W.NX-1||z<1||z>=W.NZ-1||y<5||y>=NY)return null;
  const root=idx(x,y,z);
  if(!W.mat[root])return null;
  const queue=[root],seen=new Set(queue);
  for(let k=0;k<queue.length&&queue.length<520;k++){
    for(const delta of NB){
      const j=queue[k]+delta;
      if(!W.mat[j]||seen.has(j))continue;
      const a=j%W.NX,b=Math.floor(j/W.NXZ),d=Math.floor(j/W.NX)%W.NZ;
      if(b<5||(a-x)**2+(b-y)**2+(d-z)**2>44)continue;
      seen.add(j);queue.push(j);
    }
  }
  if(queue.length<5)return null;
  const c=releaseBody(queue,1);c.bearing=null;
  S.structDirty=S.shadowDirty=true;
  return c;
}
function magnet(){
  const c=flight.body;
  if(c&&!c.dead){
    detach();c.age=0;
    // Converge from the offset grip onto the sight line without targeting the held body.
    const distance=aim({ignore:c});
    if(distance>0&&wish.subVectors(target,c.mesh.position).dot(forward)>.2)dir.copy(wish).normalize();
    c.vel.copy(dir).multiplyScalar(clamp(550/Math.sqrt(c.mass),12,36)).addScaledVector(velocity,.35);
    c.om.addScaledVector(right,-1.3);c.rest=0;
    tone('sine',360,55,.4,.29);shake=.017;return;
  }
  const pick={},distance=aim(pick);
  if(distance<0||distance>58)return;
  const part=pick.body||extract();
  if(!part)return;
  flight.body=part;part.tether=vec().copy(part.mesh.position);
  // Pull straight out of the socket before moving sideways into the grip.
  part.clearFrom=part.mesh.position.clone();
  part.rest=0;part.age=0;
  tone('triangle',120,480,.32,.18);puff(target.x,target.y,target.z,6,1,1.4);
}
function start(){
  if(casting)return;
  audioInit();cool=0;
  if(flight.power===2){magnet();return;}
  casting=true;
  if(flight.power===1){charge=0;tone('sine',75,440,1,.12);}
  else beam();
}
function stop(){
  if(casting&&flight.power===1)blast(charge);
  casting=false;charge=0;
}
function beam(){
  const distance=aim();
  life=.085;cool=.065;
  tone('sawtooth',185,95,.087,.035);
  if(distance<0)return;
  damageSphere(target.x,target.y,target.z,.85,650,dir.x,dir.y,dir.z,.84,true);
  if(target.y<1.6)dig(target.x,target.z,.69);
  flash(target,red,55);S.shadowDirty=true;
  for(let j=0;j<5;j++)fx(target.x,target.y,target.z,Math.random()*6-3,3,Math.random()*6-3,.09,.28,1,-6);
}
// Swap the simulation at the midpoint of a channel. Preserve the camera,
 // pilot momentum, power selection and held movement inputs across the seam.
// Intersect horizontal travel with the next handoff plane, including strafing.
function approach(){
  const speed=Math.hypot(velocity.x,velocity.z);
  if(speed<2)return '';
  const distance=(v,p)=>Math.abs(v)<.001?Infinity:((v>0?citySpan+16:-16)-p)*speed/v;
  const x=distance(velocity.x,pos.x),z=distance(velocity.z,pos.z);
  const d=Math.min(x,z);
  if(d>45)return '';
  const col=atlas.id%3+(x<=z?Math.sign(velocity.x):0);
  const row=Math.floor(atlas.id/3)+(z<=x?Math.sign(velocity.z):0);
  if(col<0||col>2||row<0||row>2)return 'Outer coast';
  return islandNames[row*3+col]+' / '+Math.max(0,Math.ceil(d))+' m';
}
export function crossChannel(){
  const side=v=>v< -16?-1:v>citySpan+16?1:0;
  const dx=side(pos.x),dz=side(pos.z);
  if(!(dx||dz))return null;
  detach();
  pos.x-=dx*(citySpan+32);pos.z-=dz*(citySpan+32);
  life=shake=shine.intensity=0;
  for(const m of rig.children)m.visible=false;
  pose();
  return atlas.id+dx+dz*3;
}
export function flyStep(dt){
  elapsed+=dt;shake*=Math.exp(-9*dt);shine.intensity*=Math.exp(-15*dt);hitTimer-=dt;
  for(const m of rig.children)m.visible=false;
  pose();
  const axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b));
  const boost=keys.has('ShiftLeft')||keys.has('ShiftRight')||keys.has('Boost');
  wish.copy(forward).multiplyScalar(boost||keys.has('Glide')?1:axis('KeyW','KeyS')).addScaledVector(right,axis('KeyD','KeyA'));
  wish.y+=axis('KeyE','KeyQ');wish.normalize().multiplyScalar(boost?32:10);
  velocity.lerp(wish,1-Math.exp(-9*dt));
  // Sweep at intervals shorter than the clearance radius, including slow frames.
  const speed=velocity.length(),steps=Math.max(1,Math.ceil(speed*dt/.45));
  const col=atlas.id%3,row=Math.floor(atlas.id/3);
  for(let j=0;j<steps;j++){
    pos.addScaledVector(velocity,dt/steps);
    pos.x=clamp(pos.x,col===0?1:-18,col===2?citySpan-1:citySpan+18);
    pos.z=clamp(pos.z,row===0?1:-18,row===2?citySpan-1:citySpan+18);
    pos.y=clamp(pos.y,surface(pos.x,pos.z)+.8,citySpan*.77);
    if(speed<.45)continue;
    const radius=.64+speed*.035;
    const count=damageSphere(pos.x,pos.y,pos.z,radius,830,velocity.x/speed,velocity.y/speed,velocity.z/speed,1.4,true);
    if(count){
      S.shadowDirty=true;
      if(hitTimer<=0){hitTimer=.12;shake=.022;boom(.45,440,.5,pos,.02);puff(pos.x,pos.y,pos.z,6,1,.9);}
    }
  }
  pose();life-=dt;cool-=dt;
  if(casting&&flight.power===0&&cool<=0)beam();
  if(casting&&flight.power===1)charge=Math.min(1,charge+dt*.85);
  if(life>0){
    for(let i=0;i<4;i++){
      const pulse=flight.power===1;
      origin.copy(pos).addScaledVector(forward,pulse ? .85 : .33).addScaledVector(right,pulse?0:i<2?-.125:.125);
      origin.y+=pulse?-.16:.035;
      if(pulse&&i>1)continue;
      rays[i].material.color.copy(pulse?ice:i%2?red:core);
      line(rays[i],origin,target,(i%2 ? .048 : .013)*(pulse?5:1));
    }
  }
  if(charge){
    origin.copy(pos).addScaledVector(forward,1);origin.y-=.23;
    const r=.05+charge*.17;
    for(const m of [orb,halo]){m.visible=true;m.position.copy(origin);m.scale.setScalar(m===orb?r:r*1.5);}
    flash(origin,ice,charge*2);
  }
  const c=flight.body;
  if(c?.dead)detach();
  if(flight.body){
    const clearance=c.clearFrom?clamp((c.mesh.position.distanceTo(c.clearFrom)-.8)/.85,0,1):1;
    if(clearance===1)c.clearFrom=null;
    c.tether.copy(pos).addScaledVector(forward,Math.min(9,3.5+c.r)).addScaledVector(right,clearance*Math.min(1.8,c.r+.6))
      .addScaledVector(wish.crossVectors(right,forward),-.75*clearance);
    c.tether.y=Math.max(1+c.r*.4,c.tether.y);
    origin.copy(c.mesh.position);
    flash(origin,ice,5);$('cast').textContent='Throw';
  }else if(flight.power===2)$('cast').textContent='Pull';
  if(charge||flight.body)hoops.forEach((m,j)=>{
    m.visible=true;m.position.copy(origin);
    m.scale.setScalar(charge ? .12+charge*.23:c.r*1.05);
    m.rotation.set(elapsed*(1+j*.3),elapsed*2+j,elapsed+j);
  });
  const label=approach();
  if($('channel').textContent!==label)$('channel').textContent=label;
  $('flightHud').textContent=flight.body?flight.body.n+' voxels  /  Throw':charge?Math.round(charge*100)+'%':Math.round(speed)+' m/s';
}

export function setupFlight(field,enabled,toggle){
  $('roll').insertAdjacentHTML('afterbegin','<button id="fly" title="Toggle flight (F)" aria-pressed="false">Fly</button>');
  $('rift').insertAdjacentHTML('beforeend',`
    <div id="pilot">
      <div id="sight"><i></i><span id="channel"></span><span id="flightHud"></span></div>
      <div id="powers">${names.map((name,i)=>'<button id="power'+i+'"><small>'+(i+1)+'</small>'+name+'</button>').join('')}
      <button id="gravityMode" title="Change gravity">Earth</button></div>
      <div id="airMoves"><button id="glide">Glide</button><button id="thrust">Boost</button><button id="cast">Fire</button></div>
    </div>`);
  $('fly').onclick=toggle;
  $('gravityMode').onclick=()=>{
    gravity(gravities[(gravities.findIndex(x=>x[1]===G)+1)%3][1]);
    // The changed weight also acts on damaged structures still standing.
    solve(true);S.structDirty=S.shadowDirty=true;
  };
  names.forEach((_,i)=>$('power'+i).onclick=()=>select(i));
  const live=()=>flight.active&&enabled();
  function hold(id,down,up){
    const button=$(id);
    button.onpointerdown=e=>{
      if(!live())return;
      button.setPointerCapture(e.pointerId);down();e.preventDefault();
    };
    button.onpointerup=()=>{if(live())up();};
    button.onpointercancel=halt;
  }
  hold('cast',start,stop);
  hold('glide',()=>keys.add('Glide'),()=>keys.delete('Glide'));
  hold('thrust',()=>keys.add('Boost'),()=>keys.delete('Boost'));
  field.addEventListener('pointerdown',e=>{
    if(!live())return;
    e.stopImmediatePropagation();e.preventDefault();
    if(drag)return;
    field.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,look:e.button!==0||e.pointerType==='touch',moved:false};
    if(!drag.look)start();
  },true);
  field.addEventListener('pointermove',e=>{
    if(!live()||drag?.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.moved&&Math.hypot(dx,dy)<3)return;
    drag.moved=true;drag.x=e.clientX;drag.y=e.clientY;
    yaw-=dx*.0045;pitch=clamp(pitch-dy*.0045,-1.49,1.49);pose();
  },true);
  field.addEventListener('pointerup',e=>{
    if(!live()||drag?.id!==e.pointerId)return;
    if(!drag.look)stop();
    else if(!drag.moved&&e.pointerType==='touch'){start();stop();}
    drag=null;
  },true);
  field.addEventListener('pointercancel',halt);
  field.addEventListener('lostpointercapture',e=>{if(drag?.id===e.pointerId)halt();});
  window.addEventListener('blur',halt);
  window.addEventListener('keyup',e=>{
    keys.delete(e.code);
    if(live()&&e.code==='Space')stop();
  },true);
  window.addEventListener('keydown',e=>{
    if(!enabled()||e.ctrlKey||e.altKey||e.metaKey)return;
    if(e.code==='KeyF'){
      e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)toggle();return;
    }
    if(!live()||['KeyP','Escape','KeyR','KeyG','KeyN'].includes(e.code))return;
    e.stopImmediatePropagation();
    if(!/^(Key[WASDQE]|ShiftLeft|ShiftRight|Space|Digit[123])$/.test(e.code))return;
    e.preventDefault();if(e.repeat)return;
    if(e.code==='Space')start();
    else if(e.code.startsWith('Digit'))select(+e.code[5]-1);
    else keys.add(e.code);
  },true);
}
