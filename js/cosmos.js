// Miniature orbital sandbox. Distances and times are in game units.
// Planet motion follows the same softened central field as ejected fragments.
import * as T from 'three';
import {renderer} from './render.js';
import {audioInit,tone} from './audio.js';

const V=T.Vector3,TAU=Math.PI*2,clamp=T.MathUtils.clamp,mu=670,limit=5400;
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
const surface=noise+`
varying vec3 local,world,norm;
uniform vec3 base,high,air,scar;
uniform float kind,clock,damage;
void main(){
  vec3 u=normalize(local),N=normalize(norm),E=normalize(cameraPosition-world);
  float edge=1.-clamp(dot(N,E),0.,1.);
  float hue=fbm(u*4.1);
  vec3 c;
  if(kind<.5){
    float gas=fbm(u*10.+hue*4.+clock*.19);
    c=mix(base*1.5,high*3.4,smoothstep(.19,.76,gas)) + pow(edge,2.)*vec3(1.4,.4,.08);
  }else{
    vec3 L=normalize(-world);
    float day=max(0.,dot(N,L));
    float g=fbm(u*24.+hue*5.);
    float h=hue*.79+g*.21;
    c=mix(base,high,smoothstep(.29,.74,h));
    if(kind>2.5){
      float belts=fbm(vec3(u.y*19.+g*1.3,hue,1.));
      c=mix(base,high,smoothstep(.27,.69,belts))* (.83+.22*sin(u.y*164.+g*6.));
    }else if(kind>1.5){
      float land=smoothstep(.50,.525,h);
      c=mix(base*(.3+g),mix(high,vec3(.54,.38,.14),smoothstep(.49,.72,h)),land);
      float storms=fbm(u*6.8+g*.95+vec3(clock*.013,0.,0.));
      c=mix(c,vec3(.92,.94,1.),max(smoothstep(.53,.69,storms),smoothstep(.8,.93,abs(u.y)+.06*g)));
      c+=pow(max(0.,dot(reflect(-L,N),E)),60.)*(1.-land)*.66;
    }else c*=.68+g*.64;
    c*=.095+1.42*day;
    c+=air*pow(edge,3.)*(.38+2.*day);
    if(damage>0.){
      float d=length(u-scar)+.28*(g-.5);
      c*=mix(.12,1.,smoothstep(.31,.46,d));
      c+=vec3(2.9,.41,.05)*(1.-smoothstep(.015,.065,abs(d-.36)));
      c+=vec3(1.5,.15,.01)*damage*(1.-smoothstep(.004,.02,abs(g-.5)))*smoothstep(.4,.76,hue);
    }
  }
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`;
const sky=noise+`
varying vec3 local;
void main(){
  vec3 d=normalize(local);
  float f=fbm(d*4.);
  float ridge=d.y-.26*d.x+.27+.28*(f-.5);
  float lane=exp(-abs(ridge)*5.);
  float gas=fbm(d*11.+2.2*f);
  vec3 nebula=mix(vec3(.21,.047,.20),vec3(.028,.139,.33),smoothstep(-.48,.55,d.x+.4*f));
  vec3 c=vec3(.002,.003,.012)+nebula*(.06+lane*pow(gas,3.)*3.5);
  c+=vec3(.18,.23,.34)*pow(lane,3.)*smoothstep(.36,.7,gas);
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`;

