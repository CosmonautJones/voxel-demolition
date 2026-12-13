import {solar,saveSolar,restoreSolar,stepSolar,stopSolar,ignite} from './solar.js';
import {atlas,saveIsland,loadIsland,clearAtlas,forgetIsland} from './atlas.js';
import {islandNames} from './boroughs.js';
import {setupChart,openChart} from './chart.js';
import {flight,crossChannel,fly,flyStep,setupFlight,halt,gravity} from './flight.js';
import {film,captureFrame,restoreFrame,showFrame,playback,leaveFilm,resetFilm} from './history.js';
import {effects,stormState,resumeStorm,reflectCity} from './storm.js';
import {setupClip,stopClip} from './clip.js';
import {citySpan} from './street.js';
import {storm,towerSites,towerCount,districtNames,clearStorm,buildCity,countDown,cityView,stepStorm,strikeCity} from './storm.js';
import {collapse} from './physics.js';
import {stressU,renderer} from './render.js';
import * as THREE from 'three';
import { S } from './state.js';
import { VS, G, STEEL, WOOD, CONC, GLASS, BRICK } from './constants.js';
import { B, put } from './buildings.js';
import { W, LS, LG, delVox } from './world.js';
import { camera, scene } from './render.js';
import { chunks, sliceBodies, solve } from './physics.js';
import { shed, puff, fx, effectsActive } from './fx.js';
import { audioInit, tone, boom, music } from './audio.js';

export const rift={on:false,paused:false};
const $=id=>document.getElementById(id);
const light=new THREE.PointLight(0x62eaff,0,30);
const plane=new THREE.Plane(), point=new THREE.Vector3();
const limit=12, lineY=4;
let idle=0, origin, total, elapsed, used, flash, slow, score, best=0, lastScore, previous, finish;
try { best=Number(localStorage.getItem('rift.best'))||0; } catch {}

// Steel spines, inset glazing, suspended floor decks and asymmetrical crowns.
export function buildRift() {
  clearStorm();
  if(rift.city){
    buildCity(!!film.restore);
    if(film.restore){gravity(film.restore.meta.gravity??9.81);restoreFrame(film.restore);resumeStorm(film.restore.meta.state);}
    return;
  }
  for (const [x0,z0,floors,paint] of [[98,148,6,[.97,.39,.09]],[146,135,9,[.16,.75,.88]],[194,148,7,[.97,.39,.09]]]) {
    B.PX=x0; B.PZ=z0; B.paint=paint;
    for(let f=0;f<=floors;f++){
      const y=12*f, top=f===floors;
      for(let x=0;x<26;x++) for(let z=0;z<22;z++) {
        const rim=x===0||x===25||z===0||z===21;
        const post=(x===1||x===24||x===12)&&(z===1||z===20||z===10);
        put(x,y,z,rim && f%3===0 ? STEEL : CONC);
        if(top) continue;
        if(!rim&&!post) continue;
        for(let h=1;h<12;h++) {
          const u=z===0||z===21?x:z;
          const stripe=u<2||u>=24||u===12||u===13;
          put(x,y+h,z,post?CONC:stripe?STEEL:h===11?CONC:u%5===0?BRICK:GLASS);
        }
      }
    }
    for(let h=1;h<14;h++) for(let x=5;x<=19;x++) for(let z=6;z<16;z++)
      if(h<8&&(x===5||x===19||z===6||z===15||h===7)) put(x,12*floors+h,z,h===7||x===5||x===19?STEEL:WOOD);
      else if(x===6&&z===8) put(x,12*floors+h,z,STEEL);
  }
}

function highCount(){
  let count=0;
  for(let j=0;j<LS.m.count;j++) if(LS.cell[j]>=W.NXZ*(lineY/VS)) count++;
  for(const c of chunks) if(!c.dead) {
    const p=c.mesh.position;
    const allAbove=p.y-c.r>lineY;
    if(p.y+c.r<lineY) continue;
    const {x,y,z,w}=c.mesh.quaternion, a=2*(x*y+w*z), b=1-2*(x*x+z*z), d=2*(y*z-w*x);
    for(let k=0;k<c.n*3;k+=3) if(c.M[k/3]!==GLASS&&(allAbove||p.y+a*c.L[k]+b*c.L[k+1]+d*c.L[k+2]>=lineY)) count++;
  }
  return count;
}

