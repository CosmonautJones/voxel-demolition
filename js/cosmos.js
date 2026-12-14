// Miniature orbital sandbox. Distances and times are in game units.
// Planet motion follows the same softened central field as ejected fragments.
import {createSwarm} from './swarm.js';
import * as T from 'three';
import {renderer} from './render.js';
import {audioInit,tone} from './audio.js';

const V=T.Vector3,TAU=Math.PI*2,clamp=T.MathUtils.clamp,limit=12000;
const worlds=[
  // name, orbital radius, phase, size, ocean / rock, highland, atmosphere, type
  ['Helion',0,0,5.6,0xff4515,0xffdd75,0xff9f48,0],
  ['Cinder',11,2.67,1.75,0x4d2221,0xff733d,0xff7638,1],
  ['Aster',18,5.4,2.95,0x351748,0xfa8aa1,0xfa79ff,1],
  ['Vesper',26,.27,4.65,0x915946,0xffdfa2,0xffc386,3],
  ['Pelagos',33,2.06,5.05,0x064abf,0x5ec985,0x50cbff,2],
  ['Thule',40,3.38,3.35,0x3068cd,0x96fffc,0x8ddfff,1],
  ['Nix',47,5.32,3.7,0x372b82,0xac78ff,0xa592ff,3]
];
// Each destination has a different star, orbit orientation, palette and terrain.
const systems=[
  {name:'Helion',mass:670,sector:[-.55,.28],tint:0xffc583,data:worlds},
  {name:'Borealis',mass:1050,sector:[.38,.48],tint:0x82edff,data:[
    ['Borealis',0,0,4.4,0x0967ff,0xa8efff,0x3cbbff,0],
    ['Shard',10,4.1,2.2,0x2767a2,0xdffffa,0xa8feff,1],
    ['Firn',17,1.95,3.8,0x041843,0x53fff9,0x5aabff,2],
    ['Oriel',25,3.33,4.7,0x137ae3,0xf6faff,0x98eeff,3],
    ['Brume',32,6.22,3.2,0x291566,0xffdfff,0xa882ff,1],
    ['Polar',40,5.17,5.6,0x05224c,0x7af5e1,0x41beff,3],
    ['Lyre',48,.65,3.6,0x1d2751,0xd6e5f4,0x738eff,1]
  ]},
  {name:'Pyra',mass:880,sector:[.61,-.23],tint:0xff7454,data:[
    ['Pyra',0,0,7.2,0x960812,0xff7d26,0xff330d,0],
    ['Slag',12,3.74,2.5,0x1b110b,0x94522b,0xff500b,4],
    ['Crown',20,.1,4.3,0x62141c,0xf89b47,0xff7635,3],
    ['Amaranth',26,5,3.3,0x4a1238,0xfe7b6a,0xff3e57,3],
    ['Char',32,2.46,4.5,0x0d0c16,0x723436,0xff4f00,4],
    ['Scoria',40,1.3,3.4,0x692120,0xffb432,0xf4b540,1],
    ['Jasper',49,3.5,5.5,0x361625,0xd28c65,0xd74642,4]
  ]},
  {name:'Viridia',mass:460,sector:[-.35,-.45],tint:0x77ffd0,data:[
    ['Viridia',0,0,4.9,0x09827d,0xc6ffdb,0x80ffbf,0],
    ['Mist',11,1.03,2,0x1362ab,0x7affde,0x83eec2,2],
    ['Moss',18,3.28,4.1,0x07344d,0x4fbf40,0x91efff,2],
    ['Thalassa',25,6.1,5,0x137375,0xa7ff90,0x00c8f7,3],
    ['Caldera',34,5.3,4.2,0x121430,0x6b3175,0xff5575,4],
    ['Eden',41,.9,5.3,0x063485,0x57c157,0x49defd,2],
    ['Hush',48,2.7,3.8,0x2e437a,0xcbbaff,0xb29bff,1]
  ]}
];
const noise=`
float hash(vec3 p){
  p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);
}
float n(vec3 p){
  vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  vec2 q=vec2(0.,1.);
  return mix(mix(mix(hash(i),hash(i+q.yxx),f.x),mix(hash(i+q.xyx),hash(i+q.yyx),f.x),f.y),
             mix(mix(hash(i+q.xxy),hash(i+q.yxy),f.x),mix(hash(i+q.xyy),hash(i+q.yyy),f.x),f.y),f.z);
}
float fbm(vec3 p){return n(p)*.54+n(p*2.07)*.27+n(p*4.31)*.13+n(p*9.12)*.06;}
`;
const vertexShader=`
varying vec3 local,world,norm;
void main(){
  local=position;
  world=(modelMatrix*vec4(position,1.)).xyz;
  norm=normalize(mat3(modelMatrix)*normal);
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;
// Each impact stores its rotating surface normal and onset time.
const craterVertex=`
uniform vec4 strikes[2];
uniform float clock,kind;
varying vec3 local,world,norm;
void main(){
  local=position;
  float offset=0.;
  for(int i=0;i<2;i++){
    vec4 hit=strikes[i];
    if(hit.w<0.)continue;
    float d=length(position-hit.xyz);
    float age=max(0.,clock-hit.w);
    float solid=kind==3.?0.:1.;
    offset+=solid*smoothstep(0.,.27,age)*(.04*exp(-58.*abs(d-.36))-.11*(1.-smoothstep(.04,.36,d)));
    offset+=.033*exp(-18.*abs(d-age*1.8)-age);
  }
  world=(modelMatrix*vec4(position*(1.+offset),1.)).xyz;
  norm=normalize(mat3(modelMatrix)*normal);
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;
const surface=noise+`
varying vec3 local,world,norm;
uniform vec3 base,high,air,starlight;
uniform vec4 strikes[2];
uniform float kind,clock,irradiance;
void main(){
  vec3 u=normalize(local),N=normalize(norm),E=normalize(cameraPosition-world);
  float edge=1.-clamp(dot(N,E),0.,1.);
  float hue=fbm(u*4.1);
  vec3 c;
  if(kind<.5){
    float gas=fbm(u*10.+hue*4.+clock*.19);
    c=mix(base*1.5,high*3.4,smoothstep(.19,.76,gas)) + pow(edge,2.)*air*1.6;
  }else{
    vec3 L=normalize(-world);
    float day=max(0.,dot(N,L));
    float g=fbm(u*24.+hue*5.);
    float h=hue*.79+g*.21;
    c=mix(base,high,smoothstep(.29,.74,h));
    if(kind>3.5){
      float fissure=1.-smoothstep(.009,.04,abs(fbm(u*6.+hue*2.)-.47));
      c*=.13+day*.8;
      c+=vec3(3.8,.38,.018)*fissure*(.47+.5*g+.12*sin(clock*2.+u.y*20.));
    }else if(kind>2.5){
      float belts=fbm(vec3(u.y*19.+g*1.3,hue,1.));
      c=mix(base,high,smoothstep(.27,.69,belts))* (.83+.22*sin(u.y*164.+g*6.));
    }else if(kind>1.5){
      float land=smoothstep(.50,.525,h);
      c=mix(base*(.3+g),mix(high,vec3(.54,.38,.14),smoothstep(.49,.72,h)),land);
      float storms=fbm(u*6.8+g*.95+vec3(clock*.013,0.,0.));
      c=mix(c,vec3(.92,.94,1.),max(smoothstep(.53,.69,storms),smoothstep(.8,.93,abs(u.y)+.06*g)));
      c+=pow(max(0.,dot(reflect(-L,N),E)),60.)*(1.-land)*.66;
    }else c*=.68+g*.64;
    if(kind<3.5)c*=.095+1.42*day*starlight;
    if(kind>1.5 && kind<2.5){
      float night=1.-smoothstep(-.18,.08,dot(N,L));
      float towns=step(.87,hash(floor(u*235.)))*smoothstep(.53,.6,h)*smoothstep(.46,.65,g);
      c+=vec3(1.,.52,.16)*towns*night;
    }
    c+=air*pow(edge,3.)*(.38+2.*day);
    if(irradiance>0.){
      // Heat moves from the substellar point around the limb. The front
      // follows the incident light while the old crust scars rotate away.
      float front=dot(N,L)+.26*(g-.5)-1.+2.2*irradiance;
      float fissure=1.-smoothstep(.005,.044,abs(h-.53));
      c+=vec3(.09,.48,1.7)*pow(day,12.)*(2.+sin(clock*23.));
      c+=vec3(.38,1.45,2.2)*exp(-21.*abs(front));
      c+=vec3(2.7,.34,.045)*smoothstep(0.,.25,front)*(.15+fissure);
    }
    for(int i=0;i<2;i++){
      vec4 hit=strikes[i];
      if(hit.w<0.)continue;
      float age=max(0.,clock-hit.w);
      vec3 axis=normalize(cross(hit.xyz,abs(hit.y)>.93?vec3(1.,0.,0.):vec3(0.,1.,0.)));
      vec2 xy=vec2(dot(u,axis),dot(u,cross(hit.xyz,axis)));
      float a=atan(xy.y,xy.x);
      float arc=acos(clamp(dot(u,hit.xyz),-1.,1.));
      float d=arc+.18*(g-.5)+.035*sin(a*9.+hue*6.);
      float front=age*1.81;
      float wave=exp(-31.*abs(d-front))+.46*exp(-60.*abs(d-.83*front));
      bool gas=kind==3.,ocean=kind==2.&&h<.51,ice=air.b>.85&&kind==1.&&base.b>base.r*2.;
      vec3 hot=gas?air*1.7+vec3(.24):ocean||ice?vec3(.23,1.2,2.7):vec3(3.2,.44,.043);
      float fall=1.-smoothstep(.27,.85,d);
      float heat=exp(-age*(ocean?1.6:gas?.92:.32));
      if(gas){
        float spin=a+d*14.-age*2.1/(1.+d*7.);
        float storm=sin(spin*3.+5.*g)*.32+.41+.29*sin(spin*6.+hue*6.);
        c=mix(c,mix(base*.1,high*1.4,storm)*(.23+day),fall*(.43+.56*heat));
        c+=hot*heat*fall*storm;
      }else{
        float bowl=1.-smoothstep(.28,.37,d);
        float rim=exp(-47.*abs(d-.35));
        float vein=abs(sin(a*8.+g*2.7+sin(a*23.)*1.5));
        float cracks=(1.-smoothstep(.02,.13,vein))*smoothstep(.21,.43,d)*fall;
        float lava=1.-smoothstep(.007,.053,abs(g-.48));
        c*=1.-bowl*smoothstep(0.,.17,age)*(ocean?.48:.88);
        c+=high*rim*.21*day+hot*(heat+.06)*(rim+cracks*2.+bowl*(.17+lava));
        c+=hot*exp(-age*7.-arc*4.)*3.;
      }
      c+=hot*wave*exp(-age*.93)*(1.45+g);
    }
  }
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`;
const sky=noise+`
varying vec3 local;
uniform vec3 haze;
void main(){
  vec3 d=normalize(local);
  float f=fbm(d*4.);
  float ridge=d.y-.26*d.x+.27+.28*(f-.5);
  float lane=exp(-abs(ridge)*5.);
  float gas=fbm(d*11.+2.2*f);
  vec3 nebula=mix(vec3(.21,.047,.20),vec3(.028,.139,.33),smoothstep(-.48,.55,d.x+.4*f));
  vec3 c=vec3(.002,.003,.012)+nebula*haze*(.06+lane*pow(gas,3.)*3.5);
  c+=vec3(.18,.23,.34)*pow(lane,3.)*smoothstep(.36,.7,gas);
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`;

// The galaxy chart uses one additive point draw. Particle radii follow
// logarithmic arms, with a denser core and a raised dust lane.
function galaxyChart(texture,random){
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,16);
  camera.position.z=6;
  scene.background=new T.Color(0x030511);
  const sunset=new T.Color(0xff9f74),geometry=new T.BufferGeometry(),xyz=[],colors=[],sizes=[],tint=new T.Color();
  for(let i=0;i<63000;i++){
    const core=i<11000;
    const r=core?random()**1.6*.28:.08+.98*random()**.9;
    const fuzz=random()+random()+random()-1.5;
    const angle=(i%4)*Math.PI*.5+Math.log(r+.1)*3.8+fuzz*(.28+.2/(r+.1));
    const x=Math.cos(angle)*r,z=Math.sin(angle)*r;
    const y=(random()+random()-1)*(core?.16:.014+.12*(1.-r)**2);
    xyz.push(x+.095*z,y+z*.65+x*.20,z);
    tint.setHex(core?0xffdbae:i%4===1?0x88dfff:i%4===2?0xf8a7dd:0x9294ff);
    tint.lerp(sunset,Math.max(0,1-r*2.4));
    tint.multiplyScalar((.18+random()*.81)*(1.14-r*.63));
    colors.push(tint.r,tint.g,tint.b);
    sizes.push(random()<.13?6+random()*30:1+random()**4*5.5);
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geometry.setAttribute('tint',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('extent',new T.Float32BufferAttribute(sizes,1));
  const time={value:0},scale={value:1};
  const points=new T.Points(geometry,new T.ShaderMaterial({
    uniforms:{time,scale},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`attribute vec3 tint;attribute float extent;uniform float scale,time;
    varying vec4 col;
    void main(){
      float cloud=step(6.,extent);
      float pulse=.86+.14*sin(time*1.6+position.z*260.);
      col=vec4(tint,pulse*mix(.83,.047,cloud));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      gl_PointSize=max(1.,extent*scale);
    }`,
    fragmentShader:`varying vec4 col;
    void main(){
      float d=length(gl_PointCoord-.5)*2.;
      if(d>1.)discard;
      gl_FragColor=vec4(col.rgb,col.a*exp(-3.7*d*d));
    }`
  }));
  scene.add(points);
  const core=new T.Sprite(new T.SpriteMaterial({map:texture,color:0xffb683,blending:T.AdditiveBlending,transparent:true,depthWrite:false}));
  core.scale.setScalar(.55);scene.add(core);
  return {scene,draw(now){
    const aspect=innerWidth/innerHeight,portrait=aspect<.9;
    const w=portrait?1.1:Math.max(1.15,aspect*.79);
    const h=w/aspect;
    camera.left=-w;camera.right=w;camera.bottom=-h;camera.top=h;camera.updateProjectionMatrix();
    time.value=now*.001;scale.value=clamp(renderer.domElement.width/(1000*w),.65,2.5);
    points.scale.y=portrait?1.65:1;
    renderer.clear();renderer.render(scene,camera);
  }};
}

export function openCosmos(onExit,relay,session){
  if(document.getElementById('cosmos'))return;
  const panel=document.createElement('section');
  panel.id='cosmos';
  panel.innerHTML=`
    <div id="cosmosField"></div>
    <header><div><b>COSMOS</b><span id="cosmosCount"></span></div>
      <nav><button id="cosmosGalaxy" title="Galaxy map (G)" aria-pressed="false">Galaxy</button><button id="cosmosSlow">Slow</button><button id="cosmosReset">Reset</button><button id="cosmosExit">Menu</button></nav>
    </header>
    <div id="cosmosCatalog" hidden aria-label="Choose a system">
      ${systems.map(({name},i)=>'<button id="cosmosSystem'+i+'">'+name+'<span></span></button>').join('')}
      <div>Choose a system to travel</div>
    </div>
    <output id="cosmosEvent"></output>
    <footer>
      <div id="cosmosFlux" hidden><span>Dyson swarm</span><i></i><span></span></div>
      <button id="cosmosRelay" hidden>Route to Storm</button><div id="cosmosHelp">Tap a world to strike · Drag to orbit · Scroll or pinch to zoom</div>
      <nav>${['Rupture','Singularity','Nova','Dyson'].map((v,i)=>'<button id="cosmosPower'+i+'"><small>'+(i+1)+'</small>'+v+'</button>').join('')}
        <button id="cosmosFocus" title="Cycle camera (F)">Focus</button>
      </nav>
    </footer>`;
  document.body.append(panel);
  const $=id=>panel.querySelector('#cosmos'+id),field=$('Field');
  const abort=new AbortController(),on=(el,type,fn)=>el.addEventListener(type,fn,{capture:true,signal:abort.signal});
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(46,1,.05,650);
  const add=o=>{scene.add(o);return o};
  const sphere=new T.SphereGeometry(1,72,48);
  const planetMesh=new T.SphereGeometry(1,192,128);
  const clock={value:0},haze={value:new T.Color(1,1,1)},starlight={value:new T.Color(1,1,1)};
  let destination=0,mu=systems[0].mass,chart=false,arrival=0;
  const visits=session.visits??=new Map(),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const backdrop=add(new T.Mesh(sphere,new T.ShaderMaterial({vertexShader,fragmentShader:sky,uniforms:{haze},side:T.BackSide,depthWrite:false})));
  backdrop.scale.setScalar(430);backdrop.renderOrder=-5;
  const stars=new T.BufferGeometry(),points=[],hues=[],temp=new V(),color=new T.Color();
  let seed=7745;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let j=0;j<11000;j++){
    const a=random()*TAU,y=random()*2-1,r=Math.sqrt(1-y*y);
    const x=r*Math.cos(a),z=r*Math.sin(a);
    temp.set(x,j<4500?x*.26-.26+y*.17:y,z).normalize().multiplyScalar(285+random()*100);
    points.push(temp.x,temp.y,temp.z);
    color.setHex([0xd3eaff,0x97b9ff,0xffddad][j%3]).multiplyScalar(.08+random()**4*.92);
    hues.push(color.r,color.g,color.b);
  }
  stars.setAttribute('position',new T.Float32BufferAttribute(points,3));
  stars.setAttribute('color',new T.Float32BufferAttribute(hues,3));
  const skyDots=add(new T.Points(stars,new T.PointsMaterial({size:1.5,sizeAttenuation:false,vertexColors:true,opacity:.84,transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false})));
  const map=document.createElement('canvas');map.width=map.height=256;
  const ctx=map.getContext('2d'),gradient=ctx.createRadialGradient(128,128,0,128,128,128);
  for(const [k,v] of [[0,1],[.18,.91],[.23,.48],[.37,.16],[.7,.036],[1,0]])gradient.addColorStop(k,'rgba(255,255,255,'+v+')');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,256,256);
  const texture=new T.CanvasTexture(map);
  function flare(tint){
    return add(new T.Sprite(new T.SpriteMaterial({map:texture,color:tint,blending:T.AdditiveBlending,transparent:true,depthWrite:false,toneMapped:false})));
  }
  const bodies=worlds.map(([name,orbit,phase,r,base,high,air,kind],index)=>{
    const mat=new T.ShaderMaterial({vertexShader:craterVertex,fragmentShader:surface,uniforms:{
      base:{value:new T.Color(base)},high:{value:new T.Color(high)},air:{value:new T.Color(air)},
      kind:{value:kind},clock,starlight,irradiance:{value:0},strikes:{value:[new T.Vector4(0,0,0,-1),new T.Vector4(0,0,0,-1)]}
    }});
    const mesh=add(new T.Mesh(planetMesh,mat));mesh.scale.setScalar(r);
    const halo=flare(air);halo.scale.setScalar(r*(index?5:7));halo.material.opacity=index ? .28 : 1;
    const tilt=Math.sin(index*1.7)*.14;
    const coords=a=>new V(Math.cos(a),Math.sin(a)*Math.sin(tilt),Math.sin(a)*Math.cos(tilt));
    let track;
    if(orbit){
      const g=new T.BufferGeometry().setFromPoints(Array.from({length:192},(_,i)=>coords(i*TAU/192).multiplyScalar(orbit)));
      track=add(new T.LineLoop(g,new T.LineBasicMaterial({color:0x99d9ff,transparent:true,opacity:.17,depthWrite:false})));
    }
    if(index===3){
      const disk=new T.Mesh(new T.RingGeometry(1.19,2,144),new T.ShaderMaterial({
        vertexShader,side:T.DoubleSide,transparent:true,depthWrite:false,
        fragmentShader:`varying vec3 local;void main(){
          float r=length(local);
          float band=.48+.27*sin(96.*r)+.19*sin(247.*r);
          if(abs(r-1.7)<.045||abs(r-1.42)<.015)discard;
          gl_FragColor=vec4(mix(vec3(.78,.65,.57),vec3(1.,.91,.72),band),band*(r>1.83?.35:1.));
        }`
      }));
      disk.rotation.x=1.18;mesh.add(disk);
    }
    return {name,orbit,phase,r,base,high,air,index,mesh,halo,coords,track,p:mesh.position,v:new V()};
  });
  const satellites=[2,4,5,6].map((host,i)=>{
    const m=add(new T.Mesh(new T.IcosahedronGeometry(1,2),new T.MeshStandardMaterial({
      color:[0xd5c5a1,0xa8afb7,0xffd3ab,0x7786b5][i],flatShading:true,roughness:.81})));
    return {host:bodies[host],m,tilt:.28+i*.51};
  });
  // One expanding front drives both the shell shader and the time of impact.
  const waveAlpha={value:0};
  const wave=add(new T.Mesh(sphere,new T.ShaderMaterial({
    vertexShader,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{alpha:waveAlpha},fragmentShader:noise+`
      varying vec3 local,world,norm;
      uniform float alpha;
      void main(){
        float rim=1.-abs(dot(normalize(cameraPosition-world),normalize(norm)));
        float ejecta=fbm(local*9.);
        vec3 tint=mix(vec3(.25,.49,1.),vec3(1.,.32,.09),ejecta);
        gl_FragColor=vec4(tint,alpha*(.05+pow(rim,3.)*2.6)*(.35+ejecta));
      }`
  })));
  let novaAge=-1;
  const star=bodies[0],starLight=add(new T.PointLight(0xffd38c,830,0,1.65));
  function evolveStar(dt){
    if(novaAge<0)return;
    novaAge+=dt;
    const radius=star.r+novaAge*27;
    wave.visible=radius<80;wave.scale.setScalar(radius);
    waveAlpha.value=Math.max(0,1-radius/80);
    const flash=Math.exp(-novaAge*4.5);
    star.mesh.scale.setScalar(.92+star.r*flash);
    star.halo.scale.setScalar(13+flash*115);
    starLight.intensity=360+flash*9500;
    for(const b of bodies)if(b.live&&b.index&&b.p.length()-b.r<=radius){
      b.v.addScaledVector(temp.copy(b.p).normalize(),8);
      split(b);
    }
  }
  add(new T.HemisphereLight(0xaccbff,0x342750,.85));
  const pieces=add(new T.InstancedMesh(new T.IcosahedronGeometry(.61,0),new T.MeshStandardMaterial({roughness:.86,flatShading:true}),limit));
  pieces.frustumCulled=false;pieces.instanceMatrix.setUsage(T.DynamicDrawUsage);
  let debris=[];
  const dummy=new T.Object3D(),focus=new V(),ray=new T.Raycaster();
  // A shared spray of hot dust. Projection scales every grain by its
  // distance to the lens. The shock travels in the local tangent frame.
  const dust=new T.BufferGeometry(),grain=[];
  for(let i=0;i<3200;i++)grain.push(random()*TAU,random(),random());
  dust.setAttribute('position',new T.Float32BufferAttribute(grain,3));
  const ripples=Array.from({length:10},()=>{
    const m=add(new T.Points(dust,new T.ShaderMaterial({
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      uniforms:{age:{value:0},radius:{value:0},pulse:{value:0},height:{value:0},tint:{value:new T.Color()}},
      vertexShader:`
        uniform float age,radius,pulse,height;
        varying vec2 glow;
        void main(){
          float a=position.x,k=position.y,q=position.z;
          vec2 axis=vec2(cos(a),sin(a));
          float jet=.58+.32*sin(17.*a)+.18*sin(33.*a);
          float t=age*(.34+q*1.3);
          float r=.04+t*(.58+jet*q);
          vec3 v=vec3(axis*r,t*(1.-k*k)*1.4-t*t*.32);
          if(pulse>0.){
            float z=k*2.-1.;
            v=vec3(axis*sqrt(1.-z*z),z)*(.38+t*(1.+jet));
          }
          if(k<.22)v=vec3(axis*(.07+sqrt(age)*(1.26+q*.22)),(q-.5)*age*.15);
          vec4 eye=modelViewMatrix*vec4(v*radius,1.);
          gl_Position=projectionMatrix*eye;
          float mist=step(.72,q);
          gl_PointSize=clamp((.013+.13*mist)*radius*height/max(.01,-eye.z),1.,138.);
          glow=vec2((1.-smoothstep(.05,1.65,age))*(1.-.94*mist),q);
        }`,
      fragmentShader:`
        varying vec2 glow;
        uniform vec3 tint;
        void main(){
          vec2 p=gl_PointCoord*2.-1.;
          gl_FragColor=vec4(mix(tint,vec3(1.),glow.y*.48),glow.x*exp(-4.*dot(p,p)));
        }`
    })));
    m.frustumCulled=false;
    return {m,light:flare(0xffc772),age:2,origin:new V(),v:new V()};
  });
  const hole=add(new T.Mesh(sphere,new T.MeshBasicMaterial({color:0x020008})));
  const fieldGlow=flare(0xb797ff);fieldGlow.scale.setScalar(12);
  const disk=add(new T.Mesh(new T.TorusGeometry(1.65,.12,8,96),new T.MeshBasicMaterial({color:0xffe1f3,toneMapped:false})));
  let gravity=0,slot=0,selected=0,follow=0,zoom=1,yaw=0,pitch=.39,slow=false,frame,last=performance.now(),timer;
  const pointers=new Map();
  function tell(msg){
    $('Event').textContent=msg;
    clearTimeout(timer);timer=setTimeout(()=>$('Event').textContent='',2300);
  }
  function stats(){
    const count=bodies.filter(b=>b.index&&b.live).length;
    panel.dataset.worlds=count;
    if(!chart)$('Count').textContent=star.name+'  /  '+count+' of 6 worlds';
  }
  const collectors=createSwarm(scene,texture,clock),flux=$('Flux');
  let swarm=null;
  const relayButton=$('Relay');
  relayButton.onclick=()=>{
    if(chart||!swarm||swarm.energy!==1||swarm.firing)return;
    swarm.energy=0;
    cancelAnimationFrame(frame);pointers.clear();panel.hidden=true;
    relay(systems[destination].name,()=>{
      panel.hidden=false;last=performance.now();draw(last);
      tell('Link closed  /  Recharging');
    });
  };
  function activate(i){
    if(i===3){
      if(novaAge>=0){tell('Stellar remnant  /  Reset to rebuild');return;}
      if(!swarm){
        audioInit();tone('sine',72,570,1.46,.11);
        swarm={open:0,energy:0,target:0,firing:false};
        tell('Type II   /   Deploying 400 collectors');
      }
    }
    choose(i);
  }
  function updateSwarm(dt){
    if(!swarm)return;
    const s=swarm,b=bodies[s.target];
    s.open=Math.min(1,s.open+dt*.8);
    if(!b.live){s.target=0;s.firing=false;}
    if(!s.firing){
      s.energy=Math.min(1,s.energy+dt*s.open*.52);
      if(!s.target||s.energy<1)return;
      s.firing=true;tell('Stellar link   /   '+b.name);tone('triangle',96,345,.68,.091);
    }
    const before=s.energy;
    s.energy=Math.max(0,s.energy-dt/2.4);
    // Each third of the stored energy eats one crust layer. Depleted worlds
    // break earlier and the remaining charge stays in the orbital reservoir.
    if(Math.ceil(before*3)===Math.ceil(s.energy*3))return;
    b.v.addScaledVector(temp.copy(b.p).normalize(),.9);b.track.visible=false;
    if(--b.hp===0){
      split(b);s.firing=false;s.target=0;
      tone('sine',140,24,1.2,.32);tell(b.name+'   /   Core collapse');return;
    }
    const hit=b.p.clone().setLength(b.p.length()-b.r);
    burst(b,hit,false);tone('triangle',215,37,.55,.14);
  }
  function drawSwarm(){
    const target=swarm?.target?bodies[swarm.target]:null;
    for(const b of bodies)b.mesh.material.uniforms.irradiance.value=b===target&&swarm.firing?1-swarm.energy:0;
    collectors.draw(swarm,star,target);
    if(flux.hidden!==!swarm)flux.hidden=!swarm;
    const status=!swarm?'offline':swarm.firing?'routing':swarm.energy===1?'ready':'charging';
    if(panel.dataset.swarm!==status)panel.dataset.swarm=status;
    const hide=status!=='ready'||selected!==3;
    if(relayButton.hidden!==hide)relayButton.hidden=hide;
    if(!swarm)return;
    const label=target?target.name+' / '+(swarm.firing?'Link':'Queued'):'Dyson swarm';
    if(flux.firstChild.textContent!==label)flux.firstChild.textContent=label;
    const level=Math.floor(swarm.energy*100)+'%';
    if(level!==flux.lastChild.textContent){
      flux.lastChild.textContent=level;flux.style.setProperty('--flux',level);
    }
  }
  function choose(i){
    selected=i;
    for(let j=0;j<4;j++)$('Power'+j).setAttribute('aria-pressed',String(i===j));
    $('Help').textContent=['Strike a world three times to break it apart','Tap anywhere to open a gravity well','Tap a world to shatter it or ignite the star','Tap a planet to focus starlight or tap the star to auto-target'][i]+' · Drag to orbit · Scroll or pinch to zoom';
  }
  function reset(){
    novaAge=-1;wave.visible=false;swarm=null;drawSwarm();
    star.mesh.scale.setScalar(star.r);star.halo.scale.setScalar(star.r*7);
    star.mesh.material.uniforms.base.value.setHex(star.base);
    star.mesh.material.uniforms.high.value.setHex(star.high);
    starLight.color.setHex(systems[destination].tint);star.halo.material.color.setHex(star.air);starLight.intensity=830;
    zoom=1;yaw=0;pitch=.39;follow=gravity=clock.value=0;slow=false;focus.set(0,0,0);
    $('Slow').setAttribute('aria-pressed','false');$('Event').textContent='';
    panel.dataset.fragments='0';debris.length=pieces.count=0;slot=0;
    for(const fx of ripples){fx.age=2;fx.m.visible=fx.light.visible=false;}
    for(const b of bodies){
      b.live=b.mesh.visible=b.halo.visible=true;
      if(b.track)b.track.visible=true;
      b.mesh.rotation.y=b.phase;
      b.hp=3;b.load=0;b.incoming=null;for(const hit of b.mesh.material.uniforms.strikes.value)hit.w=-1;
      b.p.copy(b.coords(b.phase)).multiplyScalar(b.orbit);
      b.v.copy(b.coords(b.phase+Math.PI/2)).multiplyScalar(b.orbit?Math.sqrt(mu/b.orbit):0);
    }
    stats();choose(0);
  }
  // Inactive systems sleep. Keep their small physics snapshots and transfer
  // ownership of debris arrays rather than replicating thousands of meshes.
  let galaxy;
  function snapshot(){
    return {effects:ripples.map(f=>({age:f.age,origin:f.origin.clone(),v:f.v.clone(),size:f.size,large:f.large,rotation:f.m.quaternion.clone(),tint:f.light.material.color.clone()})),slot,debris,gravity,swarm,hole:hole.position.clone(),novaAge,time:clock.value,selected,slow,
      bodies:bodies.map(b=>({p:b.p.clone(),v:b.v.clone(),live:b.live,hp:b.hp,
        phase:b.mesh.rotation.y,track:b.track?.visible,load:b.load,strikes:b.mesh.material.uniforms.strikes.value.map(v=>v.clone())}))};
  }
  function restore(state){
    slot=state.slot;
    state.effects.forEach(({age,origin,v,size,large,rotation,tint},i)=>{
      const f=ripples[i];
      Object.assign(f,{age,origin,v,size,large});
      f.m.quaternion.copy(rotation);f.light.material.color.copy(tint);
    });
    debris=state.debris;gravity=state.gravity;swarm=state.swarm;hole.position.copy(state.hole);
    clock.value=state.time;novaAge=state.novaAge;slow=state.slow;
    $('Slow').setAttribute('aria-pressed',String(slow));
    choose(state.selected);
    for(const b of bodies){
      const saved=state.bodies[b.index],u=b.mesh.material.uniforms;
      b.p.copy(saved.p);b.v.copy(saved.v);b.hp=saved.hp;
      b.live=b.mesh.visible=b.halo.visible=saved.live;
      if(b.track)b.track.visible=saved.track;
      b.mesh.rotation.y=saved.phase;b.halo.position.copy(b.p);
      b.load=saved.load;u.strikes.value=saved.strikes;
    }
    if(novaAge>=0){remnant();evolveStar(0);}
    stats();
  }
  function remnant(){
    star.mesh.material.uniforms.base.value.setHex(0x3079ff);
    star.mesh.material.uniforms.high.value.setHex(0xedffff);
    starLight.color.setHex(0xadcaff);star.halo.material.color.setHex(0x84bdff);
  }
  function loadSystem(index){
    const system=systems[index];
    destination=index;mu=system.mass;
    panel.dataset.system=system.name;
    starlight.value.setHex(system.tint).lerp(color.setHex(0xffffff),.55);
    haze.value.setHex([0xffffff,0x67ffef,0xff7936,0x80ff9b][index]);
    backdrop.rotation.y=index*1.7;
    for(const b of bodies){
      const [name,orbit,phase,r,base,high,air,kind]=system.data[b.index],u=b.mesh.material.uniforms;
      Object.assign(b,{name,orbit,phase,r,base,high,air,kind});
      b.mesh.scale.setScalar(r);b.halo.scale.setScalar(r*(b.index?5:7));
      u.base.value.setHex(base);u.high.value.setHex(high);u.air.value.setHex(air);u.kind.value=kind;
      b.halo.material.color.setHex(air);
      if(b.track)b.track.scale.setScalar(orbit/worlds[b.index][1]);
    }
    debris=[];reset();
    const saved=visits.get(index);
    if(saved){restore(saved);visits.delete(index);}
  }
  function setChart(open){
    if(open===chart)return;
    chart=open;pointers.clear();clearTimeout(timer);$('Event').textContent='';
    panel.dataset.view=open?'galaxy':'system';
    $('Catalog').hidden=!open;
    $('Galaxy').textContent=open?'Return':'Galaxy';
    $('Galaxy').setAttribute('aria-pressed',String(open));
    if(!open){stats();return;}
    if(!galaxy)galaxy=galaxyChart(texture,random);
    let intact=0;
    systems.forEach((sys,i)=>{
      const state=i===destination?bodies:visits.get(i)?.bodies;
      const n=state?state.slice(1).filter(b=>b.live).length:6;
      intact+=n;
      const button=$('System'+i);
      button.setAttribute('aria-current',String(i===destination));
      button.querySelector('span').textContent=(i===destination?'Here   /   ':'')+(n?n+' of 6':'Remnant');
    });
    $('Count').textContent='4 systems   /   '+intact+' of 24 worlds';
  }
  function travel(index){
    if(!chart)return;
    audioInit();tone('sine',80,420,.54,.11);
    if(index!==destination){
      visits.set(destination,snapshot());
      loadSystem(index);
    }
    setChart(false);arrival=reduced?0:1;
    tell(star.name+'   /   '+(novaAge<0?'System approach':'Stellar remnant'));
  }
  systems.forEach((system,i)=>{
    const el=$('System'+i),[x,y]=system.sector;
    el.style.setProperty('--beacon','#'+system.tint.toString(16).padStart(6,'0'));
    el.style.setProperty('--sx',x);el.style.setProperty('--sy',y);
    el.onclick=()=>travel(i);
  });
  $('Galaxy').onclick=()=>setChart(!chart);
  function burst(b,hit,large){
    const f=ripples[slot++%ripples.length];
    const n=large?new V(0,1,0):hit.clone().sub(b.p).normalize();
    if(!large){
      const local=b.mesh.worldToLocal(hit.clone()).normalize();
      b.mesh.material.uniforms.strikes.value[2-b.hp].set(local.x,local.y,local.z,clock.value);
    }
    const ice=b.kind===1&&(b.base&255)>2*(b.base>>16);
    const hot=b.kind===3?b.air:b.kind===2||ice?0x78eaff:b.index?0xff8030:b.air;
    f.age=0;f.size=b.r*(large?2.2:.86);f.large=large;
    f.origin.copy(hit);f.v.copy(b.v);f.light.material.color.setHex(hot);
    f.m.quaternion.setFromUnitVectors(new V(0,0,1),n);
    const count=Math.round((large?1050:165)*(.55+b.r*.15));
    for(let i=0;i<count;i++){
      const axis=new V().randomDirection();
      if(!large){
        if(axis.dot(n)<0)axis.negate();
        axis.addScaledVector(n,.12).normalize();
      }
      const p=hit.clone().addScaledVector(axis,large?b.r*Math.cbrt(random()):b.r*.035);
      const size=b.r*(.012+random()**4*(large?.295:.097));
      const speed=b.r*((large?.72:.46)+random()**2*3.45)/(1+size/b.r*3);
      const v=b.v.clone().addScaledVector(axis,speed);
      const tint=new T.Color(i%5?b.high:hot).lerp(color.setHex(b.base),random()*.89);
      const chunk={p,v,tint,size,spin:random()*6,source:b.index,born:clock.value,heat:f.light.material.color.clone()};
      if(debris.length<limit)debris.push(chunk);else debris[(slot*1373+i)%limit]=chunk;
    }
  }
  function split(b){
    if(!b.live||!b.index)return;
    b.live=b.mesh.visible=b.halo.visible=b.track.visible=false;
    burst(b,b.p,true);stats();
    // Coast with the debris instead of teleporting back to system view.
    if(follow===b.index)tell(b.name+'   /   Debris drift');
  }
  function hitAt(x,y){
    audioInit();
    const mouse=new T.Vector2(x/innerWidth*2-1,1-y/innerHeight*2);
    ray.setFromCamera(mouse,cam);
    const hits=ray.intersectObjects(bodies.filter(b=>b.live).map(b=>b.mesh),false);
    let b=bodies.find(q=>q.mesh===hits[0]?.object);
    // Keep small distant targets hittable on a phone.
    if(!b){
      let best=21;
      for(const q of bodies)if(q.live){
        temp.copy(q.p).project(cam);
        const d=Math.hypot((temp.x-mouse.x)*innerWidth*.5,(temp.y-mouse.y)*innerHeight*.5);
        if(d<best&&temp.z<1){best=d;b=q;}
      }
    }
    if(selected===1){
      if(b)hole.position.copy(b.p);
      else ray.ray.at(cam.position.distanceTo(focus),hole.position);
      gravity=7;tone('sine',460,36,.96,.26);tell('Gravity well  /  7 s');return;
    }
    if(!b){tell('Aim at a world');return;}
    if(selected===3){
      if(!swarm){tell('Reset to rebuild the system');return;}
      if(swarm.firing){tell('Link active   /   '+bodies[swarm.target].name);return;}
      if(!b.index)b=bodies.slice(1).filter(q=>q.live).sort((a,b)=>b.p.lengthSq()-a.p.lengthSq())[0];
      if(!b){tell('Reset to rebuild the system');return;}
      swarm.target=b.index;
      tell('Collecting starlight   /   '+b.name);return;
    }
    if(!b.index){
      if(!bodies.some(q=>q.index&&q.live)){tell('Reset to rebuild the system');return;}
      if(selected!==2){tell('Select Nova to ignite '+star.name);return;}
      if(novaAge>=0){tell('Stellar remnant  /  Reset to rebuild');return;}
      novaAge=0;swarm=null;follow=0;zoom=1;
      remnant();
      burst(b,b.p,true);tone('sine',195,24,1.6,.39);tell('Supernova  /  Reset to rebuild');return;
    }
    if(selected===2||--b.hp===0){
      split(b);tone('sine',176,31,.68,.29);tell(b.name+' shattered');return;
    }
    const point=hits[0]?.point||b.p.clone().addScaledVector(ray.ray.direction,-b.r);
    burst(b,point,false);tone('triangle',240,38,.43,.19);tell(b.name+'  /  '+Math.round(b.hp/3*100)+'% integrity');
  }
  function attract(p,v,center,strength,dt,soft){
    temp.subVectors(center,p);
    const d2=temp.lengthSq()+soft;
    v.addScaledVector(temp,strength*dt/(d2*Math.sqrt(d2)));
  }
  const zero=new V();
  function simulate(dt){
    evolveStar(dt);clock.value+=dt;gravity=Math.max(0,gravity-dt);
    for(const b of bodies)if(b.live){
      b.mesh.rotation.y+=dt*.085;
      if(!b.index)continue;
      attract(b.p,b.v,zero,mu,dt,.12);
      if(gravity){
        attract(b.p,b.v,hole.position,1950,dt,2);b.track.visible=false;
      }
      b.p.addScaledVector(b.v,dt);b.halo.position.copy(b.p);
      if((gravity&&b.p.distanceTo(hole.position)<1.45)||b.p.length()<b.r+star.r-.2||b.p.length()>170)split(b);
    }
    const target=bodies[follow];
    if(!target.live){
      attract(target.p,target.v,zero,mu,dt,.12);
      target.p.addScaledVector(target.v,dt);
    }
    updateSwarm(dt);
    for(let i=debris.length-1;i>=0;i--){
      const {p,v,size,source}=debris[i];
      attract(p,v,zero,novaAge>=0?mu*.35:mu,dt,1);
      if(gravity)attract(p,v,hole.position,1950,dt,2);
      p.addScaledVector(v,dt);
      let captured=false;
      if(novaAge<0)for(const b of bodies){
        if(!b.index||!b.live)continue;
        const d2=p.distanceToSquared(b.p);
        if(d2>16*b.r*b.r)continue;
        if(d2>b.r*b.r){
          // Local gravity bends the ejecta curtain back toward its source.
          attract(p,v,b.p,b.r**3*(b.kind===3?1.8:.93),dt,.05);
          continue;
        }
        captured=true;
        if(source!==b.index){
          // Accumulate energy from different pieces before a new fracture.
          const ratio=(size/b.r)**3;
          b.load+=ratio*v.distanceToSquared(b.v)/28;
          if(b.load>.16&&!b.incoming)b.incoming=p.clone().sub(b.p).normalize();
          if(ratio>.0001){b.v.lerp(v,Math.min(.04,ratio));b.track.visible=false;}
        }
        break;
      }
      if(captured||p.lengthSq()<(novaAge>=0?1:star.r*star.r)||p.lengthSq()>35000||(gravity&&p.distanceToSquared(hole.position)<1.4)){
        debris[i]=debris[debris.length-1];debris.pop();
      }
    }
    // Resolve secondary strikes outside the particle loop to avoid
    // overwriting live entries when the fragment pool reaches its cap.
    for(const b of bodies)if(b.live&&b.index&&b.load>.16){
      b.load=0;
      if(--b.hp===0)split(b);
      else burst(b,b.p.clone().addScaledVector(b.incoming,b.r),false);
      b.incoming=null;
      tell(b.name+'   /   Secondary impact');
    }
  }
  function draw(now){
    // During a cold start the first animation timestamp can predate setup.
    // Never integrate a negative interval or a whole shader compilation.
    const elapsed=clamp((now-last)*.001,0,.06);last=Math.max(now,last);
    if(document.getElementById("spaceDeck").open){frame=requestAnimationFrame(draw);return;}
    if(chart){galaxy.draw(now);frame=requestAnimationFrame(draw);return;}
    arrival=Math.max(0,arrival-elapsed*1.16);
    const dt=elapsed*(slow ? .18 : 1);
    const steps=Math.max(1,Math.ceil(dt*90));
    for(let i=0;i<steps;i++)simulate(dt/steps);
    drawSwarm();
    cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();
    for(const {host,m,tilt} of satellites){
      m.visible=host.live;
      if(!m.visible)continue;
      const angle=clock.value*1.18+tilt*4;
      const orbit=host.r*1.48;
      m.position.set(Math.cos(angle),Math.sin(angle)*Math.sin(tilt),Math.sin(angle)*Math.cos(tilt)).multiplyScalar(orbit).add(host.p);
      m.rotation.y=angle;m.scale.setScalar(host.r*.135);
    }
    const target=bodies[follow];
    if(follow)focus.copy(target.p);
    else focus.lerp(target.p,1-Math.exp(-elapsed*6));
    const distance=zoom*(follow?target.r*4.7:88)*Math.max(1,1.12/cam.aspect);
    const glide=arrival**3,heading=yaw+glide*.3;
    cam.position.set(Math.sin(heading)*Math.cos(pitch),Math.sin(pitch),Math.cos(heading)*Math.cos(pitch)).multiplyScalar(distance*(1+glide*2.2)).add(focus);
    cam.lookAt(focus);cam.updateMatrixWorld();
    skyDots.position.copy(cam.position);backdrop.position.copy(cam.position);
    hole.visible=fieldGlow.visible=disk.visible=gravity>0;
    if(gravity){
      hole.scale.setScalar(1.37);fieldGlow.position.copy(hole.position);disk.position.copy(hole.position);
      disk.quaternion.copy(cam.quaternion);disk.rotateZ(clock.value*1.2);disk.rotateX(.49);
    }
    for(const f of ripples)if(f.age<1.65){
      f.age+=dt;
      f.m.visible=f.light.visible=f.age<1.65;
      f.m.position.copy(f.origin).addScaledVector(f.v,f.age);
      f.light.position.copy(f.m.position);
      f.light.scale.setScalar(f.size*(2.5+f.age));f.light.material.opacity=Math.exp(-f.age*5.);
      const u=f.m.material.uniforms;
      u.tint.value.copy(f.light.material.color);u.age.value=f.age;
      u.radius.value=f.size;u.height.value=renderer.domElement.height;u.pulse.value=+f.large;
    }
    if(pieces.count!==debris.length)panel.dataset.fragments=debris.length;
    pieces.count=debris.length;
    for(let i=0;i<debris.length;i++){
      const a=debris[i],rotation=a.spin*clock.value;
      dummy.position.copy(a.p);dummy.rotation.set(rotation,a.spin,rotation*.57);
      dummy.scale.set(a.size,a.size*.72,a.size*1.2);dummy.updateMatrix();
      pieces.setMatrixAt(i,dummy.matrix);pieces.setColorAt(i,color.copy(a.tint).lerp(a.heat,Math.exp(-1.6*(clock.value-a.born))));
    }
    pieces.instanceMatrix.needsUpdate=true;if(pieces.instanceColor)pieces.instanceColor.needsUpdate=true;
    renderer.clear();renderer.render(scene,cam);
    frame=requestAnimationFrame(draw);
  }
  function next(){
    do follow=(follow+1)%bodies.length;while(!bodies[follow].live);
    zoom=1;focus.copy(bodies[follow].p);
    if(follow)yaw=Math.atan2(focus.x,focus.z)+1.15;
    else yaw=0;
    tell(follow?bodies[follow].name:'System view');
  }
  function magnify(factor){zoom=clamp(zoom*factor,follow ? .56 : .13,follow?3:1.65);}
  function span(){
    const [a,b]=pointers.values();return Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));
  }
  on(field,'pointerdown',e=>{
    if(chart||e.button!==0)return;
    field.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,drag:false});
    if(pointers.size>1)for(const a of pointers.values())a.drag=true;
  });
  on(field,'pointermove',e=>{
    const a=pointers.get(e.pointerId);if(!a)return;
    const dx=e.clientX-a.x,dy=e.clientY-a.y;
    if(!a.drag&&Math.hypot(dx,dy)<6)return;
    const before=pointers.size===2?span():0;
    a.x=e.clientX;a.y=e.clientY;a.drag=true;
    if(before)magnify(before/span());
    else {yaw-=dx*.006;pitch=clamp(pitch+dy*.006,-1.5,1.5);}
  });
  on(field,'pointerup',e=>{
    const a=pointers.get(e.pointerId);pointers.delete(e.pointerId);
    if(a&&!a.drag)hitAt(e.clientX,e.clientY);
  });
  on(field,'lostpointercapture',e=>pointers.delete(e.pointerId));
  on(field,'wheel',e=>{e.preventDefault();if(!chart)magnify(Math.exp(e.deltaY*.001));});
  function exit(){
    visits.set(destination,snapshot());
    session.cosmos={destination,follow,zoom,yaw,pitch};
    abort.abort();cancelAnimationFrame(frame);clearTimeout(timer);
    const resources=new Set([texture]);
    for(const root of [scene,galaxy?.scene])root?.traverse(o=>{if(o.geometry)resources.add(o.geometry);if(o.material)resources.add(o.material);});
    for(const r of resources)r.dispose();
    collectors.dispose();pieces.dispose();panel.remove();onExit();
  }
  $('Slow').onclick=()=>{$('Slow').setAttribute('aria-pressed',String(slow=!slow));};
  $('Exit').onclick=exit;$('Focus').onclick=next;$('Reset').onclick=reset;
  for(let i=0;i<4;i++)$('Power'+i).onclick=()=>activate(i);
  on(window,'keydown',e=>{
    if(document.getElementById('spaceDeck').open||e.target.classList?.contains('spaceTitle')&&e.key==='Enter')return;
    if(panel.hidden||e.ctrlKey||e.metaKey||e.altKey)return;
    e.stopImmediatePropagation();if(e.repeat)return;
    if(e.code==='KeyG'){setChart(!chart);return;}
    if(chart){
      if(e.code==='Escape')setChart(false);
      else if(/^Digit[1234]$/.test(e.code))travel(+e.code[5]-1);
      return;
    }
    if(e.code==='Escape')exit();
    if(e.code==='KeyR')reset();
    if(e.code==='KeyF')next();
    if(/^Digit[1234]$/.test(e.code))activate(+e.code[5]-1);
  });
  panel.dataset.view='system';
  loadSystem(session.cosmos?.destination??0);
  if(session.cosmos)({follow,zoom,yaw,pitch}=session.cosmos);
  draw(last);
  return {close:exit,port:()=>'cosmos'};
}
