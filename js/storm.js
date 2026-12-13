import {atlas} from './atlas.js';
import {buildIsland, islandDistricts} from './boroughs.js';
import {showHarbor,hideHarbor} from './harbor.js';
import {outerCity,outerTowers} from './districts.js';
export let districtNames;
import * as THREE from 'three';
import {VS,HP0,hash3,STEEL,CONC,WOOD,GLASS,BRICK,RUB} from './constants.js';
import {B,put} from './buildings.js';
import {W,idx,addVox,delVox,rayLong,damageSphere} from './world.js';
import {camera,scene,stressU,skyCube,R,renderer,wetView,nightU} from './render.js';
import {chunks,collapse,solve} from './physics.js';
import {puff} from './fx.js';
import {boom,playGroan,tone} from './audio.js';
import {S} from './state.js';
import {dig} from './street.js';

const palette=[[.96,.37,.09],[.19,.59,.86],[.92,.75,.45],[.14,.78,.7],[.77,.82,.88]];
const heights=[10,6,16,7,11, 6,14,8,12,5, 9,8,15,9,8, 5,9,7,11,6, 4,6,5,4,6];
export let towerCount=heights.length+outerTowers;
const parcels=[],rooms=[];
export const towerSites=parcels;
const roomLight=new THREE.PointLight(0xffd29e,0,2.7,2);
// One pool of light follows the nearest surviving ceiling fixture.
// Cached addresses are rebuilt even when restoring a saved district.
function registerRooms(i,w,h){
  for(let f=0;f<h;f++){
    const turn=(i+f)%4;
    const x=B.PX+[8,6,w-9,w-7][turn],z=B.PZ+[6,w-9,w-7,8][turn],y=15+11*f;
    rooms.push({cell:idx(x,y,z),p:new THREE.Vector3((x+.5)*VS,y*VS-.16,(z+.5)*VS),
      color:(i*3+f)%5%2?0xffcf93:0xb1dfff});
  }
}
function lightRoom(frame){
  let nearest=null,best=16;
  for(let j=0;j<rooms.length;j++){
    const room=rooms[j],d=room.p.distanceToSquared(camera.position);
    if(d<best && (frame?frame.meta.state.lit[j]:W.mat[room.cell]===GLASS)){
      nearest=room;best=d;
    }
  }
  roomLight.intensity=nearest?2.8*Math.min(1,(16-best)/8):0;
  if(nearest){
    roomLight.position.copy(nearest.p);
    roomLight.color.setHex(nearest.color);
  }
}
const flash=new THREE.PointLight(0x95caff,0,42);
const bolts=new THREE.Group();
const glow=new THREE.MeshBasicMaterial({color:new THREE.Color(3,6,13),toneMapped:false});
const cylinder=new THREE.CylinderGeometry(1,1,1,5);
const up=new THREE.Vector3(0,1,0);
export const storm={cx:32,cz:32,cy:10,angle:.33,range:1,tilt:.53,shake:0,light:0,down:0,turn:0};
export function clearStorm(){
  hideHarbor();
  if(parcels.length){
    skyCube.position.set(0,0,0);skyCube.update(renderer,scene);
  }
  wetView.enabled.value=0;
  probeAge=0;lastFrame=null;parcels.length=0;
  rooms.length=0;scene.remove(flash,bolts,roomLight);bolts.clear();stressU.value=0;
  Object.assign(storm,{cx:32,cz:32,cy:10,angle:.33,range:1,tilt:.53,shake:0,light:0,down:0,turn:0});
}
// Fixture colors survive the same voxel snapshots as the rest of the building.
function fixture(x,y,z,warm){
  const cell=idx(x+B.PX,y,z+B.PZ);
  if(W.mat[cell])delVox(cell);
  addVox(cell,GLASS,HP0[GLASS],warm ? .98 : .05,.87,warm ? .16 : .95);
}
function finishTower(i,w,h,roof){
  const warm=i%3===0||i%5===2, top=roof+(i%2?4:7);
  if(i===2||i===12||i===8){
    // Tapering, open steel lantern rising above the mechanical floor.
    for(let j=0;j<18;j++){
      const inset=Math.floor(j/6), lo=5+inset,hi=w-6-inset;
      for(let a=lo;a<=hi;a++)for(let b=lo;b<=hi;b++){
        const corner=(a===lo||a===hi)&&(b===lo||b===hi);
        if(j%6===5)put(a,top+j+1,b,STEEL);
        else if(corner)put(a,top+j+1,b,STEEL);
        else if(a===lo||a===hi||b===lo||b===hi)put(a,top+j+1,b,GLASS);
      }
    }
    const tip=i===12?22:30;
    for(let j=19;j<tip;j++)put(w/2,top+j,w/2,STEEL);
    fixture(w/2,top+tip,w/2,true);
  }
  if(h>=9)fixture(5,roof+17,6,true);
  for(let x=5;x<w-5;x++){
    if(i%3!==2)fixture(x,top-1,w-6,warm);
    if(x%2===0)put(x,top+1,w-8,STEEL,.36);
  }
  // Vent housings, roof screens and alternating setbacks.
  for(const x of [2,w-4])for(let z=3;z<w-3;z+=4){
    for(let a=0;a<2;a++)for(let b=0;b<3;b++){
      put(x+a,roof+1,z+b,CONC,.53);
      put(x+a,roof+2,z+b,STEEL,b===1 ? .26 : 1);
    }
  }
  for(let a=1;a<w-1;a++){
    if(i%3===1)fixture(a,roof+4,w-1,warm);
    if(i%3===2)for(const x of [0,w-1]){
      const ht=Math.min(8,Math.floor((w-a)*.55));
      for(let y=1;y<=ht;y++)put(x,roof+y,a,STEEL,.84);
      fixture(x,roof+ht+1,a,warm);
    }
  }
  for(let f=2;f<h;f+=4){
    const y=5+11*f;
    for(let a=1;a<w-1;a++){
      put(a,y,w,STEEL,.54);
      if(a%4!==0)fixture(a,y+1,w,warm);
      if(i%2===0)put(w,y,a,CONC,.84);
    }
  }
}
// Furniture stays clear of the load-bearing core and the floor above it.
// Rotate the layouts to put different rooms behind each exposed facade.
function furnish(i,w,h){
  const paint=B.paint;
  for(let f=0;f<h;f++){
    const y=5+11*f,turn=(i+f)%4,style=(i*3+f)%5;
    function block(a,b,c,m,t=1){
      const x=turn===0?a:turn===1?c:turn===2?w-1-a:w-1-c;
      const z=turn===0?c:turn===1?w-1-a:turn===2?w-1-c:a;
      if(m===GLASS)fixture(x,y+b,z,t>0);
      else put(x,y+b,z,m,t);
    }
    B.paint=[.18,.23,.3];
    // Downlights, desk lamps and hanging rails all break off with their mounts.
    for(let a=4;a<=9;a++)block(a,10,6,a===4||a===9||a===6||a===7?STEEL:GLASS,style%2);
    if(style<=1){
      for(const x of [3,w-8]){
        for(let a=0;a<5;a++)for(let z=3;z<=5;z++){
          if((a===0||a===4)&&z!==4)for(let k=1;k<=3;k++)block(x+a,k,z,STEEL);
          block(x+a,4,z,WOOD,.65);
        }
        block(x+2,5,3,STEEL);
        for(let a=1;a<=3;a++)block(x+a,6,3,a===2?GLASS:STEEL,0);
        block(x+2,1,7,STEEL);
        for(let a=1;a<=3;a++){
          block(x+a,2,7,STEEL);block(x+a,3,7,WOOD,.42);
          block(x+a,3,8,STEEL);block(x+a,4,8,STEEL);
        }
      }
    }else if(style===2){
      // Storage racks, boxes and timber shelves.
      for(const x of [3,w-6])for(let z=4;z<=11;z++){
        if(z===4||z===11)for(let k=1;k<=8;k++)block(x,k,z,STEEL);
        for(let k=2;k<=8;k+=3){
          block(x,k,z,WOOD,.6);
          if(z>4&&z<11&&(z+k+i)%4)block(x,k+1,z,WOOD,.28+(z%3)*.25);
        }
      }
    }else{
      // Lounge suite, low table and a freestanding partition.
      B.paint=palette[(i+f)%5];
      for(let a=4;a<=11;a++){
        for(let z=3;z<=5;z++){
          block(a,1,z,WOOD,.36);block(a,2,z,STEEL);
          if(z===3||a===4||a===11)block(a,3,z,STEEL);
        }
        if(a<=7){
          block(a,1,8,WOOD,.4);block(a,2,8,WOOD);
        }
        for(let k=1;k<=6;k++)block(a,k,w-5,k===6?STEEL:WOOD,.38);
      }
    }
  }
  B.paint=paint;
}
function storefront(x,z,h){
  // The open entry frames the counter and backlit display wall.
  for(let a=-2;a<=2;a++)for(let y=6;y<h-2;y++)put(x+a,y,z+9,0);
  for(let a=-5;a<=5;a++){
    for(let y=5;y<=8;y++)put(x+a,y,z+1,y===8?WOOD:STEEL,.58);
    for(let y=5;y<h-2;y++){
      if(a===-5||a===5||y%3===0)put(x+a,y,z-6,WOOD,.46);
      else if(y%3===1 && a%3)put(x+a,y,z-6,STEEL);
    }
    if(a%3===0)fixture(x+a,h-1,z+3,true);
  }
}
export function buildCity(skip=false){
  scene.add(flash,bolts,roomLight);flash.intensity=0;
  R.skyClear(102);
  showHarbor(atlas.id,atlas.ruins);
  districtNames=islandDistricts(atlas.id);
  if(atlas.id!==4){
    buildIsland(atlas.id,skip,parcels,fixture,plaza);
    towerCount=parcels.length;
    return;
  }
  towerCount=heights.length+outerTowers;
  for(let i=0;i<heights.length;i++){
    const gx=i%5,gz=i/5|0,h=heights[i],w=i%3===0?20:18;
    const x0=64+48*gx-w/2,z0=64+48*gz-w/2;
    B.PX=x0;B.PZ=z0;B.paint=palette[(gx+gz*2)%5];
    const roof=5+h*11;
    const parcel={x:x0+w/2,z:z0+w/2,w,roof,standing:true};
    parcels.push(parcel);
    registerRooms(i,w,h);
    if(skip)continue;
    for(let x=0;x<w;x++)for(let z=0;z<w;z++){
      const rim=x===0||z===0||x===w-1||z===w-1;
      const spine=(x===1||x===w-2||x===w/2)&&(z===1||z===w-2||z===w/2);
      if(spine||rim)for(let y=0;y<5;y++)put(x,y,z,CONC,.7);
      for(let f=0;f<=h;f++){
        const base=5+11*f;
        const trim=f===h || f%3===0;
        put(x,base,z,rim&&trim?STEEL:CONC,.9);
        if(f===h||(!rim&&!spine))continue;
        for(let k=1;k<=10;k++){
          const u=x===0||x===w-1?z:x;
          const rib=u<=1||u>=w-2||u===w/2;
          const panel=k===10 || (i%3===1 && k===1);
          const brace=(i%4===0)&&(u===k||u===w-1-k);
          const m=spine?CONC:rib||brace||trim&&k===1?STEEL:panel?(i%2===0?BRICK:CONC):u%5===0?WOOD:GLASS;
          put(x,base+k,z,m);
        }
      }
      if(x>=4&&x<w-4&&z>=5&&z<w-5){
        const cap=i%2?4:7;
        for(let y=1;y<=cap;y++)if(y===cap||x===4||z===5||x===w-5||z===w-6)put(x,roof+y,z,STEEL,.74);
      }
    }
    if(h>=9)for(let y=1;y<=16;y++)put(5,roof+y,6,STEEL);
    if(i%3===1)for(let x=0;x<w;x++)for(let y=1;y<=4;y++){
      put(x,roof+y,0,STEEL);put(x,roof+y,w-1,STEEL);
    }
    furnish(i,w,h);
    finishTower(i,w,h,roof);
  }
  outerCity(skip,parcels,fixture,plaza);
  if(!skip)buildStreets();
}

