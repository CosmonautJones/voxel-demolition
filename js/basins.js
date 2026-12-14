import * as T from 'three';
import {createUniverse} from './gravity.js';
import {rng} from './freefall.js';

export const regions=['Galaxy','Ocean world','Ice rings','Twin suns','Magma belt'];
export const spans=[5550,66,230,540,140];
const tau=Math.PI*2;
export function basin(region,seed){
  const sim=createUniverse(seed),random=rng(seed);
  if(!region)return sim;
  sim.bodies.length=0;
  const binary=region===3;
  const core=sim.spawn(binary?'star':'planet');
  Object.assign(core,{name:['','Pelagos','Nivalis','Castor','Vulcan'][region],
    surface:['','ocean','gas',null,'lava'][region],m:[0,520,3500,12000,840][region],r:[0,7,11,7,8][region]});
  function circle(kind,d,phase,m,r,tilt,surface){
    const c=Math.cos(phase),s=Math.sin(phase),u=Math.sin(tilt),v=Math.cos(tilt);
    const speed=Math.sqrt(core.m*(binary?2:1)/d);
    const b=sim.spawn(kind,d*c,d*s*u,d*s*v,-speed*s,speed*c*u,speed*c*v);
    Object.assign(b,{m,r,host:core.id,surface});
    return b;
  }
  if(binary){
    const twin=sim.spawn('star',26);twin.name='Pollux';twin.m=core.m;twin.r=8;
    core.x=-26;core.vz=-Math.sqrt(core.m/104);twin.vz=-core.vz;
    for(let i=0;i<11;i++)circle('planet',136+i*11,random()*tau,40,3.8,.12*Math.sin(i),['ice','ocean','lava'][i%3]);
  }else if(region===1){
    circle('moon',26,3,3,1.2,.26,'stone').name='Calypso';
    circle('moon',41,1,1,.92,-.31,'ice').name='Frost';
  }else{
    const ice=region===2;
    for(let i=0;i<88;i++){
      const d=ice?25+random()*18:16+random()*39;
      circle('rock',d,i*2.39996,.034,.23+.29*random(),(random()-.5)*(ice?.09:.39),ice?'ice':'stone');
    }
    for(let i=0;i<5;i++)circle('moon',60+7*i,random()*tau,2,1.55,.2*Math.sin(i),i%2?'ice':'stone');
  }
  return sim;
}

// Surface-relative ejecta. Passive tracers fall back into the moving
// primary. Massive fragments live in the N-body solver instead.
export function plumes(scene){
  const limit=24000,geo=new T.BufferGeometry(),data=new Float32Array(limit*3);
  const paint=new Float32Array(limit*4);
  geo.setAttribute('position',new T.BufferAttribute(data,3));
  geo.setAttribute('heat',new T.BufferAttribute(paint,4));
  const mat=new T.ShaderMaterial({
    uniforms:{scale:{value:1}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`attribute vec4 heat;uniform float scale; varying vec3 rgb;
    void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;
    gl_PointSize=clamp(scale*heat.w/max(.1,-p.z),1.,50.);rgb=heat.rgb;}`,
    fragmentShader:`varying vec3 rgb;
    void main(){float q=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(rgb,exp(-5.*q*q));}`
  });
  const mesh=new T.Points(geo,mat);mesh.frustumCulled=false;scene.add(mesh);
  const V=T.Vector3,particles=[];
  function spray(b,e){
    const {x,y,z,size,at}=e.scar;
    const normal=new V(x,y,z),t=new V(e.ux,e.uy,e.uz),random=rng(Math.floor(at*1e6)+b.id);
    const slope=Math.min(.8,t.length()/Math.sqrt(b.m/b.r)*.24);
    t.normalize();
    const cold=b.surface==='ice'||b.surface==='ocean'||b.surface==='gas';
    const n=Math.round(9000*size),escape=Math.sqrt(2*b.m/b.r);
    if(n+particles.length>limit)particles.splice(0,n+particles.length-limit);
    for(let i=0;i<n;i++){
      const dir=new V(random()-.5,random()-.5,random()-.5);
      dir.addScaledVector(normal,-dir.dot(normal)).normalize();
      const p=normal.clone().addScaledVector(dir,size*random()*.44).setLength(b.r*1.015);
      const v=dir.multiplyScalar(.23+.87*random()).addScaledVector(normal,.23+random()**3*1.72)
        .addScaledVector(t,slope).multiplyScalar(escape*(.52+size*.65));
      particles.push({id:b.id,p,v,cold,life:b.r/escape*(2+random()*7),at,last:at,
        width:b.r*(.008+random()**4*.078)*Math.sqrt(size),bright:random()});
    }
  }
  function draw(sim,height){
    let n=0;
    const bodies=new Map(sim.bodies.map(b=>[b.id,b]));
    for(const f of particles){
      const b=bodies.get(f.id),age=sim.time-f.at;
      if(!b||age>f.life)continue;
      const dt=sim.time-f.last;f.last=sim.time;
      const steps=Math.ceil(dt*80);
      for(let j=0;j<steps;j++){
        const h=dt/steps;
        f.v.addScaledVector(f.p,-h*b.m/Math.max(b.r,f.p.length())**3);
        f.p.addScaledVector(f.v,h);
      }
      if(f.p.lengthSq()<b.r*b.r)continue;
      const heat=Math.exp(-age*5),glow=(.23+f.bright*.8)*(1-age/f.life);
      geo.attributes.position.setXYZ(n,b.x+f.p.x,b.y+f.p.y,b.z+f.p.z);
      geo.attributes.heat.setXYZW(n,glow*(f.cold?.35+heat:1.4),glow*((f.cold?.75:.24)+heat),
        glow*((f.cold?1:.05)+heat*.5),f.width);
      particles[n++]=f;
    }
    particles.length=n;geo.setDrawRange(0,n);mat.uniforms.scale.value=height*1.18;
    geo.attributes.position.needsUpdate=geo.attributes.heat.needsUpdate=true;
    return n;
  }
  return {spray,draw,clear(){particles.length=0;}};
}