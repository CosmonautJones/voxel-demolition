// Island geography is expressed in lattice cells. The chart, distant proxies
// and local solver all derive their buildings from the same immutable plans.
import {STEEL,CONC,BRICK,WOOD,GLASS,hash3} from './constants.js';
import {B,put} from './buildings.js';
import {districtNames,zones,gantry,cargo,plazaRing} from './districts.js';

export const islandNames=['Borealis','Solstice','Redline','Canopy','Meridian','Tempest','Cinder','Halcyon','Zenith'];
const districts=[
  ['Aurora','Fjord','Drift','Icefall'],
  ['Sun Gate','Mirage','Oasis','Sundial'],
  ['Pit Lane','Switchyard','Gantry','Terminal'],
  ['Grove','Banyan','Orchard','Arbor'],
  districtNames,
  ['Surge','Beacon','Typhoon','Delta'],
  ['Furnace','Kilns','Carbon','Basalt'],
  ['Lagoon','Pearl','Reef','Marina'],
  ['Apex','Halo','Eclipse','Orbit']
];
const colors=[
  [0x7eceff,0xe1f4ff,0x5186dc], [0xe8a552,0xffdc99,0xa95c36],
  [0xde2826,0xef6137,0x455476], [0x2ca58f,0x85c374,0xffca85],
  [0x49c3ed,0xf68435,0xab8ce3], [0x3358ab,0x41d0ee,0xf5dfac],
  [0xff6214,0x504a56,0xc93919], [0xf0dada,0x54ced7,0xe57991],
  [0xb888ff,0x7869d7,0xf3c775]
];
export const islandColors=id=>colors[id].slice();
export const islandDistricts=id=>districts[id].slice();
const palettes=colors.map(row=>row.map(n=>[n>>16,n>>8&255,n&255].map(c=>c/255)));
const coreHeights=[10,6,16,7,11, 6,14,8,12,5, 9,8,15,9,8, 5,9,7,11,6, 4,6,5,4,6];
const center=(q,i)=>[320*(q%2)+64+48*(i%5),320*(q>>1)+64+48*Math.floor(i/5)];
const plans=islandNames.map((_,id)=>{
  const plan=[];
  for(let q=0;q<4;q++){
    const count=12+(id+q)%4;
    const rank=i=>{
      if(i===12)return 10;
      const a=i%5-2,b=Math.floor(i/5)-2;
      const corridor=[a,b,a-b,a+b][id%4];
      return hash3(i+11,q+73,id+39)+(corridor===0 ? .42:0);
    };
    const ranked=Array.from({length:25},(_,i)=>i).sort((a,b)=>rank(b)-rank(a));
    for(let i=0;i<25;i++){
      const [x,z]=center(q,i);
      const noise=hash3(x,id+1,z);
      let h=i===12 ? (q===id%4?18:10+((id+q)%4)) :
        ranked.indexOf(i)<count? 3+Math.floor(noise*6):0;
      let w=i===12?20:noise>.8?16:14;
      if(id===4){
        h=q?zones[q-1].plan[i]:coreHeights[i];
        w=q?(h>13?20:i%3?16:18):(i%3===0?20:18);
      }
      plan.push({x,z,w,roof:h?5+11*h:0,q,i,h});
    }
  }
  return plan;
});
export function islandLots(id){
  return plans[id].filter(b=>b.h).map(({x,z,w,roof})=>({x,z,w,roof}));
}

export function buildIsland(id,skip,parcels,lamp,plaza){
  if(id===4)throw Error('Meridian uses the original downtown generator');
  const palette=palettes[id],{PX,PZ,paint}=B;
  try{
    for(const lot of plans[id]){
      const {x,z,w,roof,q,i,h}=lot;
      if(h)parcels.push({x,z,w,roof,standing:true});
      if(skip)continue;
      B.PX=x;B.PZ=z;B.paint=palette[(i+q)%3];
      if(h)highrise(id,lot,lamp,palette);
      else if(id===2||id===6){
        if((q+i)%3===0)gantry(lamp);else cargo(i);
      }else if((i+q)%4===0)plazaRing(lamp);
      else if((i+q)%2===0||id===3){
        B.PX=B.PZ=0;plaza(x-5,z+5);plaza(x+5,z-5);
      }else pavilion(id,i,lamp);
      B.PX=x-13;B.PZ=z+13;
      for(let k=0;k<=16;k++)put(0,k,0,STEEL,.52);
      for(let a=1;a<=3;a++){put(a,16,0,STEEL,.65);lamp(a,15,0,id%2===1);}
    }
    if(!skip)boulevards(id,lamp,palette);
  }finally{B.PX=PX;B.PZ=PZ;B.paint=paint;}
}

