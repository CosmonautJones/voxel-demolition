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
#ifdef WORLD
varying vec4 strikeA;
varying vec4 strikeB;
varying vec3 chronology;
varying float scarRow;
uniform sampler2D scarLog;
#endif
`;
const vertex=inputs+`
attribute vec4 illumination;
attribute vec3 pigment;
#ifdef WORLD
attribute vec4 basinA;
attribute vec4 basinB;
attribute vec3 ages;
// Local relief follows the growing excavation front. Gas has no rigid rim.
float relief(vec4 hit,float age){
  if(hit.w<=0.||age<0.||floor(source.w)==1.)return 0.;
  float d=length(position-hit.xyz)/hit.w;
  float bowl=1.-smoothstep(.18,1.,d);
  float edge=max(0.,1.-abs(d-1.)*4.);
  return (.049*edge*edge-.089*bowl)*hit.w*smoothstep(0.,.29,age);
}
#endif
void main(){
  source=illumination;
  hue=pigment;
  vec3 center=instanceMatrix[3].xyz;
  float radius=instanceMatrix[0][0];
  local=position;
  vec3 point=center+radius*position;
  #ifdef WORLD
    scarRow=float(gl_InstanceID);strikeA=basinA;strikeB=basinB;chronology=ages;
    if(ages.z<0.){
      float seed=fract(source.w)*42.;
      vec3 spin=vec3(sin(epoch+seed),cos(epoch+seed),.4);
      point+=radius*position*(.21*sin(dot(position,spin)*4.+seed)+.11*sin(position.z*8.+seed)-.09);
    }
    point+=radius*position*(relief(basinA,ages.x)+relief(basinB,ages.y));
  #endif
  vec4 view=viewMatrix*vec4(point,1.);
  eye=cameraPosition-point;
  #ifdef BILLBOARD
    view=viewMatrix*vec4(center,1.);
    view.xy+=position.xy*radius;
    vec3 axis=mat3(viewMatrix)*normalize(vec3(.23,1.,-.16));
    eye=axis;
  #endif
  #ifdef BAND
    vec3 N=normalize(vec3(.41,1.,.39));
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
// Distance on the unit sphere produces a pressure front that wraps both
// limbs. Fine relief is sampled in the rotating body's geological frame.
vec3 impact(vec3 base,vec4 hit,float age,vec3 n,vec3 p,float kind,float mu){
  if(hit.w<=0.||age<0.)return base;
  float arc=acos(clamp(dot(n,hit.xyz),-1.,1.));
  float scale=2.*asin(.5*hit.w);
  float d=arc/scale;
  float front=age*(1.74+.5*scale);
  if(d>2.6&&abs(arc-front)>.32)return base;
  bool ice=kind>4.5,gas=kind<1.5;
  vec3 cold=vec3(.072,.49,1.);
  vec3 red=vec3(1.,.136,.012);
  vec3 tint=ice?cold:gas?mix(hue,vec3(1.),.3):red;
  float grain=fbm(p*(8./hit.w));
  float ripples=field(p*(39./hit.w)+grain*3.);
  float rough=(grain-.5)*.53+(ripples-.5)*.105;
  float r=d+rough;
  float heat=exp(-age/(.74+scale*5.));
  float life=gas?exp(-age*.36):1.;
  float advance=smoothstep(.0,.26,age);
  float wall=1.-smoothstep(.017,.149,abs(r-1.));
  float bowl=(1.-smoothstep(.68,1.13,r))*advance*life;
  vec3 ash=mix(vec3(.037,.019,.027),vec3(.241,.136,.072),grain);
  if(ice)ash=vec3(.045,.18,.31)*grain;
  if(gas)ash=hue*.32;
  base=mix(base,ash*(.12+max(0.,mu)),bowl);
  base+=mix(ash,vec3(.54),.31)*wall*(.17+max(0.,mu))*advance*life;
  // Branches are a thresholded, warped ridge field. The melt recedes
  // into fissures, leaving a permanent irregular charred depression.
  float crack=abs(field(p*(5.6/hit.w)+grain*1.7)-.5);
  float veins=(1.-smoothstep(.006,.055,crack))*(1.-smoothstep(.89,2.15,r));
  float melt=1.-smoothstep(.28,.66,r*.62+.77*(grain-.5)+.62*(1.-heat));
  float opened=1.-smoothstep(advance*2.2,advance*2.2+.14,d);
  float fire=(melt*2.3+veins*2.8+wall*.54)*opened*heat;
  base+=tint*fire+(ice?vec3(.13,.52,1.):vec3(1.,.61,.22))*pow(max(0.,fire-.84),2.)*.43;
  float shock=arc+rough*.09-front;
  float wave=exp(-abs(shock)*58.)+.31*exp(-abs(shock+.084)*43.);
  base+=mix(tint,vec3(1.),.45)*wave*exp(-age*.8)*min(1.,scale*5.);
  base+=vec3(1.,.76,.41)*4.*exp(-d*d*1.7-age*10.);
  return base;
}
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
    float detail=field(p*71.+f*3.);
    vec3 albedo;
    vec3 emission=vec3(0.);
    float spec=0.,sun=1.;
    if(kind<1.5){
      // Wind-bent cloud belts and vortices.
      float y=p.y+.037*(h-.5)+.021*(f-.5);
      float vortex=length((p-vec3(.3,-.23,.926))*vec3(2.6,5.2,2.6));
      y+=.046*sin(vortex*25.+f*3.)*exp(-vortex*2.7);
      float stripe=field(vec3(y*37.,y*8.,seed));
      float wisps=field(vec3(y*126.,p.x*3.,seed));
      albedo=mix(hue*.25,hue+.42,smoothstep(.06,.96,stripe*.67+h*.18+wisps*.34));
      albedo*=.85+.3*detail;
      if(chronology.z>.5){
        vec3 N=normalize(vec3(.41,1.,.39));
        float t=-dot(N,n)/(dot(L,N)+.00001);
        float ring=length(n+L*t);
        if(t>0.&&ring>1.32&&ring<2.19)
          sun=1.-.56*smoothstep(.02,.04,abs(ring-1.86));
      }
    }else if(kind<2.5){
      float height=.71*h+.25*f+.04*detail;
      float land=smoothstep(.512,.519,height);
      vec3 water=mix(vec3(.003,.016,.086),hue*.86,smoothstep(.34,.516,height));
      water+=vec3(.0,.32,.24)*smoothstep(.484,.517,height);
      vec3 terrain=mix(vec3(.018,.092,.035),vec3(.38,.24,.112),smoothstep(.33,.75,f));
      terrain*=.64+.68*detail;
      terrain=mix(terrain,vec3(.86,.9,.94),smoothstep(.705,.765,height+detail*.06));
      albedo=mix(water,terrain,land);
      albedo=mix(albedo,vec3(.9,.96,1.),smoothstep(.78,.91,abs(p.y)+.14*f));
      vec3 wind=p*7.2+vec3(epoch*.037,0.,0.)+f*.88;
      float cloud=fbm(wind)+.09*(detail-.5);
      float wisps=field(wind*6.+detail);
      float cover=smoothstep(.525,.697,cloud+.053*(wisps-.5))*.91;
      albedo*=1.-.37*smoothstep(.51,.68,fbm(wind+.14));
      albedo=mix(albedo,vec3(.97,.97,1.),cover);
      spec=pow(max(0.,dot(reflect(-L,n),v)),96.)*(1.-land)*(1.-cover);
      float cities=smoothstep(.73,.91,field(p*197.))*smoothstep(.52,.69,f);
      emission=vec3(1.,.48,.13)*cities*land*(1.-day)*(1.-cover)*(1.-smoothstep(.52,.64,height));
    }else if(kind>3.5){
      float ridge=abs(f-.51+.09*(detail-.5)+.11*(h-.5));
      if(kind<4.5){
        albedo=vec3(.13,.089,.078)*(.18+detail);
        float fire=1.-smoothstep(.007,.045,ridge);
        fire*=smoothstep(.30,.56,h);
        emission=vec3(1.,.091,.007)*(fire+smoothstep(.59,.76,h)*.72)*(.55+detail);
        emission+=vec3(1.,.44,.047)*fire*fire*detail;
      }else{
        albedo=mix(vec3(.052,.23,.43),vec3(.91,.97,1.),smoothstep(.015,.26,ridge+h*.16));
        albedo*=.75+.38*detail;
        spec=pow(max(0.,dot(reflect(-L,n),v)),32.)*.52;
      }
    }else{
      albedo=hue*max(.12,h*.85+f*.92-.25);
      albedo*=.57+.81*detail;
    }
    vec3 air=kind<2.5?mix(hue,vec3(.24,.63,1.),.42):hue*(kind>3.5?.58:.16);
    col=albedo*(.019+1.11*max(0.,mu)*sun)+.8*spec*day+emission;
    col+=air*(.10+1.05*day)*pow(rim,3.4);
    col+=air*.15*exp(-mu*mu*43.);
    // Older scars are recorded in the rotating crust frame. Use a single
    // texture row per instance to avoid exhausting vertex attributes.
    if(strikeB.w>0.){
      for(int j=0;j<14;j++){
        vec4 scar=texelFetch(scarLog,ivec2(j,int(scarRow+.5)),0);
        float width=length(scar.xyz);
        if(width<.0001)break;
        vec3 axis=scar.xyz/width;
        if(dot(axis,p)<cos(min(3.14,width*1.48)))continue;
        float age=epoch-scar.w;
        float d=length(p-axis)/width+(field(p*31.)-.5)*.17;
        float hot=exp(-age/3.8);
        vec3 tint=kind<1.5||kind>4.5?vec3(.18,.62,1.):vec3(1.,.17,.019);
        float fade=kind<1.5?hot:1.;
        col=mix(col,vec3(.041,.023,.023)+tint*hot*(.33+detail),fade*(1.-smoothstep(.72,1.03,d)));
        col+=tint*hot*1.9*exp(-abs(d-.9)*19.);
      }
    }
    col=impact(col,strikeA,chronology.x,n,p,kind,mu);
    col=impact(col,strikeB,chronology.y,n,p,kind,mu);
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

const atmo=inputs+`
void main(){
  vec3 n=normalize(local);
  float edge=abs(dot(normalize(eye),n));
  float solar=smoothstep(-.48,.65,dot(n,normalize(source.xyz)));
  vec3 c=mix(hue,vec3(1.),.32*solar);
  // The opaque planet masks the far hemisphere through the depth buffer.
  float a=exp(-22.*max(.0,.43-edge))*(.06+.94*solar);
  gl_FragColor=vec4(c,a);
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
  const small=layer(new T.SphereGeometry(1,12,8),sphere,{WORLD:1});
  const large=layer(new T.SphereGeometry(1,144,92),sphere,{WORLD:1});
  const air=layer(new T.SphereGeometry(1,128,80),atmo,{},true,1);
  air.material.side=T.BackSide;air.material.blending=T.AdditiveBlending;
  const rings=layer(new T.PlaneGeometry(4.4,4.4),bands,{BAND:1},true,2);
  rings.material.side=T.DoubleSide;rings.material.forceSinglePass=true;
  const halos=layer(new T.PlaneGeometry(14,14),glow,{BILLBOARD:1},true,1);
  const holes=layer(new T.PlaneGeometry(13,13),horizon,{BILLBOARD:1},true,1);
  // The event horizon writes depth so background dust can't cover it.
  holes.material.depthWrite=true;
  const sources=[],L=new T.Vector3(),matrix=new T.Matrix4();
  const colors=[0xffae56,0x72caff,0xff693a,0xffecbf,0xb3a1ff,0xff99b1].map(h=>new T.Color(h));
  const giants=[0xf5ae68,0x7bb8fa,0xd48474,0x71dadc,0xbaa3ff].map(h=>new T.Color(h));
  const horizonBlue=new T.Color(0x59acff),horizonRed=new T.Color(0xff5320);
  const sea=new T.Color(0x2588b6),stone=new T.Color(0xa59787);
  const crust=[null,null,sea,stone,new T.Color(0xff5921),new T.Color(0x84e9fb)];
  const surface=new Map([['gas',1],['ocean',2],['stone',3],['lava',4],['ice',5]]);
  function reserve(l,n){
    if(l.mesh&&l.mesh.instanceMatrix.count>=n){l.mesh.count=0;return;}
    if(l.mesh){scene.remove(l.mesh);l.mesh.dispose();l.geometry.dispose();}
    const cap=T.MathUtils.ceilPowerOfTwo(Math.max(32,n));
    const attr=size=>new T.InstancedBufferAttribute(new Float32Array(cap*size),size).setUsage(T.DynamicDrawUsage);
    l.light=attr(4);l.color=attr(3);
    l.geometry.setAttribute('illumination',l.light);
    l.geometry.setAttribute('pigment',l.color);
    if(l===small||l===large){
      l.log?.dispose();
      l.log=new T.DataTexture(new Float32Array(14*cap*4),14,cap,T.RGBAFormat,T.FloatType);
      l.material.uniforms.scarLog={value:l.log};
      l.a=attr(4);l.b=attr(4);l.ages=attr(3);
      l.geometry.setAttribute('basinA',l.a);
      l.geometry.setAttribute('basinB',l.b);
      l.geometry.setAttribute('ages',l.ages);
    }
    const m=l.mesh=new T.InstancedMesh(l.geometry,l.material,cap);
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    m.frustumCulled=false;m.renderOrder=l.order;m.count=0;
    scene.add(m);
  }
  function basin(attr,i,hit,spin){
    if(!hit){attr.setXYZW(i,0,0,0,0);return 0;}
    // Inverse of the geology transform, relative to the contact epoch.
    const age=epoch.value-hit.at,a=age*spin,c=Math.cos(a),s=Math.sin(a);
    attr.setXYZW(i,hit.x*c+hit.z*s,hit.y,hit.z*c-hit.x*s,2*Math.sin(hit.size*.5));
    return age;
  }
  function emit(l,b,r,color,id,ringed=false){
    const i=l.mesh.count++;
    matrix.makeScale(r,r,r).setPosition(b.x,b.y,b.z);
    l.mesh.setMatrixAt(i,matrix);
    const seed=(b.id*.61803398875%1)*.99;
    l.light.setXYZW(i,L.x,L.y,L.z,id+seed);
    l.color.setXYZ(i,color.r,color.g,color.b);
    if(l.ages){
      const spin=.06+.003*seed*43,scars=b.scars;
      const first=basin(l.a,i,scars?.[scars.length-2],spin);
      const last=basin(l.b,i,scars?.[scars.length-1],spin);
      if(scars?.length>1){
        const data=l.log.image.data;
        let k=i*56;
        for(let j=scars.length-3;j>=0&&k<(i+1)*56;j--){
          const hit=scars[j],angle=hit.at*spin+seed*43;
          const c=Math.cos(angle),s=Math.sin(angle);
          data[k++]=(hit.x*c-hit.z*s)*hit.size;
          data[k++]=hit.y*hit.size;
          data[k++]=(hit.z*c+hit.x*s)*hit.size;
          data[k++]=hit.at;
        }
        if(k<(i+1)*56)data.fill(0,k,k+4);
      }
      l.ages.setXYZ(i,first,last,ringed?1:b.kind==='rock'?-1:0);
    }
  }
  function update(bodies,time,camera){
    epoch.value=time;
    for(const l of layers)reserve(l,bodies.length);
    sources.length=0;
    for(const b of bodies)if(b.kind==='star')sources.push(b);
    const pos=camera.position,project=1/camera.projectionMatrix.elements[5];
    for(const b of bodies){
      if(b.shard)continue;
      const dist=Math.sqrt((b.x-pos.x)**2+(b.y-pos.y)**2+(b.z-pos.z)**2);
      const units=dist*project;
      const r=Math.max(b.r,units*(b.kind==='star'?.008:b.kind==='rock'?.0014:.0036));
      L.set(-.89,.54,.29).normalize();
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
      const type=surface.get(b.surface)??(giant?1:b.kind==='planet'?2:3);
      const c=crust[type]||giants[b.id%giants.length];
      const ringed=type===1&&(b.surface==='gas'||b.id%2===0);
      emit(layer,b,r,c,type,ringed);
      if(b.kind==='planet'&&layer===large)emit(air,b,r*1.106,type===4?horizonRed:horizonBlue,type);
      if(ringed)emit(rings,b,r,c,type);
    }
    for(const l of layers){
      l.mesh.visible=l.mesh.count>0;
      if(l.mesh.visible)l.light.needsUpdate=l.color.needsUpdate=l.mesh.instanceMatrix.needsUpdate=true;
      if(l.log)l.log.needsUpdate=true;
      if(l.mesh.visible&&l.ages)l.a.needsUpdate=l.b.needsUpdate=l.ages.needsUpdate=true;
    }
  }
  function dispose(){
    for(const l of layers){
      if(l.mesh){scene.remove(l.mesh);l.mesh.dispose();}
      l.log?.dispose();l.geometry.dispose();l.material.dispose();
    }
  }
  return {update,dispose};
}