// Articulated light rail. Each carriage bears on its own bogies, with
// clear space across the expansion joints so it cannot prop up a lost span.
function lightRail(){
  for(const start of [23,57,91,193,227,261]){
    for(let u=0;u<30;u++){
      const x=start+u, cab=u===0||u===29;
      for(let v=-3;v<=3;v++){
        const z=232+v, side=Math.abs(v)===3;
        B.paint=[.13,.19,.27];
        if((u>=3&&u<=6||u>=23&&u<=26)&&Math.abs(v)===2)put(x,23,z,STEEL);
        put(x,24,z,STEEL);
        B.paint=[.93,.95,.91];
        put(x,32,z,STEEL);
        if(Math.abs(v)<2&&u>=10&&u<19)put(x,33,z,CONC,u%2 ? .68 : .34);
        if(!side&&!cab)continue;
        for(let y=25;y<=31;y++){
          B.paint=y===26||y===31?[.99,.32,.08]:[.85,.89,.93];
          const pane=y>=27&&y<31&&(cab?!side:u%5!==0);
          put(x,y,z,pane?GLASS:STEEL,pane ? .82 : 1);
        }
        if(cab&&Math.abs(v)===2)fixture(x,26,z,u===0);
        if(side&&u%5!==0)fixture(x,31,z,true);
      }
    }
  }
}

