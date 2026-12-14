import * as T from 'three';

// The distant disk is light only. The foreground stream is integrated in
// the field of the massive bodies and never feeds forces back into the solver.
export function firmament(scene){
  const nebula=localSky(scene);
  let seed=41721;
  const rng=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const gauss=()=>rng()+rng()+rng()+rng()-2;
  const tau=Math.PI*2;
  function cloud(n,cap=4){
    const geom=new T.BufferGeometry(),pos=new Float32Array(n*3),rgba=new Float32Array(n*4);
    geom.setAttribute('position',new T.BufferAttribute(pos,3));
    geom.setAttribute('paint',new T.BufferAttribute(rgba,4));
    const mat=new T.ShaderMaterial({
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      uniforms:{ratio:{value:1},cap:{value:cap}},
      vertexShader:`attribute vec4 paint;varying vec3 tint;uniform float ratio,cap;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        float diameter=paint.a*ratio/max(1.,-p.z);
        gl_PointSize=clamp(diameter,1.,cap);
        tint=paint.rgb*min(1.,diameter*1.25);
      }`,
      fragmentShader:`varying vec3 tint;
      void main(){
        vec2 q=gl_PointCoord-.5; float a=max(0.,1.-4.*dot(q,q));
        gl_FragColor=vec4(tint,a*a*a);
      }`
    });
    const mesh=new T.Points(geom,mat);mesh.frustumCulled=false;scene.add(mesh);
    return {mesh,pos,rgba,ratio:mat.uniforms.ratio,geom};
  }
  const disk=cloud(95000),veil=cloud(11500,104),sky=cloud(9500);
  for(const c of [disk,veil,sky]){
    for(let i=0;i<c.pos.length/3;i++){
      const r=270+6200*rng()**1.45;
      const arm=i%3*tau/3+Math.log(r/720)*2.05;
      const a=arm+gauss()*(.19+160/r)+(rng()<.21?rng()*tau:0);
      const h=gauss()*(62+r*.032);
      const warm=rng()<.23||r<1050;
      const f=.45+rng()**4*1.6;
      if(c===sky){
        const z=2*rng()-1,s=Math.sqrt(1-z*z),theta=tau*rng();
        c.pos.set([s*Math.sin(theta)*16000,z*16000,s*Math.cos(theta)*16000],3*i);
        c.rgba.set([.49*f,.56*f,.78*f,20+50*rng()**4],4*i);
      }else{
        c.pos.set([Math.cos(a)*r,h-150,Math.sin(a)*r],3*i);
        if(c===veil){
          const k=.007*f;
          c.rgba.set(warm?[k,k*.44,k*.24,220+rng()*640]:[k*.48,k*.42,k,190+rng()*560],4*i);
        }else{
          c.rgba.set(warm?[f,.66*f,.42*f,4+8*rng()**3]:[.47*f,.7*f,f,4+8*rng()**3],4*i);
        }
      }
    }
  }
  const count=4096,dust=cloud(count,12),vel=new Float32Array(count*3);
  const {pos,rgba}=dust;
  let last=0,head=0;
  function reset(sim){
    const local=!sim.bodies.some(b=>b.name==='Umbra');
    disk.mesh.visible=veil.mesh.visible=!local;
    nebula.fog.visible=nebula.glints.visible=local;
    dust.mesh.visible=true;
    const visitor=sim.bodies.find(b=>b.name==='Penumbra');
    const core=sim.bodies.find(b=>b.kind==='hole')||sim.bodies[0];
    last=sim.time;
    for(let i=0;i<count;i++){
      if(local){pos.set([0,0,0],3*i);vel.set([0,0,0],3*i);rgba.set([0,0,0,0],4*i);continue;}
      if(visitor&&i%2){
        const a=rng()*tau,r=80+rng()*1350,v=Math.sqrt(visitor.m/r);
        pos.set([visitor.x+Math.cos(a)*r,visitor.y-.69*Math.sin(a)*r,visitor.z+.725*Math.sin(a)*r],3*i);
        vel.set([visitor.vx-Math.sin(a)*v,visitor.vy-.69*Math.cos(a)*v,visitor.vz+.725*Math.cos(a)*v],3*i);
        rgba.set([1,.44,.18,15+rng()*14],4*i);continue;
      }
      const a=rng()*tau,r=130+2250*rng()**1.7,v=Math.sqrt(core.m/r);
      pos.set([core.x+Math.cos(a)*r,core.y+gauss()*18,core.z+Math.sin(a)*r],3*i);
      vel.set([core.vx-Math.sin(a)*v,core.vy+gauss()*2,core.vz+Math.cos(a)*v],3*i);
      rgba.set([.24,.69,.93,8+rng()*8],4*i);
    }
    dust.geom.attributes.paint.needsUpdate=true;
    for(const m of waves)m.visible=false;
  }
  const waves=Array.from({length:12},()=>{
    const m=new T.Mesh(new T.RingGeometry(.966,1,96),new T.MeshBasicMaterial({
      color:0xffc18d,transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide}));
    m.visible=false;scene.add(m);return m;
  });
  let ring=0;
  function burst(event,time){
    const {x,y,z,r}=event;
    const local=!disk.mesh.visible;
    const m=waves[ring++%waves.length];m.position.set(x,y,z);m.visible=!local;
    m.userData={start:time,r,event};
    const escape=Math.sqrt(2*event.m/r);
    const n=event.kind==='burst'?Math.min(count,Math.ceil(1250*r)):160;
    for(let i=0;i<n;i++){
      const k=head++%count;
      pos.set([x,y,z],3*k);
      if(local){
        const a=rng()*tau,ny=2*rng()-1,q=Math.sqrt(1-ny*ny),nx=Math.cos(a)*q,nz=Math.sin(a)*q;
        const v=escape*(.39+2.8*rng()**2),d=r*(.1+.9*rng());
        pos.set([x+nx*d,y+ny*d,z+nz*d],3*k);
        vel.set([event.vx+nx*v,event.vy+ny*v,event.vz+nz*v],3*k);
        const size=r*(.011+.12*rng()**3);
        rgba.set(event.surface==='gas'?[.25,.68,1,size]:[1,.17+.66*rng(),.1,size],4*k);
        continue;
      }
      const v=12+rng()*Math.min(250,r*12);
      vel.set([gauss()*v,gauss()*v,gauss()*v],3*k);
      rgba.set([1,.55+rng()*.4,.22,Math.max(.28,r*.63)*rng()+.3],4*k);
    }
    dust.geom.attributes.paint.needsUpdate=true;
  }
  function update(sim,camera,height){
    const dt=sim.time-last;
    sky.mesh.position.copy(camera.position);
    nebula.pixels.value=height/870;
    nebula.glints.position.copy(camera.position).multiplyScalar(.38);
    const center=sim.bodies.reduce((a,b)=>a.m>b.m?a:b);
    disk.mesh.position.copy(center);veil.mesh.position.copy(center);
    for(const c of [sky,disk,veil,dust])c.ratio.value=height;
    for(const m of waves)if(m.visible){
      const t=(sim.time-m.userData.start)/1.65;
      const e=m.userData.event;
      m.position.set(e.x+e.vx*t*1.65,e.y+e.vy*t*1.65,e.z+e.vz*t*1.65);
      m.visible=t<1;m.scale.setScalar(m.userData.r*(1+Math.sqrt(Math.max(0,t))*13));
      m.material.opacity=.8*(1-t)**3;m.quaternion.copy(camera.quaternion);
    }
    if(dt>=1/40){
      last=sim.time;
      for(const b of sim.bodies){
        if(b.kind!=='star'&&b.kind!=='hole')continue;
        const soft=b.r*b.r;
        for(let k=0;k<pos.length;k+=3){
          const x=b.x-pos[k],y=b.y-pos[k+1],z=b.z-pos[k+2];
          const d=x*x+y*y+z*z+soft,u=b.m*dt/(d*Math.sqrt(d));
          vel[k]+=x*u;vel[k+1]+=y*u;vel[k+2]+=z*u;
        }
      }
      for(let k=0;k<pos.length;k++)pos[k]+=vel[k]*dt;
      dust.geom.attributes.position.needsUpdate=true;
    }
  }
  return {reset,burst,update};
}

