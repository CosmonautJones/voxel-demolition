import * as T from 'three';
import {renderer} from './render.js';
import {observatory} from './observatory.js';
import {limb} from './limb.js';
import {breakup} from './breakup.js';
import {ejecta} from './ejecta.js';
import {waferDamage} from './wafer.js';
import {physicalTime} from './freefall.js';

const V=T.Vector3,clamp=T.MathUtils.clamp;
const angles=[[5,3,14],[4,1.2,4],[-4,2.5,-11],[.02,15,.5]];
const labels=['Wide','Contact','Reverse','Overhead'];
const rates=[1,.25,.05,2];
export function openPerigee(exit,session){
  const ui=document.createElement('section');
  ui.id='perigee';
  ui.innerHTML=`
    <style>
      #pgLab{display:none}
      #perigee.custom #pgLab{display:grid;grid-template-columns:1fr 1fr 1fr auto;gap:12px;align-items:center;
        padding:8px 12px;margin:0 0 7px;pointer-events:auto}
      #pgLab label{min-width:0;display:grid;gap:4px;font-size:11px;color:#ccdcf5}
      #pgLab b{color:var(--gold);font-variant-numeric:tabular-nums}
      #pgLab input{width:100%;margin:0;accent-color:var(--gold);cursor:pointer}
      #perigee #pgMix{background:#cce2ff18}
      #pgSite3{color:var(--gold)}
      #perigee.custom #pgSky{cursor:crosshair}
      #perigee.custom #pgSky:active{cursor:grabbing}
      #pgGuide{display:none;color:var(--gold);background:#050d20c9;border-radius:6px;padding:6px 8px;font-size:11px}
      #perigee.custom #pgGuide{display:block}
      #perigee.custom #pgHint{display:none}
      @media(max-width:720px),(max-height:570px){
        #perigee .pgTools button{padding:6px}
        #perigee.custom #pgLab{gap:6px;padding:5px 7px;margin-bottom:3px}
        #pgLab label{font-size:9px;gap:2px}
        #perigee #pgMix{padding:6px}
        #perigee.custom #pgGuide{position:absolute;bottom:calc(100% + 3px);font-size:10px}
      }
      @media(max-height:500px){
        #perigee.custom .pgTools{bottom:125px;right:0}
        #perigee.custom #pgGuide{right:0;white-space:nowrap}
        #perigee.custom .pgPanel{padding-block:2px}
        #perigee.custom #pgLab{padding-block:3px}
      }
      @media(max-height:500px) and (min-width:550px){
        #perigee.custom .pgTools{bottom:78px;left:0;right:auto;margin:0}
        #perigee.custom #pgGuide{display:none}
        #perigee.custom #pgLab{width:calc(100% - 242px);margin-left:auto}
      }
    </style>
    <div id="pgSky"></div>
    <header><div><h1>Perigee</h1><small>Argus  /  Orbital debris lab</small></div>
      <nav><button id="pgCamera" title="Change camera (C)">Wide</button><button id="pgClean" title="Hide instruments (H)">Hide UI</button><button id="pgExit">Menu</button></nav></header>
    <aside><small>Relative velocity</small><strong id="pgSpeed">17,500 <em>mph</em></strong>
      <span id="pgHits"></span><span id="pgParts"></span></aside>
    <footer>
      <div class="pgTools"><nav>${['Array','Optics','Debris field','Sandbox'].map((v,i)=>'<button id="pgSite'+i+'">'+v+'</button>').join('')}</nav>
        <span id="pgGuide">Tap a surface / Drag to orbit</span>
        <span id="pgHint">Drag to orbit &nbsp; / &nbsp; Scroll to zoom</span>
      </div>
      <nav id="pgLab" aria-label="Encounter settings">
        <label><span>Speed <b id="pgV"></b></span><input id="pgMph" type="range" min="7500" max="32500" step="250" value="17500"></label>
        <label><span>Debris <b id="pgN"></b></span><input id="pgCount" type="range" min="1" max="64" step="1" value="24"></label>
        <label><span>Radius <b id="pgR"></b></span><input id="pgSpread" type="range" min=".25" max="6" step=".25" value="1.5"></label>
        <button id="pgMix" title="Resample cloud">Remix</button>
      </nav>
      <div class="pgPanel">
        <div class="pgRow"><small id="pgPhase">Approach</small><output id="pgClock"></output></div>
        <div id="pgTrack"><input aria-label="Collision timeline" type="range" id="pgSeek" min="0" max="10000" step="1" value="0"></div>
        <div class="pgRow"><button id="pgReset" title="Reset (R)">Reset</button><button id="pgPlay" title="Play or pause (Space)">Run encounter</button><button id="pgRate" title="Playback rate">1x film</button></div>
      </div>
    </footer>`;
  document.body.append(ui);
  const $=id=>ui.querySelector('#pg'+id),field=$('Sky');
  const lab=$('Lab');
  const view=new T.Scene(),cam=new T.PerspectiveCamera(42,1,.02,10000);
  const globe=limb(view),craft=observatory(),dust=ejecta(view),wafers=waferDamage(view);
  view.add(craft.root);
  const pins=new T.Points(new T.BufferGeometry(),new T.PointsMaterial({
    color:0xffcd66,size:6,sizeAttenuation:false,toneMapped:false,depthWrite:false
  }));
  const pinPositions=new T.BufferAttribute(new Float32Array(64*3),3);
  pins.geometry.setAttribute('position',pinPositions);
  pins.frustumCulled=false;view.add(pins);
  const cloud={point:new V(3.4,0,-.14),direction:new V(-.78,-.15,-1).normalize(),variation:0};
  const light=new T.DirectionalLight(0xfff3d9,3.25);
  light.position.set(-6,5,4).multiplyScalar(3);light.castShadow=true;
  Object.assign(light.shadow.camera,{top:9,bottom:-9,left:-9,right:9,near:.2,far:60});
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.mapSize.set(4096,4096);
  light.shadow.bias=-.00008;light.shadow.normalBias=.008;
  const rim=new T.DirectionalLight(0x7abaff,1.3);rim.position.set(3,-2,-4);
  view.add(light,rim,new T.HemisphereLight(0xb9d7ff,0x789ed9,1.75));
  const saved={shadows:renderer.shadowMap.enabled,exp:renderer.toneMappingExposure,ratio:renderer.getPixelRatio()};
  renderer.shadowMap.enabled=true;renderer.toneMappingExposure=1.15;
  // A low-resolution environment gives the metal a cool reflected limb.
  const texels=new Uint8Array(256*128*4);
  for(let y=0;y<128;y++)for(let x=0;x<256;x++){
    const a=Math.max(0,1-Math.abs(y-55)/27);
    texels.set([12+a*110,16+a*158,25+a*225,255],(y*256+x)*4);
  }
  const env=new T.DataTexture(texels,256,128);
  env.mapping=T.EquirectangularReflectionMapping;env.needsUpdate=true;
  view.environment=env;
  let last=performance.now(),frame,playing=false,rate=0,u=0,caseId=0,run;
  let yaw=0,pitch=0,range=0,viewId=0,dirty=true,oldTime=-Infinity;
  const focus=new V(),abort=new AbortController(),pointers=new Map();
  const on=(el,type,fn)=>el.addEventListener(type,fn,{signal:abort.signal,capture:true});
  function preset(i){
    viewId=i;const [x,y,z]=angles[i];
    yaw=Math.atan2(x,z);pitch=Math.atan2(y,Math.hypot(x,z));range=Math.hypot(x,y,z);
    if(i===1)focus.copy(run.center);else focus.set(0,0,0);
    $('Camera').textContent=labels[i];dirty=true;
  }
  function pause(){
    playing=false;$('Play').textContent=u===0?'Run encounter':u===1?'Replay':'Resume';
  }
  function play(){
    if(playing){pause();return;}
    if(u===1)u=0;
    last=performance.now();playing=true;$('Play').textContent='Pause';dirty=true;
  }
  function reset(){
    if(caseId===3)$('Guide').textContent='Tap a surface / Drag to orbit';
    u=0;pause();oldTime=-Infinity;dirty=true;
  }
  function readCloud(){
    cloud.mph=+$('Mph').value;cloud.count=+$('Count').value;cloud.spread=+$('Spread').value;
    $('V').textContent=cloud.mph/1000+'k';
    $('N').textContent=cloud.count;
    $('R').textContent=cloud.spread+' m';
  }
  function scenario(i){
    const custom=i===3;
    if(custom){ui.querySelector('footer').insertBefore(lab,ui.querySelector('.pgPanel'));readCloud();}
    else lab.remove();
    reset();
    let next=breakup(craft,i,custom?cloud:null);
    if(!next){
      // An edge-on selection can miss every triangle. Restore a safe orbit.
      cloud.point.set(0,0,1.5);cloud.direction.set(0,0,-1);
      next=breakup(craft,3,cloud);
    }
    run=next;caseId=i;
    ui.classList.toggle('custom',custom);
    $('Speed').innerHTML=(custom?cloud.mph:17500).toLocaleString('en-US')+' <em>mph</em>';
    $('Guide').textContent='Tap a surface / Drag to orbit';
    wafers.build(craft.parts,run.hits,run.seed);
    dust.build(run.hits,run.paths,run.seed,run.relative);
    run.hits.forEach((h,k)=>{
      const p=h.p.clone().addScaledVector(h.normal,.008);
      pinPositions.setXYZ(k,p.x,p.y,p.z);
    });
    pinPositions.needsUpdate=true;
    pins.geometry.setDrawRange(0,run.hits.length);
    for(let j=0;j<4;j++)$('Site'+j).setAttribute('aria-pressed',String(i===j));
    if(viewId===1){
      if(custom)focus.copy(run.center);
      else preset(1);
    }
  }
  function choose(x,y){
    if(caseId!==3||ui.classList.contains('clean'))return;
    if(u!==0){$('Guide').textContent='Reset to select a new surface';return;}
    const ray=new T.Raycaster();
    ray.setFromCamera({x:2*x/innerWidth-1,y:1-2*y/innerHeight},cam);
    const contact=ray.intersectObject(craft.root,true)[0];
    if(!contact){$('Guide').textContent='Select a point on the telescope';return;}
    cloud.point.copy(contact.point);
    cloud.direction.copy(ray.ray.direction);
    scenario(3);
    $('Guide').textContent='Previewing contacts / Run to begin';
  }
  function clean(){
    const clean=ui.classList.toggle('clean');dirty=true;
    $('Clean').textContent=clean?'Show UI':'Hide UI';
  }
  function draw(now){
    frame=requestAnimationFrame(draw);
    const dt=clamp((now-last)/1000,0,.1);last=now;
    if(document.hidden||document.getElementById("spaceDeck").open||(!dirty&&!playing))return;
    if(playing){
      u=Math.min(1,u+dt*rates[rate]/11);
      if(u===1)pause();
    }
    const time=physicalTime(u);
    pins.visible=caseId===3&&u===0&&!playing&&!ui.classList.contains('clean');
    if(caseId===3&&u>0)$('Guide').textContent='Reset to select a new surface';
    if(oldTime!==time){
      const released=run.pose(time),chips=dust.draw(time);
      wafers.draw(time);
      const hits=run.hits.filter(h=>h.t<=time).length;
      $('Clock').textContent=(time<0?'-':'+')+(Math.abs(time)*1000).toFixed(3)+' ms';
      $('Hits').textContent=hits+' / '+run.hits.length+' contacts';
      $('Parts').textContent=released+' released  /  '+chips.toLocaleString()+' flecks';
      $('Seek').value=Math.round(u*10000);
      $('Phase').textContent=time<0?'Approach':time<.0015?'First contact':time<.015?'Fracture':time<.4?'Separation':'Free drift';
      ui.dataset.contacts=hits;ui.dataset.released=released;ui.dataset.time=time;
      renderer.shadowMap.needsUpdate=true;
      oldTime=time;
    }
    cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();
    if(innerHeight<=500&&caseId===3){
      cam.projectionMatrix.elements[9]=-.18;
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    }
    const r=range*Math.max(1,(viewId===1?.84:1.25)/cam.aspect);
    cam.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(r).add(focus);
    cam.lookAt(focus);cam.updateMatrixWorld();
    globe(cam,time);renderer.clear();renderer.render(view,cam);
    dirty=false;
  }
  function resize(){
    renderer.setPixelRatio(Math.min(2,Math.max(1,devicePixelRatio),Math.sqrt(9500000/(innerWidth*innerHeight))));
    dirty=true;
    $('Hint').textContent=matchMedia('(pointer:coarse)').matches?'Orbit / Pinch to zoom':'Drag to orbit  /  Scroll to zoom';
  }
  function zoom(q){range=clamp(range*q,viewId===1?.7:3,45);dirty=true;}
  const span=()=>{const [a,b]=pointers.values();return Math.max(8,Math.hypot(a.x-b.x,a.y-b.y));};
  on(field,'wheel',e=>{e.preventDefault();zoom(Math.exp(e.deltaY*.001));});
  let tap=null;
  on(field,'pointerdown',e=>{
    tap=!pointers.size&&e.button===0?{x:e.clientX,y:e.clientY}:null;
    field.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  });
  on(field,'pointermove',e=>{
    const a=pointers.get(e.pointerId);if(!a)return;
    if(tap&&Math.hypot(tap.x-e.clientX,tap.y-e.clientY)>5)tap=null;
    const d=pointers.size===2?span():0,dx=e.clientX-a.x,dy=e.clientY-a.y;
    a.x=e.clientX;a.y=e.clientY;
    if(d)zoom(d/span());
    else {yaw-=dx*.005;pitch=clamp(pitch+dy*.005,-1.54,1.54);}
    dirty=true;
  });
  on(field,'pointerup',e=>{
    if(tap&&Math.hypot(tap.x-e.clientX,tap.y-e.clientY)<=5)choose(e.clientX,e.clientY);
    tap=null;
  });
  on(field,'lostpointercapture',e=>pointers.delete(e.pointerId));
  on(field,'contextmenu',e=>e.preventDefault());
  on(window,'resize',resize);
  on(document,'visibilitychange',()=>{last=performance.now();dirty=true;});
  function close(){
    session.lab={caseId,viewId,cloud,u,yaw,pitch,range,rate};
    abort.abort();cancelAnimationFrame(frame);
    wafers.dispose();
    const resources=new Set([env,light.shadow]);
    view.traverse(o=>{
      if(o.isInstancedMesh)resources.add(o);
      if(o.geometry)resources.add(o.geometry);
      const materials=Array.isArray(o.material)?o.material:[o.material];
      for(const mat of materials)if(mat){
        resources.add(mat);
        for(const v of Object.values(mat))if(v?.isTexture)resources.add(v);
      }
    });
    for(const resource of resources)resource.dispose();
    renderer.toneMappingExposure=saved.exp;renderer.setPixelRatio(saved.ratio);
    renderer.shadowMap.enabled=saved.shadows;renderer.shadowMap.needsUpdate=true;
    ui.remove();exit();
  }
  $('Seek').oninput=e=>{u=+e.target.value/10000;pause();dirty=true;};
  $('Rate').onclick=()=>{rate=(rate+1)%rates.length;$('Rate').textContent=rates[rate]+'x film';};
  $('Camera').onclick=()=>preset((viewId+1)%angles.length);
  $('Clean').onclick=clean;$('Exit').onclick=close;$('Play').onclick=play;$('Reset').onclick=reset;
  for(const id of ['Mph','Count','Spread']){
    $(id).oninput=readCloud;
    $(id).onchange=()=>scenario(3);
  }
  $('Mix').onclick=()=>{cloud.variation++;scenario(3);};
  for(let i=0;i<4;i++)$('Site'+i).onclick=()=>scenario(i);
  on(window,'keydown',e=>{
    if(document.getElementById('spaceDeck').open||e.target.classList?.contains('spaceTitle')&&e.key==='Enter')return;
    if(e.metaKey||e.ctrlKey||e.altKey)return;
    e.stopImmediatePropagation();if(e.repeat)return;
    const fn={Space:play,KeyC:$('Camera').onclick,KeyH:clean,KeyR:reset,Escape:close}[e.code];
    if(fn){e.preventDefault();fn();}
    if(/^Digit[1234]$/.test(e.code))scenario(+e.code[5]-1);
  });
  if(session.lab){
    const state=session.lab;
    Object.assign(cloud,state.cloud);
    if(cloud.count){
      lab.querySelector('#pgCount').value=cloud.count;
      lab.querySelector('#pgMph').value=cloud.mph;
      lab.querySelector('#pgSpread').value=cloud.spread;
    }
    scenario(state.caseId);preset(state.viewId);
    ({u,yaw,pitch,range,rate}=state);pause();
    $('Rate').textContent=rates[rate]+'x film';
  }else{scenario(0);preset(0);}
  resize();draw(last);
  return {close,port:()=>'perigee'};
}
