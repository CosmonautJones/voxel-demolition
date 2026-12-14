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

// Passive tracers are integrated relative to the moving remnant. The much
// heavier fragments and their recoil are handled by the N-body solver.
export function plumes(scene){
  const V=T.Vector3,limit=24000,particles=[];
  // Sweep a tapered, camera-facing ribbon along the recent osculating
  // parabola. Exposure is expressed in simulation time, independent of fps.
  const geometry=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1,4,1));
  function stream(key,count){
    const attr=new T.InstancedBufferAttribute(new Float32Array(limit*count),count);
    attr.setUsage(T.DynamicDrawUsage);
    geometry.setAttribute(key,attr);
    return attr;
  }
  const origin=stream('head',3),arc=stream('arc',3),fall=stream('fall',3),heat=stream('heat',4);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
    uniforms:{pixels:{value:1}},
    vertexShader:`
      attribute vec3 head,arc,fall;
      attribute vec4 heat;
      uniform float pixels;
      varying vec2 beam;
      varying vec3 colorOut;
      void main(){
        float u=uv.x;
        vec3 p=head-u*(arc+u*fall);
        vec3 velocity=mat3(viewMatrix)*(arc+2.*u*fall);
        vec4 eye=viewMatrix*vec4(p,1.);
        vec2 dir=normalize(eye.xy*velocity.z-velocity.xy*eye.z+vec2(.00001));
        float unit=max(.001,-eye.z/pixels);
        float width=mix(heat.w,.12*heat.w,u);
        eye.xy+=vec2(-dir.y,dir.x)*position.y*max(width,unit*1.8);
        eye.xy+=dir*max(heat.w*.28,unit*.6)*(1.-2.*u);
        beam=vec2(u,position.y*2.);
        colorOut=heat.rgb*min(1.,width/(unit*1.8));
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec2 beam;
      varying vec3 colorOut;
      void main(){
        float x=beam.y*beam.y;
        float core=exp(-22.*x);
        float halo=.28*exp(-3.4*x);
        float hot=1.-beam.x;
        vec3 rgb=colorOut*vec3(1.,.23+.77*hot,.08+.92*hot*hot);
        gl_FragColor=vec4(rgb,(core+halo)*hot*hot);
      }`
  });
  material.forceSinglePass=true;
  const ribbons=new T.Mesh(geometry,material);
  ribbons.frustumCulled=false;scene.add(ribbons);
  // A smaller solid population has an opaque silhouette with incandescent
  // facets, so the nearer chunks still read against a white-hot eruption.
  const chips=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),
    new T.ShaderMaterial({
      vertexShader:`
        varying vec3 emission;
        void main(){
          vec3 n=normalize(mat3(instanceMatrix)*normal);
          float crust=smoothstep(-.66,.67,dot(n,vec3(.59,.63,.49)));
          emission=vec3(.026,.018,.023)+vec3(.15,.085,.051)*crust+instanceColor*pow(1.-crust,2.);
          gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec3 emission;
        void main(){gl_FragColor=vec4(emission,1.);}`
    }),Math.ceil(limit/36)+8);
  chips.frustumCulled=false;chips.count=0;
  chips.setColorAt(0,new T.Color());
  scene.add(chips);
  const m=new T.Matrix4(),q=new T.Quaternion(),dims=new V(),tint=new T.Color(),loc=new V();
  function spray(b,e){
    const {x,y,z,size,at}=e.scar;
    const normal=new V(x,y,z),t=new V(e.ux,e.uy,e.uz),random=rng(Math.floor(at*1e6)+b.id);
    const slope=Math.min(1.05,t.length()/Math.sqrt(b.m/b.r)*.32);
    t.normalize();
    const escape=Math.sqrt(2*b.m/b.r),clock=b.r/escape;
    const n=Math.min(limit,Math.round(9000*size));
    if(n+particles.length>limit)particles.splice(0,n+particles.length-limit);
    const right=new V().crossVectors(normal,Math.abs(y)<.9?new V(0,1,0):new V(1,0,0)).normalize();
    const up=new V().crossVectors(normal,right);
    const jets=Array.from({length:Math.ceil(8+size*16)},()=>({
      phase:random()*tau,elevation:.24+random()*1.04,
      speed:.52+random()*1.48,spread:.012+random()**3*.22
    }));
    for(let i=0;i<n;i++){
      const jet=jets[i%jets.length],broad=random()<.32;
      const angle=broad?random()*tau:jet.phase+(random()+random()-1)*jet.spread;
      const elevation=broad?.12+random()*1.26:jet.elevation+jet.spread*(random()-.5);
      const dir=right.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up,Math.sin(angle));
      const p=normal.clone().addScaledVector(dir,size*(broad?.52:.14)*random()).setLength(b.r*1.009);
      const speed=broad?.44+random()*.85:jet.speed*(.46+random()*.67);
      const v=dir.multiplyScalar(Math.cos(elevation)).addScaledVector(normal,Math.sin(elevation))
        .addScaledVector(t,slope).multiplyScalar(escape*speed*(.66+size*.49));
      const chip=i%37===0;
      const width=b.r*(chip?.018+.058*random()**3:.006+random()**5*.054)*Math.sqrt(size);
      particles.push({id:b.id,p,v,life:clock*(1.2+random()*4),at,last:at,width,clock,
        bright:.28+random()**4*1.72,exposure:clock*(.05+random()**3*.36),
        spin:chip?new V(random()-.5,random()-.5,random()-.5).normalize():null});
    }
  }
  function draw(sim,height){
    let n=0,solid=0;
    const bodies=new Map(sim.bodies.map(b=>[b.id,b]));
    for(const f of particles){
      const b=bodies.get(f.id),age=sim.time-f.at;
      if(!b||age<0||age>f.life||sim.time<f.last)continue;
      const dt=sim.time-f.last;f.last=sim.time;
      const steps=Math.ceil(dt*80);
      let gravity=b.m/Math.max(b.r,f.p.length())**3;
      for(let j=0;j<steps;j++){
        const h=dt/steps;
        f.v.addScaledVector(f.p,-.5*h*gravity);
        f.p.addScaledVector(f.v,h);
        gravity=b.m/Math.max(b.r,f.p.length())**3;
        f.v.addScaledVector(f.p,-.5*h*gravity);
      }
      if(f.p.lengthSq()<b.r*b.r)continue;
      const u=age/f.clock,hot=Math.exp(-u*1.38);
      const glow=f.bright*(1-age/f.life)*Math.min(1,u*3.8)*Math.exp(-.37*u);
      const exposure=Math.min(age,f.exposure);
      loc.copy(f.p).add(b);
      origin.setXYZ(n,loc.x,loc.y,loc.z);
      arc.setXYZ(n,f.v.x*exposure,f.v.y*exposure,f.v.z*exposure);
      const a=.5*gravity*exposure*exposure;
      fall.setXYZ(n,f.p.x*a,f.p.y*a,f.p.z*a);
      heat.setXYZW(n,glow*1.68,glow*(.38+hot*.81),glow*(.05+hot*.67),f.width);
      if(f.spin&&solid<chips.instanceMatrix.count){
        q.setFromAxisAngle(f.spin,u*(1.3+f.bright*5));
        const r=f.width*.53*Math.min(1,5*(1-age/f.life));
        chips.setMatrixAt(solid,m.compose(loc,q,dims.set(r,r*.55,r*.79)));
        chips.setColorAt(solid++,tint.setRGB(hot*1.85,hot*.32,hot*.064));
      }
      particles[n++]=f;
    }
    chips.count=solid;chips.instanceMatrix.needsUpdate=chips.instanceColor.needsUpdate=true;
    particles.length=geometry.instanceCount=n;
    material.uniforms.pixels.value=height*1.18;
    for(const attr of [origin,arc,fall,heat]){
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,n*attr.itemSize);
      attr.needsUpdate=!!n;
    }
    return n;
  }
  return {spray,draw,clear(){particles.length=geometry.instanceCount=chips.count=0;}};
}