const typeSigns={
  A:[2,5,7,5,5],B:[6,5,6,5,6],C:[7,4,4,4,7],E:[7,4,6,4,7],
  L:[4,4,4,4,7],O:[7,5,5,5,7],P:[7,5,7,4,4],R:[6,5,6,5,5],
  S:[7,4,7,1,7],U:[5,5,5,5,7],X:[5,5,2,5,5]
};
function sign(x,y,z,text,warm){
  const paint=B.paint;B.paint=[.1,.16,.23];
  for(let a=-6;a<=6;a++)for(let j=0;j<=6;j++)put(x+a,y+j,z,STEEL);
  for(let n=0;n<3;n++)for(let row=0;row<5;row++)for(let bit=0;bit<3;bit++)
    if(typeSigns[text[n]][row]&(4>>bit))fixture(x-5+n*4+bit,y+5-row,z+1,warm);
  B.paint=paint;
}
function plaza(x,z){
  const height=14+Math.floor(hash3(x,4,z)*6);
  for(let a=-4;a<=4;a++)for(let b=-4;b<=4;b++){
    if(Math.max(Math.abs(a),Math.abs(b))===4)
      for(let y=5;y<=6;y++)put(x+a,y,z+b,CONC);
    else put(x+a,5,z+b,WOOD,.22);
  }
  for(let y=0;y<=height+2;y++)put(x,y,z,WOOD,.26);
  const autumn=hash3(x,1,z)>.58;
  for(let a=-4;a<=4;a++)for(let b=-4;b<=4;b++)for(let j=-2;j<=5;j++){
    const seed=hash3(x+a,height+j,z+b);
    if(a*a+b*b+(j-1)**2*1.23>13+seed*6)continue;
    const k=.58+j*.055+seed*.22;
    const cell=idx(x+a,height+j,z+b);
    if(!W.mat[cell])addVox(cell,WOOD,HP0[WOOD],(autumn ? .89 : .064)*k,(autumn ? .22 : .42)*k,.042*k);
  }
}

