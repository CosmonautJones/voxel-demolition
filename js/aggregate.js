import * as T from 'three';

// Three instanced passes share the same two streams. Only the opaque rocks
// represent mass. Radial bloom, exposure streaks and fines are cosmetic.
const source=`
attribute vec4 body;
attribute vec4 drift;
attribute vec4 spin;
uniform float elapsed;
`;
const stoneVertex=source+`
varying vec3 rest,world;
varying vec2 thermal;
void main(){
  float seed=spin.w;
  vec3 a=spin.xyz,p=position;
  // The same displacement on both sides of a triangle seam keeps it closed.
  float relief=sin(dot(p,a)*7.+seed*31.)*sin(p.x*4.+seed*77.+p.z*6.);
  vec3 shape=p*(1.018+.135*relief+.11*a);
  shape-=a*max(0.,dot(shape,a)-.58-.29*seed);
  shape+=a.zxy*max(0.,dot(shape,-a.zxy)-.74);
  float angle=seed*137.+elapsed*(.4+seed*1.6)/sqrt(max(body.w,.07));
  float c=cos(angle),s=sin(angle);
  vec3 q=shape*c+cross(a,shape)*s+a*dot(a,shape)*(1.-c);
  world=body.xyz+body.w*q;
  thermal=vec2(drift.w,seed);
  rest=shape+a*11.;
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;
const stoneFragment=`
varying vec3 rest,world;
varying vec2 thermal;
float hash(vec3 p){
  p=fract(p*.1031);
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float field(vec3 p){
  vec3 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  vec3 a=vec3(1,0,0),b=a.yzx,c=a.zxy;
  return mix(mix(mix(hash(i),hash(i+a),f.x),mix(hash(i+b),hash(i+a+b),f.x),f.y),
             mix(mix(hash(i+c),hash(i+c+a),f.x),mix(hash(i+c+b),hash(i+a+b+c),f.x),f.y),f.z);
}
void main(){
  vec3 n=normalize(cross(dFdx(world),dFdy(world)));
  vec3 eye=normalize(cameraPosition-world);
  vec3 sun=normalize(vec3(-.89,.54,.29));
  float key=max(0.,dot(n,sun));
  float rim=pow(1.-max(0.,dot(n,eye)),3.);
  float seed=thermal.y;
  float t=thermal.x*(.54+.51*seed);
  float strata=field(rest*2.25);
  float grain=field(rest*6.+strata*2.);
  float detail=field(rest*22.+grain);
  float ridge=abs(strata-.49+(grain-.5)*.24+(detail-.5)*.073);
  float fault=1.-smoothstep(.003,.049,ridge);
  float hair=1.-smoothstep(.001,.019,abs(grain-.54+detail*.09));
  float rock=(.49+.68*grain)*(.65+.76*detail);
  vec3 basalt=mix(vec3(.044,.043,.057),vec3(.26,.185,.143),seed)*rock;
  vec3 base=basalt*(vec3(.075,.091,.158)+key*vec3(1.22,1.07,.89));
  base+=vec3(.089,.156,.26)*rim*(.25+key);
  float pools=smoothstep(.69,1.12,t+.52*(.55-strata)+.3*(grain-.5));
  float h=t*(.032+1.28*fault+.31*hair+.98*pools+.24*rim);
  vec3 fire=mix(vec3(1.58,.086,.006),vec3(2.2,1.18,.31),smoothstep(.51,1.57,h));
  vec3 col=base+fire*h*h+vec3(.21,.018,.001)*t*t;
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}`;

// Project velocity into the tangent plane at each rock. Length is a
// shutter interval in world time, independent of display refresh rate.
const flareVertex=source+`
varying vec2 offset;
varying float lengthR,heat;
void main(){
  vec4 p=viewMatrix*vec4(body.xyz,1.);
  vec3 v=mat3(viewMatrix)*drift.xyz;
  vec2 screen=v.xy+p.xy*v.z/max(.01,-p.z);
  float speed=length(screen);
  vec2 along=speed>.0001?screen/speed:vec2(1.,0.);
  float radius=body.w;
  lengthR=min(8.,.062*speed/max(.0001,radius));
  heat=drift.w*(.55+.45*spin.w);
  offset=vec2(mix(-3.-lengthR,3.,uv.x),position.y*6.);
  p.xy+=radius*(offset.x*along+offset.y*vec2(-along.y,along.x));
  p.z+=radius*.44;
  gl_Position=projectionMatrix*p;
}`;
const flareFragment=`
varying vec2 offset;
varying float lengthR,heat;
void main(){
  float r2=dot(offset,offset);
  float u=clamp(-offset.x/max(lengthR,.01),0.,1.);
  float ribbon=exp(-offset.y*offset.y*(1.6+u*4.))*(1.-u)*(1.-u)*step(offset.x,0.);
  float fog=exp(-.64*r2);
  float a=heat*heat*(.26*fog+.59*ribbon);
  gl_FragColor=vec4(1.,.12+.41*heat,.028+.08*heat,a);
}`;

const dustVertex=source+`
uniform float pixels;
varying vec3 tint;
void main(){
  float i=position.x;
  float phase=fract(i*17.483+spin.w*79.13);
  float f=fract(spin.w*16.51+i*.75488);
  float angle=phase*6.283185+elapsed*(.11+.21*f);
  float y=f*2.-1.;
  vec3 dir=vec3(sqrt(max(0.,1.-y*y))*vec2(cos(angle),sin(angle)),y);
  vec3 kick=dir*(1.31+phase*3.8)*body.w;
  vec4 p=viewMatrix*vec4(body.xyz+kick-drift.xyz*(.016+.12*f*f),1.);
  gl_Position=projectionMatrix*p;
  float size=pixels*body.w*(.018+.138*phase*phase)/max(.01,-p.z);
  gl_PointSize=clamp(size,1.25,5.5);
  float heat=drift.w;
  tint=mix(vec3(.16,.205,.26),vec3(1.5,.29+.64*phase,.058+.32*phase),heat);
  tint*=min(size,1.)*(.45+.8*f);
}`;
const dustFragment=`
varying vec3 tint;
void main(){
  vec2 uv=gl_PointCoord-.5;
  gl_FragColor=vec4(tint,max(0.,1.-4.*dot(uv,uv)));
}`;

export function aggregate(scene,capacity){
  const body=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
  const drift=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
  const spin=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4);
  const uniforms={elapsed:{value:0},pixels:{value:800}};
  const layers=[];
  for(let i=0;i<capacity;i++){
    const y=2*((i*.41421356+.17)%1)-1,xz=Math.sqrt(1-y*y),a=i*2.399963;
    spin.setXYZW(i,xz*Math.cos(a),y,xz*Math.sin(a),(i*.61803399+.41)%1);
  }
  function layer(base,vertexShader,fragmentShader,light=false,points=false){
    const geo=new T.InstancedBufferGeometry().copy(base);
    base.dispose();
    geo.setAttribute('body',body);geo.setAttribute('drift',drift);geo.setAttribute('spin',spin);
    geo.instanceCount=0;
    const mat=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,
      transparent:light,depthWrite:!light,blending:light?T.AdditiveBlending:T.NormalBlending});
    const mesh=points?new T.Points(geo,mat):new T.Mesh(geo,mat);
    mesh.frustumCulled=false;
    layers.push(mesh);scene.add(mesh);
  }
  layer(new T.IcosahedronGeometry(1,1),stoneVertex,stoneFragment);
  layer(new T.PlaneGeometry(1,1),flareVertex,flareFragment,true);
  const dust=new T.BufferGeometry(),seeds=new Float32Array(12*3);
  for(let i=0;i<12;i++)seeds[i*3]=i+1;
  dust.setAttribute('position',new T.BufferAttribute(seeds,3));
  layer(dust,dustVertex,dustFragment,true,true);
  function draw(sim,camera){
    const n=Math.min(sim.n,capacity);
    for(const mesh of layers){mesh.visible=n>0;mesh.geometry.instanceCount=n;}
    if(n===0)return;
    uniforms.elapsed.value=sim.time;
    uniforms.pixels.value=.5*innerHeight*Math.min(2,devicePixelRatio)*camera.projectionMatrix.elements[5];
    for(let i=0;i<n;i++){
      body.setXYZW(i,sim.x[i],sim.y[i],sim.z[i],sim.r[i]);
      drift.setXYZW(i,sim.vx[i],sim.vy[i],sim.vz[i],Math.min(1,Math.max(0,sim.heat[i])));
    }
    for(const attr of [body,drift]){
      attr.clearUpdateRanges();attr.addUpdateRange(0,4*n);attr.needsUpdate=true;
    }
  }
  function dispose(){
    for(const mesh of layers){scene.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();}
  }
  return {draw,dispose};
}