// Every floor has its own transfer slab, vertical lift core and perimeter
// columns. Facades change around those continuous load paths.
function highrise(id,{w,h,q,i,roof},lamp,palette){
  const r=w/2,industrial=id===2||id===6,warm=id===1||id===3||id===6;
  const profile=f=>{
    if(industrial)return r;
    const setback=id===1?Math.floor(f/2):id===8?Math.floor(f/4):id===3?Math.floor(f/3):0;
    return Math.max(5,r-setback);
  };
  for(let f=0;f<=h;f++){
    const y=5+f*11,s=profile(f),last=profile(Math.max(0,f-1));
    const paint=palette[(q+i+(id===5?Math.floor(f/2):0))%3];B.paint=paint;
    for(let a=-last;a<last;a++)for(let b=-last;b<last;b++){
      const x=a<0?-a:a+1,z=b<0?-b:b+1;
      const edge=Math.max(x,z),rim=edge===s,core=x<=2&&z<=2;
      const u=(x===s?b:a)+s;
      const post=x===s&&z===s||u%5===0;
      put(a,y,b,edge>=s?STEEL:CONC,.8);
      if(!f&&(core||rim))for(let j=0;j<5;j++)put(a,j,b,CONC,.6);
      if(f===h||edge>s||(!rim&&!core))continue;
      for(let j=1;j<=10;j++){
        let m=GLASS;
        if(core)m=a===0||b===0?CONC:STEEL;
        else if(post)m=STEEL;
        else if(industrial)m=j<4||j===10?BRICK:j===9?STEEL:GLASS;
        else if(id===1||id===7)m=j<3||j===10?CONC:GLASS;
        else if(id===0||id===8)m=Math.abs((u%10)-(f%2?j-1:10-j))<=1?STEEL:GLASS;
        else if(id===3)m=j<=2?WOOD:GLASS;
        else if(id===5)m=j===10||u===1+f%(s*2-2)?STEEL:GLASS;
        put(a,y+j,b,m,core ? .51:1);
      }
    }
    if(f===h)break;
    // Cantilevered gardens and cold blue floor ribbons.
    if(id===3||id===7||id===1||f%3===1){
      const depth=id===1||id===7?2:1;
      for(let a=-s;a<s;a++){
        for(let j=0;j<depth;j++)put(a,y,s+j,STEEL);
        if(id===3){
          B.paint=[.13,.58,.32];
          put(a,y+1,s,STEEL,.61);if(a%3===0)put(a,y+2,s,STEEL,.72);
          B.paint=paint;
        }else if(a%4)lamp(a,y+1,s+depth-1,warm);
      }
    }
    for(let x=-3;x<=2;x++){
      put(x,y+1,-3,STEEL,.45);put(x,y+2,-3,WOOD,.72);
      if(x%2===0)lamp(x,y+10,-3,warm);
    }
  }
  B.paint=palette[(i+q+1)%3];
  if(i===12)crown(id,roof,lamp,palette);
  else for(let x=-3;x<3;x++)for(let z=-2;z<2;z++){
    put(x,roof+1,z,STEEL,.48);put(x,roof+2,z,STEEL,x%2 ? .3:.75);
    if(x===0&&z===0)lamp(x,roof+3,z,warm);
  }
}