function aim(e) {
  return new THREE.Vector3(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2,.5).unproject(camera);
}
let solarMode=false,returnToStar=null;
function armSolar(on){
  solarMode=on;
  $('rift').classList.toggle('solar',on);
  $('solarMode').setAttribute('aria-pressed',String(on));
  $('riftLine').style.width='';
}
function trace(e){
  const dx=e.clientX-origin.clientX,dy=e.clientY-origin.clientY;
  const l=$('riftLine');
  l.style.left=origin.clientX+'px'; l.style.top=origin.clientY+'px';
  l.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';
  if(solarMode)l.style.width=Math.hypot(dx,dy)+'px';
  l.style.opacity=1;
  return Math.hypot(dx,dy);
}
const chargeAt=e=>Math.min(1,Math.max(0,(e.timeStamp-origin.timeStamp-180)/850));
function slice(e){
  idle=0;
  if(rift.city&&solarMode){
    const drag=trace(e)>=(e.pointerType==='touch'?16:8);
    $('riftLine').style.opacity=0;
    if(solar.active)return;
    if(ignite(aim(origin).sub(camera.position).normalize(),drag?aim(e).sub(camera.position).normalize():null,!!returnToStar)){
      used++;
      $('riftHint').textContent='Starlight focused';
    }else $('riftHint').textContent='Start and end on the island';
    return;
  }
  if(trace(e)<(e.pointerType==='touch'?16:8)) {
    if(rift.city){
      if(strikeCity(aim(e).sub(camera.position).normalize(),chargeAt(e))){
        used++;
        if(!stressU.value)$('riftHint').textContent='Tap to strike / Hold to charge / Drag to slice';
      }else $('riftHint').textContent='Outside the district / Aim at a nearby building';
    }
 $('riftLine').style.opacity=0; return; }
  // A cut removes material. It supplies no momentum. Evaluate identical
  // endpoints in a canonical order, even on a vertical stroke.
  const reverse=origin.clientX>e.clientX || (origin.clientX===e.clientX && origin.clientY>e.clientY);
  plane.setFromCoplanarPoints(camera.position,aim(reverse?e:origin),aim(reverse?origin:e));
  if(plane.normal.y<0) plane.negate();
  const width=rift.city ? .44 : .32;
  let n=sliceBodies(plane,width);
  for(const layer of [LS,LG]) for(let j=layer.m.count-1;j>=0;j--) {
    const i=layer.cell[j],x=(i%W.NX+.5)*VS,y=(Math.floor(i/W.NXZ)+.5)*VS,z=(Math.floor(i/W.NX)%W.NZ+.5)*VS;
    if(Math.abs(plane.distanceToPoint(point.set(x,y,z)))>width) continue;
    if(n%11===0) {
      shed(i,4,0,1,0,.8);
      fx(x,y,z,Math.random()*6-3,Math.random()*4,3,.19,.38,1,-7);
    }
    if(n%103===0) puff(x,y,z,3,1,.75);
    delVox(i); n++;
  }
  if(!n){ $('riftLine').style.opacity=0; $('riftHint').textContent='Missed the skyline. Try another angle.';return; }
  used++;
  const start=chunks.length;
  solve(true);
  // Remember the exposed face, never the swipe direction. Only newly
  // released bodies above this cut can bear against its lower side.
  if(plane.normal.y>.08){
    const face={normal:plane.normal.clone(),offset:plane.constant+width};
    for(let j=start;j<chunks.length;j++){
      const c=chunks[j],d=plane.distanceToPoint(c.mesh.position);
      if(c.n>=80 && d>width && d<=c.r+width)c.face=face;
    }
  }
  S.structDirty=true; S.shadowDirty=true;
  flash=.46;
  light.position.copy(plane.projectPoint(point.set(storm.cx,storm.cy,storm.cz),point)); light.position.z+=4;
  tone('sine',1350,65,.35,.17); boom(.48,280,.85);
  if(rift.city)return;
  $('riftHint').textContent=used<3?'Cut again in midair  /  '+(3-used)+' left':'Watch the skyline settle';
  $('riftPips').textContent='◆'.repeat(3-used)+'◇'.repeat(used);
}
let navigation='',second=null;
const held=new Set();
function moveFocus(right,forward,up=0){
  const c=Math.cos(storm.angle),s=Math.sin(storm.angle);
  storm.cx=THREE.MathUtils.clamp(storm.cx+c*right-s*forward,4,rift.city?citySpan-4:60);
  storm.cz=THREE.MathUtils.clamp(storm.cz-s*right-c*forward,4,rift.city?citySpan-4:60);
  storm.cy=THREE.MathUtils.clamp(storm.cy+up,1,rift.city?75:36);
  S.shadowDirty=true;
}
function clearDrag(){
  navigation='';second=null;held.clear();
  origin=null;$('boltCharge').hidden=true;
  $('riftLine').style.opacity=0;
}
const viewpoints=[
  [33,36.8,6.8,1.57,-.17,.45],
  [8,46.4,5.7,-.55,.17,.18],
  [27.3,41.6,2.95,.17,.045,.105],
  [12.8,12.8,2.14,.02,.015,.027],
  [32,33,19,.83,.22,.64],
  [96,32,10,2.45,.36,.84],
  [32,96,12,-.94,.25,.78],
  [96,96,23,.6,.29,1.12],
  [64,64,9,.34,1.04,2.42]
];
let nextView=0;
function districtAt(x,z){return Number(x>=citySpan/2)+2*Number(z>=citySpan/2);}
// A compact live map. Use the actual parcel registry and the replay's
// standing flags, so rewinding never leaks the current destruction state.
const overview=()=>!flight.active&&storm.cx===citySpan/2&&storm.cz===citySpan/2&&storm.range>=2;
let mapKey='',travel;
function drawMap(frame=null){
  const x=flight.active?camera.position.x:storm.cx,z=flight.active?camera.position.z:storm.cz;
  const yaw=flight.active?camera.rotation.y:storm.angle;
  const key=[Math.round(x),Math.round(z),Math.round(yaw*30),frame?.time??storm.down,flight.active,overview()].join('/');
  if(key===mapKey)return;
  mapKey=key;
  const ctx=$('mapCanvas').getContext('2d');
  ctx.setTransform(2,0,0,2,0,0);ctx.clearRect(0,0,128,128);
  ctx.fillStyle='#072036';ctx.fillRect(0,0,128,128);
  if(!overview()){ctx.fillStyle='#143d53';ctx.fillRect(64*(x>=64),64*(z>=64),64,64);}
  ctx.fillStyle='#42708a';ctx.fillRect(63.5,0,1,128);ctx.fillRect(0,63.5,128,1);
  towerSites.forEach((b,i)=>{
    ctx.fillStyle=(frame?frame.meta.state.standing[i]:b.standing)?['#8ad1ec','#e8af71','#86dcb6','#c5b6f9'][districtAt(b.x*VS,b.z*VS)]:'#ff4942';
    const w=b.roof>110?6:4;
    ctx.fillRect(b.x*VS-w/2,b.z*VS-w/2,w,w);
  });
  if(overview())return;
  ctx.translate(x,z);ctx.rotate(-yaw);ctx.fillStyle='#fff';ctx.strokeStyle='#102437';ctx.lineWidth=1.6;
  ctx.beginPath();ctx.moveTo(0,-9);ctx.lineTo(6,6);ctx.lineTo(0,3);ctx.lineTo(-6,6);
  ctx.closePath();ctx.fill();ctx.stroke();
}
function showDistrict(){
  const button=$('districtJump'),label=overview()?'City':districtNames[districtAt(storm.cx,storm.cz)];
  if(button.textContent!==label)button.textContent=label;
}
function home(){
  nextView=0;
  Object.assign(storm,rift.city?{cx:32,cz:32,cy:10,angle:.33,tilt:.53,range:1}
    :{cx:32,cz:30,cy:10,angle:.27,tilt:-.038,range:1});
  S.shadowDirty=true;
}
function begin(keepFlying=false){
  stopSolar();armSolar(false);
  mapKey='';if(!keepFlying)fly(false);gravity(9.81);
  S.shake=0;home();$('orbitMode').textContent='Orbit';
  $('orbitMode').setAttribute('aria-pressed','false');
  clearDrag(); resetFilm(); $('rift').classList.remove('review'); $('review').disabled=true;
  idle=used=elapsed=flash=score=0; lastScore=-1; finish=false; slow=1;
  total=highCount(); light.intensity=0;
  $('riftPips').textContent='◆◆◆';
  $('riftHint').textContent='Drag to slice / Clear 80% above 4 m / Orbit to change angle';
  $('riftBest').textContent='BEST  '+best+'%';
  $('riftSpeed').textContent='Slow motion';
  $('riftSpeed').setAttribute('aria-pressed','false');
  $('rift').classList.remove('done');
  $('rift').classList.toggle('city',rift.city);$('review').textContent='Replay';
  $('riftStress').setAttribute('aria-pressed','false');
  $('riftTitle').textContent=rift.city?'STORM':'RIFT';
  $('riftSwitch').textContent=rift.city?'Switch to Rift':'Switch to Storm';
  $('riftUnit').textContent=rift.city?'TOWERS DOWN':'SECONDS';
  if(rift.city){
    $('riftHint').textContent=matchMedia('(pointer:fine)').matches?'Click to strike / Hold to charge / Drag to slice / N for islands':'Tap to strike / Hold to charge / Swipe to slice';
    $('riftPips').textContent='';
    $('atlasOpen').textContent=islandNames[atlas.id];
    $('riftBest').textContent='';
  }
  $('riftScore').textContent='0%'; $('riftTime').textContent=rift.city?'0 / '+towerCount:'12.0';
}
export function initRift(load,reset,menu){
  document.body.insertAdjacentHTML('beforeend',`
  <section id="rift" hidden aria-label="Rift">
    <div id="riftField"><i id="riftLine"></i><i id="boltCharge" hidden></i></div>
    <header><div><b id="riftTitle">RIFT</b><span id="riftPips"></span></div>
    <div id="riftNumbers"><span>CLEARED <strong id="riftScore"></strong></span><span><span id="riftUnit">SECONDS</span> <strong id="riftTime"></strong></span></div>
    <div><button id="riftSwitch">Storm city</button> <button id="riftExit">Menu</button></div></header>
    <div id="roll"><button id="atlasOpen" title="World map (N)" aria-label="Open world map"></button><button id="solarMode" title="Solar beam (B)" aria-pressed="false">Solar</button><button id="districtJump" title="Next district (M)" aria-label="Next district">Downtown</button><button id="review" disabled>Replay</button><button id="clip">Record</button></div>
    <button id="cityMap" title="City overview (G)" aria-label="City overview"><canvas id="mapCanvas" width="256" height="256"></canvas></button>
    <div id="timeline"><button id="playFilm">Pause</button><input type="range" id="scrub" aria-label="Replay position" min="0" step="1"><button id="resumeFilm">Resume here</button></div>
    <aside id="cityTools"><button id="orbitMode" aria-pressed="false" title="Toggle drag to orbit (C)">Orbit</button><button id="tiltUp" aria-label="Higher angle" title="Higher angle">&#8593;</button><button id="turnL" aria-label="Orbit left">↶</button><button id="turnR" aria-label="Orbit right">↷</button><button id="tiltDown" aria-label="Lower angle" title="Lower angle">&#8595;</button><button id="zoomIn" aria-label="Zoom in">+</button><button id="zoomOut" aria-label="Zoom out">−</button><button id="nextView" aria-label="Next camera view" title="Cycle views (V)"><svg width="19" height="17" viewBox="0 0 24 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M2 5h5l2-3h6l2 3h5v13H2Z"/><circle cx="12" cy="11" r="4"/></svg></button><button id="homeView" aria-label="Reset camera" title="Reset camera (Home)">&#8962;</button></aside>
    <dialog id="breakPanel" aria-labelledby="breakTitle">
      <small id="breakMode"></small><h2 id="breakTitle">Paused</h2>
      <p id="breakStats"></p>
      <button id="continueRun" autofocus>Resume</button>
      <button id="retryRun">Restart</button>
      <button id="leaveRun">Return to menu</button>
    </dialog>
    <footer><div id="riftHint" aria-live="polite"></div><div><button id="pauseRun" aria-label="Pause" title="Pause (P or Esc)">&#10074;&#10074;</button><button id="riftStress">Stress</button><button id="riftSpeed">Slow motion</button><button id="riftReset">Restart</button><span id="riftBest"></span></div></footer>
  </section>`);
  const field=$('riftField');
  setupClip($('clip'));
  $('solarMode').onclick=()=>{
    if(!rift.city||rift.paused||flight.active||film.on)return;
    clearDrag();
    if($('orbitMode').getAttribute('aria-pressed')==='true')$('orbitMode').click();
    armSolar(!solarMode);
    $('riftHint').textContent=solarMode?'Tap to bore / Drag between targets to sweep':'Tap for lightning / Drag to slice';
  };
  function toggleFlight(){
    if(!rift.city||film.on||rift.paused)return;
    clearDrag();idle=0;
    const district=flight.active ? districtAt(camera.position.x,camera.position.z) : overview()?0:districtAt(storm.cx,storm.cz);
    armSolar(false);fly(!flight.active,district);
    if(flight.active){
      used++;finish=false;
      $('riftHint').textContent='Drag to steer / WASD + Q E / Shift to boost / Hold Space for power';
    }else{
      $('riftPips').textContent='';home();storm.cx+=district%2*64;storm.cz+=district>=2?64:0;
      if(district===3)storm.cy=18;
      $('riftHint').textContent='Click to strike / Hold to charge / Drag to slice / F to fly';
    }
  }
  setupFlight(field,()=>rift.on&&rift.city&&!rift.paused&&!film.on,toggleFlight);
  // Keep the simulation paused behind the chart. The dialog owns focus.
  function closeChart(){rift.paused=false;S.shadowDirty=true;}
  travel=(id,crossing=false)=>{
    closeChart();
    if(id===atlas.id||!Number.isInteger(id)||id<0||id>8)return;
    stopClip();clearDrag();
    const airborne=flight.active,power=flight.power,pace=slow;
    countDown();
    saveIsland({solar:saveSolar(),state:stormState(),gravity:G,down:storm.down,score,used,total,elapsed});
    resetFilm();
    atlas.id=id;
    const frame=loadIsland(id);
    film.restore=frame;
    try{reset();}finally{film.restore=null;}
    begin(crossing);
    if(frame){
      const m=frame.meta;
      restoreSolar(m.solar);gravity(m.gravity);score=m.score;total=m.total;used=m.used;elapsed=m.elapsed;
      storm.down=m.down;
    }
    if(airborne){
      if(!crossing)fly(true,0,power);
      used=Math.max(used,1);
      $('riftHint').textContent='Shift to boost / Fly across the water / N for islands';
    }
    if(crossing){slow=pace;$('riftSpeed').textContent=slow===1?'Slow motion':slow+'x speed';$('riftSpeed').setAttribute('aria-pressed',String(slow!==1));}
    $('riftTime').textContent=storm.down+' / '+towerCount;
    $('riftScore').textContent=score+'%';
    S.shadowDirty=true;
  };
  setupChart(id=>travel(id),closeChart);
  $('atlasOpen').onclick=()=>{
    if(!rift.city||rift.paused||film.on)return;
    clearDrag();halt();rift.paused=true;
    const ruins=new Map(atlas.ruins);
    ruins.set(atlas.id,towerSites.map(b=>b.standing));
    openChart(atlas.id,ruins);
  };
  const panel=$('breakPanel');
  function pauseRun(){
    if(!rift.on||rift.paused)return;
    clearDrag();halt();rift.paused=true;
    $('breakMode').textContent=rift.city?'Storm':'Rift';
    $('breakStats').textContent=$('riftScore').textContent+' cleared   /   '+$('riftTime').textContent+(rift.city?' towers down':' s left');
    panel.showModal();
  }
  function resume(){
    panel.close();rift.paused=false;S.shadowDirty=true;
    $('pauseRun').blur();
  }
  panel.oncancel=e=>{e.preventDefault();resume();};
  $('pauseRun').onclick=pauseRun;
  $('continueRun').onclick=resume;
  $('retryRun').onclick=()=>{resume();$('riftReset').click();};
  $('leaveRun').onclick=()=>{resume();exit();};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseRun();});
  window.addEventListener('resize',()=>{if(rift.on&&origin)clearDrag();});
  function syncReviewControls(){
    $('riftStress').disabled=film.on;
    $('orbitMode').disabled=film.on;
  }
  let liveSolar;
  function closeReview(){
    if(film.on)restoreSolar(liveSolar);liveSolar=null;
    leaveFilm();syncReviewControls();$('rift').classList.remove('review');
    $('review').textContent='Replay';lastScore=-1;
    $('riftHint').textContent='Tap for lightning or swipe to slice';
  }
  $('review').onclick=()=>{
    if(flight.active)toggleFlight();
    clearDrag();
    if($('orbitMode').getAttribute('aria-pressed')==='true')$('orbitMode').click();
    if(film.on){closeReview();return;}
    if(!film.length)return;
    liveSolar=saveSolar();armSolar(false);playback([...effects(),light]);syncReviewControls();
    $('rift').classList.add('review');$('review').textContent='Live';
    $('scrub').max=film.length-1;$('playFilm').textContent='Pause';
    $('riftHint').textContent='Drag to orbit · Scrub back and resume to change the outcome';
  };
  $('scrub').oninput=e=>{S.shadowDirty=true;film.playing=false;film.cursor=+e.target.value;$('playFilm').textContent='Play';};
  $('playFilm').onclick=()=>{
    if(film.cursor>=film.length-1){film.cursor=0;film.playing=false;}
    film.playing=!film.playing;$('playFilm').textContent=film.playing?'Pause':'Play';
  };
  $('resumeFilm').onclick=()=>{
    const frame=showFrame(),view=[storm.angle,storm.tilt,storm.range,storm.cx,storm.cy,storm.cz];
    closeReview();resetFilm();film.restore=frame;
    reset();film.restore=null;restoreSolar(frame.meta.solar);
    [storm.angle,storm.tilt,storm.range,storm.cx,storm.cy,storm.cz]=view;

    idle=0;used=frame.meta.used;elapsed=frame.time;lastScore=-1;flash=light.intensity=0;
    $('review').disabled=true;$('riftStress').setAttribute('aria-pressed','false');
  };
  function open(city=false){
    if(rift.on)return;
    if(S.played && !confirm('Leave the current run and start '+(city?'Storm':'Rift')+'?')) return;
    previous={level:S.level,camp:S.camp,actC:S.actC,weapon:S.weapon,gravity:S.gravity,menuTab:S.menuTab};
    rift.city=city;rift.on=true; S.gravity='Site'; S.menuTab='free'; S.shake=0;
    document.body.classList.add('inRift'); $('rift').hidden=false;
    scene.add(light); load();begin();
  }
  rift.relay=(name,back)=>{
    open(true);
    if(!rift.on){back();return;}
    returnToStar=back;
    $('riftExit').textContent='Cosmos';
    $('leaveRun').textContent='End run and return to Cosmos';
    $('solarMode').click();
    $('riftHint').textContent=name+' linked / Tap or drag for a triple beam';
  };
  function exit(){
    stopSolar();fly(false);clearAtlas();
    music(S.musicOn?'music_menu':'',.2);
    stopClip();resetFilm();syncReviewControls();clearDrag(); clearStorm(); rift.on=false; scene.remove(light); $('rift').hidden=true;
    document.body.classList.remove('inRift'); Object.assign(S,previous);
    S.shake=0; reset();menu();
    if(returnToStar){
      const resume=returnToStar;returnToStar=null;
      $('riftExit').textContent='Menu';$('leaveRun').textContent='Return to menu';
      resume();
    }
    if(['#rift','#storm','#flight','#solar'].includes(location.hash)) history.replaceState(null,'',location.pathname+location.search);
  }
  $('openRift').onclick=()=>{audioInit();open();};
  $('openStorm').onclick=()=>{audioInit();open(true);};
  $('riftSwitch').onclick=()=>{stopClip();closeReview();resetFilm();clearAtlas();rift.city=!rift.city;reset();begin();};
  $('riftStress').onclick=()=>{
    if(flight.active)return;
    stressU.value=1-stressU.value;S.shadowDirty=true;
    $('riftStress').setAttribute('aria-pressed',String(!!stressU.value));
    $('riftHint').textContent=stressU.value?'Support load   /   Green · stable     Amber · strained     Red · critical':rift.city?'Tap for lightning or swipe to slice':'Drag through the towers';
  };
  function adjust(turn,scale){storm.angle+=turn;storm.range=THREE.MathUtils.clamp(storm.range*scale,rift.city ? .025*52/Math.max(52,39/camera.aspect) : .16,rift.city?3.35:1.65);S.shadowDirty=true;}
  $('homeView').onclick=home;
  $('cityMap').onclick=()=>{
    if(flight.active)toggleFlight();
    clearDrag();Object.assign(storm,{cx:64,cz:64,cy:9,tilt:1.12,angle:0,range:2.3,shake:0});
    S.shadowDirty=true;
  };
  $('districtJump').onclick=()=>{
    clearDrag();
    const next=(districtAt(storm.cx,storm.cz)+1)%4;
    Object.assign(storm,{cx:next%2?96:32,cz:next>=2?96:32,cy:next===3?18:10,
      tilt:.55,angle:[.33,2.42,-.85,.62][next],range:next===3?1.14:1,shake:0});
    showDistrict();S.shadowDirty=true;
  };
  $('nextView').onclick=()=>{
    clearDrag();
    const [cx,cz,cy,angle,tilt,distance]=viewpoints[nextView];
    nextView=(nextView+1)%viewpoints.length;
    // Keep the camera at the same physical distance on portrait screens.
    const range=distance*52/Math.max(52,39/camera.aspect);
    Object.assign(storm,{cx,cz,cy,angle,tilt,range,shake:0});
    S.shadowDirty=true;
  };
  for(const button of $('cityTools').children){
    if(!button.title)button.title=button.getAttribute('aria-label')||button.textContent;
  }
  function pitch(delta){
    storm.tilt=THREE.MathUtils.clamp(storm.tilt+delta,-.65,1.53);
    S.shadowDirty=true;
  }
  $('tiltUp').onclick=()=>pitch(.16);
  $('tiltDown').onclick=()=>pitch(-.16);
  $('orbitMode').onclick=()=>{
    clearDrag();
    const on=$('orbitMode').getAttribute('aria-pressed')!=='true';
    $('orbitMode').setAttribute('aria-pressed',String(on));
    $('orbitMode').textContent=on?'Aim':'Orbit';
    $('riftHint').textContent=on?'Drag to orbit / Select Aim to return':solarMode?'Tap to bore / Drag between targets to sweep':rift.city?'Tap to strike / Drag to slice':'Drag to slice / Clear 80% above 4 m';
  };
  $('turnL').onclick=()=>adjust(-.35,1);
  $('turnR').onclick=()=>adjust(.35,1);
  $('zoomIn').onclick=()=>adjust(0,.82);
  $('zoomOut').onclick=()=>adjust(0,1.22);
  field.onwheel=e=>{e.preventDefault();if(flight.active)return;adjust(0,Math.exp(e.deltaY*.001));};
  $('riftExit').onclick=exit;
  $('riftReset').onclick=()=>{const again=flight.active;if(rift.city)forgetIsland(atlas.id);stopClip();closeReview();resetFilm();reset();begin();if(again)toggleFlight();};
  $('riftSpeed').onclick=()=>{
    slow=slow===1 ? .5 : slow===.5 ? .2 : 1;
    $('riftSpeed').textContent=slow===1?'Slow motion':slow+'× speed';
    $('riftSpeed').setAttribute('aria-pressed',String(slow!==1));
  };
  field.oncontextmenu=e=>{e.preventDefault();};

  field.onpointerdown=e=>{
    if(flight.active)return;
    if(e.pointerType==='touch'&&origin?.pointerType==='touch'&&!second){
      field.setPointerCapture(e.pointerId);second=e;navigation='touch';
      $('boltCharge').hidden=true;$('riftLine').style.opacity=0;return;
    }
    if(!origin && ($('orbitMode').getAttribute('aria-pressed')==='true'||e.button===2||e.button===1||e.shiftKey)){
      e.preventDefault();field.setPointerCapture(e.pointerId);origin=e;
      navigation=e.button!==1&&!e.shiftKey?'orbit':'pan';return;
    }
    if(finish||(!rift.city&&used===3)||origin||e.button!==0)return;
    // A fast orbit followed by a click may arrive between animation frames.
    if(S.shadowDirty)cityView(0,rift.city);
    if(film.on){field.setPointerCapture(e.pointerId);origin=e;return;}
    audioInit(); music(S.musicOn?'music_fight':'',.14);
    field.setPointerCapture(e.pointerId); origin=e; flash=0; light.intensity=0;
    if(rift.city&&!solarMode){
      const ring=$('boltCharge');
      ring.style.left=e.clientX+'px';ring.style.top=e.clientY+'px';ring.hidden=false;
    }
  };
  field.onpointermove=e=>{
    if(navigation==='touch'){
      if(e.pointerId!==origin.pointerId&&e.pointerId!==second.pointerId)return;
      const a=e.pointerId===origin.pointerId?origin:second,b=a===origin?second:origin;
      const span=p=>Math.max(10,Math.hypot(p.clientX-b.clientX,p.clientY-b.clientY));
      const scale=storm.range*36/innerHeight;
      moveFocus((a.clientX-e.clientX)*scale,(e.clientY-a.clientY)*scale);
      adjust(0,span(a)/span(e));
      if(a===origin)origin=e;else second=e;
      return;
    }
    if(origin?.pointerId!==e.pointerId)return;
    if(navigation==='pan'){
      const scale=storm.range*72/innerHeight;
      moveFocus((origin.clientX-e.clientX)*scale,(e.clientY-origin.clientY)*scale);
      origin=e;
    }else if(film.on||navigation==='orbit'){
      S.shadowDirty=true;
      storm.angle-=(e.clientX-origin.clientX)*.006;
      pitch((e.clientY-origin.clientY)*.005);
      origin=e;
    }else if(trace(e)>=(e.pointerType==='touch'?16:8))$('boltCharge').hidden=true;
  };
  field.onpointerup=e=>{if(origin?.pointerId===e.pointerId)$('boltCharge').hidden=true;if(navigation==='touch'){clearDrag();return;}if(origin?.pointerId===e.pointerId){if(!film.on&&!navigation)slice(e);origin=null;navigation='';}};
  field.onpointercancel=clearDrag;
  field.onlostpointercapture=e=>{
    if(origin?.pointerId===e.pointerId||second?.pointerId===e.pointerId)clearDrag();
  };
  window.addEventListener('blur',clearDrag);
  window.addEventListener('keyup',e=>held.delete(e.code),true);
  window.addEventListener('keydown',e=>{
    if(!rift.on||$('atlasChart')?.open)return;
    e.stopImmediatePropagation();
    if(e.code==='Escape'||e.code==='KeyP'){
      e.preventDefault();
      if(!e.repeat){if(rift.paused)resume();else pauseRun();}
      return;
    }
    if(rift.paused||e.target.tagName==='INPUT')return;
    if(!e.ctrlKey&&!e.altKey&&!e.metaKey&&/^Key[WASDQE]$/.test(e.code)){
      e.preventDefault();held.add(e.code);
    }else if(!e.repeat&&e.code==='KeyC'&&!e.ctrlKey&&!e.metaKey)$('orbitMode').click();
    else if(rift.city&&!e.repeat&&e.code==='KeyB'&&!e.ctrlKey&&!e.metaKey)$('solarMode').click();
    else if(rift.city&&!e.repeat&&e.code==='KeyN'&&!e.ctrlKey&&!e.metaKey)$('atlasOpen').click();
    else if(rift.city&&!e.repeat&&e.code==='KeyG'&&!e.ctrlKey&&!e.metaKey)$('cityMap').click();
    else if(rift.city&&!e.repeat&&e.code==='KeyM'&&!e.ctrlKey&&!e.metaKey)$('districtJump').click();
    else if(rift.city&&!e.repeat&&e.code==='KeyV'&&!e.ctrlKey&&!e.metaKey)$('nextView').click();
    else if(e.code==='Home'){
      e.preventDefault();$('homeView').click();
    }
    else if(!e.repeat && e.code==='KeyR')$('riftReset').click();
    else if(!e.repeat && e.code==='Space' && e.target.tagName!=='BUTTON'){e.preventDefault();$('riftSpeed').click();}
  },true);
  if(['#rift','#storm','#flight','#solar'].includes(location.hash)){
    open(location.hash!=='#rift');
    if(location.hash==='#solar')$('solarMode').click();
    if(location.hash==='#flight'&&rift.on)toggleFlight();
  }
}
export function stepRift(dt,world){
  if(document.hidden)return false;
  if(rift.paused){
    if(!S.shadowDirty)return false;
    if(!flight.active)cityView(0,rift.city);
    if(rift.city)reflectCity(0);
    return true;
  }
  if(!flight.active&&held.size&&(!origin||navigation||film.on)){
    const step=dt*Math.max(1.4,storm.range*22);
    const axis=(a,b)=>step*(held.has('Key'+a)-held.has('Key'+b));
    moveFocus(axis('D','A'),axis('W','S'),axis('E','Q'));
  }
  if(film.on){
    if(!film.playing&&!S.shadowDirty)return false;
    if(film.playing)film.cursor=Math.min(film.length-1,film.cursor+dt*(slow*10));
    if(film.cursor>=film.length-1){film.playing=false;$('playFilm').textContent='Play';}
    const frame=showFrame();restoreSolar(frame.meta.solar);
    $('scrub').value=Math.floor(film.cursor);
    $('riftBest').textContent='Replay  /  '+frame.time.toFixed(1)+' s';
    $('riftTime').textContent=frame.meta.down+' / '+towerCount;
    $('riftScore').textContent=frame.meta.score+'%';
    cityView(dt);showDistrict();drawMap(frame);reflectCity(0,frame);return true;
  }
  // The guide is a DOM overlay. Idle and completed scenes only need a frame
  // on entry or resize, even when the player is lining up the first swipe.
  if (!flight.active && (!used || finish || (rift.city && idle>=1)) && !S.shadowDirty && rift.w===innerWidth && rift.h===innerHeight) return false;
  rift.w=innerWidth; rift.h=innerHeight;
  const sim=finish?0:dt*(origin&&!navigation ? .07 : flash>.23 ? Math.min(.4,slow) : slow);
  if(used) elapsed=rift.city?elapsed+sim:Math.min(limit,elapsed+sim);
  if(flash>0){
    flash=Math.max(0,flash-dt); light.intensity=flash**2*1400;
    $('riftLine').style.opacity=flash*2;
  }
  if(rift.city){
    stepStorm(sim,dt);
    if(solar.active){
      const broken=stepSolar(sim,storm);
      if(broken!==undefined&&solarMode)$('riftHint').textContent=broken.toLocaleString()+' voxels vaporized  /  Tap or drag again';
    }
    if(flight.active){
      flyStep(sim);
      const destination=crossChannel();
      if(destination!==null)travel(destination,true);
      const name=districtNames[districtAt(camera.position.x,camera.position.z)];
      if($('riftPips').textContent!==name)$('riftPips').textContent=name;
    }else {cityView(dt);showDistrict();}
    drawMap();world(used?sim:0,sim);
    reflectCity(sim);
    // Let the last HUD and probe updates land before sleeping. A new
    // gesture, resize or camera change wakes the renderer.
    const active=solar.active||flight.active||chunks.length||S.structDirty||S.crushT>0||storm.light>0||flash>0||effectsActive();
    const settled=idle===0&&!active;
    idle=active?0:idle+sim;
    if(elapsed-lastScore>.18||settled){
      lastScore=elapsed;
      score=Math.max(0,Math.round(100*(1-highCount()/Math.max(1,total))));$('riftScore').textContent=score+'%';
      $('riftTime').textContent=countDown()+' / '+towerCount;
      $('riftBest').textContent='Largest '+collapse.largest.toLocaleString()+'  ·  '+Math.round(collapse.released*.008).toLocaleString()+' t moved';
    }
    if(solar.active||flight.active||!used||idle<.2&&!active||elapsed<2||chunks.some(c=>c.n>35&&(c.vel.lengthSq()>.04||c.om.lengthSq()>.02))||S.structDirty||storm.light>0||flash>0){
      captureFrame(elapsed,{solar:saveSolar(),state:stormState,gravity:G,down:storm.down,score,used});
      $('review').disabled=film.length<2;
    }
    return true;
  }
  cityView(dt,false);
  if(finish)return true;
  world(used?sim:0,sim);
  if(elapsed-lastScore>.09 || elapsed===limit){
    lastScore=elapsed;
    score=Math.max(0,Math.round(100*(1-highCount()/Math.max(1,total))));
    $('riftScore').textContent=score+'%'; $('riftTime').textContent=(limit-elapsed).toFixed(1);
    if(elapsed===limit){
      finish=true;clearDrag();
      best=Math.max(score,best);
      try{localStorage.setItem('rift.best',best);}catch{}
      $('riftBest').textContent='BEST  '+best+'%';
      $('riftHint').textContent=(score>=80?'Skyline cleared':'Try a lower cut')+'  /  '+score+'%';
      $('rift').classList.add('done');
      tone('sine',220,score>=80?880:110,.6,.17);
    }
  }
  return true;
}
