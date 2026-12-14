import * as T from 'three';
import {aggregate} from './aggregate.js';
import {capacity,rubble} from './rubble.js';
import {audioInit,boom,tone} from './audio.js';

// Project the resolved cloud into the remaining slots in the parent
// simulation. Bisect the longest axis, preserving each group's first moments.
export function condense(s,count){
  const groups=[];
  function group(indices,slots){
    if(slots>1&&indices.length>1){
      let width=-1,axis;
      for(const field of [s.x,s.y,s.z]){
        let lo=Infinity,hi=-Infinity;
        for(const i of indices){lo=Math.min(lo,field[i]);hi=Math.max(hi,field[i]);}
        if(hi-lo>width){width=hi-lo;axis=field;}
      }
      indices.sort((i,j)=>axis[i]-axis[j]);
      const left=Math.floor(slots/2),mid=Math.round(indices.length*left/slots);
      group(indices.slice(0,mid),left);group(indices.slice(mid),slots-left);
      return;
    }
    const g={x:0,y:0,z:0,vx:0,vy:0,vz:0,m:0,heat:0};
    const fields=['x','y','z','vx','vy','vz','heat'];
    for(const i of indices){
      g.m+=s.m[i];
      for(const k of fields)g[k]+=s[k][i]*s.m[i];
    }
    for(const k of fields)g[k]/=g.m;
    groups.push(g);
  }
  group(Array.from({length:s.n},(_,i)=>i),Math.max(1,Math.min(s.n,count)));
  return groups;
}

