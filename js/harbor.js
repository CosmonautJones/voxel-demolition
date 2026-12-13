// The eight neighboring islands are drawn in a single instanced batch.
// Actual foundation addresses, heights and saved collapses come from the
// same city plans as the active simulation. Only the active tile owns solids.
import * as T from 'three';
import {islandLots,islandColors} from './boroughs.js';
import {hash3,VS} from './constants.js';
import {scene,R,SUN_DIR,nightU} from './render.js';

const box=new T.BoxGeometry(1,1,1),mat=new T.Matrix4(),tint=new T.Color();
const axis=new T.Vector3(0,1,0),line=new T.Vector3(),pose=new T.Object3D();
const pitch=160,edge=128;
const shell=0,tower=1,lit=2,slab=3;
let mesh;

// UVs in world metres keep neighboring windows in scale with the voxel city.
// Fade high-frequency details before they become subpixel in distant views.
const material=new T.ShaderMaterial({
  uniforms:{uSun:{value:SUN_DIR},uNight:nightU},
  vertexShader:`
    attribute vec2 profile;
    varying vec2 feature;
    varying vec3 wp,n,tint;
    void main(){
      vec4 p=instanceMatrix*vec4(position,1.);
      wp=p.xyz; n=normalize(mat3(instanceMatrix)*normal);
      feature=profile; tint=instanceColor;
      gl_Position=projectionMatrix*viewMatrix*p;
    }`,
  fragmentShader:`
    varying vec2 feature;
    varying vec3 wp,n,tint;
    uniform vec3 uSun;
    uniform float uNight;
    float room(vec2 p){
      vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
      q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    void main(){
      float d=distance(cameraPosition,wp);
      float sun=max(0.,dot(n,uSun));
      float night=smoothstep(.0,1.2,uNight);
      vec3 base=tint*(vec3(.22,.31,.55)+vec3(1.42,.69,.36)*sun);
      if(feature.x==1.&&abs(n.y)<.5){
        vec2 uv=vec2(dot(wp.xz,abs(n.zx)),wp.y-1.)/vec2(.82,2.2);
        vec2 aa=max(fwidth(uv),vec2(.001));
        vec2 panel=1.-smoothstep(vec2(.418,.35)-aa,vec2(.418,.35)+aa,abs(fract(uv)-.5));
        float window=panel.x*panel.y;
        vec2 block=floor(uv)+feature.y*103.;
        float glow=room(block);
        float hue=room(floor(block*.33));
        vec3 lamp=mix(vec3(.28,.68,1.),vec3(1.,.53,.21),step(.46,hue));
        float reflection=pow(max(0.,dot(reflect(normalize(wp-cameraPosition),n),uSun)),14.);
        vec3 glass=vec3(.026,.06,.12)*(.55+wp.y*.025)+vec3(.74,.39,.12)*reflection;
        float occupancy=smoothstep(.47,.58,glow)*(glow*.44+.08);
        glass+=lamp*mix(occupancy,.178,smoothstep(.25,.89,aa.x))*night;
        base=mix(base,glass,window);
      }
      if(feature.x==2.)base=tint*(.92+night*1.32);
      if(feature.x==3.){
        vec2 local=abs(mod(wp.xz,vec2(160.))-64.);
        vec2 lots=min(local,abs(mod(local-3.2,9.6)-4.8));
        float rim=max(local.x,local.y);
        float p=min(lots.x,lots.y);
        float dash=step(.43,fract((wp.x+wp.z)*.45));
        float stripe=(1.-smoothstep(.04,.13+fwidth(p),p))*dash;
        base=mix(vec3(.027,.029,.044),vec3(.068,.074,.094),smoothstep(1.4,1.68,p));
        base+=vec3(.46,.24,.069)*stripe;
        base+=vec3(.33,.16,.063)*smoothstep(63.25,63.7,rim);
      }
      // Aerial perspective is biased toward the solar horizon.
      vec3 view=normalize(wp-cameraPosition);
      float side=pow(max(0.,dot(view,uSun)),3.);
      float haze=1.-exp(-max(0.,d-22.)*.0044);
      vec3 air=mix(vec3(.17,.19,.31),vec3(.77,.31,.136),side);
      air=mix(air,vec3(.59,.28,.18),.36*smoothstep(145.,410.,d));
      gl_FragColor=vec4(mix(base,air,haze),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
});

function instance(color,kind=0,seed=0){
  const i=mesh.count++;
  mesh.setMatrixAt(i,mat);
  mesh.setColorAt(i,tint.setHex(color));
  mesh.geometry.attributes.profile.setXY(i,kind,seed);
}
function place(x,y,z,w,h,d,color,kind=0,seed=0){
  mat.makeScale(w,h,d).setPosition(x,y,z);
  instance(color,kind,seed);
}
function beam(x,y,z,a,b,c,r,color,kind=shell){
  line.set(a-x,b-y,c-z);
  pose.scale.set(r,line.length(),r);
  pose.quaternion.setFromUnitVectors(axis,line.normalize());
  pose.position.set((x+a)*.5,(y+b)*.5,(z+c)*.5);
  pose.updateMatrix();mat.copy(pose.matrix);
  instance(color,kind);
}

// Cable stays, segmented deck lights and paired pylons span the channels.
function crossing(x,z,east){
  const at=(a,y,b,w,h,d,color,k)=>east
    ?place(x+a,y,z+b,w,h,d,color,k):place(x+b,y,z+a,d,h,w,color,k);
  const metal=0x697e98;
  at(16,.82,0,32,.35,3.4,0x45506b);
  at(16,1,0,32,.014,.068,0xe39e51);
  for(const b of [-1.55,1.55]){
    at(16,1.13,b,32,.22,.13,metal);
    for(let j=0;j<=16;j++)at(j*2,1.29,b,.26,.13,.14,0xff9341,lit);
    for(const a of [7,25]){
      at(a,4.1,b,.54,8.2,.41,metal);
      at(a,8.26,b,.4,.23,.36,0xff5137,lit);
      for(const k of [-6,-4,-2,2,4,6]){
        if(east)beam(x+a,7.9,z+b,x+a+k,1.15,z+b,.065,0xabc4d5);
        else beam(x+b,7.9,z+a,x+b,1.15,z+a+k,.065,0xabc4d5);
      }
    }
  }
  for(const a of [7,25])at(a,7.27,0,.42,.48,3.1,metal);
}

function skyline(id,x,z,ruins){
  const colors=islandColors(id);
  place(x+64,.46,z+64,edge,.99,edge,0x313441,slab);
  for(const [i,b] of islandLots(id).entries()){
    const px=x+b.x*VS,pz=z+b.z*VS;
    const q=(b.x>=320?1:0)+(b.z>=320?2:0);
    const lot=(b.x%320-64)/48+5*((b.z%320-64)/48);
    const seed=hash3(i,id,31),accent=colors[(lot+q)%colors.length];
    const w=b.w*VS,top=b.roof*VS;
    place(px,1,pz,w+.92,.12,w+.92,0x555569);
    if(ruins?.[i]===false){
      place(px,1.38,pz,w,.69,w,0x373948);
      continue;
    }
    const setback=top>15?2:1;
    const h=(top-1)/setback;
    for(let j=0;j<setback;j++){
      const width=w-j*.45;
      place(px,1+h*(.5+j),pz,width,h,width,accent,tower,seed);
      place(px,1+h*(j+1),pz,width+.14,.24,width+.14,0x607086);
    }
    place(px,top+.42,pz,w*.55,.83,w*.53,0x374462);
    if(seed>.56||top>23){
      place(px,top+1.7,pz,.14,2.9,.14,0x7387b0);
      place(px,top+3.19,pz,.23,.21,.23,0xff4536,lit);
    }
    if(seed<.36||top>28)
      place(px,top+.22,pz,w-.22,.13,w-.22,seed<.18?0xffab57:0x62e6ff,lit);
  }
  // Keep the streetlamp cadence and empty lots visible in the overhead view.
  for(let q=0;q<4;q++)for(let i=0;i<25;i++){
    const px=x+64*(q%2)+12.8+9.6*(i%5);
    const pz=z+64*(q>>1)+12.8+9.6*Math.floor(i/5);
    place(px-2.3,4.1,pz+2.6,.52,.14,.18,id%2?0xffbf76:0x8edaff,lit);
    place(px-2.6,2.58,pz+2.6,.1,3.2,.1,0x435071);
  }
  // Glowing promenade rails mark the actual tile edges.
  for(const a of [.18,127.82]){
    place(x+a,1.08,z+64,.15,.16,128,0x557082);
    place(x+64,1.08,z+a,128,.16,.15,0x557082);
    for(let i=2;i<128;i+=4){
      place(x+a,1.26,z+i,.23,.18,.45,0xffa652,lit);
      place(x+i,1.26,z+a,.45,.18,.23,0xffa652,lit);
    }
  }
}

export function showHarbor(id,ruins){
  if(!mesh){
    // Grow once for nine 100-lot layouts, including light strips and bridges.
    const capacity=12288;
    box.setAttribute('profile',new T.InstancedBufferAttribute(new Float32Array(capacity*2),2));
    mesh=new T.InstancedMesh(box,material,capacity);
    mesh.name='Archipelago';
    mesh.layers.enable(1);
    mesh.frustumCulled=false;
  }
  mesh.count=0;
  for(let i=0;i<9;i++){
    const col=i%3,row=Math.floor(i/3);
    const x=(col-id%3)*pitch,z=(row-Math.floor(id/3))*pitch;
    if(i!==id)skyline(i,x,z,ruins?.get(i));
    if(col<2)crossing(x+edge,z+64,true);
    if(row<2)crossing(x+64,z+edge,false);
  }
  mesh.instanceColor.needsUpdate=mesh.instanceMatrix.needsUpdate=box.attributes.profile.needsUpdate=true;
  R.skyMesh.visible=false;
  scene.add(mesh);
}
export function hideHarbor(){
  if(mesh)scene.remove(mesh);
  R.skyMesh.visible=true;
}
