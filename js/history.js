
// A rolling history of rigid transforms and changed 1024-instance pages.
// Playback uses separate meshes. Only "Resume here" replaces the simulation.
import * as THREE from 'three';
import {VS} from './constants.js';
import {W,LS,LG,surfaceCode,addVox} from './world.js';
import {scene,boxGeo,glassMat,solidMat} from './render.js';
import {chunks,spawnChunk,saveLoad,restoreLoad,collapse} from './physics.js';
import {PM,dust,fxPts} from './fx.js';
import {bed,heights} from './street.js';
import {S} from './state.js';

const channel=v=>Math.max(0,Math.min(255,Math.round(v*255)));
const history=[],skins=[LS,LG],hidden=[],mocks=[];
let shapes=new WeakMap(),pages=[[],[]],last=-1,bytes=0,display=-1,liveBed;
const dirty=[new Set(),new Set()];
let terrain=null,revision=-1,shownTerrain=null;
function snapshotTerrain(){
  // The expanded road mesh is ~400 KiB. Share it across frames until
  // a crater changes the heightfield, just as we do with structure pages.
  if(!terrain||revision!==bed.revision){
    terrain=heights.slice();revision=bed.revision;
  }
  return terrain;
}
export const film={on:false,playing:false,cursor:0,restore:null,get length(){return history.length;}};
function watch(layer,c){
  dirty[layer===LS?0:1].add(c>>10);
}
function pack(layer,t){
  const n=layer.m.count,colors=layer.m.instanceColor.array;
  const list=pages[t];
  list.length=Math.ceil(n/1024);
  for(let j=0;j<list.length;j++){
    const start=j*1024,count=Math.min(n-start,1024);
    if(!dirty[t].has(j)&&list[j]?.length===count*3)continue;
    const page=new Uint32Array(count*3);
    for(let k=0;k<count;k++){
      const i=layer.cell[start+k],o=(start+k)*3;
      page[k*3]=i;page[k*3+1]=W.mat[i]|(W.hp[i]<<8);
      page[k*3+2]=channel(colors[o])|(channel(colors[o+1])<<8)|(channel(colors[o+2])<<16);
    }
    list[j]=page;
  }
  dirty[t].clear();
  return list.slice();
}
function body(c){
  let shape=shapes.get(c);
  if(!shape||shape.n!==c.n||shape.yielded!==c.yielded||shape.version!==c.mesh.instanceColor.version){
    const n=c.n;
    shape={n,bounds:c.bounds,version:c.mesh.instanceColor.version,yielded:c.yielded,L:c.L.slice(0,3*n),C:c.mesh.instanceColor.array.slice(0,3*n),M:c.M.slice(0,n),H:c.H.slice(0,n)};
    shapes.set(c,shape);
  }
  return {shape,p:c.mesh.position.clone(),q:c.mesh.quaternion.clone(),vel:c.vel.clone(),om:c.om.clone(),gen:c.gen,age:c.age,rest:c.rest,dv:c.dv,ph:c.ph,bearing:c.bearing?.slice(),face:c.face,cut:c.cut};
}
function retain(frame,d){
  for(const group of frame.layers)for(const page of group){
    page.refs=(page.refs||0)+d;
    if(page.refs===(d>0?1:0))bytes+=page.byteLength*d;
  }
  for(const {shape} of frame.bodies){
    shape.refs=(shape.refs||0)+d;
    if(shape.refs===(d>0?1:0))bytes+=shape.n*26*d;
  }
  frame.bed.refs=(frame.bed.refs||0)+d;
  if(frame.bed.refs===(d>0?1:0))bytes+=frame.bed.byteLength*d;
  bytes+=d*(frame.bodies.length*320+frame.load.length*48);
}
export function captureFrame(time,meta){
  if(time-last<.095&&last>=0)return;
  W.watch=watch;
  const frame={time,meta:typeof meta.state==='function'?{...meta,state:meta.state()}:meta,load:saveLoad(),stats:{...collapse},depth:bed.depth,bed:snapshotTerrain(),layers:skins.map(pack),bodies:chunks.filter(c=>!c.dead).map(body)};
  retain(frame,1);history.push(frame);last=time;
  while(history.length>2&&(history.length>100||bytes>60*1024*1024))retain(history.shift(),-1);
}
export function restoreFrame(frame){
  for(const list of frame.layers)for(const page of list)for(let j=0;j<page.length;j+=3){
    const rgb=page[j+2];
    addVox(page[j],page[j+1]&255,page[j+1]>>8,(rgb&255)/255,((rgb>>8)&255)/255,(rgb>>16)/255);
  }
  for(const {shape:s,p,q,vel,om,gen,age,rest,dv,ph,bearing,face,cut} of frame.bodies){
    const c=spawnChunk(p,q,s.L.slice(),s.M.slice(),s.H.slice(),s.C.slice(),s.n,gen);
    c.yielded=s.yielded;c.vel.copy(vel);c.om.copy(om);Object.assign(c,{age,rest,dv,ph,bearing,face,cut});
  }
  heights.set(frame.bed);bed.dirty=true;bed.revision++;
  restoreLoad(frame.load);bed.depth=frame.depth;Object.assign(collapse,frame.stats);
}
function proxy(i,capacity){
  let m=mocks[i];
  if(!m||m.instanceMatrix.count<capacity){
    if(m){scene.remove(m);m.dispose();if(m.geometry!==boxGeo)m.geometry.dispose();}
    const mat=i===1?glassMat:solidMat;
    const geo=i===1?boxGeo:boxGeo.clone();
    if(i!==1)geo.setAttribute('aMat',new THREE.InstancedBufferAttribute(new Uint8Array(capacity+2048),1));
    m=mocks[i]=new THREE.InstancedMesh(geo,mat,capacity+2048);
    m.frustumCulled=false;m.castShadow=i!==1;m.receiveShadow=true;
    m.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array((capacity+2048)*3),3);
    scene.add(m);
  }
  m.count=capacity;
  if(i===2)m.instanceMatrix.needsUpdate=m.instanceColor.needsUpdate=true;
  return m;
}

