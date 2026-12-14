import * as T from 'three';

const V=T.Vector3;
export function meteorBrush(scene,camera){
  const ray=new T.Raycaster(),sphere=new T.Sphere(),cursor=new V();
  const matrix=new T.Matrix4(),rotation=new T.Quaternion(),z=new V(0,0,1);
  const marks=new T.InstancedMesh(new T.RingGeometry(.68,1,40),
    new T.MeshBasicMaterial({color:0xffd297,transparent:true,opacity:.95,depthWrite:false,side:T.DoubleSide}),16);
  marks.count=0;marks.frustumCulled=false;scene.add(marks);
  const points=[];
  function mark(x,y,body){
    if(!body||points.length===16)return;
    ray.setFromCamera({x:x/innerWidth*2-1,y:1-2*y/innerHeight},camera);
    sphere.center.copy(body);sphere.radius=body.r;
    if(!ray.ray.intersectSphere(sphere,cursor))return;
    cursor.sub(body).normalize();
    if(points.some(p=>p.distanceTo(cursor)<.185))return;
    points.push(cursor.clone());
  }
  function preview(body){
    marks.count=body?points.length:0;
    if(!marks.count)return;
    const scale=new V().setScalar(body.r*.038);
    points.forEach((p,i)=>{
      rotation.setFromUnitVectors(z,p);
      marks.setMatrixAt(i,matrix.compose(cursor.copy(body).addScaledVector(p,body.r*1.014),rotation,scale));
    });
    marks.instanceMatrix.needsUpdate=true;
  }
  function clear(){points.length=marks.count=0;}
  function release(sim,b){
    let count=0;
    for(const n of points){
      // Each contact is an actual body. Initial distance staggers arrivals
      // along a stroke, so moving targets can turn a line into a glancing hit.
      const size=points.length===1?.145:.083;
      const pos=cursor.copy(b).addScaledVector(n,b.r*(1.71+count*.17));
      const v=-Math.sqrt(2*b.m/b.r)*(points.length===1?1.72:2.12);
      const o=sim.spawn('rock',pos.x,pos.y,pos.z,b.vx+n.x*v,b.vy+n.y*v,b.vz+n.z*v);
      if(!o)break;
      Object.assign(o,{r:b.r*size,m:b.m*size**3,surface:'lava',host:b.id,infall:true});
      count++;
    }
    return count;
  }
  // Incandescent wakes use a velocity relative to the host, so a whole
  // moving solar system doesn't drag every tail in the same direction.
  const tails=new T.InstancedMesh(new T.ConeGeometry(1,1,12,1,true).rotateX(Math.PI/2),
    new T.ShaderMaterial({
      vertexShader:`varying vec2 st;
        void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 st;
        void main(){float k=1.-st.y;float f=.7+.3*sin(st.x*31.4);
          gl_FragColor=vec4(1.,.14+.58*k*k,.05+.32*pow(k,4.),f*k*k*.86);}`,
      blending:T.AdditiveBlending,depthWrite:false,transparent:true,side:T.DoubleSide
    }),144);
  tails.frustumCulled=false;scene.add(tails);
  const scale=new V(),dir=new V();
  function draw(sim,host){
    preview(host);
    tails.count=0;
    for(const b of sim.bodies){
      if(!b.infall)continue;
      const target=sim.bodies.find(o=>o.id===b.host);
      if(!target)continue;
      dir.set(target.vx-b.vx,target.vy-b.vy,target.vz-b.vz);
      const length=Math.min(b.r*13,dir.length()*.21);
      rotation.setFromUnitVectors(z,dir.normalize());
      cursor.copy(b).addScaledVector(dir,length*.5);
      scale.set(b.r,b.r,length);
      tails.setMatrixAt(tails.count++,matrix.compose(cursor,rotation,scale));
    }
    if(tails.count)tails.instanceMatrix.needsUpdate=true;
  }
  return {get size(){return points.length;},draw,mark,release,clear,dispose(){marks.dispose();tails.dispose();}};
}