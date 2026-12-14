import * as T from 'three';
import {coast,rng} from './freefall.js';

// Radial cleavage, clipped to the four corners of the wafer. The wedges
// partition its face exactly at release, even for a grazing edge contact.
export function waferDamage(scene){
  const shards=new T.Group();
  scene.add(shards);
  const edge=new T.MeshStandardMaterial({color:0xbaceff,metalness:.62,roughness:.25});
  const lines=new T.LineBasicMaterial({color:0xd9f5ff,transparent:true,opacity:.72});
  const moving=[],cracks=[];
  function build(parts,hits,seed){
    for(const o of [...moving,...cracks]){
      o.mesh.removeFromParent();o.mesh.geometry.dispose();
    }
    moving.length=cracks.length=0;
    const random=rng(seed+87);
    for(const part of parts){
      if(part.material!=='cell'||(!part.direct&&part.stress<.16))continue;
      const contact=hits.find(h=>h.part===part);
      const w=.207,h=.201;
      const local=contact?part.mesh.worldToLocal(contact.p.clone()):new T.Vector3((random()-.5)*.32,(random()-.5)*.32,0);
      const x=T.MathUtils.clamp(local.x,-w+.009,w-.009),y=T.MathUtils.clamp(local.y,-h+.009,h-.009);
      const c=new T.Vector2(x,y);
      const corners=[[-w,-h],[w,-h],[w,h],[-w,h]].map(pair=>new T.Vector2(...pair));
      const rim=[],segments=[];
      for(let i=0;i<4;i++){
        const a=corners[i],b=corners[(i+1)%4];
        rim.push(a,a.clone().lerp(b,.14+.25*random()),a.clone().lerp(b,.55+.35*random()));
      }
      for(let i=0;i<rim.length;i++){
        const a=rim[i],b=rim[(i+1)%rim.length];
        if(!contact){
          const v=c.clone().lerp(a,.38+random()*.27);
          v.x+=(random()-.5)*.019;
          const end=v.clone().lerp(b,.2+random()*.5);
          segments.push(x,y,.019,v.x,v.y,.019,v.x,v.y,.019,a.x,a.y,.019,v.x,v.y,.019,end.x,end.y,.019);
          continue;
        }
        const center=c.clone().add(a).add(b).multiplyScalar(1/3);
        const shape=new T.Shape([c,a,b].map(v=>v.clone().sub(center)));
        const geo=new T.ExtrudeGeometry(shape,{depth:.037,bevelEnabled:false});
        geo.translate(0,0,-.0185);
        const uv=geo.attributes.uv;
        for(let k=0;k<uv.count;k++)uv.setXY(k,(uv.getX(k)+center.x+w)/(2*w),(uv.getY(k)+center.y+h)/(2*h));
        const mesh=new T.Mesh(geo,[part.mesh.children[0].material,edge]);
        mesh.castShadow=mesh.receiveShadow=true;
        shards.add(mesh);
        const start=part.mesh.localToWorld(new T.Vector3(center.x,center.y,0));
        const v=new T.Vector3(center.x-x,center.y-y,(random()-.55)*.26).applyQuaternion(part.rotation);
        v.normalize().multiplyScalar(5+random()*18).addScaledVector(contact.dir,random()*11).multiplyScalar(contact.ratio);
        const axis=new T.Vector3(random()-.5,random()-.5,random()-.5).normalize();
        moving.push({mesh,start,v,axis,rate:(15+random()*62)*contact.ratio,t:contact.t,rot:part.rotation});
      }
      if(!contact){
        const geo=new T.BufferGeometry();
        geo.setAttribute('position',new T.Float32BufferAttribute(segments,3));
        const mesh=new T.LineSegments(geo,lines);
        mesh.raycast=()=>{};part.mesh.add(mesh);cracks.push({mesh,t:part.when});
      }
    }
  }
  function draw(time){
    for(const f of cracks)f.mesh.visible=time>=f.t;
    for(const f of moving){
      const age=time-f.t;
      f.mesh.visible=age>0;
      if(age<=0)continue;
      coast(f.mesh.position,f.start,f.v,age);
      f.mesh.quaternion.setFromAxisAngle(f.axis,f.rate*age).multiply(f.rot);
    }
  }
  function dispose(){edge.dispose();lines.dispose();}
  return {build,draw,dispose};
}