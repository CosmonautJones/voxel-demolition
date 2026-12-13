// Bodies are the solver's particles. Only distant silhouettes receive a
// readability floor; all lighting and occultation use world coordinates.
import * as T from 'three';

const noise=`
float hash(vec3 p){
  p=fract(p*.1031);
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float field(vec3 p){
  vec3 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  vec3 a=vec3(1,0,0),b=a.yxz,c=a.yzx;
  return mix(mix(mix(hash(i),hash(i+a),f.x),mix(hash(i+b),hash(i+a+b),f.x),f.y),
             mix(mix(hash(i+c),hash(i+c+a),f.x),mix(hash(i+c+b),hash(i+c+a+b),f.x),f.y),f.z);
}
float fbm(vec3 p){
  return .536*field(p)+.267*field(p.yzx*2.08+17.)+.133*field(p.zxy*4.2)+.064*field(p*8.61);
}
`;
const inputs=`
varying vec4 source;
varying vec3 hue;
varying vec3 local;
varying vec3 eye;
uniform float epoch;
`;
const vertex=inputs+`
attribute vec4 illumination;
attribute vec3 pigment;
void main(){
  source=illumination;
  hue=pigment;
  vec3 center=instanceMatrix[3].xyz;
  float radius=instanceMatrix[0][0];
  local=position;
  vec3 point=center+radius*position;
  vec4 view=viewMatrix*vec4(point,1.);
  eye=cameraPosition-point;
  #ifdef BILLBOARD
    view=viewMatrix*vec4(center,1.);
    view.xy+=position.xy*radius;
    vec3 axis=mat3(viewMatrix)*normalize(vec3(.23,1.,-.16));
    eye=axis;
  #endif
  #ifdef BAND
    vec3 N=normalize(vec3(.41,1.,.19));
    vec3 X=normalize(cross(N,vec3(0,0,1)));
    local=position.x*X+position.y*cross(N,X);
    view=viewMatrix*vec4(center+radius*local,1.);
  #endif
  gl_Position=projectionMatrix*view;
}`;
const finish=`
  #include <colorspace_fragment>
}`;
const sphere=inputs+noise+`
void main(){
  vec3 n=normalize(local),v=normalize(eye);
  float kind=floor(source.w),seed=fract(source.w)*43.;
  float rim=1.-max(0.,dot(n,v));
  vec3 p=n;
  float a=epoch*(.06+.003*seed)+seed;
  p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz;
  vec3 col;
  if(kind<.5){
    float cells=fbm(p*10.+seed+epoch*.22);
    float filaments=fbm(p*26.+cells*3.3+epoch*.38);
    float light=.24+smoothstep(.28,.73,.54*cells+.46*filaments);
    col=hue*light*1.4+vec3(.62)*pow(light,3.)+.38*hue*rim;
  }else{
    vec3 L=normalize(source.xyz);
    float mu=dot(n,L);
    float h=fbm(p*4.2+seed);
    float f=fbm(p*18.+h*3.);
    float day=smoothstep(-.13,.16,mu);
    vec3 albedo;
    float spec=0.;
    if(kind<1.5){
      // Wind-bent cloud belts and vortices.
      float y=p.y+.037*(h-.5)+.021*(f-.5);
      float stripe=field(vec3(y*37.,y*8.,seed));
      float wisps=field(vec3(y*126.,p.x*3.,seed));
      albedo=mix(hue*.25,hue+.42,smoothstep(.06,.96,stripe*.67+h*.18+wisps*.34));
    }else if(kind<2.5){
      float land=smoothstep(.505,.526,.75*h+.25*f);
      vec3 water=mix(vec3(.006,.037,.17),hue*.83,smoothstep(.32,.56,h));
      vec3 terrain=mix(vec3(.028,.18,.066),vec3(.54,.32,.142),smoothstep(.33,.75,f));
      albedo=mix(water,terrain,land);
      albedo=mix(albedo,vec3(.9,.96,1.),smoothstep(.78,.91,abs(p.y)+.14*f));
      float cloud=fbm(p*6.+vec3(epoch*.037,0.,0.)+f*.5);
      float cover=smoothstep(.51,.68,cloud)*.88;
      albedo=mix(albedo,vec3(.98),cover);
      spec=pow(max(0.,dot(reflect(-L,n),v)),96.)*(1.-land)*(1.-cover);
    }else{
      albedo=hue*max(.12,h*.85+f*.92-.25);
      albedo*=.7+.5*field(p*51.);
    }
    vec3 air=kind<2.5?mix(hue,vec3(.24,.63,1.),.42):hue*.16;
    col=albedo*(.051+1.18*max(0.,mu))+.8*spec*day;
    col+=air*(.13+.94*day)*pow(rim,2.3);
    col+=air*.15*exp(-mu*mu*43.);
  }
  gl_FragColor=vec4(col,1.);
`+finish;
const bands=inputs+noise+`
void main(){
  float r=length(local);
  if(r<1.32||r>2.19)discard;
  float grain=field(vec3(r*120.,0.,source.w*10.));
  float band=field(vec3(r*18.,0.,source.w));
  float gap=smoothstep(.021,.038,abs(r-1.86));
  float brightness=mix(.22,.9,grain*band+.19)*gap;
  float t=max(0.,-dot(local,source.xyz));
  float shadow=smoothstep(.92,1.,length(local+source.xyz*t));
  gl_FragColor=vec4((.42+hue*.58)*mix(.15,1.,shadow),brightness);
`+finish;
const glow=inputs+noise+`
void main(){
  float r=length(local.xy);
  if(r>7.)discard;
  float d=max(0.,r-1.);
  float flare=.28*exp(-d*.68)+.44*exp(-d*2.4);
  if(r<1.75){
    float tongues=field(vec3(local.xy*12.,epoch*.73));
    flare+=.72*exp(-d*(8.+tongues*14.));
  }
  float spikes=exp(-abs(local.y)*19.)*.09+exp(-abs(local.x)*21.)*.04;
  gl_FragColor=vec4(hue,(flare+spikes)*(1.-smoothstep(4.,7.,r)));
}`;
const horizon=inputs+noise+`
// Apparent disk coordinates from the projected spin axis. The two photon
// arcs are a visual approximation, not numerical ray tracing.
void main(){
  vec2 axis=normalize(eye.xy+vec2(.00001));
  vec2 p=vec2(dot(local.xy,vec2(axis.y,-axis.x)),dot(local.xy,axis));
  float d=length(p);
  if(d>6.5)discard;
  float slope=clamp(abs(eye.z),.105,1.);
  float r=length(vec2(p.x,p.y/slope));
  float a=atan(p.y/slope,p.x);
  float q=a-epoch*2./(1.+r*r*.16);
  float gas=field(vec3(cos(q)*3.,sin(q)*3.,r*15.));
  float resolved=1.-smoothstep(.015,.073,fwidth(r));
  float lanes=mix(.69,.44+.51*gas+.16*sin(r*74.+gas*3.),resolved);
  float disk=smoothstep(1.11,1.46,r)*(1.-smoothstep(2.,5.28,r));
  float front=step(0.,-p.y*sign(eye.z));
  disk*=max(front,smoothstep(.97,1.05,d));
  float orbital=clamp(.63+.47*p.x/max(.001,r),.14,1.1);
  float arch=length(p*vec2(1.,1.+.39*front));
  float arc=exp(-8.*abs(arch-1.19))*(1.-slope)*smoothstep(.1,.36,abs(p.y));
  float edge=exp(-abs(d-1.014)*59.);
  float flow=disk*lanes*orbital;
  float shine=flow+.73*arc+.92*edge;
  vec3 glow=vec3(1.,.252,.044);
  vec3 c=glow*shine*1.78+vec3(.65,.86,1.2)*pow(shine,3.)*.77;
  c+=glow*(.27*exp(-abs(d-1.)*3.)+.18*exp(-abs(p.y)*3.-d*.53))*smoothstep(.9,1.,d);
  float alpha=max(1.-smoothstep(1.,1.13,d),clamp(shine*2.+c.r,0.,1.));
  if(alpha<.015)discard;
  gl_FragColor=vec4(c,alpha);
`+finish;