const matrix=new THREE.Matrix4(),unit=new THREE.Vector3(1,1,1),pos=new THREE.Vector3();
export function showFrame(){
  const at=Math.min(history.length-1,Math.floor(film.cursor)),frame=history[at];
  if(display===at)return frame;
  display=at;
  if(shownTerrain!==frame.bed){
    heights.set(frame.bed);bed.dirty=true;shownTerrain=frame.bed;
  }
  for(let t=0;t<2;t++){
    const list=frame.layers[t],m=proxy(t,list.reduce((sum,a)=>sum+a.length/3,0)),rgb=m.instanceColor.array;
    // Immutable history pages are shared across snapshots. Skip all matrix
    // writes for unchanged pages, including when scrubbing backwards.
    const prev=m.userData.pages||[];
    let k=0,first=Infinity,end=0;
    for(let block=0;block<list.length;block++){
      const page=list[block];
      if(page===prev[block]){k+=page.length/3;continue;}
      first=Math.min(first,k);
      for(let j=0;j<page.length;j+=3,k++){
        const i=page[j],color=page[j+2];
        if(t===0)m.geometry.attributes.aMat.array[k]=surfaceCode(page[j+1]&255,page[j+1]>>8);
        matrix.makeTranslation((i%W.NX+.5)*VS,(Math.floor(i/W.NXZ)+.5)*VS,(Math.floor(i/W.NX)%W.NZ+.5)*VS);
        m.setMatrixAt(k,matrix);
        rgb[3*k]=(color&255)/255;rgb[3*k+1]=((color>>8)&255)/255;rgb[3*k+2]=(color>>16)/255;
      }
      end=k;
    }
    if(end>first)for(const attr of [m.instanceMatrix,m.instanceColor,...(t===0?[m.geometry.attributes.aMat]:[])]){
      attr.addUpdateRange?.(first*attr.itemSize,(end-first)*attr.itemSize);
      attr.needsUpdate=true;
    }
    m.userData.pages=list;
  }
  const moving=proxy(2,frame.bodies.reduce((sum,c)=>sum+c.shape.n,0));
  let k=0;
  for(const {shape:s,p,q} of frame.bodies){
    moving.instanceColor.array.set(s.C,3*k);
    for(let j=0;j<s.n;j++)moving.geometry.attributes.aMat.array[k+j]=surfaceCode(s.M[j],s.H[j]);
    for(let i=0;i<s.n;i++,k++){
      pos.fromArray(s.L,i*3).applyQuaternion(q).add(p);
      moving.setMatrixAt(k,matrix.compose(pos,q,unit));
    }
  }
  moving.geometry.attributes.aMat.needsUpdate=true;
  S.shadowDirty=true;return frame;
}
export function playback(extra){
  if(!history.length||film.on)return;
  shownTerrain=null;liveBed=heights.slice();
  for(const m of [LS.m,LG.m,PM,dust,fxPts,...extra,...chunks.map(c=>c.mesh)]){
    if(m.visible){hidden.push(m);m.visible=false;}
  }
  film.on=film.playing=true;film.cursor=0;display=-1;
}
export function leaveFilm(){
  if(!film.on)return;
  for(const m of hidden)m.visible=true;
  for(const m of mocks){scene.remove(m);m.dispose();if(m.geometry!==boxGeo)m.geometry.dispose();}
  hidden.length=mocks.length=0;
  heights.set(liveBed);bed.dirty=true;shownTerrain=liveBed=null;
  film.on=film.playing=false;S.shadowDirty=true;
}
export function resetFilm(){
  leaveFilm();liveBed=shownTerrain=terrain=null;revision=-1;W.watch=null;history.length=0;bytes=0;last=-1;
  shapes=new WeakMap();pages=[[],[]];dirty.forEach(set=>set.clear());
}
