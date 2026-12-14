import * as T from 'three';
import {rng,speed,coast} from './freefall.js';

const V=T.Vector3,Q=T.Quaternion;
const palettes={foil:[0xffc459,0xb96c18,0xffe2a7],cell:[0x7badff,0x3d59bf,0xb2e5ff],
 glass:[0xc9f9ff,0x90baff,0x74d9e5],alloy:[0xf0f4ff,0x757887,0xbcbbba]};
function flare(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d'),g=ctx.createRadialGradient(128,128,0,128,128,128);
  for(const [r,a] of [[0,1],[.035,.97],[.11,.42],[.28,.14],[.65,.029],[1,0]])
    g.addColorStop(r,'rgba(255,255,255,'+a+')');
  ctx.fillStyle=g;ctx.fillRect(0,0,256,256);
  return new T.CanvasTexture(canvas);
}
export function ejecta(scene){
  const flashMap=flare(),m=new T.Matrix4(),q=new Q(),position=new V(),scale=new V();
  const group=new T.Group();scene.add(group);
  const chips=new T.InstancedMesh(new T.TetrahedronGeometry(1),
    new T.MeshStandardMaterial({roughness:.36,metalness:.28,side:T.DoubleSide}),6400);
  const trails=new T.InstancedMesh(new T.BoxGeometry(1,1,1),
    new T.MeshBasicMaterial({color:0xffb374,toneMapped:false,transparent:true,opacity:.65,
      blending:T.AdditiveBlending,depthWrite:false}),1600);
  const flecks=new T.InstancedMesh(new T.BoxGeometry(1,1,1),
    new T.MeshBasicMaterial({color:0xffebbe,toneMapped:false}),256);
  for(const mesh of [chips,flecks,trails]){
    mesh.count=0;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);group.add(mesh);
  }
  const light=new T.PointLight(0xffc491,0,8);group.add(light);
  const sprites=Array.from({length:48},(_,i)=>{
    const sprite=new T.Sprite(new T.SpriteMaterial({map:flashMap,transparent:true,depthWrite:false,
      color:i%2?0x95cbff:0xffa55c,blending:T.AdditiveBlending,toneMapped:false}));
    sprite.visible=false;group.add(sprite);return sprite;
  });
  const flash=new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial({color:0xfff4d6}),64);
  flash.frustumCulled=false;group.add(flash);
  let relative=speed,ratio=1,fragments=[],events=[],incoming=[];
  const tint=new T.Color();
  function build(hits,paths,seed,velocity){
    relative=velocity;ratio=relative/speed;
    fragments=[];events=hits;incoming=paths;
    const random=rng(seed),rand=()=>2*random()-1;
    const per=Math.min(900,Math.floor(6400/Math.max(1,hits.length)));
    for(const h of hits){
      const colors=palettes[h.material]||palettes.alloy;
      for(let k=0;k<per;k++){
        const back=random()<.38;
        const direction=back?h.normal:h.dir;
        const v=new V(rand(),rand(),rand()).multiplyScalar(back?1:.64).add(direction).normalize();
        const a=random();
        const size=.004+.045*a**5;
        const velocity=(.7+random()**3*42)*(1-a*.75)+(random()<.2?100+random()**2*1850:0);
        v.multiplyScalar(velocity*ratio);
        const axis=new V(rand(),rand(),rand()).normalize();
        const dim=new V(size*(.4+random()),size*(.6+random()),size*(h.material==='alloy'?.56:.15));
        fragments.push({p:h.p,v,t:h.t,axis,w:rand()*130,dim,color:colors[k%colors.length]});
      }
    }
  }
  function draw(time){
    let n=0,k=0,best=0,streaks=0;
    for(const f of fragments){
      const age=time-f.t;
      if(age<0||age*f.v.lengthSq()*age>1600)continue;
      coast(position,f.p,f.v,age);
      q.setFromAxisAngle(f.axis,f.w*age);m.compose(position,q,f.dim);
      chips.setMatrixAt(n,m);
      tint.setHex(f.color);
      if(age<.01)tint.lerp(glow,Math.exp(-age*530));
      chips.setColorAt(n++,tint);
      // A short virtual exposure resolves the fast edge of the ejecta cone.
      if(age<.009&&f.v.lengthSq()>20000&&streaks<1600){
        const exposure=Math.min(age,.00012),fade=1-age/.009;
        position.addScaledVector(f.v,-exposure*.5);
        q.setFromUnitVectors(forward,direction.copy(f.v).normalize());
        const width=Math.min(.009,f.dim.x)*fade;
        trails.setMatrixAt(streaks++,m.compose(position,q,scale.set(width,width,f.v.length()*exposure)));
      }
    }
    for(const s of sprites)s.visible=false;
    for(const h of events){
      const age=time-h.t;
      if(age<0||age>.015||k>=sprites.length)continue;
      const energy=Math.min(1.6,ratio*ratio*Math.exp(-age*750));
      if(energy>best){light.position.copy(h.p).addScaledVector(h.normal,.18);best=energy;}
      const s=sprites[k++];
      s.position.copy(h.p).addScaledVector(h.normal,.03);s.visible=true;
      s.scale.setScalar((1.1+Math.sqrt(age)*38)*Math.sqrt(ratio));s.material.opacity=energy;
    }
    light.intensity=best*85;
    let count=0,hot=0;
    for(const f of incoming){
      const age=time-f.t;
      if(age>0&&f.part||Math.abs(age*relative)>40)continue;
      position.copy(f.p).addScaledVector(f.dir,relative*age);
      q.setFromUnitVectors(forward,f.dir);
      flash.setMatrixAt(hot++,m.compose(position,q,scale.set(.018,.021,.027)));
      // Optical streaks represent a short exposure, never a persistent trail.
      position.addScaledVector(f.dir,-.14*ratio);
      flecks.setMatrixAt(count++,m.compose(position,q,scale.set(.005,.006,.28*ratio)));
    }
    for(const [mesh,size] of [[trails,streaks],[chips,n],[flecks,count],[flash,hot]]){
      mesh.count=size;mesh.instanceMatrix.needsUpdate=true;
    }
    if(chips.instanceColor)chips.instanceColor.needsUpdate=true;
    return n;
  }
  const direction=new V(),glow=new T.Color(6,2.1,.5),forward=new V(0,0,1);
  return {build,draw};
}
