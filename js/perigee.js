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
export function openPerigee(exit){
  const ui=document.createElement('section');
  ui.id='perigee';
  ui.innerHTML=`
    <div id="pgSky"></div>
    <header><div><h1>Perigee</h1><small>Argus  /  Orbital debris lab</small></div>
      <nav><button id="pgCamera" title="Change camera (C)">Wide</button><button id="pgClean" title="Hide instruments (H)">Hide UI</button><button id="pgExit">Menu</button></nav></header>
    <aside><small>Relative velocity</small><strong>17,500 <em>mph</em></strong>
      <span id="pgHits"></span><span id="pgParts"></span></aside>
    <footer>
      <div class="pgTools"><nav>${['Array','Optics','Debris field'].map((v,i)=>'<button id="pgSite'+i+'">'+v+'</button>').join('')}</nav>
        <span id="pgHint">Drag to orbit &nbsp; / &nbsp; Scroll to zoom</span>
      </div>
      <div class="pgPanel">
        <div class="pgRow"><small id="pgPhase">Approach</small><output id="pgClock"></output></div>
        <div id="pgTrack"><input aria-label="Collision timeline" type="range" id="pgSeek" min="0" max="10000" step="1" value="0"></div>
        <div class="pgRow"><button id="pgReset" title="Reset (R)">Reset</button><button id="pgPlay" title="Play or pause (Space)">Run encounter</button><button id="pgRate" title="Playback rate">1x film</button></div>
      </div>
    </footer>`;
  document.body.append(ui);
  const $=id=>ui.querySelector('#pg'+id),field=$('Sky');
  const view=new T.Scene(),cam=new T.PerspectiveCamera(42,1,.02,10000);
  const globe=limb(view),craft=observatory(),dust=ejecta(view),wafers=waferDamage(view);
  view.add(craft.root);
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
    u=0;pause();oldTime=-Infinity;dirty=true;
  }
  function scenario(i){
    caseId=i;reset();
    run=breakup(craft,i);
    wafers.build(craft.parts,run.hits,run.seed);
    dust.build(run.hits,run.paths,run.seed);
    for(let j=0;j<3;j++)$('Site'+j).setAttribute('aria-pressed',String(i===j));
    if(viewId===1)preset(1);
  }
  function clean(){
    const clean=ui.classList.toggle('clean');
    $('Clean').textContent=clean?'Show UI':'Hide UI';
  }
  function draw(now){
    frame=requestAnimationFrame(draw);
    const dt=clamp((now-last)/1000,0,.1);last=now;
    if(document.hidden||(!dirty&&!playing))return;
    if(playing){
      u=Math.min(1,u+dt*rates[rate]/11);
      if(u===1)pause();
    }
    const time=physicalTime(u);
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
  on(field,'pointerdown',e=>{
    field.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  });
  on(field,'pointermove',e=>{
    const a=pointers.get(e.pointerId);if(!a)return;
    const d=pointers.size===2?span():0,dx=e.clientX-a.x,dy=e.clientY-a.y;
    a.x=e.clientX;a.y=e.clientY;
    if(d)zoom(d/span());
    else {yaw-=dx*.005;pitch=clamp(pitch+dy*.005,-1.54,1.54);}
    dirty=true;
  });
  on(field,'lostpointercapture',e=>pointers.delete(e.pointerId));
  on(field,'contextmenu',e=>e.preventDefault());
  on(window,'resize',resize);
  on(document,'visibilitychange',()=>{last=performance.now();dirty=true;});
  function close(){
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
  for(let i=0;i<3;i++)$('Site'+i).onclick=()=>scenario(i);
  on(window,'keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey)return;
    e.stopImmediatePropagation();if(e.repeat)return;
    const fn={Space:play,KeyC:$('Camera').onclick,KeyH:clean,KeyR:reset,Escape:close}[e.code];
    if(fn){e.preventDefault();fn();}
    if(/^Digit[123]$/.test(e.code))scenario(+e.code[5]-1);
  });
  scenario(0);preset(0);resize();draw(last);
}
