import * as THREE from 'three';
import { S } from './state.js';
import { VS, STEEL, WOOD, CONC, GLASS, BRICK } from './constants.js';
import { B, put } from './buildings.js';
import { W, LS, LG, delVox } from './world.js';
import { camera, scene } from './render.js';
import { chunks, sliceBodies, solve } from './physics.js';
import { shed, puff, fx } from './fx.js';
import { audioInit, tone, boom, music } from './audio.js';

export const rift={on:false};
const $=id=>document.getElementById(id);
const light=new THREE.PointLight(0x62eaff,0,30);
const plane=new THREE.Plane(), point=new THREE.Vector3();
const limit=12, lineY=4;
let origin, total, elapsed, used, flash, slow, score, best=0, lastScore, previous, finish;
try { best=Number(localStorage.getItem('rift.best'))||0; } catch {}

// Steel spines, inset glazing, suspended floor decks and asymmetrical crowns.
export function buildRift() {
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
    if(p.y-c.r>lineY) {count+=c.n;continue;}
    if(p.y+c.r<lineY) continue;
    const {x,y,z,w}=c.mesh.quaternion, a=2*(x*y+w*z), b=1-2*(x*x+z*z), d=2*(y*z-w*x);
    for(let k=0;k<c.n*3;k+=3) if(p.y+a*c.L[k]+b*c.L[k+1]+d*c.L[k+2]>=lineY) count++;
  }
  return count;
}

function aim(e) {
  return new THREE.Vector3(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2,.5).unproject(camera);
}
function trace(e){
  const dx=e.clientX-origin.clientX,dy=e.clientY-origin.clientY;
  const l=$('riftLine');
  l.style.left=origin.clientX+'px'; l.style.top=origin.clientY+'px';
  l.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';
  l.style.opacity=1;
  return Math.hypot(dx,dy);
}
function slice(e){
  if(trace(e)<24) { $('riftLine').style.opacity=0; return; }
  plane.setFromCoplanarPoints(camera.position,aim(origin),aim(e));
  if(plane.normal.y<0) plane.negate();
  const width=.32;
  let n=sliceBodies(plane,width);
  const air=chunks.length;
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
  solve(true); S.structDirty=true; S.shadowDirty=true;
  // The sweep carries newly freed decks sideways. Subsequent motion is simulated.
  const sign=e.clientX>=origin.clientX?1:-1;
  for(let k=air;k<chunks.length;k++) {
    const c=chunks[k];
    c.vel.x+=sign*2.6; c.vel.y+=.55; c.om.z-=sign*.48;
  }
  flash=.46;
  light.position.copy(plane.projectPoint(point.set(32,10,31),point)); light.position.z+=4;
  tone('sine',1350,65,.35,.17); boom(.48,280,.85);
  $('riftHint').textContent=used<3?'Cut again in midair  /  '+(3-used)+' left':'Watch the skyline settle';
  $('riftPips').textContent='◆'.repeat(3-used)+'◇'.repeat(used);
}
function clearDrag(){
  origin=null;
  $('riftLine').style.opacity=0;
}
function begin(){
  clearDrag(); used=elapsed=flash=score=0; lastScore=-1; finish=false; slow=false;
  total=highCount(); light.intensity=0;
  $('riftPips').textContent='◆◆◆';
  $('riftHint').textContent='Drag a line through the towers. Clear 80% above 4 m.';
  $('riftBest').textContent='BEST  '+best+'%';
  $('riftSpeed').textContent='Slow motion';
  $('riftSpeed').setAttribute('aria-pressed','false');
  $('rift').classList.remove('done');
  $('riftScore').textContent='0%'; $('riftTime').textContent='12.0';
}
export function initRift(load,reset,menu){
  document.body.insertAdjacentHTML('beforeend',`
  <section id="rift" hidden aria-label="Rift">
    <div id="riftField"><i id="riftLine"></i></div>
    <header><div><b>RIFT</b><span id="riftPips"></span></div>
    <div id="riftNumbers"><span>CLEARED <strong id="riftScore"></strong></span><span>SECONDS <strong id="riftTime"></strong></span></div>
    <button id="riftExit">Menu</button></header>
    <footer><div id="riftHint" aria-live="polite"></div><div><button id="riftSpeed">Slow motion</button><button id="riftReset">Restart</button><span id="riftBest"></span></div></footer>
  </section>`);
  const field=$('riftField');
  function open(){
    if(rift.on)return;
    if(S.played && !confirm('Leave the current run and start Rift?')) return;
    previous={level:S.level,camp:S.camp,actC:S.actC,weapon:S.weapon,gravity:S.gravity,menuTab:S.menuTab};
    rift.on=true; S.gravity='Site'; S.menuTab='free'; S.shake=0;
    document.body.classList.add('inRift'); $('rift').hidden=false;
    scene.add(light); load();begin();
  }
  function exit(){
    music(S.musicOn?'music_menu':'',.2);
    clearDrag(); rift.on=false; scene.remove(light); $('rift').hidden=true;
    document.body.classList.remove('inRift'); Object.assign(S,previous);
    S.shake=0; reset();menu();
    if(location.hash==='#rift') history.replaceState(null,'',location.pathname+location.search);
  }
  $('openRift').onclick=()=>{audioInit();open();};
  $('riftExit').onclick=exit;
  $('riftReset').onclick=()=>{reset();begin();};
  $('riftSpeed').onclick=()=>{
    slow=!slow; $('riftSpeed').textContent=slow?'Normal speed':'Slow motion';
    $('riftSpeed').setAttribute('aria-pressed',String(slow));
  };
  field.onpointerdown=e=>{
    if(finish||used===3||origin||e.button!==0)return;
    audioInit(); music(S.musicOn?'music_fight':'',.14);
    field.setPointerCapture(e.pointerId); origin=e; flash=0; light.intensity=0;
  };
  field.onpointermove=e=>{if(origin?.pointerId===e.pointerId)trace(e);};
  field.onpointerup=e=>{if(origin?.pointerId===e.pointerId){slice(e);origin=null;}};
  field.onpointercancel=clearDrag;
  window.addEventListener('blur',()=>{if(origin)clearDrag();});
  window.addEventListener('keydown',e=>{
    if(!rift.on)return;
    e.stopImmediatePropagation();
    if(e.code==='Escape')exit();
    else if(!e.repeat && e.code==='KeyR')$('riftReset').click();
    else if(!e.repeat && e.code==='Space' && e.target.tagName!=='BUTTON'){e.preventDefault();$('riftSpeed').click();}
  },true);
  if(location.hash==='#rift')open();
}
export function stepRift(dt,world){
  if(document.hidden)return false;
  // The guide is a DOM overlay. Idle and completed scenes only need a frame
  // on entry or resize, even when the player is lining up the first swipe.
  if ((!used || finish) && !S.shadowDirty && rift.w===innerWidth && rift.h===innerHeight) return false;
  rift.w=innerWidth; rift.h=innerHeight;
  const sim=finish?0:dt*(origin ? .07 : slow ? .23 : flash>.23 ? .4 : 1);
  if(used) elapsed=Math.min(limit,elapsed+sim);
  if(flash>0){
    flash=Math.max(0,flash-dt); light.intensity=flash**2*1400;
    $('riftLine').style.opacity=flash*2;
  }
  const distance=Math.max(26,23/camera.aspect);
  const a=.27-.042*elapsed;
  camera.position.set(32+Math.sin(a)*distance,9+elapsed*.44,30+Math.cos(a)*distance);
  camera.lookAt(32,10-4*Math.min(1,elapsed/6),30);
  camera.updateMatrixWorld();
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
