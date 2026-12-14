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

// Antipodal spherical Voronoi sites. A boundary vertex is the unit
// intersection of two bisector planes inside all the other hemispheres.
// Only half the cells are computed, the other half are their negatives.
function plates(pairs,phase){
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const minus=(a,b)=>a.map((x,i)=>x-b[i]);
  const cross=([x,y,z],[u,v,w])=>[y*w-z*v,z*u-x*w,x*v-y*u];
  const unit=v=>{const d=Math.hypot(...v);return v.map(x=>x/d);};
  const sites=[];
  for(let j=0;j<pairs;j++){
    const y=(j+.5)/pairs,t=phase+j*2.399963+.18*Math.sin(j*17+phase);
    const u=Math.sqrt(1-y*y),n=[u*Math.cos(t),y,u*Math.sin(t)];
    sites.push(n,n.map(x=>-x));
  }
  const cells=[];
  for(let k=0;k<sites.length;k+=2){
    const n=sites[k],lines=sites.filter(v=>v!==n).map(v=>minus(n,v)),rim=[];
    const x=unit(cross(n,[0,1,0])),y=cross(n,x);
    for(let i=0;i<lines.length;i++)for(let j=0;j<i;j++){
      const raw=cross(lines[i],lines[j]);
      if(Math.hypot(...raw)<1e-9)continue;
      const p=unit(dot(raw,n)>0?raw:raw.map(v=>-v));
      if(lines.every(v=>dot(p,v)>-1e-8)&&!rim.some(v=>dot(p,v)>.99999999))rim.push(p);
    }
    if(rim.length<3)return null;
    const angle=p=>Math.atan2(dot(p,y),dot(p,x));
    rim.sort((a,b)=>angle(a)-angle(b));
    let area=0;
    const center=[0,0,0];
    rim.forEach((a,i)=>{
      const b=rim[(i+1)%rim.length];
      const solid=2*Math.atan2(Math.abs(dot(n,cross(a,b))),1+dot(n,a)+dot(a,b)+dot(b,n));
      area+=solid;
      for(let c=0;c<3;c++)center[c]+=solid*(n[c]+a[c]+b[c]);
    });
    cells.push({rim,area,axis:unit(center)});
  }
  return cells;
}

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
    events.push({kind,id:b.id,x:b.x,y:b.y,z:b.z,r,vx:b.vx,vy:b.vy,vz:b.vz,m:b.m,surface:b.surface});
  }
  function remove(b,replacement=null){
    bodies.splice(bodies.indexOf(b),1);
    for(const child of bodies)if(child.host===b.id)child.host=child===replacement?null:replacement?.id??null;
  }
  // Antipodal fragment pairs preserve both total mass and momentum.
  // A collapsing star leaves a massive remnant. Energy for a forced
  // disruption is supplied by the player, not by the orbital integrator.
  function burst(b,impactSpeed=0,disrupt=false,at=time,incoming=null){
    const stellar=b.kind==='star';
    const pairs=Math.min(stellar?7:b.kind==='rock'?2:disrupt?22:4,Math.floor((LIMIT-bodies.length+(stellar?0:1))/2));
    if(!pairs)return false;
    const radius=b.r,total=b.m,eject=stellar?.25*total:total;
    emit('burst',b);
    if(stellar){
      b.kind='hole';b.m-=eject;b.r*=.45;b.name+=' remnant';
    }else remove(b);
    const theta=random()*tau;
    const cells=!stellar&&b.kind!=='rock'&&pairs>=4?plates(pairs,theta):null;
    if(cells){
      const area=cells.reduce((a,c)=>a+c.area,0);
      const escape=Math.sqrt(2*total/radius);
      for(const {axis,rim,area:weight} of cells){
        const mass=eject*.5*weight/area;
        // Conservative contact spheres prevent sibling re-mergers during
        // initial separation. The renderer uses the complete rock slab.
        let gap=1;
        for(const cell of cells)if(cell.axis!==axis){
          const d=axis.reduce((s,x,i)=>s+x*cell.axis[i],0);
          gap=Math.min(gap,Math.sqrt(Math.max(0,2-2*Math.abs(d))));
        }
        const size=radius*Math.min(.36*gap,.67*Math.cbrt(mass/total));
        const alignment=incoming?Math.abs(axis.reduce((s,x,i)=>s+x*incoming[i],0)):0;
        const speed=Math.max(escape,impactSpeed*.66)*(1.03+.26*random()+.32*alignment);
        for(const sign of [-1,1]){
          const [x,y,z]=axis.map(v=>sign*v),d=radius*.75;
          const f=spawn('rock',b.x+d*x,b.y+d*y,b.z+d*z,b.vx+speed*x,b.vy+speed*y,b.vz+speed*z);
          f.m=mass;f.r=size;
          f.shard={at,radius,size,axis:[x,y,z],rim:rim.map(p=>p.map(v=>sign*v)),surface:b.surface||'stone',
            spin:(.34+random()*.89)*speed/radius};
        }
      }
      return true;
    }
    for(let j=0;j<pairs;j++){
      const ny=(j+.5)/pairs,u=Math.sqrt(1-ny*ny),phi=theta+j*2.399963;
      const nx=u*Math.cos(phi),nz=u*Math.sin(phi);
      const speed=Math.max(impactSpeed*.55,Math.sqrt(2*total/radius)*(1.05+random()*.4));
      for(const sign of [-1,1]){
        const d=sign*radius*1.45,v=speed*sign;
        const f=spawn('rock',b.x+d*nx,b.y+d*ny,b.z+d*nz,b.vx+v*nx,b.vy+v*ny,b.vz+v*nz);
        const share=disrupt?2*(pairs-j)/(pairs*(pairs+1)):1/pairs;
        f.m=eject*share*.5;f.r=radius*(disrupt?.73:.38)*Math.cbrt(f.m/total);
        if(disrupt)f.surface=j%4?'stone':'lava';
      }
    }
    return true;
  }
  function explode(id){
    const b=bodies.find(b=>b.id===id);
    return !!b&&b.kind!=='hole'&&burst(b,0,b.kind==='planet'||b.kind==='moon');
  }
  function collide(a,b,speed2,at){
    if((b.kind==='hole'&&a.kind!=='hole')||(a.kind===b.kind&&a.m<b.m)||
      (a.kind!=='hole'&&b.kind!=='hole'&&a.m<b.m))[a,b]=[b,a];
    const m=a.m+b.m;
    const planetary=a.kind==='planet'||a.kind==='moon';
    const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,d=Math.hypot(dx,dy,dz)||1;
    const nx=dx/d,ny=dy/d,nz=dz/d;
    const ux=b.vx-a.vx,uy=b.vy-a.vy,uz=b.vz-a.vz;
    const approach=-(nx*ux+ny*uy+nz*uz);
    // Reduced-mass impact energy per unit mass, compared with binding.
    const q=.5*a.m*b.m*speed2/(m*m);
    for(const k of axes)a[k]+=(b[k]-a[k])*b.m/m;
    if(a.kind==='hole'){
      a.r*=Math.cbrt(m/a.m);
    }else a.r=Math.cbrt(a.r**3+b.r**3);
    a.m=m;remove(b,a);
    if(planetary){
      const violence=q*a.r/m;
      if(violence>1&&burst(a,Math.sqrt(2*q),b.kind!=='rock',at,[nx,ny,nz]))return;
      // A scar follows the surviving sphere. Replace the array on write so
      // historical snapshots don't acquire damage from their own future.
      const size=Math.min(1.3,.035+1.4*Math.cbrt(violence));
      const scar={x:nx,y:ny,z:nz,at,size};
      if(size>.067)a.scars=[...(a.scars||[]).slice(-15),scar];
      events.push({kind:'impact',id:a.id,scar,ux:ux+nx*approach,uy:uy+ny*approach,uz:uz+nz*approach});
      // Transfer a fraction of the remnant to gravitationally active chunks.
      // Balance the launch impulse and first mass moment on the survivor.
      const count=Math.min(LIMIT-bodies.length,Math.floor(36*Math.sqrt(violence)));
      if(!count||b.kind==='rock')return;
      const fraction=Math.min(.15,violence*.25),mass=m*fraction/count;
      const r=.81*a.r*Math.cbrt(mass/m),escape=Math.sqrt(2*m/a.r);
      let x=0,y=0,z=0,vx=0,vy=0,vz=0;
      const length=Math.hypot(nx,nz);
      const ax=length?nz/length:1,az=length?-nx/length:0;
      for(let i=0;i<count;i++){
        const angle=tau*(i/count+.02*random()),c=Math.cos(angle),s=Math.sin(angle);
        const tx=c*ax+s*ny*az,ty=s*(nz*ax-nx*az),tz=c*az-s*ny*ax;
        const radial=.55+.5*random(),dr=a.r+r*1.4,spread=r*1.4*count/Math.PI;
        const px=dr*nx+tx*spread,py=dr*ny+ty*spread,pz=dr*nz+tz*spread;
        const u=escape*(nx*radial+.59*tx),v=escape*(ny*radial+.59*ty),w=escape*(nz*radial+.59*tz);
        const rock=spawn('rock',a.x+px,a.y+py,a.z+pz,a.vx+u,a.vy+v,a.vz+w);
        rock.r=r;rock.m=mass;rock.host=a.id;rock.surface=i%3?'stone':'lava';
        x+=px;y+=py;z+=pz;vx+=u;vy+=v;vz+=w;
      }
      a.m-=mass*count;a.r*=Math.cbrt(1-fraction);
      const f=mass/a.m;
      a.x-=x*f;a.y-=y*f;a.z-=z*f;a.vx-=vx*f;a.vy-=vy*f;a.vz-=vz*f;
      return;
    }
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
  function drift(dt,end){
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
      collide(left,right,speed2,end-dt+first);
      dt-=first;
    }
    advance(dt);
  }
  function step(dt){
    if(!(dt>0&&dt<=1))return;
    const n=Math.ceil(dt*120),h=dt/n;
    for(let i=0;i<n;i++){kick(.5*h);drift(h,time+(i+1)*h);kick(.5*h);}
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
      if(b.scars&&(!Array.isArray(b.scars)||b.scars.length>16||
        b.scars.some(c=>!c||![c.x,c.y,c.z,c.at,c.size].every(Number.isFinite)||c.size<=0||c.size>1.3)))return false;
      if(b.shard){
        const {axis,rim,at,radius,size,spin}=b.shard;
        const valid=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)&&Math.abs(Math.hypot(...v)-1)<1e-5;
        if(b.kind!=='rock'||!valid(axis)||!Array.isArray(rim)||rim.length<3||rim.length>44||
          !rim.every(valid)||![at,radius,size,spin].every(Number.isFinite)||radius<=0||size<=0)return false;
      }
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
