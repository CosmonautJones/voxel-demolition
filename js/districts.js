// Each quadrant uses the downtown street pitch. Zero-height parcels are
// reserved for lower-scale structures so distant silhouettes stay legible.
import {STEEL,CONC,BRICK,WOOD,GLASS} from './constants.js';
import {B,put} from './buildings.js';

export const districtNames=['Downtown','Foundry','Terrace','Crown'];
export const zones=[
  {x:320,z:0,paint:[[.91,.38,.11],[.78,.19,.09],[.38,.51,.58]],
    plan:[5,0,6,0,4, 0,8,0,7,0, 6,0,10,0,6, 0,5,0,6,0, 5,0,7,5,4]},
  {x:0,z:320,paint:[[.33,.81,.69],[.89,.66,.42],[.89,.85,.78]],
    plan:[0,4,6,0,5, 5,0,0,8,4, 7,0,9,0,6, 4,6,0,7,0, 0,5,6,0,4]},
  {x:320,z:320,paint:[[.28,.64,.97],[.59,.43,.86],[.9,.7,.32]],
    plan:[6,0,9,0,6, 0,11,7,13,0, 8,0,20,0,10, 0,12,0,14,7, 5,7,0,8,6]}
];
export const outerTowers=zones.reduce((n,s)=>n+s.plan.filter(Boolean).length,0);

// The mill stacks have hollow flues and separate warning bands.
function stacks(w,roof,i,lamp){
  const paint=B.paint;
  for(const x of [3,w-6]){
    const h=17+(i+x)%4*5;
    for(let k=1;k<=h;k++){
      B.paint=k%9<4?[.95,.87,.68]:[.81,.16,.07];
      for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)
        if(a||b)put(x+a,roof+k,4+b,STEEL,k===h ? .42 : 1);
    }
    lamp(x,roof+h+1,5,true);
  }
  B.paint=paint;
}
function lantern(w,roof,tall,lamp){
  const c=w/2,tiers=tall?4:2;
  for(let j=0;j<tiers;j++){
    const span=5-j;
    for(let x=-span;x<=span;x++)for(let z=-span;z<=span;z++){
      const rim=Math.max(Math.abs(x),Math.abs(z))===span;
      for(let k=1;k<=6;k++){
        const y=roof+6*j+k;
        if(k===6)put(c+x,y,c+z,STEEL,.8);
        else if(rim){
          if(k===4&&x*z===0)lamp(c+x,y,c+z,false);
          else put(c+x,y,c+z,Math.abs(x)===Math.abs(z)?STEEL:GLASS);
        }
      }
    }
  }
  const top=roof+tiers*6;
  for(let y=1;y<=14;y++)put(c,top+y,c,STEEL);
  lamp(c,top+15,c,true);
}
function tower(zone,i,w,floors,lamp){
  const foundry=zone===0,garden=zone===1,c=w/2;
  const paint=B.paint;
  for(let f=0;f<=floors;f++){
    // Retreat at each mechanical floor. The central core stays continuous.
    const inset=foundry?0:Math.min(2,Math.floor(f/(garden?3:5)));
    const end=w-1-inset,y=5+11*f;
    const prev=foundry?0:Math.min(2,Math.floor(Math.max(0,f-1)/(garden?3:5)));
    // The transfer slab covers the full floor below at each setback.
    for(let a=prev;a<w-prev;a++)for(let b=prev;b<w-prev;b++){
      if(a<inset||a>end||b<inset||b>end){put(a,y,b,STEEL);continue;}
      const side=a===inset||a===end,front=b===inset||b===end;
      const rim=side||front;
      const core=Math.abs(a-c)<=1&&Math.abs(b-c)<=1;
      const u=(side?b:a)-inset;
      const pier=side&&front||u%4===0;
      if(!f&&(core||rim))for(let j=0;j<5;j++)put(a,j,b,CONC,.6);
      put(a,y,b,rim?STEEL:CONC,.88);
      if(f===floors||(!rim&&!core))continue;
      for(let k=1;k<=10;k++){
        let mat;
        if(core)mat=a===c||b===c?CONC:STEEL;
        else if(pier)mat=STEEL;
        else if(foundry)mat=k<5||k>8?BRICK:GLASS;
        else if(garden)mat=k<3||k>9?CONC:GLASS;
        else mat=k===10||Math.abs(u-((f%2)?11-k:k))===1?STEEL:GLASS;
        put(a,y+k,b,mat,core ? .47 : 1);
      }
    }
    if(f===floors)break;
    // Recessed light tracks, workbenches and free-standing desks.
    const glassWarm=foundry||garden&&f%2===0;
    for(let a=c-3;a<=c+2;a++){
      put(a,y+1,c-3,foundry?STEEL:WOOD,.48);
      put(a,y+2,c-3,WOOD);
      if(a===c-2||a===c||a===c+2)lamp(a,y+10,c-3,glassWarm);
    }
    if(garden){
      const face=f%2?inset-1:end+1,sign=f%2?-1:1;
      for(let a=inset;a<=end;a++){
        put(a,y,face,CONC);put(a,y,face+sign,CONC);
        put(a,y+1,face+sign,STEEL);
        if(a%3===0)put(a,y+2,face+sign,STEEL);
        put(a,y+3,face+sign,STEEL);
        if(a===inset+2||a===end-2){
          B.paint=[.27,.56,.3];
          put(a,y+1,face,WOOD,.43);put(a,y+2,face,STEEL);
          B.paint=paint;
        }
      }
    }else if(f%3===1){
      for(let a=inset+1;a<end;a++){
        put(a,y,end+1,STEEL,.74);
        lamp(a,y+1,end+1,foundry);
      }
    }
  }
  const roof=5+11*floors;
  if(foundry)stacks(w,roof,i,lamp);
  else if(!garden)lantern(w,roof,floors>=14,lamp);
  else for(let a=c-3;a<=c+3;a++)for(let b=c-3;b<=c+3;b++){
    put(a,roof+1,b,STEEL,.47);
    put(a,roof+2,b,STEEL,a%2 ? .28 : .88);
  }
}

