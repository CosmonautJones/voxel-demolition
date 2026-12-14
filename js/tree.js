// Mutual gravity for dense debris fields. G = 1. The tree is rebuilt on
// every kick from the current positions, so rewind has no hidden history.
// Each unordered pair is visited once, even for far-field cell pairs.
export function createTree(capacity){
  if(!Number.isSafeInteger(capacity)||capacity<1)throw RangeError('Invalid gravity capacity');
  const real=()=>new Float64Array(2*capacity),indices=()=>new Int32Array(2*capacity);
  const order=indices(),lo=indices(),hi=indices(),left=indices(),right=indices();
  const cx=real(),cy=real(),cz=real(),mass=real(),radius=real();
  const fx=real(),fy=real(),fz=real();
  const xx=real(),yy=real(),zz=real(),xy=real(),xz=real(),yz=real();
  const px=real(),py=real(),pz=real(),weight=real(),gx=real(),gy=real(),gz=real();
  let cells=0,eps2=0;
  const leafSize=5,theta=.46;

  function build(first,end,depth){
    const a=cells++;
    lo[a]=first;hi[a]=end;
    let xmin=Infinity,ymin=Infinity,zmin=Infinity;
    let xmax=-Infinity,ymax=-Infinity,zmax=-Infinity;
    let x=0,y=0,z=0,m=0;
    for(let j=first;j<end;j++){
      const i=order[j],w=weight[i],u=px[i],v=py[i],t=pz[i];
      x+=w*u;y+=w*v;z+=w*t;m+=w;
      xmin=Math.min(xmin,u);ymin=Math.min(ymin,v);zmin=Math.min(zmin,t);
      xmax=Math.max(xmax,u);ymax=Math.max(ymax,v);zmax=Math.max(zmax,t);
    }
    mass[a]=m;
    cx[a]=m?x/m:(xmin+xmax)*.5;
    cy[a]=m?y/m:(ymin+ymax)*.5;
    cz[a]=m?z/m:(zmin+zmax)*.5;
    fx[a]=fy[a]=fz[a]=xx[a]=yy[a]=zz[a]=xy[a]=xz[a]=yz[a]=0;
    let max2=0;
    for(let j=first;j<end;j++){
      const i=order[j],u=px[i]-cx[a],v=py[i]-cy[a],w=pz[i]-cz[a];
      max2=Math.max(max2,u*u+v*v+w*w);
    }
    radius[a]=Math.sqrt(max2);
    left[a]=0;
    if(end-first<=leafSize)return a;
    const dx=xmax-xmin,dy=ymax-ymin,dz=zmax-zmin;
    const coord=dx>=dy&&dx>=dz?px:dy>=dz?py:pz;
    const cut=coord===px?(xmin+xmax)*.5:coord===py?(ymin+ymax)*.5:(zmin+zmax)*.5;
    let mid=first;
    if(depth<32){
      for(let j=first;j<end;j++){
        const i=order[j];
        if(coord[i]<cut){order[j]=order[mid];order[mid++]=i;}
      }
    }
    // Bound recursion for identical positions and extreme scale ratios.
    if(mid===first||mid===end)mid=(first+end)>>>1;
    left[a]=build(first,mid,depth+1);
    right[a]=build(mid,end,depth+1);
    return a;
  }

  function direct(a,b){
    for(let j=lo[a];j<hi[a];j++){
      const i=order[j],x=px[i],y=py[i],z=pz[i],m=weight[i];
      let u=0,v=0,w=0;
      for(let l=a===b?j+1:lo[b];l<hi[b];l++){
        const k=order[l],dx=px[k]-x,dy=py[k]-y,dz=pz[k]-z;
        const d2=dx*dx+dy*dy+dz*dz+eps2;
        if(d2===0)continue;
        const inv=1/(d2*Math.sqrt(d2)),f=weight[k]*inv,g=m*inv;
        u+=dx*f;v+=dy*f;w+=dz*f;
        gx[k]-=dx*g;gy[k]-=dy*g;gz[k]-=dz*g;
      }
      gx[i]+=u;gy[i]+=v;gz[i]+=w;
    }
  }

  function pair(a,b){
    const x=cx[b]-cx[a],y=cy[b]-cy[a],z=cz[b]-cz[a];
    const d2=x*x+y*y+z*z,r=radius[a]+radius[b];
    if(r*r<theta*theta*d2){
      const s=d2+eps2,inv=1/(s*Math.sqrt(s)),u=inv*mass[b],v=inv*mass[a];
      fx[a]+=u*x;fy[a]+=u*y;fz[a]+=u*z;
      fx[b]-=v*x;fy[b]-=v*y;fz[b]-=v*z;
      // Linear tidal gradient of each softened monopole. These corrections
      // sum to zero force because offsets are measured about the mass center.
      const f=3/s,tx=f*x*x-1,ty=f*y*y-1,tz=f*z*z-1;
      const p=f*x*y,q=f*x*z,t=f*y*z;
      xx[a]+=u*tx;yy[a]+=u*ty;zz[a]+=u*tz;xy[a]+=u*p;xz[a]+=u*q;yz[a]+=u*t;
      xx[b]+=v*tx;yy[b]+=v*ty;zz[b]+=v*tz;xy[b]+=v*p;xz[b]+=v*q;yz[b]+=v*t;
    }else if(!left[a]&&!left[b])direct(a,b);
    else if(!left[b]||(left[a]&&radius[a]>=radius[b])){
      pair(left[a],b);pair(right[a],b);
    }else{
      pair(a,left[b]);pair(a,right[b]);
    }
  }
  function internal(a){
    if(!left[a]){direct(a,a);return;}
    internal(left[a]);internal(right[a]);pair(left[a],right[a]);
  }
  function inherit(a,b){
    const x=cx[b]-cx[a],y=cy[b]-cy[a],z=cz[b]-cz[a];
    fx[b]+=fx[a]+xx[a]*x+xy[a]*y+xz[a]*z;
    fy[b]+=fy[a]+xy[a]*x+yy[a]*y+yz[a]*z;
    fz[b]+=fz[a]+xz[a]*x+yz[a]*y+zz[a]*z;
    xx[b]+=xx[a];yy[b]+=yy[a];zz[b]+=zz[a];
    xy[b]+=xy[a];xz[b]+=xz[a];yz[b]+=yz[a];
  }
  function distribute(a){
    if(left[a]){
      inherit(a,left[a]);inherit(a,right[a]);
      distribute(left[a]);distribute(right[a]);return;
    }
    for(let j=lo[a];j<hi[a];j++){
      const i=order[j],x=px[i]-cx[a],y=py[i]-cy[a],z=pz[i]-cz[a];
      gx[i]+=fx[a]+xx[a]*x+xy[a]*y+xz[a]*z;
      gy[i]+=fy[a]+xy[a]*x+yy[a]*y+yz[a]*z;
      gz[i]+=fz[a]+xz[a]*x+yz[a]*y+zz[a]*z;
    }
  }
  return function gravity(n,x,y,z,m,ax,ay,az,softening=0){
    if(!Number.isInteger(n)||n<0||n>capacity||!Number.isFinite(softening)||softening<0)
      throw RangeError('Invalid particle count or softening');
    if(!n)return;
    cells=0;eps2=softening*softening;
    for(let i=0;i<n;i++){
      px[i]=x[i];py[i]=y[i];pz[i]=z[i];weight[i]=m[i];
      order[i]=i;gx[i]=gy[i]=gz[i]=0;
    }
    build(0,n,0);internal(0);distribute(0);
    for(let i=0;i<n;i++){ax[i]=gx[i];ay[i]=gy[i];az[i]=gz[i];}
  };
}
