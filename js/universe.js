import {cascade,condense} from './cascade.js';
import * as T from 'three';
import {renderer} from './render.js';
import {tone,audioInit,boom} from './audio.js';
import {createUniverse,encounter} from './gravity.js';
import {stellarArt} from './stellar.js';
import {regions,spans,basin,plumes} from './basins.js';
import {meteorBrush} from './meteor.js';
import {mantle} from './mantle.js';
import {firmament} from './firmament.js';

const V=T.Vector3,clamp=T.MathUtils.clamp;
const tools=['Explore','Planet','Star','Black hole','Impulse','Rupture','Meteors'];
const modes=['look','planet','star','hole','push','burst'];
const hints=['Tap a body to follow it. Drag to orbit. Scroll or pinch to zoom.',
  'Tap for a circular launch or drag to set the velocity.',
  'Tap to create a sun or drag to launch it.',
  'Place a gravity well. Drag to send it through a system.',
  'Drag from a body to change its velocity.','Tap a star or world to split it into fragments.',
  'Tap a world or draw a meteor path. Drag the sky to orbit.'];
const key='voxel.universe.1';
export function openUniverse(exit,session,initial){
  const autoBreak=location.hash==='#cataclysm';
  let region=initial,seed=42,sim=basin(region,seed);
  const sessions=session.areas??=new Map();
  const port=()=>['universe','worlds','rings','binary','magma'][region];
  const ui=document.createElement('section');
  ui.id='universe';
  ui.innerHTML=`
  <div id="uSky"></div><div id="uMark"></div>
  <header><div><h1>Universe</h1><span id="uCount"></span></div>
  <nav><button id="uSave">Save</button><button id="uLoad">Load</button><button id="uNew">New</button><button id="uExit">Menu</button></nav></header>
  <div id="uReadout"><small id="uType"></small><strong id="uName"></strong>
  <div id="uStats"></div>
  <nav><button id="uWide" title="Galaxy view (G)">Galaxy</button><button id="uStar" title="Next star (F)">Star</button><button id="uWorld" title="Next planet (P)">World</button></nav><button id="uEncounter">Galaxy collision</button></div>
  <div id="uTime"><span id="uClock"></span><nav><button id="uBack" title="Rewind up to five seconds (Z)">Rewind</button><button id="uPause" title="Pause or resume (Space)">Pause</button><button id="uRate">1x</button><button id="uTrail">Trails</button></nav></div>
  <div id="uBench">
    <select aria-label="Free play area" id="uArea">${regions.map((v,i)=>'<option value="'+i+'">'+v+'</option>').join('')}</select>
    <button id="uEdit" aria-expanded="false">Encounter settings</button>
    <div id="uSetup" hidden>
      <label>Body<select id="uBody"><option>Asteroid</option><option selected>Moon</option><option>Planet</option></select></label>
      <label>Approach<select id="uAngle"><option>Direct</option><option selected>Oblique</option><option>Grazing</option><option>Flyby</option></select></label>
      <label>Speed<select id="uSpeed"><option>Slow</option><option selected>Fast</option><option>Extreme</option></select></label>
    </div>
    <button id="uDrop">Send moon</button>
    <button id="uTotal">Total breakup</button>
    <div class="uRetry"><button id="uUndo" disabled>Retry</button><button id="uReplay" disabled>Replay</button></div>
  </div>
  <button id="uHide" title="Toggle interface (H)">Hide UI</button>
  <output id="uNotice"  aria-live="polite"></output>
  <footer><span id="uHint"></span><nav>${tools.map((name,i)=>'<button id="uTool'+i+'"><small>'+(i+1)+'</small>'+name+'</button>').join('')}</nav></footer>`;
  document.body.append(ui);
  const $=id=>ui.querySelector('#u'+id),field=$('Sky'),abort=new AbortController();
  const on=(el,type,fn)=>el.addEventListener(type,fn,{signal:abort.signal,capture:true});
  const view=new T.Scene(),cam=new T.PerspectiveCamera(46,1,.08,32000);
  view.background=new T.Color(0x030514);
  const sky=firmament(view),art=stellarArt(view),spray=plumes(view);
  const brush=meteorBrush(view,cam),crust=mantle(view);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let deep=null;
  let lastAction=null,rumble=0,lastSound=-1;
  sky.reset(sim);
  const tracked=new V(),focus=new V(),tmp=new V(),ray=new T.Raycaster();
  let follow=null,zoom=1,yaw=.21,pitch=.74,distance=5500,current=0,paused=false,rate=2;
  let timer,frame,last=performance.now(),debt=0,drag=null,latest=0;
  const rates=[.05,.25,1,4,10],pointers=new Map();
  const live=id=>sim.bodies.find(b=>b.id===id);
  const primary=()=>sim.bodies.reduce((a,b)=>a.m>b.m?a:b);
  function notice(text){
    clearTimeout(timer);$('Notice').textContent=text;
    timer=setTimeout(()=>$('Notice').textContent='',2400);
  }
  function select(id){
    follow=id;zoom=1;tracked.copy(live(id)||primary());
    const b=live(id);
    if(b)notice(b.name);
  }
  function cycle(kind){
    const b=live(follow);
    if(kind==='planet'&&b?.kind==='planet'){
      const moon=sim.bodies.find(o=>o.kind==='moon'&&o.host===b.id);
      if(moon){select(moon.id);return;}
    }
    let choices=sim.bodies.filter(o=>o.kind===kind);
    if(b&&kind==='planet'){
      const local=choices.filter(o=>o.host===(b.kind==='star'?b.id:b.kind==='moon'?live(b.host)?.host:b.host));
      if(local.length)choices=local;
    }
    if(!choices.length){notice('No surviving '+kind+'s');return;}
    select(choices[(choices.indexOf(b)+1)%choices.length].id);
  }
  function mode(i){
    current=i;cancel();
    tools.forEach((_,j)=>$('Tool'+j).setAttribute('aria-pressed',String(i===j)));
    field.style.cursor=i?'crosshair':'grab';$('Hint').textContent=hints[i];
  }
  function pause(){
    paused=!paused;$('Pause').textContent=paused?'Play':'Pause';debt=0;
  }
  function speed(){
    rate=(rate+1)%rates.length;$('Rate').textContent=rates[rate]+'x';
  }
  const trails=new Map(),maxSamples=120;
  const geo=new T.BufferGeometry(),xyz=new Float32Array(144*maxSamples*6),ink=new Float32Array(xyz.length);
  geo.setAttribute('position',new T.BufferAttribute(xyz,3));
  geo.setAttribute('color',new T.BufferAttribute(ink,3));
  const lines=new T.LineSegments(geo,new T.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.66,depthWrite:false,blending:T.AdditiveBlending}));
  lines.frustumCulled=false;geo.setDrawRange(0,0);view.add(lines);
  function sample(){
    if(sim.time-latest<.075)return;
    latest=sim.time;
    for(const id of trails.keys())if(!live(id))trails.delete(id);
    let k=0;
    for(const b of sim.bodies){
      let path=trails.get(b.id);
      if(!path){path=[];trails.set(b.id,path);}
      const point=path.length>=maxSamples?path.shift():new V();
      path.push(point.copy(b));
      const hot=b.kind==='star'||b.kind==='hole';
      for(let i=1;i<path.length;i++){
        const f=i/maxSamples;
        path[i-1].toArray(xyz,k);path[i].toArray(xyz,k+3);
        for(let j=0;j<2;j++){
          ink[k++]=f*(hot?1:.23);ink[k++]=f*(hot?.5:.71);ink[k++]=f*(hot?.23:1);
        }
      }
    }
    geo.setDrawRange(0,k/3);geo.attributes.position.needsUpdate=geo.attributes.color.needsUpdate=true;
  }
  function toggleTrails(){
    lines.visible=!lines.visible;$('Trail').setAttribute('aria-pressed',String(lines.visible));
  }
  $('Trail').setAttribute('aria-pressed','true');
  const history=[];
  function checkpoint(){
    const state=sim.snapshot();
    state.camera={follow,zoom};
    history.push(state);
    if(history.length>100)history.shift();
  }
  function rewind(){
    if(!history.length)return;
    const to=Math.max(0,sim.time-5);
    let state=history.pop();
    while(history.length&&state.time>to)state=history.pop();
    sim.restore(state);
    if(state.camera)({follow,zoom}=state.camera);
    rebuild();
    if(!paused)pause();
    notice('Rewound  /  Press Play to branch');
  }
  function rebuild(){
    lastAction=null;rumble=0;lastSound=-1;
    $('Undo').disabled=$('Replay').disabled=true;
    spray.clear();$('Area').value=region;
    window.history.replaceState(null,'','#'+port());
    $('Wide').textContent=region?'Overview':'Galaxy';
    trails.clear();latest=-1;debt=0;cancel();sky.reset(sim);tracked.copy(live(follow)||primary());focus.copy(tracked);geo.setDrawRange(0,0);
    if(paused)pause();mode(0);
  }
  function save(){
    try{
      localStorage.setItem(key,JSON.stringify(capture()));
      notice('Universe saved on this device');
    }catch{notice('Storage unavailable');}
  }
  function load(){
    try{
      const data=JSON.parse(localStorage.getItem(key));
      if(!data){notice('Save a universe first');return;}
      const copy=createUniverse(data.seed);
      if(!copy.restore(data.state)||![data.zoom,data.pitch,data.yaw,data.seed].every(Number.isFinite)||
        data.zoom<=0||data.zoom>60||data.pitch<.12||data.pitch>1.55)throw Error('Invalid snapshot');
      if(!Number.isInteger(data.region??0)||!regions[data.region??0])throw Error('Invalid region');
      if(region!==(data.region??0))sessions.set(region,{...capture(),history:history.slice()});
      sim=copy;region=data.region??0;({seed,follow,zoom,pitch,yaw}=data);
      distance=follow&&live(follow)?live(follow).r*6*zoom:spans[region]*zoom;
      rate=Number.isInteger(data.rate)&&rates[data.rate]?data.rate:2;
      $('Rate').textContent=rates[rate]+'x';
      history.length=0;rebuild();if(data.paused)pause();notice('Saved universe restored');
    }catch{notice('Could not restore this save');}
  }
  function capture(){
    return {region,seed,state:sim.snapshot(),follow,zoom,pitch,yaw,rate,paused,distance};
  }
  function travel(i){
    if(i!==region)sessions.set(region,{...capture(),history:history.slice()});
    region=i;
    const old=sessions.get(i);
    if(!old){fresh();return;}
    sim=basin(i,old.seed);sim.restore(old.state);
    ({seed,follow,zoom,pitch,yaw,rate,distance}=old);
    history.splice(0,history.length,...old.history);
    rebuild();if(old.paused)pause();
    $('Rate').textContent=rates[rate]+'x';notice(regions[i]+' restored');
  }
  function remember(before,after=capture(),tool=current){
    lastAction={before,after,tool};
    $('Undo').disabled=$('Replay').disabled=false;
  }
  function repeat(replay){
    if(!lastAction)return;
    const action=lastAction,scene=replay?action.after:action.before;
    sim.restore(scene.state);
    ({follow,zoom,pitch,yaw,rate,distance}=scene);
    $('Rate').textContent=rates[rate]+'x';
    history.length=0;rebuild();mode(action.tool);
    remember(action.before,action.after,action.tool);
    if(!replay)pause();
    notice(replay?'Replay':'Ready to try again');
  }
  $('Undo').onclick=()=>repeat(false);
  $('Replay').onclick=()=>repeat(true);
  function cinema(){
    const hidden=ui.classList.toggle('cinema');
    $('Hide').textContent=hidden?'Show UI':'Hide UI';
  }
  $('Hide').onclick=cinema;
  // Freeze the distant system while resolving one body in a local frame.
  // On return, condense the surviving masses into spatial groups that fit
  // the global solver. Restore the original world exactly on cancellation.
  function resolveBody(){
    const b=live(follow);
    if(!b||!['planet','moon','rock'].includes(b.kind)){
      const target=sim.bodies.find(o=>o.kind==='planet')||sim.bodies.find(o=>o.kind==='rock');
      if(target){select(target.id);notice('Body selected  /  Press Total breakup again');}
      else notice('Select a solid body first');
      return;
    }
    const before=capture(),near=cam.near,far=cam.far;
    if(ui.classList.contains('cinema'))cinema();
    cancel();
    const local=new T.Scene(),backdrop=firmament(local);
    local.background=view.background;
    const frame={time:0,bodies:[{x:0,y:0,z:0,vx:0,vy:0,vz:0,m:b.m,r:b.r}]};
    backdrop.reset(frame);
    cam.position.sub(focus);
    if(region===1)window.history.replaceState(null,'','#cataclysm');
    const run=cascade(local,cam,ui,b,seed+b.id,cloud=>{
      deep=null;
      if(region===1)window.history.replaceState(null,'','#'+port());
      local.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
      cam.near=near;cam.far=far;cam.updateProjectionMatrix();
      if(cloud){
        checkpoint();
        const groups=condense(cloud,Math.min(80,145-sim.bodies.length));
        const offset={...b};
        for(const [i,g] of groups.entries()){
          const o=i===0?b:sim.spawn('rock');
          o.kind='rock';o.name='Remnant '+o.id;
          delete o.shard;delete o.scars;delete o.infall;
          for(const k of ['x','y','z','vx','vy','vz'])o[k]=offset[k]+g[k];
          o.m=g.m;o.r=offset.r*.52*Math.cbrt(g.m/offset.m);
          o.surface=g.heat>.25?'lava':'stone';
        }
        select(null);mode(0);if(!paused)pause();
        remember(before);notice(groups.length+' debris groups  /  Play to continue');
      }else notice('Original body restored');
      orient(0);
    });
    deep={...run,draw(dt){
      run.draw(dt);frame.time=run.time;backdrop.update(frame,cam,renderer.domElement.height);
      renderer.clear();renderer.render(local,cam);
    }};
  }
  $('Total').onclick=resolveBody;
  function send(){
    audioInit();
    const b=live(follow);
    if(!b||!['planet','moon'].includes(b.kind)){
      const target=sim.bodies.find(o=>o.kind==='planet');
      if(target){select(target.id);notice('World selected  /  Send again when ready');}
      else notice('Create a planet first');
      return;
    }
    const i=$('Body').selectedIndex,angle=$('Angle').selectedIndex;
    const r=b.r*[.085,.32,.77][i],m=b.m*(r/b.r)**3;
    const normal=cam.position.clone().sub(focus).normalize();
    const east=new V(1,0,0).applyQuaternion(cam.quaternion);
    const radial=normal.multiplyScalar(.8).addScaledVector(east,-.6);
    const tangent=east.addScaledVector(radial,.6).normalize();
    const start=2.8*(b.r+r);
    const v=Math.sqrt(2*(m+b.m)/(b.r+r))*[.48,1.4,3.8][$('Speed').selectedIndex];
    const lateral=Math.sqrt(v*v+2*(m+b.m)*(1/(b.r+r)-1/start))*[0,.58,.96,1.36][angle]/2.8;
    const at=radial.clone().multiplyScalar(start).add(b);
    const velocity=radial.multiplyScalar(-Math.sqrt(Math.max(0,v*v-lateral*lateral))).addScaledVector(tangent,lateral);
    const before=capture();checkpoint();
    const incoming=sim.spawn(['rock','moon','planet'][i],at.x,at.y,at.z,b.vx+velocity.x,b.vy+velocity.y,b.vz+velocity.z);
    if(!incoming){history.pop();notice('Body limit reached');return;}
    Object.assign(incoming,{r,m,host:b.id,surface:'stone'});
    if(paused)pause();
    remember(before);notice(incoming.name+'  /  '+$('Angle').value);
  }
  $('Area').onchange=e=>travel(+e.target.value);
  $('Edit').onclick=()=>{
    $('Setup').hidden=!$('Setup').hidden;
    $('Edit').setAttribute('aria-expanded',String(!$('Setup').hidden));
  };
  $('Body').onchange=()=>$('Drop').textContent='Send '+$('Body').value.toLowerCase();
  $('Drop').onclick=send;
  function collide(){
    checkpoint();
    if(sim.bodies.some(b=>b.name==='Penumbra')||!encounter(sim,seed)){
      history.pop();notice('Use New for another encounter');return;
    }
    sky.reset(sim);mode(0);select(null);zoom=1.25;
    rate=3;$('Rate').textContent='4x';
    if(paused)pause();
    notice('Incoming galaxy  /  Penumbra');
  }
  function fresh(){
    rate=region===1||region===4?1:2;$('Rate').textContent=rates[rate]+'x';
    seed=(seed+7919)>>>0;sim=basin(region,seed);select(region&&region!==3?primary().id:null);
    pitch=region?.36:.74;yaw=.21;zoom=region===1||region===4?.635:region===2?.84:1;
    distance=follow?primary().r*6*zoom:spans[region];
    history.length=0;rebuild();if(follow)mode(6);
  }
  function orient(dt){
    let b=live(follow);
    if(!b&&follow!==null){
      follow=null;zoom=region===1?.53:region===4?.32:region===2?.24:1;
      if(current===6)mode(0);
    }
    const target=b||primary();
    const other=!b&&sim.bodies.find(o=>o.name==='Penumbra');
    let mid=other?tmp.copy(target).lerp(other,.45):target;
    // A dispersed world has no stationary primary. Follow the mass centre
    // instead of jumping to whichever shard won the most recent merger.
    if(!b&&region){
      let mass=0;tmp.setScalar(0);
      for(const o of sim.bodies){mass+=o.m;tmp.addScaledVector(o,o.m);}
      mid=tmp.divideScalar(mass);
    }
    const factor=Math.max(1,.98/cam.aspect);
    const fractured=!b&&region&&sim.bodies.find(o=>o.shard);
    const expansion=fractured?1+Math.min(7,Math.max(0,sim.time-fractured.shard.at)*1.05):1;
    const range=(b?b.r*(b.kind==='star'?14:b.kind==='hole'?9:6):spans[region]*expansion)*zoom*factor;
    distance+= (range-distance)*(1-Math.exp(-dt*6));
    // Track a moving center without a permanent lag once the approach ends.
    if(b)focus.add(tmp.copy(target).sub(tracked));
    tracked.copy(target);
    focus.lerp(mid,1-Math.exp(-dt*10));
    cam.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(distance).add(focus);
    cam.lookAt(focus);
    if(rumble>0&&!reduced){
      cam.rotateZ(rumble*.006*Math.sin(sim.time*135));
      cam.rotateX(rumble*.004*Math.cos(sim.time*88));
    }
    cam.updateMatrixWorld();
  }
  function pick(x,y){
    let best=null,score=Infinity;
    for(const b of sim.bodies){
      tmp.copy(b).project(cam);
      if(Math.abs(tmp.z)>1)continue;
      const d=Math.hypot((tmp.x+1)*innerWidth/2-x,(1-tmp.y)*innerHeight/2-y);
      const radius=b.r*innerHeight*1.18/cam.position.distanceTo(b);
      if(d<Math.max(16,radius)&&d<score){score=d;best=b;}
    }
    return best;
  }
  function plane(x,y,center){
    ray.setFromCamera({x:x/innerWidth*2-1,y:1-y/innerHeight*2},cam);
    const t=(center.y-ray.ray.origin.y)/ray.ray.direction.y;
    if(t<=0||t>distance*4)return null;
    return ray.ray.at(t,new V());
  }
  const guide=new T.ArrowHelper(new V(1,0,0),new V(),1,0xffc674);
  view.add(guide);guide.visible=false;
  // A cheap two-body estimate in the anchor frame. The full solver takes
  // over on release, so flybys and close encounters can change this curve.
  const path=new Float32Array(128*3),pathGeo=new T.BufferGeometry();
  pathGeo.setAttribute('position',new T.BufferAttribute(path,3));
  const prediction=new T.Line(pathGeo,new T.LineBasicMaterial({color:0x91f1eb,transparent:true,opacity:.9}));
  prediction.visible=false;prediction.frustumCulled=false;view.add(prediction);
  function predict(at,v,anchor,b){
    if(b===anchor)anchor=live(b.host)||primary();
    if(anchor===b)return;
    const p=at.clone().sub(anchor),vel=v.clone();
    if(b)vel.add(new V(b.vx-anchor.vx,b.vy-anchor.vy,b.vz-anchor.vz));
    const mass=anchor.m+(b?.m||0),r=p.length();
    const dt=Math.min(.25,Math.sqrt(r*r*r/mass)*.045);
    let n=0;
    for(;n<128;n++){
      const d=p.length();
      if(d<anchor.r||d>r*5)break;
      tmp.copy(p).add(anchor).toArray(path,3*n);
      vel.addScaledVector(p,-.5*dt*mass/(d*d*d));
      p.addScaledVector(vel,dt);
      vel.addScaledVector(p,-.5*dt*mass/Math.max(1,p.length()**3));
    }
    pathGeo.setDrawRange(0,n);pathGeo.attributes.position.needsUpdate=true;
    prediction.visible=n>1;
  }
  function launch(x,y,preview){
    if(preview)prediction.visible=guide.visible=false;
    const pushed=current===4,b=live(drag.id);
    const anchor=live(follow)||primary();
    if(pushed&&!b){if(!preview)notice('Start on a body');return;}
    const at=pushed?new V().copy(b):plane(drag.x,drag.y,anchor);
    if(!at){if(!preview)notice('Aim below the horizon');return;}
    const v=plane(x,y,pushed?b:anchor);
    if(!v)return;
    const length=Math.hypot(x-drag.x,y-drag.y);
    v.sub(at);
    const r=Math.max(anchor.r,at.distanceTo(anchor));
    const circular=Math.sqrt(anchor.m/r);
    if(length<6){
      if(pushed)return;
      v.set(anchor.z-at.z,0,at.x-anchor.x).setLength(circular);
    }else v.setLength(Math.min(3,length/innerHeight*5)*Math.max(12,pushed?Math.hypot(b.vx,b.vy,b.vz):circular));
    if(preview){
      if(length>5){
        predict(at,v,anchor,pushed?b:null);
        guide.visible=true;guide.position.copy(at);guide.setDirection(tmp.copy(v).normalize());
        guide.setLength(distance*length/innerHeight,.022*distance,.012*distance);
      }
      return;
    }
    checkpoint();
    if(pushed){
      b.vx+=v.x;b.vy+=v.y;b.vz+=v.z;
      notice(b.name+'  /  speed '+Math.hypot(b.vx,b.vy,b.vz).toFixed(1));
    }else{
      const body=sim.spawn(modes[current],at.x,at.y,at.z,v.x+anchor.vx,v.y+anchor.vy,v.z+anchor.vz);
      if(!body)history.pop();
      notice(body?body.name+' launched':'Body limit reached');
    }
    tone('sine',120,440,.32,.11);
  }
  function cancel(){brush.clear();drag=null;prediction.visible=guide.visible=false;pointers.clear();}
  const span=()=>{const [a,b]=pointers.values();return Math.max(5,Math.hypot(a.x-b.x,a.y-b.y));};
  function magnify(q){
    const b=live(follow);
    zoom=clamp(zoom*q,b?(b.kind==='star'?.21:.4):.035,b?Math.min(60,9000/(b.r*15)):1.7);
  }
  on(field,'wheel',e=>{e.preventDefault();magnify(Math.exp(e.deltaY*.001));});
  on(field,'pointerdown',e=>{
    if(e.button>0)return;
    audioInit();field.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size>1){brush.clear();drag=null;prediction.visible=guide.visible=false;return;}
    drag={x:e.clientX,y:e.clientY,id:pick(e.clientX,e.clientY)?.id,moved:false};
    if(current===6){
      const body=live(follow);
      if(body&&['planet','moon'].includes(body.kind)){
        brush.mark(e.clientX,e.clientY,body);
        drag.paint=brush.size>0;
      }
    }
  });
  on(field,'pointermove',e=>{
    const a=pointers.get(e.pointerId);if(!a)return;
    const dx=e.clientX-a.x,dy=e.clientY-a.y;
    const before=pointers.size===2?span():0;
    a.x=e.clientX;a.y=e.clientY;
    if(before){magnify(before/span());return;}
    if(!drag)return;
    if(Math.hypot(a.x-drag.x,a.y-drag.y)>5)drag.moved=true;
    if(drag.paint)brush.mark(a.x,a.y,live(follow));
    else if(current>0&&current<5)launch(a.x,a.y,true);
    else if(drag.moved){yaw-=dx*.006;pitch=clamp(pitch+dy*.006,.12,1.55);}
  });
  on(field,'pointerup',e=>{
    pointers.delete(e.pointerId);if(!drag)return;
    if(drag.paint&&live(follow)){
      const before=capture();checkpoint();
      const count=brush.release(sim,live(follow));
      if(count){
        if(paused)pause();
        remember(before);
        tone('sine',370,83,.36,.08);
      }else{history.pop();notice('Body limit reached');}
    }else if(current>0&&current<5)launch(e.clientX,e.clientY,false);
    else if(!drag.moved){
      const b=live(drag.id);
      if(!current||current===6){
        if(b){
          select(b.id);
          if(current===6&&!['moon','planet'].includes(b.kind))mode(0);
        }else if(!current)select(null);
      }
      else if(b){
        const before=capture();
        if(sim.explode(b.id)){
          if(!region&&follow===b.id&&!live(b.id))select(sim.bodies.at(-1).id);
          if(paused)pause();
          remember(before);boom(.69,620,1);notice(b.name+' fractured');
        }
        else notice('This body resists rupture');
      }else notice('Tap a visible body');
    }
    cancel();
  });
  on(field,'pointercancel',cancel);on(window,'blur',e=>{if(e.target===window)cancel();});
  function status(){
    const b=live(follow);
    $('Encounter').hidden=!!region||!!b||sim.bodies.some(o=>o.name==='Penumbra');
    $('Count').textContent=sim.bodies.length+' bodies  /  seed '+seed;
    $('Back').disabled=!history.length;
    $('Clock').textContent='T + '+sim.time.toFixed(1);
    $('Type').textContent=b?b.kind==='hole'?'Black hole':b.kind:'Overview';
    $('Name').textContent=b?b.name:region?regions[region]:'Galactic core';
    $('Stats').textContent=b?'Mass '+Number(b.m.toPrecision(4)).toLocaleString()+'   /   Speed '+Math.hypot(b.vx,b.vy,b.vz).toFixed(1):
      sim.bodies.filter(o=>o.kind==='star').length+' stars  /  '+sim.bodies.filter(o=>o.kind==='planet').length+' worlds';
    ui.dataset.bodies=sim.bodies.length;ui.dataset.time=sim.time;ui.dataset.focus=b?.kind||'galaxy';
  }
  function feedback(size){
    if(size<.095||sim.time-lastSound<.065)return;
    lastSound=sim.time;rumble=Math.max(rumble,Math.min(1,size*1.7));
    tone('sine',110,27,.74,.21*rumble);
    boom(.42*rumble,550,.4+rumble*.92);
  }
  let nextUI=0;
  function draw(now){
    const dt=clamp((now-last)/1000,0,.12);last=now;
    cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();
    if(document.getElementById('spaceDeck').open){frame=requestAnimationFrame(draw);return;}
    if(deep){deep.draw(dt);frame=requestAnimationFrame(draw);return;}
    if(!paused)rumble*=Math.exp(-dt*6);
    if(!paused)debt=Math.min(.25,debt+dt*rates[rate]);
    const start=performance.now();
    while(debt>=1/120){
      if(!history.length||sim.time-history[history.length-1].time>=.2){
        checkpoint();
      }
      sim.step(1/120);debt-=1/120;sample();
      if(performance.now()-start>10)break;
    }
    for(const event of sim.events){
      if(event.kind==='impact'){
        const body=live(event.id);
        if(body)spray.spray(body,event);
        if(event.id===follow)feedback(event.scar.size);
      }else if(event.kind==='burst'&&event.id===follow){
        feedback(1.5);sky.burst(event,sim.time);
      }else sky.burst(event,sim.time);
    }
    ui.dataset.tracers=spray.draw(sim,renderer.domElement.height);
    ui.dataset.scars=live(follow)?.scars?.length||0;
    sim.events.length=0;
    brush.draw(sim,live(follow));crust.update(sim.bodies,sim.time);
    orient(dt);sky.update(sim,cam,renderer.domElement.height);art.update(sim.bodies,sim.time,cam);
    if(now>=nextUI){status();nextUI=now+95;}
    $('Mark').hidden=!follow||current===6;
    renderer.clear();renderer.render(view,cam);
    frame=requestAnimationFrame(draw);
  }
  function close(){
    sessions.set(region,{...capture(),history:history.slice()});
    session.controls=[$('Body').selectedIndex,$('Speed').selectedIndex,$('Angle').selectedIndex];
    abort.abort();cancelAnimationFrame(frame);clearTimeout(timer);
    deep?.dispose();art.dispose();crust.dispose();brush.dispose();
    const resources=new Set();
    view.traverse(o=>{if(o.isInstancedMesh)resources.add(o);if(o.geometry)resources.add(o.geometry);if(o.material)resources.add(o.material);});
    for(const r of resources)r.dispose();
    ui.remove();exit();
  }
  const actions={Encounter:collide,Back:rewind,Exit:close,New:fresh,Save:save,Load:load,Pause:pause,Rate:speed,Trail:toggleTrails,
    Wide:()=>select(null),Star:()=>cycle('star'),World:()=>cycle('planet')};
  for(const [name,fn] of Object.entries(actions))$(name).onclick=fn;
  tools.forEach((_,i)=>$('Tool'+i).onclick=()=>mode(i));
  on(window,'keydown',e=>{
    if(document.getElementById('spaceDeck').open||e.target.classList?.contains('spaceTitle')&&e.key==='Enter')return;
    if(e.ctrlKey||e.metaKey||e.altKey||e.target.tagName==='SELECT')return;
    e.stopImmediatePropagation();if(e.repeat)return;
    if(deep){
      if(e.code==='Tab'||e.code==='Enter'||(e.target.tagName==='INPUT'&&e.code.startsWith('Arrow')))return;
      e.preventDefault();deep.key(e.code);return;
    }
    const fn={Escape:close,KeyX:resolveBody,KeyH:cinema,KeyZ:rewind,Space:pause,KeyG:actions.Wide,KeyF:actions.Star,KeyP:actions.World,KeyT:toggleTrails,KeyR:speed}[e.code];
    if(fn){e.preventDefault();fn();}
    if(/^Digit[1-7]$/.test(e.code))mode(+e.code[5]-1);
  });
  if(session.controls){
    [$('Body').selectedIndex,$('Speed').selectedIndex,$('Angle').selectedIndex]=session.controls;
    $('Body').onchange();
  }
  if(sessions.has(region))travel(region);else if(region)fresh();
  mode(region&&follow&&region!==3?6:0);draw(last);
  if(autoBreak)resolveBody();
  return {close,port};
}
