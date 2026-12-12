import * as THREE from 'three';
import {VS,STEEL,CONC,WOOD,GLASS,BRICK,RUB} from './constants.js';
import {B,put} from './buildings.js';
import {W,idx,delVox,rayLong,damageSphere} from './world.js';
import {camera,scene,stressU,skyCube,R,renderer} from './render.js';
import {chunks,collapse,solve} from './physics.js';
import {shed,fx,puff} from './fx.js';
import {boom,playGroan,tone} from './audio.js';
import {S} from './state.js';
import {dig} from './street.js';

const palette=[[.96,.37,.09],[.19,.59,.86],[.92,.75,.45],[.14,.78,.7],[.77,.82,.88]];
const heights=[8,6,11,7,9, 6,12,8,10,5, 9,8,15,9,8, 5,9,7,11,6, 4,6,5,4,6];
const parcels=[],pending=[];
const flash=new THREE.PointLight(0x95caff,0,42);
const bolts=new THREE.Group();
const glow=new THREE.MeshBasicMaterial({color:new THREE.Color(3,6,13),toneMapped:false});
const cylinder=new THREE.CylinderGeometry(1,1,1,5);
const up=new THREE.Vector3(0,1,0);
export const storm={angle:.33,range:1,tilt:.53,shake:0,light:0,down:0,turn:0};
export function clearStorm(){
  if(parcels.length){
    skyCube.position.set(0,0,0);skyCube.update(renderer,scene);
  }
  probeAge=0;pending.length=parcels.length=0;
  scene.remove(flash,bolts);bolts.clear();stressU.value=0;
  Object.assign(storm,{angle:.33,range:1,tilt:.53,shake:0,light:0,down:0,turn:0});
}
export function buildCity(skip=false){
  scene.add(flash,bolts);flash.intensity=0;
  R.skyClear(48);
  for(let i=0;i<25;i++){
    const gx=i%5,gz=i/5|0,h=heights[i],w=i%3===0?20:18;
    const x0=64+48*gx-w/2,z0=64+48*gz-w/2;
    B.PX=x0;B.PZ=z0;B.paint=palette[(gx+gz*2)%5];
    const roof=5+h*11;
    const parcel={x:x0+w/2,z:z0+w/2,w,roof,standing:true};
    parcels.push(parcel);
    if(skip)continue;
    for(let x=0;x<w;x++)for(let z=0;z<w;z++){
      const rim=x===0||z===0||x===w-1||z===w-1;
      const spine=(x===1||x===w-2||x===w/2)&&(z===1||z===w-2||z===w/2);
      if(spine||rim)for(let y=0;y<5;y++)put(x,y,z,CONC,.7);
      for(let f=0;f<=h;f++){
        const base=5+11*f;
        const trim=f===h || f%3===0;
        put(x,base,z,rim&&trim?STEEL:CONC,.9);
        if(f===h||(!rim&&!spine))continue;
        for(let k=1;k<=10;k++){
          const u=x===0||x===w-1?z:x;
          const rib=u<=1||u>=w-2||u===w/2;
          const panel=k===10 || (i%3===1 && k===1);
          const brace=(i%4===0)&&(u===k||u===w-1-k);
          const m=spine?CONC:rib||brace||trim&&k===1?STEEL:panel?(i%2===0?BRICK:CONC):u%5===0?WOOD:GLASS;
          put(x,base+k,z,m);
        }
      }
      if(x>=4&&x<w-4&&z>=5&&z<w-5){
        const cap=i%2?4:7;
        for(let y=1;y<=cap;y++)if(y===cap||x===4||z===5||x===w-5||z===w-6)put(x,roof+y,z,STEEL,.74);
      }
    }
    if(h>=9)for(let y=1;y<=16;y++)put(5,roof+y,6,STEEL);
    if(i%3===1)for(let x=0;x<w;x++)for(let y=1;y<=4;y++){
      put(x,roof+y,0,STEEL);put(x,roof+y,w-1,STEEL);
    }
  }
}
export function effects(){return [bolts,flash];}
export function stormState(){
  return {standing:parcels.map(b=>b.standing),pending:pending.map(s=>({...s,b:parcels.indexOf(s.b)}))};
}
export function resumeStorm(data){
  parcels.forEach((b,i)=>b.standing=data.standing[i]);
  pending.push(...data.pending.map(s=>({...s,b:parcels[s.b]})));
}
export function countDown(){
  let down=0;
  for(const b of parcels){
    if(b.standing){
      let roof=0;
      for(let x=-6;x<=6;x+=3)for(let z=-6;z<=6;z+=3)
        if(W.mat[idx(b.x+x,b.roof,b.z+z)])roof++;
      if(roof<7){
        let upper=0;
        for(let x=-6;x<=6;x+=3)for(let z=-6;z<=6;z+=3)
          if(W.mat[idx(b.x+x,5+11*Math.ceil((b.roof-5)/22),b.z+z)])upper++;
        b.standing=upper>=7;
      }
    }
    if(!b.standing)down++;
  }
  storm.down=down;
  return down;
}
function fork(from,to,r,segments){
  let a=from;
  for(let j=1;j<=segments;j++){
    const b=from.clone().lerp(to,j/segments);
    if(j!==segments){b.x+=Math.random()*3-1.5;b.z+=Math.random()*2-1;}
    const span=b.clone().sub(a),mesh=new THREE.Mesh(cylinder,glow);
    mesh.position.copy(a).lerp(b,.5);
    mesh.scale.set(r,span.length()+.06,r);
    mesh.quaternion.setFromUnitVectors(up,span.normalize());bolts.add(mesh);
    if(segments>10 && j%5===0)fork(b,b.clone().add(new THREE.Vector3(Math.random()*12-6,-7,Math.random()*6-3)),.027,6);
    a=b;
  }
}
export function strikeCity(dir){
  const p=camera.position;
  const d=rayLong(p.x,p.y,p.z,dir.x,dir.y,dir.z,160);
  if(d<0)return false;
  const hit=p.clone().addScaledVector(dir,d+.075);
  if(hit.x<0||hit.z<0||hit.x>64||hit.z>64)return false;
  hit.y=Math.max(1,hit.y);
  bolts.clear();fork(hit.clone().add(new THREE.Vector3(-4,55,1)),hit,.115,26);
  flash.position.copy(hit).addScaledVector(dir,-2);
  storm.light=.47;storm.shake=.34;
  tone('sine',170,34,.6,.32,hit,.01);boom(.94,1500,1.8,hit,.01);
  const b=parcels.find(q=>Math.abs(hit.x-q.x*VS)<2.2&&Math.abs(hit.z-q.z*VS)<2.2);
  if(b && b.standing && !pending.some(v=>v.b===b)){
    const side=b.x>=254?-1:b.x<=65?1:hit.x<b.x*VS?1:-1;
    pending.push({b,side,t:0,stage:0});
    playGroan(1,hit);
  }else{
    dig(hit.x,hit.z,4.1);
    damageSphere(hit.x,hit.y,hit.z,3.4,880,0,-1,0,2,true);
    for(let j=0;j<8;j++)puff(hit.x+Math.sin(j)*2,hit.y,hit.z+Math.cos(j)*2,5,2,2.4);
  }
  S.shadowDirty=true;return true;
}
export function stepStorm(dt,real){
  storm.light=Math.max(0,storm.light-real);
  flash.intensity=storm.light*6500*(storm.light<.31 && storm.light>.23 ? .16 : 1);
  bolts.visible=storm.light>.29||storm.light>.16&&storm.light<.24;
  for(let i=pending.length-1;i>=0;i--){
    const item=pending[i],{b,side,stage}=item;
    item.t+=dt;
    if(item.t<[.04,.24,.48][stage])continue;
    const start=chunks.length;
    for(let a=-b.w/2;a<b.w/2;a++)for(let j=-b.w/2;j<b.w/2;j++){
      if(stage===0 && Math.abs(a)<b.w/2-2)continue;
      if(stage===1 && a*side< -2)continue;
      for(let y=8;y<=11;y++){
        const v=idx(b.x+a,y,b.z+j);
        if(!W.mat[v])continue;
        if((v+y)%6===0)shed(v,3,side,2,0,1);
        delVox(v);
      }
    }
    const x=b.x*VS,z=b.z*VS;
    puff(x,2,z,13,4,2.2);boom(.48,160,1,{x,y:2,z},.018);
    if(stage===2)dig(x,z,3.6);
    solve(true);S.structDirty=true;S.shadowDirty=true;
    for(let k=start;k<chunks.length;k++){
      const c=chunks[k];
      if(Math.hypot(c.mesh.position.x-x,c.mesh.position.z-z)>3.6)continue;
      c.vel.x+=side*5.5;
      c.om.z-=side*.58;
    }
    if(++item.stage===3)pending.splice(i,1);
  }
}
export function cityView(dt){
  const r=Math.max(52,39/camera.aspect)*storm.range;
  const a=storm.angle,t=storm.tilt;
  storm.shake=Math.max(S.shake*2,storm.shake*Math.exp(-dt*7)); S.shake*=Math.exp(-dt*9);
  const shake=storm.shake*(Math.random()-.5);
  camera.position.set(32+r*Math.sin(a)*Math.cos(t),10+r*Math.sin(t)+shake,32+r*Math.cos(a)*Math.cos(t));
  camera.lookAt(32+shake,10,32);camera.updateMatrixWorld();
}
// Low-resolution district reflection probe. Use silhouette boxes instead
// of drawing every voxel six more times per refresh.
const reflected=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),180);
reflected.layers.set(1);reflected.frustumCulled=false;
const proxy=new THREE.Object3D(),toneColor=new THREE.Color();
let probeAge=0;
export function reflectCity(dt){
  probeAge-=dt;
  if(probeAge>0)return;
  probeAge=.8;
  let count=0;
  for(const b of parcels){
    let h=b.roof;
    for(;h>5;h-=11)if(W.mat[idx(b.x,h,b.z)]||W.mat[idx(b.x-5,h,b.z-4)])break;
    if(h<=5)continue;
    proxy.position.set(b.x*VS,h*VS/2,b.z*VS);
    proxy.scale.set(b.w*VS,h*VS,b.w*VS);proxy.rotation.set(0,0,0);proxy.updateMatrix();
    reflected.setMatrixAt(count,proxy.matrix);reflected.setColorAt(count++,toneColor.setRGB(.085,.105,.17));
  }
  for(const c of chunks){
    if(c.dead||c.n<350||count>=180)continue;
    proxy.position.copy(c.mesh.position);proxy.quaternion.copy(c.mesh.quaternion);
    proxy.scale.set(Math.min(3,c.r),c.r*1.5,Math.min(3,c.r));proxy.updateMatrix();
    reflected.setMatrixAt(count,proxy.matrix);reflected.setColorAt(count++,toneColor.setRGB(.18,.14,.13));
  }
  reflected.count=count;reflected.instanceMatrix.needsUpdate=true;
  if(reflected.instanceColor)reflected.instanceColor.needsUpdate=true;
  skyCube.position.set(36.7,9,36.7);scene.add(reflected);
  skyCube.update(renderer,scene);scene.remove(reflected);
}