function crown(id,roof,lamp,palette){
  const block=(x,y,z,m=STEEL,v=1)=>put(x,roof+y,z,m,v);
  if(id===2||id===6){
    // Spaced banks of brick cooling stacks or service chimneys.
    for(const x of [-5,0,5])for(const z of [-3,3]){
      const top=(x===0?32:20)+(z===3?0:6);
      for(let k=1;k<=top;k++){
        B.paint=k%10<5?palette[0]:[.9,.86,.8];
        for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)
          if(a||b)block(x+a,k,z+b);
      }
      lamp(x,roof+top+1,z+1,true);
    }
  }else if(id===5||id===8){
    // Freestanding observation wheel. Two rails sandwich a lit rim.
    for(const z of [-1,1])for(let a=-14;a<=14;a++)for(let b=-14;b<=14;b++){
      const d=a*a+b*b;
      if(d>=144&&d<=196||a===0||b===0){
        block(a,b+15,z);
        if(d>=150&&d<=177&&z===1)lamp(a,roof+b+15,2,false);
      }
    }
    for(let x=-1;x<=1;x++)for(let y=1;y<=16;y++)block(x,y,0);
  }else if(id===3||id===7){
    // Stepped conservatory and an observation deck.
    for(let k=0;k<4;k++){
      const s=5-k;
      for(let x=-s;x<=s;x++)for(let z=-s;z<=s;z++){
        const edge=Math.max(Math.abs(x),Math.abs(z));
        block(x,4*k+4,z);
        if(edge===s)for(let j=1;j<=3;j++)block(x,k*4+j,z,Math.abs(x*z)===s*s?STEEL:GLASS);
      }
    }
    // Carry the glazed cap directly into the continuous lift core.
    for(let k=1;k<=16;k++)block(0,k,0);
    lamp(0,roof+17,0,true);
  }else{
    // A cluster of thin spires on a stepped plinth.
    for(let f=0;f<5;f++)for(let x=f-5;x<=5-f;x++)for(let z=f-5;z<=5-f;z++)
      for(let k=1;k<=4;k++)block(x,f*4+k,z,STEEL,.7+.08*f);
    for(const x of [-3,0,3]){
      const top=x?27:46;
      for(let y=x?12:20;y<=top;y++)block(x,y,0);
      lamp(x,roof+top+1,0,id===1);
    }
  }
}

function pavilion(id,i,lamp){
  for(let x=-9;x<=9;x++)for(let z=-7;z<=7;z++){
    const frame=Math.abs(x)===9&&Math.abs(z)===7;
    if(frame)for(let y=0;y<=16;y++)put(x,y,z,STEEL);
    else if(Math.abs(x)===9||z===-7)for(let y=5;y<=16;y++)
      put(x,y,z,y<9||x%5===0?STEEL:GLASS);
    put(x,17,z,CONC,.7);
    if(z===7){put(x,18,z,STEEL);if(x%3)lamp(x,16,z,!!(i%2));}
  }
  if(id===0||id===5){
    for(let y=18;y<=36;y++)put(0,y,0,STEEL);
    for(let a=-8;a<=8;a++)put(a,34,0,STEEL);
    lamp(0,37,0,false);
  }
}

// Modular elevated promenades on the two central avenues, with separate
// bearings for each section so a single hit can leave a gap in the line.
function boulevards(id,lamp,palette){
  B.PX=B.PZ=0;B.paint=palette[1];
  for(let i=0;i<16;i++){
    const y=22+(id%3)*4;
    const p=20+i*38;
    const block=(a,h,b,m,v)=>id%2?put(320+b,h,p+a,m,v):put(p+a,h,320+b,m,v);
    for(const a of [7,29])for(const b of [-3,3])for(let h=0;h<y;h++){
      block(a,h,b,CONC);block(a+1,h,b,STEEL);
    }
    for(let a=0;a<37;a++){
      for(let b=-4;b<=4;b++)block(a,y,b,Math.abs(b)===4?STEEL:CONC,.5);
      for(const side of [-4,4]){
        block(a,y+1,side,STEEL);
        if(a%5===0)block(a,y+2,side,STEEL);
        block(a,y+3,side,STEEL);
        if(a%6===0){
          if(id%2)lamp(320+side,y+4,p+a,true);else lamp(p+a,y+4,320+side,true);
        }
      }
    }
  }
}