// Two depth scales for the local system. A direction field avoids seams
// at the poles. A thin foreground population shifts against the far sky.
function localSky(scene){
  const fog=new T.Mesh(new T.SphereGeometry(1,48,32),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,toneMapped:false,
    vertexShader:`varying vec3 sight;
    void main(){
      sight=position;
      vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*sight,1.);
      gl_Position=p.xyww;
    }`,
    fragmentShader:`varying vec3 sight;
    float hash(vec2 p){
      vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
      q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    float noise(vec2 p){
      vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                 mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
    }
    float cloud(vec2 p){
      float v=0.,a=.47;
      for(int i=0;i<7;i++){
        v+=a*noise(p);
        p=mat2(1.58,-1.31,1.31,1.58)*p+vec2(3.74,1.36);
        a*=.53;
      }
      return v;
    }
    void main(){
      vec3 n=normalize(sight);
      vec3 frame=vec3(dot(n,vec3(.978,0.,-.208)),dot(n,vec3(-.073,.936,-.345)),
                      dot(n,vec3(-.195,-.352,-.915)));
      vec2 uv=vec2(frame.x,frame.y-.44*frame.x-.04);
      vec2 p=uv*vec2(3.6,6.8)+vec2(6.1,2.3)+vec2(.68,1.05)*(frame.z-1.);
      float wind=cloud(p*.8)-.5;
      float warp=cloud(p*1.7+wind*1.4)-.5;
      vec2 billow=p+vec2(warp,wind)*1.85;
      float detail=cloud(3.1*billow);
      float lane=uv.y+wind*.34+warp*.16;
      float band=exp(-5.7*abs(lane));
      float rim=exp(-19.*abs(abs(lane+.04*(detail-.5))-.071));
      float folds=cloud(7.8*billow+detail);
      float filaments=smoothstep(.34,.8,detail*.69+folds*.31);
      float dusty=smoothstep(.003,.083,abs(lane+.1*(detail-.5))+.048*(folds-.5));
      float hot=smoothstep(-.28,.26,-frame.x+.44*warp);
      vec3 color=mix(vec3(.05,.34,.58),vec3(.59,.242,.095),hot);
      vec3 ion=mix(vec3(.32,.84,.98),vec3(1.,.72,.42),hot);
      vec3 c=vec3(.007,.012,.034);
      c+=vec3(.042,.067,.145)*band*(.52+detail);
      c+=color*(.17*band+.39*rim)*(.18+filaments*1.7);
      c+=ion*rim*filaments*filaments*.48;
      c*=.29+.71*dusty;
      c+=vec3(.03,.035,.068)*smoothstep(.35,.72,folds)*band;
      c+=.0039*(hash(gl_FragCoord.xy)-.5);
      gl_FragColor=vec4(c,1.);
    }`
  }));
  fog.frustumCulled=false;fog.renderOrder=-10;
  scene.add(fog);
  const g=new T.BufferGeometry(),coords=[],stars=[];
  let seed=9423;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<23500;i++){
    const y=2*random()-1,a=Math.PI*2*random(),z=Math.sqrt(1-y*y);
    const radius=3800+random()*11000;
    coords.push(radius*z*Math.sin(a),radius*y,radius*z*Math.cos(a));
    stars.push(random()**18,random());
  }
  g.setAttribute('position',new T.Float32BufferAttribute(coords,3));
  g.setAttribute('signal',new T.Float32BufferAttribute(stars,2));
  const pixels={value:1};
  const glints=new T.Points(g,new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{pixels},
    vertexShader:`attribute vec2 signal;uniform float pixels;varying vec2 flux;
    void main(){
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      gl_PointSize=max(1.25,pixels*(1.5+signal.x*signal.x*23.));
      flux=signal;
    }`,
    fragmentShader:`varying vec2 flux;
    void main(){
      vec2 q=abs(gl_PointCoord-.5);
      float v=flux.x,d=length(q),k=1.+9.*v*v;
      float core=exp(-12.*k*k*d*d);
      float glow=exp(-10.*d)*v*v;
      float rays=exp(-190.*min(q.x,q.y)-7.*d)*pow(v,6.);
      vec3 tint=mix(vec3(.43,.72,1.),vec3(1.,.79,.54),smoothstep(.43,.86,flux.y));
      gl_FragColor=vec4(tint,(.23+v)*core+.37*glow+.46*rays);
    }`
  }));
  glints.frustumCulled=false;scene.add(glints);
  return {fog,glints,pixels};
}