export function openCosmos(onExit){
  if(document.getElementById('cosmos'))return;
  const panel=document.createElement('section');
  panel.id='cosmos';
  panel.innerHTML=`
    <div id="cosmosField"></div>
    <header><div><b>COSMOS</b><span id="cosmosCount"></span></div>
      <nav><button id="cosmosSlow">Slow</button><button id="cosmosReset">Reset</button><button id="cosmosExit">Menu</button></nav>
    </header>
    <output id="cosmosEvent"></output>
    <footer>
      <div id="cosmosHelp">Tap a world to strike · Drag to orbit · Scroll or pinch to zoom</div>
      <nav>${['Rupture','Singularity','Nova'].map((v,i)=>'<button id="cosmosPower'+i+'"><small>'+(i+1)+'</small>'+v+'</button>').join('')}
        <button id="cosmosFocus" title="Cycle camera (F)">Focus</button>
      </nav>
    </footer>`;
  document.body.append(panel);
  const $=id=>panel.querySelector('#cosmos'+id),field=$('Field');
  const abort=new AbortController(),on=(el,type,fn)=>el.addEventListener(type,fn,{capture:true,signal:abort.signal});
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(46,1,.05,650);
  const add=o=>{scene.add(o);return o};
  const sphere=new T.SphereGeometry(1,72,48);
  const clock={value:0};
  const backdrop=add(new T.Mesh(sphere,new T.ShaderMaterial({vertexShader,fragmentShader:sky,side:T.BackSide,depthWrite:false})));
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
    const mat=new T.ShaderMaterial({vertexShader,fragmentShader:surface,uniforms:{
      base:{value:new T.Color(base)},high:{value:new T.Color(high)},air:{value:new T.Color(air)},
      kind:{value:kind},clock,scar:{value:new V()},damage:{value:0}
    }});
    const mesh=add(new T.Mesh(sphere,mat));mesh.scale.setScalar(r);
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
  const pieces=add(new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.75}),limit));
  pieces.frustumCulled=false;pieces.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const debris=[],dummy=new T.Object3D(),focus=new V(),ray=new T.Raycaster();
  const ripples=Array.from({length:8},()=>{
    const m=add(new T.Mesh(new T.TorusGeometry(1,.015,6,96),new T.MeshBasicMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false})));
    return {m,light:flare(0xffc772),age:2};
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
    $('Count').textContent=count+' / 6 worlds';
  }
  function choose(i){
    selected=i;
    for(let j=0;j<3;j++)$('Power'+j).setAttribute('aria-pressed',String(i===j));
    $('Help').textContent=['Strike a world three times to break it apart','Tap anywhere to open a gravity well','Tap a world to shatter it or ignite the star'][i]+' · Drag to orbit · Scroll or pinch to zoom';
  }
  function reset(){
    novaAge=-1;wave.visible=false;
    star.mesh.scale.setScalar(star.r);star.halo.scale.setScalar(star.r*7);
    star.mesh.material.uniforms.base.value.setHex(star.base);
    star.mesh.material.uniforms.high.value.setHex(star.high);
    starLight.color.setHex(0xffd38c);star.halo.material.color.setHex(star.air);starLight.intensity=830;
    zoom=1;yaw=0;pitch=.39;follow=gravity=clock.value=0;slow=false;focus.set(0,0,0);
    $('Slow').setAttribute('aria-pressed','false');$('Event').textContent='';
    panel.dataset.fragments='0';debris.length=pieces.count=0;slot=0;
    for(const fx of ripples){fx.age=2;fx.m.visible=fx.light.visible=false;}
    for(const b of bodies){
      b.live=b.mesh.visible=b.halo.visible=true;
      if(b.track)b.track.visible=true;
      b.mesh.rotation.y=b.phase;
      b.hp=3;b.mesh.material.uniforms.damage.value=0;
      b.p.copy(b.coords(b.phase)).multiplyScalar(b.orbit);
      b.v.copy(b.coords(b.phase+Math.PI/2)).multiplyScalar(b.orbit?Math.sqrt(mu/b.orbit):0);
    }
    stats();choose(0);
  }
  function burst(b,hit,large){
    const f=ripples[slot++%ripples.length];
    f.age=0;f.size=large?b.r*3.8:b.r;f.m.position.copy(hit);f.light.position.copy(hit);
    f.light.material.color.setHex(large?0xffab56:0x83daff);
    f.m.material.color.copy(f.light.material.color);f.m.quaternion.copy(cam.quaternion);
    const count=large?720:95;
    for(let i=0;i<count;i++){
      const axis=new V().randomDirection();
      if(!large&&temp.subVectors(hit,b.p).dot(axis)<0)axis.negate();
      const p=hit.clone().addScaledVector(axis,large?b.r*Math.cbrt(random()):.1);
      const v=b.v.clone().addScaledVector(axis,(large?3:1.8)+random()**2*12);
      const tint=new T.Color(i%6?b.high:0xffbb55).lerp(color.setHex(b.base),random()*.86);
      const chunk={p,v,tint,size:b.r*(.018+random()**3*(large ? .185 : .085)),spin:random()*6};
      if(debris.length<limit)debris.push(chunk);else debris[i]=chunk;
    }
  }
  function split(b){
    if(!b.live||!b.index)return;
    b.live=b.mesh.visible=b.halo.visible=b.track.visible=false;
    burst(b,b.p,true);stats();
    if(follow===b.index){follow=0;zoom=1;}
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
    if(!b.index){
      if(!bodies.some(q=>q.index&&q.live)){tell('Reset to rebuild the system');return;}
      if(selected!==2){tell('Select Nova to ignite Helion');return;}
      if(novaAge>=0){tell('Stellar remnant  /  Reset to rebuild');return;}
      novaAge=0;follow=0;zoom=1;
      star.mesh.material.uniforms.base.value.setHex(0x3079ff);
      star.mesh.material.uniforms.high.value.setHex(0xedffff);
      starLight.color.setHex(0xadcaff);star.halo.material.color.setHex(0x84bdff);
      burst(b,b.p,true);tone('sine',195,24,1.6,.39);tell('Supernova  /  Reset to rebuild');return;
    }
    if(selected===2||--b.hp===0){
      split(b);tone('sine',176,31,.68,.29);tell(b.name+' shattered');return;
    }
    const point=hits[0]?.point||b.p.clone().addScaledVector(ray.ray.direction,-b.r);
    const u=b.mesh.material.uniforms;
    u.scar.value.copy(b.mesh.worldToLocal(point.clone())).normalize();u.damage.value=1-b.hp/3;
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
      if((gravity&&b.p.distanceTo(hole.position)<1.45)||b.p.length()<b.r+5.4||b.p.length()>170)split(b);
    }
    for(let i=debris.length-1;i>=0;i--){
      const {p,v}=debris[i];
      attract(p,v,zero,novaAge>=0?mu*.35:mu,dt,1);
      if(gravity)attract(p,v,hole.position,1950,dt,2);
      p.addScaledVector(v,dt);
      if(p.lengthSq()<(novaAge>=0?1:29)||p.lengthSq()>35000||(gravity&&p.distanceToSquared(hole.position)<1.4)){
        debris[i]=debris[debris.length-1];debris.pop();
      }
    }
  }
  function draw(now){
    // During a cold start the first animation timestamp can predate setup.
    // Never integrate a negative interval or a whole shader compilation.
    const elapsed=clamp((now-last)*.001,0,.06);last=Math.max(now,last);
    const dt=elapsed*(slow ? .18 : 1);
    const steps=Math.max(1,Math.ceil(dt*90));
    for(let i=0;i<steps;i++)simulate(dt/steps);
    cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();
    const target=bodies[follow];
    focus.lerp(target.p,1-Math.exp(-elapsed*6));
    const distance=zoom*(follow?target.r*4.7:88)*Math.max(1,1.12/cam.aspect);
    cam.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(distance).add(focus);
    cam.lookAt(focus);cam.updateMatrixWorld();
    skyDots.position.copy(cam.position);backdrop.position.copy(cam.position);
    hole.visible=fieldGlow.visible=disk.visible=gravity>0;
    if(gravity){
      hole.scale.setScalar(1.37);fieldGlow.position.copy(hole.position);disk.position.copy(hole.position);
      disk.quaternion.copy(cam.quaternion);disk.rotateZ(clock.value*1.2);disk.rotateX(.49);
    }
    for(const f of ripples)if(f.age<1){
      f.age+=dt;
      f.m.visible=f.light.visible=f.age<1;
      f.light.scale.setScalar(f.size*(.67+f.age));f.light.material.opacity=Math.max(0,1-f.age*2);
      f.m.scale.setScalar(f.size*Math.sqrt(f.age));f.m.material.opacity=Math.max(0,1-f.age)**2;
    }
    if(pieces.count!==debris.length)panel.dataset.fragments=debris.length;
    pieces.count=debris.length;
    for(let i=0;i<debris.length;i++){
      const a=debris[i],rotation=a.spin*clock.value;
      dummy.position.copy(a.p);dummy.rotation.set(rotation,a.spin,rotation*.57);
      dummy.scale.set(a.size,a.size*.72,a.size*1.2);dummy.updateMatrix();
      pieces.setMatrixAt(i,dummy.matrix);pieces.setColorAt(i,a.tint);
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
    if(e.button!==0)return;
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
  on(field,'wheel',e=>{e.preventDefault();magnify(Math.exp(e.deltaY*.001));});
  function exit(){
    abort.abort();cancelAnimationFrame(frame);clearTimeout(timer);
    const resources=new Set([texture]);
    scene.traverse(o=>{if(o.geometry)resources.add(o.geometry);if(o.material)resources.add(o.material);});
    for(const r of resources)r.dispose();
    pieces.dispose();panel.remove();onExit();
  }
  $('Slow').onclick=()=>{$('Slow').setAttribute('aria-pressed',String(slow=!slow));};
  $('Exit').onclick=exit;$('Focus').onclick=next;$('Reset').onclick=reset;
  for(let i=0;i<3;i++)$('Power'+i).onclick=()=>choose(i);
  on(window,'keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    e.stopImmediatePropagation();if(e.repeat)return;
    if(e.code==='Escape')exit();
    if(e.code==='KeyR')reset();
    if(e.code==='KeyF')next();
    if(/^Digit[123]$/.test(e.code))choose(+e.code[5]-1);
  });
  reset();draw(last);
}
