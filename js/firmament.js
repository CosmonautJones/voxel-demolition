import * as T from 'three';

// The distant disk is light only. The foreground stream is integrated in
// the field of the massive bodies and never feeds forces back into the solver.
export function firmament(scene){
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
    disk.mesh.visible=!local;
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
