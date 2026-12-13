// A raised street bed shares its height samples with contact and support tests.
import * as THREE from 'three';
import {VS} from './constants.js';
import {roads} from './render.js';
export const cityGrid=640;
export const citySpan=cityGrid*VS;
const steps=cityGrid/2,stride=steps+1,spacing=2*VS;
const flat=roads.geometry;
let street;
export const bed={active:false,depth:0,dirty:false,revision:0};
export const heights=new Float32Array(stride*stride);
export function streetMode(on){
  bed.revision++;bed.active=on; bed.depth=0;
  if(!on){roads.geometry=flat;roads.material.vertexColors=false;roads.material.needsUpdate=true;return;}
  if(!street){
    street=new THREE.PlaneGeometry(citySpan,citySpan,steps,steps);
    street.setAttribute('color',new THREE.BufferAttribute(new Float32Array(stride*stride*3),3));
  }
  heights.fill(1);
  roads.geometry=street;roads.material.vertexColors=true;roads.material.needsUpdate=true;
  bed.dirty=true;updateStreet();
}
export function surface(x,z){
  if(!bed.active||x<0||x>citySpan||z<0||z>citySpan)return 0;
  return heights[Math.round(z/spacing)*stride+Math.round(x/spacing)];
}
export function dig(x,z,r){
  if(!bed.active)return;
  for(let j=Math.max(0,Math.floor((z-r*1.3)/spacing));j<=Math.min(steps,(z+r*1.3)/spacing);j++)
    for(let i=Math.max(0,Math.floor((x-r*1.3)/spacing));i<=Math.min(steps,(x+r*1.3)/spacing);i++){
      const d=Math.hypot(i*spacing-x,j*spacing-z)/r,k=j*stride+i;
      const h=d<1?Math.max(0,heights[k]-r*.34*(1-d*d)):Math.min(1.32,heights[k]+Math.max(0,1.25-d)*.65);
      bed.depth+=heights[k]-h;heights[k]=h;
    }
  bed.revision++;bed.dirty=true;
}
export function updateStreet(){
  if(!bed.dirty||!bed.active)return;
  const {position,color}=street.attributes;
  for(let k=0;k<heights.length;k++){
    const h=heights[k],d=Math.min(1,Math.abs(h-1)*3);
    position.setZ(k,h);
    color.setXYZ(k,1-d*.53,1-d*.74,1-d*.83);
  }
  position.needsUpdate=color.needsUpdate=true;
  street.computeVertexNormals();bed.dirty=false;
}
