import * as T from 'three';
import {coast,rng,speed} from './freefall.js';

const V=T.Vector3,Q=T.Quaternion;
const fragility={glass:1.36,cell:1.25,foil:1,alloy:.62};
const zero=new V();
// Trace against the actual triangles of the undeformed observatory.
// Analytical arrival times keep first contact independent of the frame rate.
export function breakup({parts,root},kind,cloud){
  const seed=21304+kind*971+(cloud?.variation||0)*1069;
  const relative=cloud?cloud.mph*.44704:speed;
  const ratio=relative/speed;
  const spread=cloud?.spread;
  const random=rng(seed),r=()=>random()*2-1;
  const ray=new T.Raycaster(),paths=[],hits=[],lookup=new Map();
  const aim=cloud?.point||[new V(3.4,0,0),new V(0,0,1.5),new V(0,0,0)][kind];
  const dir=cloud?.direction||new V(-.78,-.15,-1).normalize();
  const across=cloud?new V().crossVectors(dir,Math.abs(dir.y)>.96?new V(0,0,1):new V(0,1,0)).normalize():new V(1,0,-.78).normalize();
  const up=new V().crossVectors(across,dir);
  for(const p of parts){
    if(!p.home){p.home=p.mesh.position.clone();p.rotation=p.mesh.quaternion.clone();}
    p.mesh.position.copy(p.home);p.mesh.quaternion.copy(p.rotation);p.mesh.visible=true;
    p.mesh.traverse(o=>{if(o.isMesh)lookup.set(o,p);});
    p.stress=0;p.when=Infinity;p.direct=false;p.motion=null;p.lost=false;
  }
  root.updateMatrixWorld(true);
  const num=cloud?.count||[13,9,31][kind];
  for(let j=0;j<num;j++){
    const center=aim.clone();
    if(j){
      const radial=Math.sqrt(random()),a=j*2.4;
      center.addScaledVector(across,Math.cos(a)*radial*(spread||[1.18,.92,5.1][kind]));
      center.addScaledVector(up,Math.sin(a)*radial*(spread||[1.28,.98,1.7][kind]));
    }
    const d=cloud&&!j?dir.clone():dir.clone().addScaledVector(up,r()*.035).addScaledVector(across,r()*.055).normalize();
    const start=center.clone().addScaledVector(d,-20);
    ray.set(start,d);
    const contact=ray.intersectObject(root,true)[0];
    if(!contact){
      // A wider cloud creates visible flybys rather than guaranteed contacts.
      if(cloud)paths.push({p:center,dir:d,t:random()*3.2/relative});
      continue;
    }
    const part=lookup.get(contact.object);
    if(!part)continue;
    const normal=contact.face.normal.clone().transformDirection(contact.object.matrixWorld);
    if(normal.dot(d)>0)normal.negate();
    const record={p:contact.point,dir:d,normal,material:part.material,part,
      ratio,t:(contact.distance-20+random()*3.2)/relative};
    paths.push(record);hits.push(record);
  }
  if(!hits.length)return null;
  const first=Math.min(...hits.map(h=>h.t));
  for(const h of paths)h.t-=first;
  hits.sort((a,b)=>a.t-b.t);
  const axis=new V(),kick=new V(),arm=new V();
  for(const h of hits){
    h.part.direct=true;
    kick.addScaledVector(h.dir,.032*ratio);
    axis.add(arm.crossVectors(h.p,h.dir).multiplyScalar(.013*ratio));
    for(const p of parts){
      const radius=p===h.part?0:p.home.distanceTo(h.p);
      if(radius>2.8)continue;
      // A gameplay damage envelope. The delay is a finite stress-front
      // travel time, not a material stress tensor or penetration model.
      const load=ratio*ratio*fragility[p.material]*Math.exp(-radius*2.55);
      p.stress+=load;
      if(load>.018)p.when=Math.min(p.when,h.t+radius/2800);
    }
  }
  const bus={pivot:zero,v:kick,axis:axis.clone().normalize(),spin:axis.length(),t:0};
  const satellite=(pivot,v,axis,spin,t)=>({pivot,v,axis:axis.normalize(),spin,t});
  // When a cassette loses enough tiles, the outboard sections remain a
  // coherent rigid assembly. They turn around a shared, moving center.
  const loose=new Map();
  for(const sign of [-1,1]){
    let broken=false;
    for(let i=0;i<3;i++){
      const panel=parts.filter(p=>Math.ceil(p.wing*sign/4)===i+1);
      const failed=panel.filter(p=>p.stress>.53);
      if(failed.length>=5||panel.some(p=>p.direct&&p.material==='alloy'))broken=true;
      if(!broken||!panel.length)continue;
      const pivot=panel.reduce((sum,p)=>sum.add(p.home),new V()).divideScalar(panel.length);
      const v=dir.clone().multiplyScalar(.9+failed.length*.22).add(new V(sign*1.3,r(),r()));
      const joint=satellite(pivot,v.multiplyScalar(ratio),new V(r(),r(),r()),ratio*(1+random()*2),.0012+i*.0005);
      for(const p of panel)loose.set(p,joint);
    }
  }
  for(const p of parts){
    if(p.direct||p.stress>.55+random()*.34){
      const v=new V(r(),r(),r()).multiplyScalar(1.9).addScaledVector(dir,.96);
      v.addScaledVector(arm.copy(p.home).sub(hits[0].p).normalize(),1.3);
      const factor=ratio*Math.min(12,(1+p.stress)*fragility[p.material])*(p.direct?1.5:1);
      p.lost=p.direct&&(p.material==='cell'||p.material==='glass');
      if(p.direct)p.when=hits.find(h=>h.part===p).t;
      p.motion=satellite(p.home,v.multiplyScalar(factor),new V(r(),r(),r()),3+factor*2.3,p.when);
    }else p.motion=loose.get(p)||bus;
  }
  const center=new V(),turn=new Q();
  function pose(t){
    let released=0;
    for(const part of parts){
      const {mesh,home,rotation,motion}=part,age=Math.max(0,t-motion.t);
      mesh.visible=!part.lost||age===0;
      if(age>0&&motion!==bus)released++;
      turn.setFromAxisAngle(motion.axis,motion.spin*age);
      coast(center,motion.pivot,motion.v,age);
      mesh.position.copy(home).sub(motion.pivot).applyQuaternion(turn).add(center);
      mesh.quaternion.copy(turn).multiply(rotation);
    }
    return released;
  }
  return {hits,paths,seed,pose,center:cloud?.point||hits[0].p,relative};
}