// A braced cargo gantry with a suspended motor and an open bay beneath.
export function gantry(lamp){
  for(const x of [-14,14])for(const z of [-4,4]){
    for(let y=0;y<32;y++){
      put(x,y,z,STEEL);put(x+Math.sign(x),y,z,STEEL);
      if(y%8===0)for(let a=-4;a<=4;a++)put(x,y,a,STEEL);
    }
  }
  for(let x=-15;x<=15;x++){
    for(let z=-4;z<=4;z++)put(x,32,z,STEEL,.74);
    for(const z of [-4,4]){
      put(x,36,z,STEEL);
      if(x%5===0)for(let y=33;y<=35;y++)put(x,y,z,STEEL);
      if(x%4===0)lamp(x,33,z,true);
    }
  }
  for(let y=29;y<32;y++)put(9,y,0,STEEL,.48);
  for(let x=-2;x<=2;x++)for(let z=-2;z<=2;z++)put(x+9,29,z,STEEL,.65);
}
export function cargo(i){
  const paint=B.paint;
  for(const z of [-5,5]){
    const top=(z<0&&i%3===0)?16:10;
    for(let a=-8;a<=8;a++)for(let b=-3;b<=3;b++){
      const side=Math.abs(b)===3||Math.abs(a)===8;
      for(let k=0;k<=top;k++){
        if(!side&&k!==10&&k!==top)continue;
        B.paint=k<=10?paint:[.26,.45,.6];
        put(a,k,z+b,STEEL,k%6===4||a%3===0 ? .52 : .94);
      }
    }
  }
  B.paint=paint;
}
export function plazaRing(lamp){
  for(let x=-8;x<=8;x++)for(let z=-8;z<=8;z++){
    const r=x*x+z*z;
    if(r>72)continue;
    put(x,5,z,CONC,.55);
    if(r>52){
      put(x,6,z,STEEL,.63);
      if(r<65)lamp(x,7,z,false);
    }
    if(r<7)for(let y=6;y<26-Math.abs(x+z)*3;y++)put(x,y,z,STEEL);
  }
}
export function outerCity(skip,parcels,lamp,plaza){
  for(const [zone,{x,z,paint,plan}] of zones.entries()){
    for(const [i,h] of plan.entries()){
      const cx=x+64+48*(i%5),cz=z+64+48*Math.floor(i/5);
      B.paint=paint[(i+Math.floor(i/5))%paint.length];
      if(h){
        const w=h>13?20:i%3?16:18;
        parcels.push({x:cx,z:cz,w,roof:5+11*h,standing:true});
        if(skip)continue;
        B.PX=cx-w/2;B.PZ=cz-w/2;
        tower(zone,i,w,h,lamp);
      }else if(!skip){
        B.PX=cx;B.PZ=cz;
        if(zone===0){if(i%3===1)gantry(lamp);else cargo(i);}
        else if(zone===2&&i%2)plazaRing(lamp);
        else {B.PX=B.PZ=0;plaza(cx,cz);}
      }
    }
    if(skip)continue;
    B.PX=B.PZ=0;
    // Street furniture follows the curb even on the district seams.
    for(let i=0;i<5;i++)for(let j=0;j<5;j++){
      const a=x+51+48*i,b=z+77+48*j;
      for(let k=0;k<=17;k++)put(a,k,b,STEEL,.5);
      for(let c=1;c<=3;c++){
        put(a,17,b+c,STEEL);
        lamp(a,16,b+c,zone!==2);
      }
    }
    for(let k=0;k<8;k++){
      plaza(x+25+k*38,z+306);
      plaza(x+12,z+25+k*38);
    }
  }
  B.PX=B.PZ=0;
}
