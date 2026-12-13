// Short-range relative motion in a circular reference orbit. SI units.
// +X along track, +Y outward, +Z normal. Relative position at release is
// treated as the local origin. The small-angle form avoids cancellation.
export const speed=17500*.44704;
const rate=Math.sqrt(3.986004418e14/(6771000**3));
export function coast(out,p,v,t){
  const a=rate*t,s=Math.sin(a)/rate,c=2*Math.sin(a*.5)**2/rate;
  out.x=p.x+(4*s-3*t)*v.x-2*c*v.y;
  out.y=p.y+s*v.y+2*c*v.x;
  out.z=p.z+s*v.z;
  return out;
}
// Piecewise linear playback. The first few milliseconds get their own
// interval instead of vanishing between two frames of ordinary video.
const keys=[[0,-.0016],[.17,0],[.39,.0015],[.54,.015],[.8,.4],[1,3]];
export function physicalTime(u){
  u=Math.max(0,Math.min(1,u));
  for(let i=1;i<keys.length;i++){
    const [x,t]=keys[i],[a,b]=keys[i-1];
    if(u<=x)return b+(u-a)/(x-a)*(t-b);
  }
}
export function rng(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
