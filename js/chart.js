import {islandLots,islandNames} from './boroughs.js';

// One chart unit = one metre. Islands occupy the middle 128 m of a 160 m cell.
const pitch=160,span=pitch*3,scale=.2;
const colors=['#75d7fd','#ffce79','#ff8a77','#6ee7c4','#a4e9ff','#b39bff','#ff9974','#79decf','#ffb6ed'];
let panel,buttons,current,select,details;
const $=id=>document.getElementById(id);
function chart(canvas,sites,ruins){
  const g=canvas.getContext('2d');
  g.setTransform(3,0,0,3,0,0);
  const water=g.createLinearGradient(0,0,span,span);
  water.addColorStop(0,'#0d3447');water.addColorStop(.49,'#071e35');water.addColorStop(1,'#0c2a3e');
  g.fillStyle=water;g.fillRect(0,0,span,span);
  function line(x,y,a,b,tint,w){
    g.beginPath();g.moveTo(x,y);g.lineTo(a,b);
    g.strokeStyle=tint;g.lineWidth=w;g.stroke();
  }
  for(let d=0;d<=span;d+=10){
    const ink=d%40?'#90e9ff0d':'#90e9ff1c';
    line(d,0,d,span,ink,.45);line(0,d,span,d,ink,.45);
  }
  // Wind and tide lines follow the centre of each shipping channel.
  for(const axis of [0,1]){
    g.save();if(axis)g.transform(0,1,1,0,0,0);
    for(const edge of [160,320]){
      for(const offset of [-7,-4,4,7]){
        g.beginPath();
        for(let t=0;t<=span;t+=2)g.lineTo(t,edge+offset+Math.sin(t*.055+edge)*1.25+Math.cos(t*.11)*.7);
        g.strokeStyle='#55dcf733';g.lineWidth=.55;g.stroke();
      }
      g.setLineDash([2,4]);line(0,edge,span,edge,'#8aeaffaa',.8);g.setLineDash([]);
      for(let t=20;t<span;t+=80){
        const dir=(t%160===20)?1:-1;
        line(t,edge,t-dir*3,edge-1.6,'#87efef',.8);
        line(t,edge,t-dir*3,edge+1.6,'#87efef',.8);
      }
    }
    g.restore();
  }
  sites.forEach((lots,i)=>{
    const hue=colors[i],standing=ruins.get(i);
    g.save();g.translate(i%3*pitch+16,Math.floor(i/3)*pitch+16);
    g.shadowColor=hue;g.shadowBlur=16;
    g.fillStyle='#092338';g.fillRect(0,0,128,128);g.shadowBlur=0;
    g.strokeStyle=hue+'99';g.lineWidth=.65;g.strokeRect(0,0,128,128);
    for(let k=0;k<4;k++){
      const x=k%2*64,z=(k>>1)*64;
      for(let a=0;a<5;a++)for(let b=0;b<5;b++){
        const u=x+9.1+9.6*a,v=z+9.1+9.6*b;
        g.fillStyle=hue+'24';g.fillRect(u,v,7.4,7.4);
        g.fillStyle=hue+'25';g.fillRect(u+1,v+1,3,4.5);
      }
      line(x+6,z+6,x+58,z+6,hue+'74',.6);line(x+6,z+6,x+6,z+58,hue+'74',.6);
    }
    for(const axis of [0,1]){
      g.save();if(axis)g.transform(0,1,1,0,0,0);
      for(const m of [3,60,68,125])line(m,0,m,128,'#e5bd7366',.5);
      for(let j=3;j<128;j+=5){
        g.fillStyle=hue+'a6';g.fillRect(j,.8,.9,.9);g.fillRect(j,126.2,.9,.9);
      }
      g.restore();
    }
    // Draw north to south. Roof offsets encode height while bases stay georeferenced.
    lots.map((lot,index)=>({...lot,index})).sort((a,b)=>a.z-b.z).forEach(({x,z,w,roof,index})=>{
      const u=(x-w/2)*scale,v=(z-w/2)*scale,width=w*scale;
      if(standing?.[index]===false){
        line(u,v,u+width,v+width,'#ff674f',1.4);line(u+width,v,u,v+width,'#ff674f',1.4);return;
      }
      const h=roof*scale*.19;
      g.fillStyle='#020a16ae';g.fillRect(u+.55,v+.65,width+h*.55,width);
      g.fillStyle=hue+'78';g.fillRect(u,v-h,width,width+h);
      g.fillStyle='#13394d';g.fillRect(u,v-h,width*.36,width+h);
      g.fillStyle=hue;g.fillRect(u,v-h,width,width);
      g.fillStyle='#ffffffcf';g.fillRect(u,v-h,width,.6);
      if(h>4){g.shadowColor=hue;g.shadowBlur=9;g.fillStyle='#fff';g.fillRect(u+1,v-h+1,1,1);g.shadowBlur=0;}
    });
    g.restore();
  });
}
function inspect(i){
  const {standing,total,peak}=details[i];
  $('chartName').textContent=islandNames[i];
  $('chartName').style.color=colors[i];
  $('chartHeight').textContent=peak+' m';
  $('chartStatus').textContent=standing+' / '+total;
  $('chartVisit').textContent=i===current?'Resume here':'Travel to '+islandNames[i];
  $('chartVisit').onclick=()=>select(i);
}
export function setupChart(onTravel,onClose){
  if(panel)return;
  panel=document.createElement('dialog');panel.id='atlasChart';panel.setAttribute('aria-labelledby','atlasHeading');
  panel.innerHTML=`
    <div class="atlasInner">
      <div class="atlasHeading"><div class="atlasKicker">Storm &nbsp; / &nbsp; Region</div><h2 id="atlasHeading">Archipelago</h2></div>
      <button id="closeChart" aria-label="Close map" title="Close map (Esc)">&#215;</button>
      <div class="atlasMap">
        <canvas id="chartOcean" width="1440" height="1440" aria-hidden="true"></canvas>
        ${islandNames.map((_,i)=>'<button class="isle" id="island'+i+'"><span></span></button>').join('')}
      </div>
      <div class="atlasReadout">
        <div class="atlasKicker" id="chartRegion"></div>
        <h3 id="chartName"></h3>
        <div class="atlasStats"><div>Towers standing<em id="chartStatus"></em></div><div>Tallest roof<em id="chartHeight"></em></div></div>
        <div class="atlasLegend"><i></i> Current island <i></i> Fallen tower</div>
        <button id="chartVisit"></button>
      </div>
    </div>`;
  $('rift').append(panel);
  select=id=>{
    if(!panel.open)return;
    panel.close();
    if(id===current)onClose();else onTravel(id);
  };
  buttons=islandNames.map((name,i)=>{
    const button=$('island'+i);
    button.onclick=()=>select(i);
    button.onfocus=()=>inspect(i);
    button.onpointerenter=e=>{if(e.pointerType==='mouse')inspect(i);};
    button.style.setProperty('--signal',colors[i]);
    return button;
  });
  $('closeChart').onclick=()=>select(current);
  panel.oncancel=e=>{e.preventDefault();select(current);};
  panel.onclick=e=>{if(e.target===panel)select(current);};
  panel.onkeydown=e=>{
    e.stopPropagation();
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.code==='KeyN'||e.key==='Escape'){e.preventDefault();if(!e.repeat)select(current);return;}
    const d={ArrowLeft:-1,ArrowRight:1,ArrowDown:3,ArrowUp:-3}[e.key];
    if(d){e.preventDefault();const i=buttons.indexOf(document.activeElement);buttons[i<0?current:(i+d+9)%9].focus();}
  };
}
export function openChart(currentId,ruins){
  if(panel.open)return;
  current=currentId;
  const sites=islandNames.map((_,i)=>islandLots(i));
  chart($('chartOcean'),sites,ruins);
  details=sites.map((lots,i)=>{
    const total=lots.length,standing=lots.filter((_,j)=>ruins.get(i)?.[j]!==false).length;
    const b=buttons[i];
    b.setAttribute('aria-current',String(i===current));
    b.setAttribute('aria-label',islandNames[i]+', '+standing+' of '+total+' towers standing'+(i===current?', current island':''));
    b.firstChild.textContent=islandNames[i];
    return {standing,total,peak:Math.round(Math.max(...lots.map(b=>b.roof))*scale)};
  });
  $('chartRegion').textContent=sites.length+' islands  /  '+sites.reduce((n,list)=>n+list.length,0)+' towers';
  inspect(current);panel.showModal();buttons[current].focus({preventScroll:true});
}
