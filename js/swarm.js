// A Dyson swarm of segmented collectors. Orient each shell in its own orbital
// plane. The GPU animates the individual panels in one instanced draw.
import * as T from 'three';

export function createSwarm(scene,texture,clock){
  const root=new T.Group();
  root.visible=false;scene.add(root);
  const bands=5,panels=80;
  const geometry=new T.BoxGeometry(1,1,1);
  const opening={value:0},charge={value:0};
  const sails=new T.InstancedMesh(geometry,new T.ShaderMaterial({
    uniforms:{opening,charge,clock},
    vertexShader:`
      uniform float opening,clock,charge;
      varying vec2 tile;
      varying float pulse,hub,lit;
      void main(){
        float ring=floor(float(gl_InstanceID)/80.);
        float i=mod(float(gl_InstanceID),80.);
        float a=i*.07853981634;
        float s=smoothstep(.11*ring+.04*sin(a*4.),.48+.11*ring,opening);
        float angle=a+clock*(.36-ring*.035)*(mod(ring,2.)*2.-1.)+ring*.16;
        float radius=1.086+ring*.075+(1.-s)*.8;
        hub=1.-step(.5,mod(i,10.));
        float width=ring==0.?.22:ring==4.?.135:.088;
        vec3 local=position*vec3(.073*radius,width*(1.+hub*.5),.022+.026*hub)*s;
        vec3 p=vec3(local.x,local.y,local.z+radius);
        p.xz=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*p.xz;
        vec4 world=modelMatrix*instanceMatrix*vec4(p,1.);
        pulse=pow(.5+.5*cos(a*5.-ring-clock*2.5),12.)*(1.+charge);
        lit=max(0.,dot(normalize(world.xyz),normalize(cameraPosition-world.xyz)));
        tile=uv;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`
      varying vec2 tile;
      varying float pulse,hub,lit;
      uniform float charge;
      void main(){
        vec2 edge=abs(tile-.5);
        float seam=smoothstep(.39,.49,max(edge.x,edge.y));
        float line=1.-smoothstep(.018,.065,edge.y);
        vec3 alloy=mix(vec3(.007,.019,.045),vec3(.044,.17,.24),lit);
        vec3 rim=mix(vec3(.16,.45,.62),vec3(1.,.54,.19),hub);
        vec3 optic=mix(vec3(.03,.68,1.),vec3(1.,.86,.52),hub);
        vec3 c=alloy+rim*seam*.72+optic*(line*(.26+charge)+pulse*(.23+hub)+hub*.31);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  }),bands*panels);
  const matrix=new T.Matrix4();
  for(let i=0;i<bands;i++){
    matrix.makeRotationFromEuler(new T.Euler([.11,-.58,.83,-1.21,.38][i],0,[.25,-.52,-.36,.75,1.46][i]));
    for(let j=0;j<panels;j++)sails.setMatrixAt(i*panels+j,matrix);
  }
  sails.frustumCulled=false;root.add(sails);

  // Align a single optical assembly along local +Z as the target orbits.
  const lens=new T.Group(),axis=new T.Vector3(0,0,1),direction=new T.Vector3();
  root.add(lens);
  const luminous=(color,opacity=1)=>new T.MeshBasicMaterial({
    color,transparent:true,opacity,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false
  });
  const aperture=new T.Mesh(new T.TorusGeometry(.29,.014,6,72),luminous(0x8af6ff));
  lens.add(aperture);
  const tube=new T.CylinderGeometry(1,1,1,10,1,true);
  tube.rotateX(Math.PI/2);
  const rays=new T.InstancedMesh(tube,luminous(0x35dcff,.56),16);
  rays.frustumCulled=false;
  const pivot=new T.Object3D(),node=new T.Vector3(0,0,1.64);
  for(let i=0;i<rays.count;i++){
    const a=i*Math.PI/8;
    pivot.position.set(.86*Math.cos(a),.86*Math.sin(a),1.02);
    pivot.lookAt(node);
    pivot.scale.set(.005,.005,pivot.position.distanceTo(node));
    pivot.position.lerp(node,.5);pivot.updateMatrix();
    rays.setMatrixAt(i,pivot.matrix);
  }
  lens.add(rays);
  const glow=(color,size)=>{
    const s=new T.Sprite(new T.SpriteMaterial({map:texture,color,transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));
    s.scale.setScalar(size);lens.add(s);return s;
  };
  const emitter=glow(0x52efff,1.35),impact=glow(0x74eaff,1);
  emitter.position.copy(node);
  const beams=[[.014,0xffffff,1],[.042,0x55ddff,.53],[.09,0x128aff,.17]].map(([r,color,alpha])=>{
    const mesh=new T.Mesh(tube,luminous(color,alpha));
    lens.add(mesh);return {mesh,r};
  });
  const rings=Array.from({length:4},()=>{
    const ring=new T.Mesh(aperture.geometry,luminous(0x7fffff,.64));
    lens.add(ring);return ring;
  });
  return {
    dispose(){sails.dispose();rays.dispose();},
    draw(state,star,target){
      root.visible=!!state;
      if(!state)return;
      root.scale.setScalar(star.r);
      opening.value=state.open;
      charge.value=state.energy;
      lens.visible=!!target&&state.firing;
      if(!lens.visible)return;
      const t=clock.value;
      direction.copy(target.p).normalize();
      lens.quaternion.setFromUnitVectors(axis,direction);
      lens.rotateZ(t*.52);
      // Keep the transfer lens in the gap for tight or decaying orbits.
      const gap=(target.p.length()-target.r)/star.r;
      lens.scale.z=Math.min(1,gap/1.68);
      const end=gap/lens.scale.z;
      const length=Math.max(.01,end-node.z);
      const strength=.8+.17*Math.sin(t*33)+.45*(1-state.energy);
      aperture.position.z=node.z;
      aperture.scale.setScalar(strength);
      impact.position.z=end;
      impact.scale.setScalar(3*target.r/star.r*strength);
      for(const {mesh,r} of beams){
        mesh.position.z=node.z+length*.5;
        mesh.scale.set(r*strength,r*strength,length);
      }
      rings.forEach((ring,i)=>{
        const f=(i*.25+t*.88)%1;
        ring.position.z=node.z+length*f;
        ring.scale.setScalar(.27+Math.sin(f*Math.PI)*.39);
        ring.material.opacity=.7*Math.sin(f*Math.PI);
      });
    }
  };
}
