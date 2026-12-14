import * as T from 'three';

const V=T.Vector3;
// The outer cap and cut faces share the same geodesic edges. Geometry is
// generated once on fracture, never baked at a particular replay time.
function plate(shard){
  const {axis,rim}=shard,normal=new V(...axis),pivot=normal.clone().multiplyScalar(.75);
  const xyz=[],depth=[],skin=[];
  function triangle(a,b,c,layer){
    for(const p of [a,b,c]){
      xyz.push(p.x-pivot.x,p.y-pivot.y,p.z-pivot.z);
      depth.push(p.length());skin.push(layer);
    }
  }
  // Mirror the cut relief across neighbouring plates by sampling initial
  // world directions. Surface scars remain fixed as each slab tumbles.
  function relief(p){
    const {x,y,z}=p;
    return p.multiplyScalar(1+.011*Math.sin(23*x+9*y)*Math.sin(27*z-7*x)+.006*Math.sin(47*y+21*z));
  }
  function arc(a,b,t){return a.clone().lerp(b,t).normalize();}
  const steps=rim.length>7?4:6;
  const core=normal.clone().multiplyScalar(.13);
  for(let j=0;j<rim.length;j++){
    const a=new V(...rim[j]),b=new V(...rim[(j+1)%rim.length]);
    let prev;
    for(let i=0;i<=steps;i++){
      const n=arc(a,b,i/steps),row=[];
      for(let k=0;k<=steps;k++)row.push(relief(arc(normal,n,k/steps)));
      if(prev){
        for(let k=1;k<=steps;k++){
          triangle(prev[k-1],prev[k],row[k],1);
          if(k>1)triangle(prev[k-1],row[k],row[k-1],1);
        }
        const left=prev[steps],right=row[steps];
        // Layer seams expose basalt, incandescent mantle and the core.
        let l=left,r=right;
        for(const h of [.939,.875,.68,.46,.22]){
          const u=left.clone().setLength(h),v=right.clone().setLength(h);
          triangle(l,u,v,0);triangle(l,v,r,0);l=u;r=v;
        }
        triangle(l,core,r,0);
      }
      prev=row;
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geo.setAttribute('radial',new T.Float32BufferAttribute(depth,1));
  geo.setAttribute('skin',new T.Float32BufferAttribute(skin,1));
  geo.computeVertexNormals();
  return geo;
}

const vertexShader=`
attribute float radial,skin;
varying vec3 rest,N,E;
varying float depthR,crust;
uniform vec3 pivot;
void main(){
  vec4 world=modelMatrix*vec4(position,1.);
  rest=position+pivot;
  N=mat3(modelMatrix)*normal;
  E=cameraPosition-world.xyz;
  depthR=radial;crust=skin;
  gl_Position=projectionMatrix*viewMatrix*world;
}`;
const fragmentShader=`
varying vec3 rest,N,E;
varying float depthR,crust;
uniform float age,glacier;
uniform vec3 pigment;
float hash(vec3 p){
  p=fract(p*.1031);
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float noise3(vec3 p){
  vec3 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  vec3 a=vec3(1,0,0),b=a.yxz,c=a.yzx;
  return mix(mix(mix(hash(i),hash(i+a),f.x),mix(hash(i+b),hash(i+a+b),f.x),f.y),
             mix(mix(hash(i+c),hash(i+c+a),f.x),mix(hash(i+c+b),hash(i+a+b+c),f.x),f.y),f.z);
}
void main(){
  vec3 n=normalize(N),v=normalize(E);
  if(dot(v,n)<0.)n=-n;
  float key=max(0.,dot(n,normalize(vec3(.6,.7,.38))));
  float rim=1.-max(0.,dot(n,v));
  float h=noise3(rest*9.);
  float grain=noise3(rest*34.+h*2.);
  float fleck=noise3(rest*97.);
  float veins=1.-smoothstep(.008,.062,abs(h-.49+.16*(grain-.5)));
  float r=depthR+.072*(grain-.5)+.036*(fleck-.5);
  float strata=.65+.19*sin(76.*r)+.16*sin(177.*r);
  vec3 rock=mix(vec3(.078,.04,.032)*strata,pigment,crust);
  vec3 base=rock*(.21+1.6*h)*(.37+fleck)*(.13+key);
  float inner=(1.-smoothstep(.63,.94,r))*(1.-crust);
  float hot=exp(-age*(.21+.53*r));
  float glow=hot*(inner*(.68+.7*grain+veins)+veins*(.19+.68*hot)+.21*rim*rim);
  vec3 warm=mix(vec3(1.7,.126,.008),vec3(2.5,1.2,.28),smoothstep(.61,1.52,glow));
  vec3 c=base+mix(warm,vec3(.28,1.21,2.3),glacier)*glow;
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`;

export function mantle(scene){
  const meshes=new Map();
  function create(b){
    const s=b.shard;
    const colors={ice:0x85c8ec,gas:0x81aacc,ocean:0x3c7997,lava:0x593828};
    const uniforms={age:{value:0},glacier:{value:s.surface==='ice'||s.surface==='gas'?1:0},
      pigment:{value:new T.Color(colors[s.surface]||0x756456)},pivot:{value:new V(...s.axis).multiplyScalar(.75)}};
    const m=new T.Mesh(plate(s),new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,side:T.DoubleSide}));
    const axis=new V(...s.axis).cross(new V(.19,1,.39)).normalize();
    scene.add(m);meshes.set(s,{m,axis});
  }
  function remove(s){
    const {m}=meshes.get(s);
    scene.remove(m);m.geometry.dispose();m.material.dispose();meshes.delete(s);
  }
  function update(bodies,time){
    const live=new Set();
    for(const b of bodies){
      const s=b.shard;
      if(!s)continue;
      if(!meshes.has(s))create(b);
      live.add(s);
      const {m,axis}=meshes.get(s),age=Math.max(0,time-s.at);
      m.position.copy(b);
      m.scale.setScalar(s.radius*b.r/s.size);
      m.quaternion.setFromAxisAngle(axis,s.spin*age);
      m.material.uniforms.age.value=age;
    }
    for(const s of meshes.keys())if(!live.has(s))remove(s);
  }
  function dispose(){for(const s of meshes.keys())remove(s);}
  return {update,dispose};
}