// Independent spans have expansion joints, so an impact can drop one deck
// without turning the whole line into a single rigid body.
function buildStreets(){
  B.PX=B.PZ=0;
  for(const [cross,lane,start,end] of [[false,232,22,298],[true,88,22,226],[true,232,22,226],[false,232,300,611],[true,232,294,605]]){
    B.paint=cross?palette[1]:palette[0];
    const block=(u,y,v,m,t)=>cross?put(lane+v,y,u,m,t):put(u,y,lane+v,m,t);
    for(let a=start;a<end;a+=34){
      const n=Math.min(33,end-a);
      if(n<12)break;
      for(let i=0;i<n;i++){
        for(let v=-5;v<=5;v++){
          const rail=Math.abs(v)===5;
          block(a+i,22,v,rail?STEEL:CONC,v===0&&i%8<4?1.5:.61);
          if(rail){
            block(a+i,23,v,STEEL);
            if(i%3===0)block(a+i,24,v,STEEL);
            block(a+i,25,v,STEEL);
          }
          if(Math.abs(v)===3)block(a+i,21,v,STEEL);
          if((i===4||i===5||i===n-5||i===n-6)&&Math.abs(v)<=4)
            for(let y=0;y<=21;y++)if(y>=19||Math.abs(v)<=2)block(a+i,y,v,CONC);
        }
      }
    }
  }
  lightRail();
  // Low storefronts give rubble somewhere to land below the towers.
  for(const x of [40,136,184,280])for(const z of [64,112,160,208,256]){
    B.paint=palette[(x/8+z/8)%5];
    const h=15+((x+z)/8%3)*3;
    for(let i=-7;i<=7;i++)for(let j=-9;j<=9;j++){
      const side=Math.abs(i)===7,front=Math.abs(j)===9;
      if(side||front)for(let y=0;y<h;y++){
        const post=side||i%3===0;
        put(x+i,y,z+j,y<6?CONC:y>=h-2?STEEL:post?BRICK:GLASS);
      }
      put(x+i,h,z+j,side||front?STEEL:CONC);
      if(j===9)for(let k=1;k<=3;k++)put(x+i,h-2,z+j+k,STEEL);
    }
    storefront(x,z,h);
    if(x!==280||z!==160){
      const words=['BAR','POP','BOX','LAB','LUX','SEA'];
      sign(x,h+1,z+6,words[((z-64)/48+x/8)%words.length],z%32===0);
    }
    for(let j=-6;j<=6;j++)if(j!==0)fixture(x+j,h-1,z+9,x%3===1);
  }
  B.paint=[.28,.35,.4];
  for(const x of [51,99,147,195,243])for(const z of [77,125,173,221,269]){
    for(let y=0;y<=17;y++)put(x,y,z,STEEL);
    for(let j=1;j<=3;j++){
      put(x,17,z+j,STEEL);
      fixture(x,16,z+j,true);
    }
  }
  for(const u of [44,69,112,161,207,254,279]){
    plaza(u,12);plaza(u,306);
  }
  for(const z of [64,112,160,208,256]){
    plaza(13,z);plaza(306,z);
  }
  // Parked vehicles around the outer boulevards, fully destructible.
  for(const z of [23,285])for(const x of [49,105,161,202,250]){
    B.paint=palette[(x+z)%5];
    for(let a=0;a<12;a++)for(let b=0;b<6;b++){
      if((a===2||a===9)&&(b===0||b===5))for(let y=0;y<7;y++)put(x+a,y,z+b,CONC,.12);
      put(x+a,7,z+b,STEEL);
      put(x+a,8,z+b,STEEL);
      if(a>=3&&a<=8){
        put(x+a,9,z+b,a===5?STEEL:GLASS,.38);
        put(x+a,10,z+b,STEEL);
      }
      if((a===0||a===11)&&(b===1||b===4))fixture(x+a,8,z+b,a===0);
    }
  }
}
export function effects(){return [bolts,flash];}
export function stormState(){
  return {standing:parcels.map(b=>b.standing),roofs:parcels.map(roofLevel),lit:Uint8Array.from(rooms,r=>W.mat[r.cell]===GLASS)};
}
export function resumeStorm(data){
  parcels.forEach((b,i)=>b.standing=data.standing[i]);
}
export function countDown(){
  let down=0;
  for(const b of parcels){
    if(b.standing){
      let roof=0;
      for(let x=-6;x<=6;x+=3)for(let z=-6;z<=6;z+=3)
        if(W.mat[idx(b.x+x,b.roof,b.z+z)])roof++;
      if(roof<7){
        let upper=0;
        for(let x=-6;x<=6;x+=3)for(let z=-6;z<=6;z+=3)
          if(W.mat[idx(b.x+x,5+11*Math.ceil((b.roof-5)/22),b.z+z)])upper++;
        b.standing=upper>=7;
      }
    }
    if(!b.standing)down++;
  }
  storm.down=down;
  return down;
}
function fork(from,to,r,segments){
  let a=from;
  for(let j=1;j<=segments;j++){
    const b=from.clone().lerp(to,j/segments);
    if(j!==segments){b.x+=Math.random()*3-1.5;b.z+=Math.random()*2-1;}
    const span=b.clone().sub(a),mesh=new THREE.Mesh(cylinder,glow);
    mesh.position.copy(a).lerp(b,.5);
    mesh.scale.set(r,span.length()+.06,r);
    mesh.quaternion.setFromUnitVectors(up,span.normalize());bolts.add(mesh);
    if(segments>10 && j%5===0)fork(b,b.clone().add(new THREE.Vector3(Math.random()*12-6,-7,Math.random()*6-3)),.027,6);
    a=b;
  }
}
export function strikeCity(dir,charge=0){
  const p=camera.position;
  const d=rayLong(p.x,p.y,p.z,dir.x,dir.y,dir.z,Math.max(205,p.length()+210));
  if(d<0)return false;
  const hit=p.clone().addScaledVector(dir,d+.075);
  if(hit.x<0||hit.z<0||hit.x>W.NX*VS||hit.z>W.NZ*VS)return false;
  hit.y=Math.max(1,hit.y);
  bolts.clear();fork(hit.clone().add(new THREE.Vector3(-4,55,1)),hit,.115,26);
  flash.position.copy(hit).addScaledVector(dir,-2);
  storm.light=.47;storm.shake=.34;
  tone('sine',170,34,.6,.32,hit,.01);boom(.94,1500,1.8,hit,.01);
  // A surface burst and a short channel following the incoming ray.
  // No parcel lookup: roofs, bridges, rubble and moving pieces use the same hit.
  const {x,y,z}=hit;
  const inner=hit.clone().addScaledVector(dir,1.08+.47*charge);
  const broken=damageSphere(x,y,z,2.1+.75*charge,660+580*charge,dir.x,dir.y,dir.z,1.8,true)
    +damageSphere(inner.x,inner.y,inner.z,2.16+.94*charge,735+750*charge,dir.x,dir.y,dir.z,1.5,true);
  if(inner.y<3.85)dig(inner.x,inner.z,Math.min(3.6,3.85-inner.y));
  for(let j=0;j<6;j++)puff(x+Math.sin(j),y,z+Math.cos(j),5,2,1.8);
  if(broken){
    if(broken>280)playGroan(1,hit);
    const start=chunks.length;
    const i=Math.floor(x/VS),j=Math.floor(z/VS);
    solve(true,{x0:Math.max(1,i-24),x1:Math.min(W.NX-2,i+24),
      z0:Math.max(1,j-24),z1:Math.min(W.NZ-2,j+24)});
    // Apply a local impulse only to released pieces near the channel.
    // Off-centre hits impart torque about the body's centre of mass.
    for(let k=start;k<chunks.length;k++){
      const c=chunks[k],arm=hit.clone().sub(c.mesh.position);
      if(arm.length()>c.r+3)continue;
      const dv=Math.min(9,(4.3+2.5*charge)*Math.sqrt(10000/Math.max(1,c.mass)));
      const impulse=dir.clone().multiplyScalar(dv);
      c.vel.add(impulse);
      c.om.add(arm.cross(impulse).multiplyScalar(1.6/(4+c.r*c.r)).clampLength(0,1.5));
    }
    S.structDirty=true;
  }
  S.shadowDirty=true;return true;
}
export function stepStorm(dt,real){
  storm.light=Math.max(0,storm.light-real);
  flash.intensity=storm.light*6500*(storm.light<.31 && storm.light>.23 ? .16 : 1);
  bolts.visible=storm.light>.29||storm.light>.16&&storm.light<.24;
}
export function cityView(dt,city=true){
  const r=(city?Math.max(52,39/camera.aspect):Math.max(26,23/camera.aspect))*storm.range;
  const a=storm.angle,t=storm.tilt;
  storm.shake=Math.max(S.shake*2,storm.shake*Math.exp(-dt*7)); S.shake*=Math.exp(-dt*9);
  const shake=storm.shake*(Math.random()-.5);
  camera.position.set(storm.cx+r*Math.sin(a)*Math.cos(t),Math.max(1.4,storm.cy+r*Math.sin(t)+shake),storm.cz+r*Math.cos(a)*Math.cos(t));
  camera.lookAt(storm.cx+shake,storm.cy,storm.cz);camera.updateMatrixWorld();
}
// Low-resolution district reflection probe. Use silhouette boxes instead
// of drawing every voxel six more times per refresh.
const reflected=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),180);
reflected.layers.set(1);reflected.frustumCulled=false;
const proxy=new THREE.Object3D(),toneColor=new THREE.Color();
// Reuse the cube probe's sparse geometry for a low resolution planar reflection.
const mirrorCam=new THREE.PerspectiveCamera(),look=new THREE.Vector3();
mirrorCam.layers.set(1);
let reflection,probeAge=0;
reflected.material.onBeforeCompile=s=>{
  s.uniforms.uNight=nightU;
  s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>
    varying vec3 proxyPos;`).replace('#include <project_vertex>',`#include <project_vertex>
    proxyPos=(instanceMatrix*vec4(transformed,1.)).xyz;`);
  s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
    varying vec3 proxyPos;
    uniform float uNight;`).replace('#include <opaque_fragment>',`
    float lane=proxyPos.x+proxyPos.z, floorId=(proxyPos.y-1.)/2.2;
    float id=fract(sin(floor(lane)*13.+floor(floorId)*3.71)*2315.);
    float light=step(.5,id)*step(.28,fract(lane))*step(.38,fract(floorId));
    outgoingLight=outgoingLight*.26+light*uNight*(id>.76?vec3(.24,.63,1.):vec3(1.,.58,.22));
    #include <opaque_fragment>`);
};
function reflectRoad(){
  wetView.enabled.value=S.glowOn?1:0;
  if(!S.glowOn)return;
  if(!reflection){
    reflection=new THREE.WebGLRenderTarget(448,256);
    wetView.image.value=reflection.texture;
  }
  mirrorCam.projectionMatrix.copy(camera.projectionMatrix);
  mirrorCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
  mirrorCam.position.copy(camera.position);mirrorCam.position.y=2.02-camera.position.y;
  camera.getWorldDirection(look);look.y*=-1;
  mirrorCam.up.set(0,-1,0);mirrorCam.lookAt(look.add(mirrorCam.position));mirrorCam.updateMatrixWorld();
  wetView.matrix.value.multiplyMatrices(mirrorCam.projectionMatrix,mirrorCam.matrixWorldInverse);
  const target=renderer.getRenderTarget();
  renderer.setRenderTarget(reflection);renderer.clear();renderer.render(scene,mirrorCam);
  renderer.setRenderTarget(target);
}
function roofLevel(b){
  for(let h=b.roof;h>5;h-=11)
    if(W.mat[idx(b.x,h,b.z)]||W.mat[idx(b.x-5,h,b.z-4)])return h;
  return 0;
}
let lastFrame=null;
export function reflectCity(dt,frame=null){
  // The road follows moving bodies every rendered frame. Refresh the more
  // expensive six-face probe on a timer or when seeking through history.
  lightRoom(frame);
  probeAge-=dt;
  const seek=frame!==lastFrame;
  lastFrame=frame;
  if(!frame||seek){
    let count=0;
    for(let i=0;i<parcels.length;i++){
      const b=parcels[i],h=frame?frame.meta.state.roofs[i]:roofLevel(b);
      if(!h)continue;
      proxy.position.set(b.x*VS,h*VS/2,b.z*VS);
      proxy.scale.set(b.w*VS,h*VS,b.w*VS);proxy.rotation.set(0,0,0);proxy.updateMatrix();
      reflected.setMatrixAt(count,proxy.matrix);reflected.setColorAt(count++,toneColor.setRGB(.085,.105,.17));
    }
    for(const c of frame?frame.bodies:chunks){
      const bounds=frame?c.shape.bounds:c.bounds;
      if(c.dead||!bounds||count>=180)continue;
      proxy.quaternion.copy(frame?c.q:c.mesh.quaternion);
      proxy.position.fromArray(bounds).applyQuaternion(proxy.quaternion).add(frame?c.p:c.mesh.position);
      proxy.scale.fromArray(bounds,3);proxy.updateMatrix();
      reflected.setMatrixAt(count,proxy.matrix);reflected.setColorAt(count++,toneColor.setRGB(.18,.14,.13));
    }
    reflected.count=count;reflected.instanceMatrix.needsUpdate=true;
    if(reflected.instanceColor)reflected.instanceColor.needsUpdate=true;
  }
  scene.add(reflected);
  try{
    if(probeAge<=0||seek){
      probeAge=.55;
      const px=Math.floor(THREE.MathUtils.clamp(camera.position.x,0,127.99)/64);
      const pz=Math.floor(THREE.MathUtils.clamp(camera.position.z,0,127.99)/64);
      skyCube.position.set(36.7+64*px,9,36.7+64*pz);
      skyCube.update(renderer,scene);
    }
    reflectRoad();
  }finally{scene.remove(reflected);}
}