export function stellarArt(scene){
  const epoch={value:0},layers=[];
  function layer(geometry,fragmentShader,defines={},blend=false,order=0){
    const material=new T.ShaderMaterial({uniforms:{epoch},vertexShader:vertex,fragmentShader,defines,
      transparent:blend,depthWrite:!blend,blending:fragmentShader===glow?T.AdditiveBlending:T.NormalBlending,
      side:T.FrontSide,toneMapped:false});
    const l={geometry,material,order,mesh:null};
    layers.push(l);return l;
  }
  const small=layer(new T.SphereGeometry(1,12,8),sphere);
  const large=layer(new T.SphereGeometry(1,72,46),sphere);
  const rings=layer(new T.PlaneGeometry(4.4,4.4),bands,{BAND:1},true,2);
  rings.material.side=T.DoubleSide;rings.material.forceSinglePass=true;
  const halos=layer(new T.PlaneGeometry(14,14),glow,{BILLBOARD:1},true,1);
  const holes=layer(new T.PlaneGeometry(13,13),horizon,{BILLBOARD:1},true,1);
  // The event horizon writes depth so background dust can't cover it.
  holes.material.depthWrite=true;
  const sources=[],L=new T.Vector3(),matrix=new T.Matrix4();
  const colors=[0xffae56,0x72caff,0xff693a,0xffecbf,0xb3a1ff,0xff99b1].map(h=>new T.Color(h));
  const giants=[0xf5ae68,0x7bb8fa,0xd48474,0x71dadc,0xbaa3ff].map(h=>new T.Color(h));
  const sea=new T.Color(0x2588b6),stone=new T.Color(0xa59787);
  function reserve(l,n){
    if(l.mesh&&l.mesh.instanceMatrix.count>=n){l.mesh.count=0;return;}
    if(l.mesh){scene.remove(l.mesh);l.mesh.dispose();l.geometry.dispose();}
    const cap=T.MathUtils.ceilPowerOfTwo(Math.max(32,n));
    const attr=size=>new T.InstancedBufferAttribute(new Float32Array(cap*size),size).setUsage(T.DynamicDrawUsage);
    l.light=attr(4);l.color=attr(3);
    l.geometry.setAttribute('illumination',l.light);
    l.geometry.setAttribute('pigment',l.color);
    const m=l.mesh=new T.InstancedMesh(l.geometry,l.material,cap);
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    m.frustumCulled=false;m.renderOrder=l.order;m.count=0;
    scene.add(m);
  }
  function emit(l,b,r,color,id){
    const i=l.mesh.count++;
    matrix.makeScale(r,r,r).setPosition(b.x,b.y,b.z);
    l.mesh.setMatrixAt(i,matrix);
    l.light.setXYZW(i,L.x,L.y,L.z,id+(b.id*.61803398875%1)*.99);
    l.color.setXYZ(i,color.r,color.g,color.b);
  }
  function update(bodies,time,camera){
    epoch.value=time;
    for(const l of layers)reserve(l,bodies.length);
    sources.length=0;
    for(const b of bodies)if(b.kind==='star')sources.push(b);
    const pos=camera.position,project=1/camera.projectionMatrix.elements[5];
    for(const b of bodies){
      const dist=Math.sqrt((b.x-pos.x)**2+(b.y-pos.y)**2+(b.z-pos.z)**2);
      const units=dist*project;
      const r=Math.max(b.r,units*(b.kind==='star'?.008:b.kind==='rock'?.0014:.0036));
      L.set(.6,.7,.38).normalize();
      if(b.kind==='hole'){emit(holes,b,Math.max(r,.029*units),sea,4);continue;}
      const layer=r>units*.025?large:small;
      if(b.kind==='star'){
        const c=colors[b.id%colors.length];
        emit(layer,b,r,c,0);emit(halos,b,Math.max(.014*units,r),c,0);
        continue;
      }
      let best=0;
      for(const s of sources){
        const x=s.x-b.x,y=s.y-b.y,z=s.z-b.z;
        const power=s.r*s.r/(x*x+y*y+z*z+.01);
        if(power>best){best=power;L.set(x,y,z).normalize();}
      }
      const giant=b.kind==='planet'&&(b.id%3===0||b.id%7===0);
      const type=giant?1:b.kind==='planet'?2:3;
      const c=giant?giants[b.id%giants.length]:type===2?sea:stone;
      emit(layer,b,r,c,type);
      if(giant&&b.id%2===0)emit(rings,b,r,c,type);
    }
    for(const l of layers){
      l.mesh.visible=l.mesh.count>0;
      if(l.mesh.visible)l.light.needsUpdate=l.color.needsUpdate=l.mesh.instanceMatrix.needsUpdate=true;
    }
  }
  function dispose(){
    for(const l of layers){
      if(l.mesh){scene.remove(l.mesh);l.mesh.dispose();}
      l.geometry.dispose();l.material.dispose();
    }
  }
  return {update,dispose};
}
