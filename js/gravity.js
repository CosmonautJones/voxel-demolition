// Newtonian sandbox, G=1. The host field is ancestry, never an orbital
// constraint. All stars, ejecta and satellites participate in every kick.
const LIMIT=144;
const profiles={
  hole:[220000,18,'Abyss'],star:[40000,12,'Sun'],planet:[180,3,'World'],
  moon:[1,.8,'Moon'],rock:[.08,.42,'Shard']
};
const names=['Altair','Solis','Aurora','Eos','Mira','Vega','Rigel','Ember','Sirius','Lyra','Deneb','Vela','Aster','Maia'];
const axes=['x','y','z','vx','vy','vz'];
const tau=Math.PI*2;

export function createUniverse(seed=42){
  let rng=seed>>>0,serial=0,time=0;
  const bodies=[],events=[];
  function random(){
    rng=(Math.imul(1664525,rng)+1013904223)>>>0;
    return rng/4294967296;
  }
  function spawn(kind,x=0,y=0,z=0,vx=0,vy=0,vz=0){
    if(!Object.hasOwn(profiles,kind)||bodies.length>=LIMIT||
      ![x,y,z,vx,vy,vz].every(Number.isFinite))return null;
    const [m,r,label]=profiles[kind],id=++serial;
    const b={id,kind,name:label+' '+id,x,y,z,vx,vy,vz,r,m,host:null};
    bodies.push(b);
    return b;
  }
  // Place a child subtree on an inclined circular orbit, compensating
  // the parent group's centre and velocity for the child's reflex motion.
  function orbit(group,child,d,phase,tilt,sign){
    const mass=g=>g.reduce((n,b)=>n+b.m,0);
    const m=mass(group),n=mass(child),speed=sign*Math.sqrt((m+n)/d);
    const c=Math.cos(phase),s=Math.sin(phase),u=Math.sin(tilt),v=Math.cos(tilt);
    const delta=[d*c,d*s*u,d*s*v,-speed*s,speed*c*u,speed*c*v];
    child[0].host=group[0].id;
    for(const [list,f] of [[group,-n/(m+n)],[child,m/(m+n)]]){
      for(const body of list)axes.forEach((k,i)=>body[k]+=f*delta[i]);
    }
    group.push(...child);
  }
  const core=spawn('hole');
  Object.assign(core,{m:2e7,r:42,name:'Umbra'});
  const phase=tau*random();
  for(let i=0;i<names.length;i++){
    const outer=i<10,d=outer?2025:915;
    const star=spawn('star'),family=[star];
    star.name=names[i];star.r=10.6+random()*2.8;star.host=core.id;
    const radii=outer?[22,44,87]:[22,47];
    radii.forEach((a,j)=>{
      const planet=spawn('planet'),cluster=[planet];
      planet.name=star.name+' '+['I','II','III'][j];
      planet.m=[45,80,300][j]*(.94+.12*random());
      planet.r=2.45+j*.55;
      if(j===2){
        const moon=spawn('moon');
        moon.name=star.name+' IIIa';
        orbit(cluster,[moon],5.65,tau*random(),.15,1);
      }
      // Retrograde outer worlds stay bound further into the Hill sphere.
      orbit(family,cluster,a,tau*random(),(random()-.5)*.32,j===radii.length-1?-1:1);
    });
    const a=phase+(outer?i/10:(i-10)/4+.04)*tau;
    const speed=Math.sqrt((core.m+(outer?316000:57000))/d);
    for(const b of family){
      b.x+=d*Math.cos(a);b.z+=d*Math.sin(a);
      b.vx-=speed*Math.sin(a);b.vz+=speed*Math.cos(a);
    }
  }
  for(let i=0;i<12;i++){
    const d=280+i*20,b=spawn(i%3?'rock':'planet'),a=i*2.39996+phase;
    const v=Math.sqrt(core.m/d),tilt=.21*Math.cos(i);
    b.x=d*Math.cos(a);b.z=d*Math.sin(a)*Math.cos(tilt);b.y=d*Math.sin(a)*Math.sin(tilt);
    b.vx=-v*Math.sin(a);b.vz=v*Math.cos(a)*Math.cos(tilt);b.vy=v*Math.cos(a)*Math.sin(tilt);
    b.host=core.id;
  }
  const mass=bodies.reduce((n,b)=>n+b.m,0);
  for(const k of axes){
    const offset=bodies.reduce((n,b)=>n+b[k]*b.m,0)/mass;
    for(const b of bodies)b[k]-=offset;
  }
  function emit(kind,b,r=b.r){
    events.push({kind,id:b.id,x:b.x,y:b.y,z:b.z,r});
  }
  function remove(b,replacement=null){
    bodies.splice(bodies.indexOf(b),1);
    for(const child of bodies)if(child.host===b.id)child.host=child===replacement?null:replacement?.id??null;
  }
  // Antipodal fragment pairs preserve both total mass and momentum.
  // A collapsing star leaves a massive remnant. Energy for a forced
  // disruption is supplied by the player, not by the orbital integrator.
  function burst(b,impactSpeed=0){
    const stellar=b.kind==='star';
    const pairs=Math.min(stellar?7:b.kind==='rock'?2:4,Math.floor((LIMIT-bodies.length+(stellar?0:1))/2));
    if(!pairs)return false;
    const radius=b.r,total=b.m,eject=stellar?.25*total:total;
    emit('burst',b);
    if(stellar){
      b.kind='hole';b.m-=eject;b.r*=.45;b.name+=' remnant';
    }else remove(b);
    const theta=random()*tau;
    for(let j=0;j<pairs;j++){
      const ny=(j+.5)/pairs,u=Math.sqrt(1-ny*ny),phi=theta+j*2.399963;
      const nx=u*Math.cos(phi),nz=u*Math.sin(phi);
      const speed=Math.max(impactSpeed*.55,Math.sqrt(2*total/radius)*(1.05+random()*.4));
      for(const sign of [-1,1]){
        const d=sign*radius*1.45,v=speed*sign;
        const f=spawn('rock',b.x+d*nx,b.y+d*ny,b.z+d*nz,b.vx+v*nx,b.vy+v*ny,b.vz+v*nz);
        f.m=eject/(pairs*2);f.r=radius*.38*Math.cbrt(f.m/total);
      }
    }
    return true;
  }
  function explode(id){
    const b=bodies.find(b=>b.id===id);
    return !!b&&b.kind!=='hole'&&burst(b);
  }
  function collide(a,b,speed2){
    if((b.kind==='hole'&&a.kind!=='hole')||(a.kind===b.kind&&a.m<b.m)||
      (a.kind!=='hole'&&b.kind!=='hole'&&a.m<b.m))[a,b]=[b,a];
    const m=a.m+b.m;
    // Reduced-mass impact energy per unit mass, compared with binding.
    const q=.5*a.m*b.m*speed2/(m*m);
    for(const k of axes)a[k]+=(b[k]-a[k])*b.m/m;
    if(a.kind==='hole'){
      a.r*=Math.cbrt(m/a.m);
    }else a.r=Math.cbrt(a.r**3+b.r**3);
    a.m=m;remove(b,a);
    if((a.kind==='planet'||a.kind==='moon')&&q>m/a.r&&burst(a,Math.sqrt(2*q)))return;
    emit(a.kind==='hole'?'capture':'merge',a,Math.max(b.r,a.r));
  }
  // Kick-drift-kick leapfrog. Equal and opposite impulses also move
  // the primary. Bound the field only inside physical contact radii.
  function kick(dt){
    for(let i=0;i<bodies.length;i++){
      const a=bodies[i];
      for(let j=i+1;j<bodies.length;j++){
        const b=bodies[j],x=b.x-a.x,y=b.y-a.y,z=b.z-a.z,r=a.r+b.r;
        const d2=Math.max(r*r,x*x+y*y+z*z);
        const f=dt/(d2*Math.sqrt(d2)),fa=f*b.m,fb=f*a.m;
        a.vx+=x*fa;a.vy+=y*fa;a.vz+=z*fa;
        b.vx-=x*fb;b.vy-=y*fb;b.vz-=z*fb;
      }
    }
  }
  function advance(dt){
    for(const b of bodies){b.x+=dt*b.vx;b.y+=dt*b.vy;b.z+=dt*b.vz;}
  }
  // Find first contact on the actual drift segment. Resolve in time
  // order and re-query after topology changes, including fast flybys.
  function drift(dt){
    for(let iter=0;iter<32;iter++){
      let first=dt,left,right,speed2;
      for(let i=0;i<bodies.length;i++){
        const a=bodies[i];
        for(let j=i+1;j<bodies.length;j++){
          const b=bodies[j],x=b.x-a.x,y=b.y-a.y,z=b.z-a.z,r=a.r+b.r;
          const vx=b.vx-a.vx,vy=b.vy-a.vy,vz=b.vz-a.vz;
          const gap=x*x+y*y+z*z-r*r,closing=-(x*vx+y*vy+z*vz);
          if(gap>0&&(closing<=0||gap>2*first*closing))continue;
          const v2=vx*vx+vy*vy+vz*vz;
          const discriminant=closing*closing-v2*gap;
          if(discriminant<0)continue;
          const t=gap<=0?0:gap/(closing+Math.sqrt(discriminant));
          if(t<=first){left=a;right=b;first=t;speed2=v2;}
        }
      }
      advance(first);
      if(!left)return;
      collide(left,right,speed2);
      dt-=first;
    }
    advance(dt);
  }
  function step(dt){
    if(!(dt>0&&dt<=1))return;
    const n=Math.ceil(dt*120),h=dt/n;
    for(let i=0;i<n;i++){kick(.5*h);drift(h);kick(.5*h);}
    time+=dt;
  }
  function snapshot(){return {version:1,rng,serial,time,bodies:bodies.map(b=>({...b}))};}
  function restore(s){
    if(s?.version!==1||!Array.isArray(s.bodies)||!s.bodies.length||s.bodies.length>LIMIT||
      !Number.isInteger(s.serial)||!Number.isInteger(s.rng)||!Number.isFinite(s.time)||s.time<0)return false;
    const ids=new Set();
    for(const b of s.bodies){
      if(!b||!Number.isSafeInteger(b.id)||b.id<1||b.id>s.serial||ids.has(b.id)||
        !Object.hasOwn(profiles,b.kind)||typeof b.name!=='string'||!(b.r>0&&b.m>0)||
        ![...axes,'r','m'].every(k=>Number.isFinite(b[k])))return false;
      ids.add(b.id);
    }
    bodies.splice(0,bodies.length,...s.bodies.map(b=>({...b})));
    events.length=0;time=s.time;serial=s.serial;rng=s.rng;
    return true;
  }
  return {bodies,events,spawn,explode,step,snapshot,restore,get time(){return time;}};
}

// Tilt and scale a second self-gravitating disk. Under Newtonian similarity,
// multiplying length and mass by the same factor preserves internal speeds.
export function encounter(sim,seed){
  if(sim.bodies.length>90)return false;
  const disk=createUniverse(seed+503).bodies;
  const center=sim.bodies.reduce((a,b)=>a.m>b.m?a:b);
  const ids=new Map(),c=Math.cos(.76),s=Math.sin(.76);
  for(const b of disk){
    if(b.kind==='moon'||b.kind==='rock'||(b.kind==='planet'&&b.host===1))continue;
    const added=sim.spawn(b.kind,center.x-3700+.56*b.x,center.y+.56*(c*b.y-s*b.z),
      center.z+160+.56*(s*b.y+c*b.z),center.vx+105+b.vx,center.vy+c*b.vy-s*b.vz,center.vz+32+s*b.vy+c*b.vz);
    ids.set(b.id,added.id);
    added.m=b.m*.56;added.r=b.r*.56;added.host=ids.get(b.host)??null;
    added.name=b.kind==='hole'?'Penumbra':'Far '+b.name;
  }
  return true;
}