const V=T.Vector3;
export function cascade(scene,cam,ui,body,seed,finish){
  const layer=aggregate(scene,capacity),panel=document.createElement('section');
  const name=body.name;
  panel.id='cataclysm';
  panel.innerHTML=`<div class="caTitle"><small></small><h2>Cataclysm</h2>
    <div id="caCount"></div><div id="caHits"></div></div>
    <nav class="caTop"><button id="caHide">Hide UI</button><button id="caReset">Reset</button><button id="caDone">Keep debris ↗</button></nav>
    <div class="caDock"><span id="caGuide">Tap to scatter fragments · Drag to orbit · Scroll to zoom</span>
    <nav><button id="caBlast">Shatter</button><button id="caRecall">Recall</button><button id="caReform">Reform</button><button id="caPull">Attract</button><button id="caPush">Scatter</button></nav>
    <div class="caBar"><button id="caPause">Pause</button><button id="caRate">0.3×</button>
    <label>Gravity <input aria-label="Gravity" id="caGravity" type="range" min="0" max="5" step=".1" value="1"><b id="caG">1×</b></label></div></div>`;
  panel.querySelector('small').textContent=name+'   /   LOCAL GRAVITY';
  ui.classList.add('deep');ui.append(panel);
  const $=id=>panel.querySelector('#ca'+id);
  const pointers=new Map(),ray=new T.Raycaster(),center=new V(),position=new V();
  let sim,zoom=1,rate=1,paused=false,debt=0,power='push',drag=null,peak=body.r,lastContacts=0;
  const speeds=[.08,.3,.65,1],dist=cam.position.length();
  const yaw0=Math.atan2(cam.position.x,cam.position.z),pitch0=Math.asin(cam.position.y/(dist||1));
  let yaw=yaw0,pitch=pitch0;
  const tick=()=>sim.step();
  function play(on){paused=!on;$('Pause').textContent=paused?'Play':'Pause';debt=0;}
  function sound(f){
    audioInit();tone('sine',f,24,1.4,.25);boom(.54,460,1.6);
  }
  function act(kind){
    if(kind==='recall'){sim.recall();sound(180);}
    else{sim.pulse('burst');sound(105);}
    play(true);
  }
  function restart(ready=false){
    sim=rubble(body.r,body.m,seed);
    sim.gravity=+$('Gravity').value;lastContacts=0;
    peak=body.r;zoom=1;pitch=pitch0;yaw=yaw0;
    if(ready)play(false);else act('burst');
  }
  function choose(kind){
    power=kind;
    $('Pull').setAttribute('aria-pressed',kind==='pull');
    $('Push').setAttribute('aria-pressed',kind==='push');
    $('Guide').textContent='Tap to '+(kind==='pull'?'attract':'scatter')+' fragments · Drag to orbit · Pinch or scroll to zoom';
  }
  function release(keep){
    layer.dispose();panel.remove();ui.classList.remove('deep');
    finish(keep?sim:null);
  }
  $('Gravity').oninput=()=>{$('G').textContent=$('Gravity').value+'×';sim.gravity=+$('Gravity').value;};
  $('Pause').onclick=()=>play(paused);
  $('Rate').onclick=()=>{rate=(rate+1)%speeds.length;$('Rate').textContent=speeds[rate]+'×';};
  $('Reset').onclick=()=>release(false);
  $('Done').onclick=()=>release(true);
  $('Reform').onclick=()=>restart(true);
  $('Blast').onclick=()=>act('burst');
  $('Recall').onclick=()=>act('recall');
  $('Pull').onclick=()=>choose('pull');
  $('Push').onclick=()=>choose('push');
  $('Hide').onclick=()=>{
    const hidden=panel.classList.toggle('hiddenUI');
    $('Hide').textContent=hidden?'Show UI':'Hide UI';
  };
  function key(code){
    const id={Escape:'Done',Space:'Pause',KeyR:'Reset',KeyH:'Hide',KeyC:'Recall',KeyB:'Blast'}[code];
    if(id)$(id).click();
  }
  function tap(x,y){
    ray.setFromCamera({x:2*x/innerWidth-1,y:1-2*y/innerHeight},cam);
    let best=Infinity,front=Infinity,index=-1;
    for(let i=0;i<sim.n;i++){
      position.set(sim.x[i],sim.y[i],sim.z[i]);
      const d=ray.ray.distanceSqToPoint(position);
      const r2=sim.r[i]**2;
      if(d<=r2){
        const depth=position.sub(cam.position).dot(ray.ray.direction)-Math.sqrt(r2-d);
        if(depth>=0&&depth<front){front=depth;index=i;}
      }else if(front===Infinity&&d<best){index=i;best=d;}
    }
    if(index<0)return;
    sim.pulse(power,sim.x[index],sim.y[index],sim.z[index],power==='pull'?1.6:1);
    play(true);sound(power==='pull'?160:84);
  }
  function span(){const [a,b]=pointers.values();return Math.max(8,Math.hypot(a.x-b.x,a.y-b.y));}
  const scale=q=>zoom=T.MathUtils.clamp(zoom*q,.09,5);
  panel.onwheel=e=>{e.preventDefault();scale(Math.exp(.001*e.deltaY));};
  panel.onpointerdown=e=>{
    if(e.target!==panel)return;
    panel.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    drag=pointers.size===1?{x:e.clientX,y:e.clientY,moved:false}:null;
  };
  panel.onpointermove=e=>{
    const a=pointers.get(e.pointerId);if(!a)return;
    const before=pointers.size===2?span():0,dx=e.clientX-a.x,dy=e.clientY-a.y;
    a.x=e.clientX;a.y=e.clientY;
    if(before)scale(before/span());
    else if(drag){
      if(Math.hypot(drag.x-a.x,drag.y-a.y)>4)drag.moved=true;
      yaw-=dx*.005;pitch=T.MathUtils.clamp(pitch+dy*.005,-1.54,1.54);
    }
  };
  panel.onpointerup=e=>{
    if(!pointers.delete(e.pointerId))return;
    if(drag&&!drag.moved)tap(e.clientX,e.clientY);drag=null;
  };
  panel.onlostpointercapture=e=>{if(pointers.delete(e.pointerId))drag=null;};
  function draw(dt){
    if(!paused){
      debt=Math.min(4,debt+dt*60*speeds[rate]);
      const start=performance.now();
      while(debt>=1){tick();debt--;if(performance.now()-start>14)break;}
    }
    let rms=0;
    for(let i=0;i<sim.n;i++)rms+=sim.m[i]*(sim.x[i]**2+sim.y[i]**2+sim.z[i]**2);
    const radius=Math.sqrt(rms/sim.mass);
    peak+= (Math.max(body.r,radius*1.07)-peak)*(1-Math.exp(-dt*6));
    const range=peak*zoom*4.15*Math.max(1,1/cam.aspect);
    cam.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(range);
    cam.near=Math.max(.004,range*.0008);cam.far=Math.max(32000,range*4);
    cam.updateProjectionMatrix();cam.lookAt(center);cam.updateMatrixWorld();
    layer.draw(sim,cam);
    if(sim.contacts-lastContacts>150){lastContacts=sim.contacts;boom(.08,290,.35);}
    $('Count').textContent=sim.n.toLocaleString()+' fragments';
    $('Hits').textContent=sim.contacts.toLocaleString()+' contacts  /  '+(radius/body.r).toFixed(1)+' radii RMS';
    panel.dataset.n=sim.n;panel.dataset.time=sim.time;panel.dataset.hits=sim.contacts;
  }
  choose('push');restart();
  return {key,draw,get time(){return sim.time;},dispose(){layer.dispose();panel.remove();}};
}