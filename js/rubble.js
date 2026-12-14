import {createTree} from './tree.js';
import {rng} from './freefall.js';

export const capacity=4096;
const fields=['x','y','z','vx','vy','vz','r','m','heat'];
// In the local centre-of-mass frame, G = 1. One tick is 1/60 of a
// dynamical time unit. Gravity is sampled once per tick, contacts subcycle.
export function rubble(radius=7,mass=520,seed=7){
  const random=rng(seed),gravity=createTree(capacity);
  const arr=()=>new Float64Array(capacity);
  const s=Object.fromEntries(fields.map(k=>[k,arr()]));
  const {x,y,z,vx,vy,vz,m,r,heat}=s;
  const ax=arr(),ay=arr(),az=arr(),next=new Int32Array(capacity);
  const heads=new Int32Array(16384);
  const size=radius/9.25,diam=size*Math.SQRT2;
  const binding=Math.sqrt(mass/radius),unit=radius/binding;
  let n=0,total=0,maxSpeed=0;
  // FCC close packing, with a denser core and equal/opposite initial spin.
  for(let i=-9;i<=9;i++)for(let j=-9;j<=9;j++)for(let k=-9;k<=9;k++){
    const d=i*i+j*j+k*k;
    if((i+j+k)&1||d>76)continue;
    x[n]=i*size;y[n]=j*size;z[n]=k*size;
    r[n]=diam*.5;m[n]=1.6-.6*d/76;total+=m[n];
    vx[n]=z[n]*.15/unit;vz[n]=-x[n]*.15/unit;
    n++;
  }
  for(let i=0;i<n;i++)m[i]*=mass/total;
  Object.assign(s,{n,time:0,gravity:1,contacts:0,fractures:0,initial:n,mass,radius,unit});
  const pairs=[],rest=[];
  const hash=(i,j,k)=>(Math.imul(i,73856093)^Math.imul(j,19349663)^Math.imul(k,83492791))&16383;
  for(let i=0;i<n;i++)for(let j=0;j<i;j++){
    const a=x[i]-x[j],b=y[i]-y[j],c=z[i]-z[j];
    if(a*a+b*b+c*c<diam*diam*1.02){
      pairs.push(i,j);rest.push(.05+random()*.12);
    }
  }
  const links=new Int32Array(pairs),strength=new Float64Array(rest);
  let bonds=rest.length;
  s.bonds=s.original=bonds;
  const split=new Uint8Array(capacity);
  // Convert a parent into two daughters with conserved volume and momentum. The release velocity
  // comes from the dissipated part of a collision or an external pulse.
  function divide(i,kick){
    if(n>=capacity||r[i]<diam*.315)return;
    const j=n++,q=random()*Math.PI*2,b=random()*2-1,t=Math.sqrt(1-b*b);
    const a=t*Math.cos(q),c=t*Math.sin(q);
    const fraction=.12+.38*random(),other=1-fraction;
    r[j]=r[i]*Math.cbrt(fraction);r[i]*=Math.cbrt(other);
    m[j]=m[i]*fraction;m[i]*=other;
    heat[j]=heat[i]=Math.max(.72,heat[i]);
    const span=r[i]+r[j],speed=2*kick;
    x[j]=x[i]+span*other*a;y[j]=y[i]+span*other*b;z[j]=z[i]+span*other*c;
    x[i]-=span*fraction*a;y[i]-=span*fraction*b;z[i]-=span*fraction*c;
    vx[j]=vx[i]+speed*other*a;vy[j]=vy[i]+speed*other*b;vz[j]=vz[i]+speed*other*c;
    vx[i]-=speed*fraction*a;vy[i]-=speed*fraction*b;vz[i]-=speed*fraction*c;
    s.fractures++;s.n=n;
  }
  function collide(i,j){
    const dx=x[j]-x[i],dy=y[j]-y[i],dz=z[j]-z[i];
    const d2=dx*dx+dy*dy+dz*dz,min=r[i]+r[j];
    if(d2>=min*min||d2<1e-20)return;
    const d=Math.sqrt(d2),a=dx/d,b=dy/d,c=dz/d;
    const u=m[j]/(m[i]+m[j]),v=1-u;
    const correction=.72*(min-d);
    x[i]-=a*correction*u;y[i]-=b*correction*u;z[i]-=c*correction*u;
    x[j]+=a*correction*v;y[j]+=b*correction*v;z[j]+=c*correction*v;
    const closing=(vx[i]-vx[j])*a+(vy[i]-vy[j])*b+(vz[i]-vz[j])*c;
    if(closing<=0)return;
    const impulse=closing*1.32;
    vx[i]-=a*impulse*u;vy[i]-=b*impulse*u;vz[i]-=c*impulse*u;
    vx[j]+=a*impulse*v;vy[j]+=b*impulse*v;vz[j]+=c*impulse*v;
    const speed=closing/binding;
    if(speed>.04){
      s.contacts++;
      heat[i]=Math.min(1,heat[i]+speed*speed*u);
      heat[j]=Math.min(1,heat[j]+speed*speed*v);
      if(speed*u>.53)split[i]=1;
      if(speed*v>.53)split[j]=1;
    }
  }
  const ix=new Int32Array(capacity),iy=new Int32Array(capacity),iz=new Int32Array(capacity);
  function contacts(){
    heads.fill(-1);
    for(let i=0;i<n;i++){
      const a=ix[i]=Math.floor(x[i]/diam),b=iy[i]=Math.floor(y[i]/diam),c=iz[i]=Math.floor(z[i]/diam);
      for(let u=a-1;u<=a+1;u++)for(let v=b-1;v<=b+1;v++)for(let w=c-1;w<=c+1;w++){
        for(let j=heads[hash(u,v,w)];j>=0;j=next[j]){
          if(ix[j]===u&&iy[j]===v&&iz[j]===w)collide(i,j);
        }
      }
      const key=hash(a,b,c);next[i]=heads[key];heads[key]=i;
    }
  }
  function solveBonds(dt){
    for(let k=bonds-1;k>=0;k--){
      const i=links[k*2],j=links[k*2+1],a=x[j]-x[i],b=y[j]-y[i],c=z[j]-z[i];
      const d=Math.sqrt(a*a+b*b+c*c),strain=d/diam-1;
      if(split[i]||split[j]||strain>strength[k]*(1-.87*Math.max(heat[i],heat[j]))){
        bonds--;links[k*2]=links[bonds*2];links[k*2+1]=links[bonds*2+1];strength[k]=strength[bonds];
        continue;
      }
      if(strain<=0)continue;
      const u=m[j]/(m[i]+m[j]),v=1-u;
      const force=(d-diam)/d*.24;
      const dv=force*.3/dt;
      x[i]+=a*force*u;y[i]+=b*force*u;z[i]+=c*force*u;
      x[j]-=a*force*v;y[j]-=b*force*v;z[j]-=c*force*v;
      vx[i]+=a*dv*u;vy[i]+=b*dv*u;vz[i]+=c*dv*u;
      vx[j]-=a*dv*v;vy[j]-=b*dv*v;vz[j]-=c*dv*v;
    }
    s.bonds=bonds;
  }
  function step(){
    const dt=unit/60;
    if(s.gravity)gravity(n,x,y,z,m,ax,ay,az,diam*.29);
    let peak=0;
    for(let i=0;i<n;i++){
      vx[i]+=ax[i]*dt*s.gravity;vy[i]+=ay[i]*dt*s.gravity;vz[i]+=az[i]*dt*s.gravity;
      heat[i]*=.992;
      peak=Math.max(peak,vx[i]**2+vy[i]**2+vz[i]**2);
    }
    maxSpeed=Math.sqrt(peak);
    const steps=Math.min(8,Math.max(1,Math.ceil(maxSpeed*dt/(diam*.32)))),h=dt/steps;
    for(let j=0;j<steps;j++){
      for(let i=0;i<n;i++){x[i]+=vx[i]*h;y[i]+=vy[i]*h;z[i]+=vz[i]*h;}
      contacts();solveBonds(h);
      for(let i=n-1;i>=0;i--)if(split[i]){divide(i,binding*.14);split[i]=0;}
    }
    s.time+=dt;
  }
  // The player supplies work. Subtract the mass-weighted mean change so
  // the entire system remains in its barycentric frame after every pulse.
  function pulse(kind,px=0,py=0,pz=0,power=1){
    const core=kind==='burst',pull=kind==='pull';
    let sx=0,sy=0,sz=0;
    for(let i=0;i<n;i++){
      const a=x[i]-px,b=y[i]-py,c=z[i]-pz,d=Math.sqrt(a*a+b*b+c*c);
      const q=d/radius,falloff=core?1:1/(1+q*q*(pull?.09:2.6));
      const amp=power*binding*falloff*(pull?-2.2:core?2.55:3.6)/Math.max(d,diam*.42);
      // An oblique band of fast ejecta leaves slower, bound material
      // above and below it. The impulse remains radial about the origin.
      const latitude=(b-.44*a+.28*c)/Math.max(d,diam*.42);
      const variation=core ? (.36+1.35*Math.exp(-latitude*latitude*7))*(.7+.6*random()) : 1;
      const u=a*amp*variation,v=b*amp*variation,w=c*amp*variation;
      vx[i]+=u;vy[i]+=v;vz[i]+=w;sx+=u*m[i];sy+=v*m[i];sz+=w*m[i];
      heat[i]=Math.min(1,heat[i]+power*falloff*(pull?.14:.58+.42*random()));
      if(core||(!pull&&q<.53))split[i]=1;
    }
    for(let i=0;i<n;i++){vx[i]-=sx/mass;vy[i]-=sy/mass;vz[i]-=sz/mass;}
    if(core){
      bonds=s.bonds=0;
      for(let i=n-1;i>=0;i--)divide(i,binding*.34*power);
      split.fill(0);
    }
  }
  // A directed, externally powered impulse reverses expansion and
  // dissipates part of the kinetic energy without moving the barycentre.
  function recall(){
    for(let i=0;i<n;i++){
      const f=1.7*binding/Math.max(diam,Math.hypot(x[i],y[i],z[i]));
      vx[i]*=.12;vy[i]*=.12;vz[i]*=.12;
      ax[i]=-x[i]*f;ay[i]=-y[i]*f;az[i]=-z[i]*f;
    }
    let a=0,b=0,c=0;
    for(let i=0;i<n;i++){a+=ax[i]*m[i];b+=ay[i]*m[i];c+=az[i]*m[i];}
    for(let i=0;i<n;i++){vx[i]+=ax[i]-a/mass;vy[i]+=ay[i]-b/mass;vz[i]+=az[i]-c/mass;}
  }
  return Object.assign(s,{step,pulse,recall});
}