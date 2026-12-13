// Argus, a fictional free-flying observatory. Geometry is in metres. A part
// origin is also the pivot used when the corresponding assembly breaks away.
import * as T from 'three';

function paint(n,draw){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=n;
  draw(canvas.getContext('2d'),n);
  const map=new T.CanvasTexture(canvas);
  map.anisotropy=8;map.colorSpace=T.SRGBColorSpace;
  return map;
}

function photovoltaic(ctx){
  ctx.fillStyle='#93a7bb';ctx.fillRect(0,0,512,512);
  ctx.fillStyle='#0b1d34';ctx.fillRect(5,5,502,502);
  for(let j=0;j<3;j++)for(let i=0;i<3;i++){
    ctx.save();ctx.translate(9+i*166,9+j*166);
    const g=ctx.createLinearGradient(0,0,135,165);
    g.addColorStop(0,'#539adc');g.addColorStop(.48,'#2b57aa');g.addColorStop(1,'#131d66');
    ctx.beginPath();ctx.moveTo(12,0);ctx.lineTo(150,0);ctx.lineTo(162,12);
    ctx.lineTo(162,150);ctx.lineTo(150,162);ctx.lineTo(12,162);
    ctx.lineTo(0,150);ctx.lineTo(0,12);ctx.closePath();
    ctx.fillStyle=g;ctx.fill();
    ctx.strokeStyle='#bbdafa';ctx.lineWidth=1.4;ctx.stroke();
    ctx.fillStyle='#d6edff55';
    for(let y=9;y<161;y+=5)ctx.fillRect(5,y,152,.85);
    for(const x of [39,122]){
      ctx.fillStyle='#dfedffb0';ctx.fillRect(x,0,2.5,166);
      ctx.fillStyle='#efbe7e';ctx.fillRect(x-2,154,6.5,10);
    }
    ctx.restore();
  }
}

function optic(ctx){
  const gradient=ctx.createRadialGradient(229,212,2,256,256,251);
  ['#081025','#162157','#523ea3','#154f83','#158cbc','#3ddccd','#16567e','#0c122b']
    .forEach((s,i)=>gradient.addColorStop(i/7,s));
  ctx.fillStyle=gradient;ctx.fillRect(0,0,512,512);
  ctx.strokeStyle='#9de6ff8c';ctx.lineWidth=2;
  for(const r of [100,105,156,218,224,245]){
    ctx.beginPath();ctx.arc(256,256,r,0,6.284);ctx.stroke();
  }
  ctx.fillStyle='#ace8ff70';ctx.beginPath();ctx.ellipse(154,112,94,29,-.54,0,6.284);ctx.fill();
  ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(191,89,8,0,6.284);ctx.fill();
}

function markings(ctx){
  ctx.fillStyle='#dee3e7';ctx.fillRect(0,0,512,512);
  ctx.fillStyle='#162235';ctx.fillRect(0,0,512,62);
  ctx.fillRect(0,450,512,62);ctx.fillRect(30,332,452,8);
  ctx.fillStyle='#ff4811';ctx.fillRect(32,100,16,200);
  ctx.fillStyle='#182332';ctx.font='900 120px Arial';ctx.fillText('ARGUS',58,265,430);
  ctx.font='bold 45px monospace';ctx.fillText('OBS   /   07',37,408,430);
}

export function observatory(){
  const root=new T.Group(),parts=[],V=T.Vector3;
  const pi=Math.PI,tau=2*pi,Z=new V(0,0,1),Y=new V(0,1,0),X=new V(1,0,0);
  const mat=(color,metalness=.4,roughness=.43,extra={})=>new T.MeshStandardMaterial({color,metalness,roughness,...extra});
  const white=mat(0xe3e9e9,.18),silver=mat(0x99aabd,.52,.29),dark=mat(0x192231),rubber=mat(0x0b0e16,.17,.67);
  const gold=mat(0xffaa29,.47,.3,{emissive:0x301204,flatShading:true,side:T.DoubleSide});
  const brass=mat(0xe59b38,.46,.34),copper=mat(0xb85c2a),red=mat(0xff4517,.27,.32,{emissive:0x470903});
  const blue=mat(0x187def,.27,.3,{emissive:0x00aaff}),beacon=mat(0xff1510,.2,.28,{emissive:0xff1303});
  const panel=paint(512,photovoltaic);
  const cells=[0x89aaff,0xcedfff,0x9ac5ff,0xf4f7ff,0xbfc6ff].map(color=>
    mat(color,.22,.23,{map:panel,emissive:0x337dfd,emissiveMap:panel,emissiveIntensity:.34}));
  const lens=paint(512,optic),glass=mat(0xffffff,.27,.15,{map:lens,emissive:0x9de5ff,emissiveMap:lens,emissiveIntensity:.48});
  const label=mat(0xffffff,.16,.45,{map:paint(512,markings)});
  const part=(material,x,y,z)=>{
    const mesh=new T.Group();
    mesh.position.set(x,y,z);root.add(mesh);
    parts.push({mesh,material});return mesh;
  };
  const cube=new T.BoxGeometry(),disk=new T.CircleGeometry(1,80),tube=new T.CylinderGeometry(1,1,1,14);
  function put(parent,g,m,x=0,y=0,z=0){
    const o=new T.Mesh(g,m);o.position.set(x,y,z);
    o.castShadow=o.receiveShadow=true;parent.add(o);return o;
  }
  function box(p,m,x,y,z,w,h,d){
    const o=put(p,cube,m,x,y,z);o.scale.set(w,h,d);return o;
  }
  function cylinder(p,m,x,y,z,r,h,axis=Z,segments=40,small=r){
    const o=put(p,new T.CylinderGeometry(small,r,h,segments),m,x,y,z);
    o.quaternion.setFromUnitVectors(Y,axis);return o;
  }
  function rod(p,m,a,b,r){
    const v=new V(...b).sub(new V(...a)),c=new V(...a).addScaledVector(v,.5);
    const o=put(p,tube,m,c.x,c.y,c.z);o.scale.set(r,v.length(),r);
    o.quaternion.setFromUnitVectors(Y,v.normalize());
  }
  function loop(p,m,x,y,z,r,t){
    return put(p,new T.TorusGeometry(r,t,8,72),m,x,y,z);
  }
  function cable(p,m,points,r){
    const spline=new T.CatmullRomCurve3(points.map(q=>new V(...q)));
    put(p,new T.TubeGeometry(spline,22,r,8,false),m);
  }
  let seed=307;
  function random(){return (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;}
  // Creases are actual triangles so folds catch raking sunlight from either side.
  function blanket(p,w,h,depth){
    const n=Math.ceil(w*26),k=Math.ceil(h*26),g=new T.PlaneGeometry(w,h,n,k),a=g.attributes.position;
    for(let i=0;i<a.count;i++){
      const edge=i%(n+1)===0||i%(n+1)===n||i<n+1||i>=(n+1)*k;
      if(!edge){
        const x=a.getX(i),y=a.getY(i);
        a.setXYZ(i,x+(random()-.5)*.022,y+(random()-.5)*.022,
          .016*random()+.019*Math.abs(Math.sin(16*x+7*Math.sin(y*3.4)))+.008*Math.sin(22*y));
      }
    }
    g.computeVertexNormals();put(p,g,gold,0,0,depth);
  }

  // Six independently framed solar cassettes. The frame metal, the drive and
  // each wafer tile can acquire different velocities after a collision.
  for(const s of [-1,1]){
    const joint=part('alloy',1.32*s,0,-.14);
    parts.at(-1).wing=s;
    cylinder(joint,silver,0,0,0,.12,.86,X);
    for(let i=-2;i<=2;i++)cylinder(joint,i===0?brass:dark,.102*i,0,0,.196,.078,X,24);
    for(const k of [-1,1]){
      rod(joint,white,[0,k*.06,0],[s*.51,k*.63,-.05],.043);
      cable(joint,k>0?copper:rubber,[[-.44*s,.14,k*.16],[0,.34,k*.16],[.48*s,.14,k*.1]],.022);
    }
    for(let block=0;block<3;block++){
      const cx=s*(2.63+1.75*block),frame=part('alloy',cx,0,-.14);
      parts.at(-1).wing=s*(2+block*4);
      const tilt=s*(block===1?-.077:.077);frame.rotation.y=tilt;
      for(const sign of [-1,1]){
        box(frame,white,.852*sign,0,0,.035,2.51,.095);
        box(frame,white,0,1.25*sign,0,1.74,.036,.095);
        box(frame,brass,0,1.218*sign,.035,1.71,.012,.014);
        for(const y of [-1.235,0,1.235])box(frame,y?dark:brass,.852*sign,y,.01,.052,.089,.123);
        rod(frame,silver,[.817*sign,-1.21,-.052],[-.817*sign,1.21,-.052],.013);
      }
      box(frame,silver,0,0,-.053,1.72,.055,.069);
      for(let col=0;col<4;col++)for(let row=0;row<6;row++){
        const x=(col-1.5)*.417,y=(row-2.5)*.405;
        const tile=part('cell',cx+x*Math.cos(tilt),y,-.14-x*Math.sin(tilt));
        parts.at(-1).wing=s*(block*4+(s<0?4-col:col+1));
        tile.rotation.y=tilt;
        box(tile,cells[Math.floor(random()*cells.length)],0,0,0,.414,.402,.037);
      }
    }
    const beaconPod=part('alloy',s*6.975,1.25,-.14);
    parts.at(-1).wing=s*12;
    box(beaconPod,dark,0,0,0,.08,.11,.09);
    put(beaconPod,new T.SphereGeometry(.039,12,10),s===1?beacon:blue,0,.06,0);
  }

  // Octagonal bus. Each service bay carries two thermal blankets with
  // compression rails, copper loops, bolts and a separate radiator panel.
  const bus=part('alloy',0,0,-.05);
  cylinder(bus,dark,0,0,0,.987,2.33,Z,8).rotateY(pi/8);
  for(const z of [-1.19,-.46,.38,1.16]){
    cylinder(bus,silver,0,0,z,1.053,.096,Z,8).rotateY(pi/8);
    cylinder(bus,rubber,0,0,z+.052,1.045,.022,Z,8).rotateY(pi/8);
  }
  for(let i=0;i<8;i++){
    const a=i*pi/4,dx=Math.cos(a),dy=Math.sin(a);
    function side(type,r,z){
      const p=part(type,dx*r,dy*r,z);
      p.rotation.order='ZYX';p.rotation.z=a+pi/2;p.rotation.x=pi/2;return p;
    }
    for(const z of [-.87,.718]){
      const p=side('foil',.951,z);
      box(p,brass,0,0,0,.754,.63,.049);blanket(p,.748,.617,.025);
      for(const k of [-1,1]){
        box(p,silver,.377*k,0,.021,.028,.648,.07);
        box(p,dark,0,.304*k,.028,.724,.015,.021);
      }
    }
    const unit=side('alloy',.966,-.09);
    box(unit,white,0,0,0,.735,.738,.097);
    if(i===0||i===4){
      cylinder(unit,silver,0,0,.095,.31,.12,Z,12);
      cylinder(unit,rubber,0,0,.172,.245,.05,Z,24);
    }else{
      box(unit,dark,0,0,.051,.61,.609,.02);
      for(let n=-6;n<=6;n++)box(unit,silver,0,n*.044,.073,.582,.015,.048);
      if(i===1||i===7){
        box(unit,white,0,0,.099,.267,.604,.028);
        put(unit,new T.PlaneGeometry(.591,.255),label,0,0,.116).rotateZ(-pi/2);
      }
    }
    for(const k of [-1,1])for(const j of [-1,1])cylinder(unit,dark,.322*k,.319*j,.053,.02,.026,Z,6);
    const strut=side('alloy',.986,-.066);
    rod(strut,white,[.396,-1.13,0],[.396,1.13,0],.037);
    for(const y of [-1.08,-.42,.384,1.04])box(strut,red,.396,y,0,.082,.081,.084);
    cable(strut,copper,[[-.268,-1.03,.069],[-.31,-.71,.085],[-.354,-.34,.079],[-.354,.41,.103],[-.21,1.03,.102]],.014);
    for(const [x,y] of [[-.268,-1.03],[-.354,-.34],[-.354,.41],[-.21,1.03]]){
      box(strut,dark,x,y,.048,.056,.061,.116);
      box(strut,brass,x,y,.113,.058,.028,.02);
    }
  }

  const aft=part('alloy',0,0,-1.28);
  cylinder(aft,white,0,0,0,.952,.15,Z,8).rotateY(pi/8);
  cylinder(aft,silver,0,0,-.116,.49,.089,Z,32);
  cylinder(aft,rubber,0,0,-.164,.418,.03);
  loop(aft,brass,0,0,-.188,.356,.028);
  for(let i=0;i<6;i++){
    const a=tau*i/6;
    box(aft,dark,Math.cos(a)*.708,Math.sin(a)*.708,-.075,.31,.22,.05).rotateZ(a+pi*.5);
    for(let n=-2;n<=2;n++){
      const q=a+n*.073;
      box(aft,silver,Math.cos(q)*.706,Math.sin(q)*.706,-.106,.017,.191,.04).rotateZ(a);
    }
  }

  // Nested baffles sit proud of the lens. The secondary mirror is a separate
  // piece so a lost support leaves the coloured objective visible behind it.
  const camera=part('alloy',0,0,1.196);
  cylinder(camera,white,0,0,0,1.04,.177,Z,8).rotateY(pi/8);
  cylinder(camera,dark,0,0,.101,.838,.054,Z,32);
  cylinder(camera,silver,0,0,.177,.77,.11,Z,32);
  for(let i=0;i<24;i++){
    const a=i*tau/24;
    cylinder(camera,i%6?dark:red,.893*Math.cos(a),.893*Math.sin(a),.093,.029,.038,Z,6);
  }
  const barrel=part('alloy',0,0,1.69);
  cylinder(barrel,rubber,0,0,-.053,.705,.467,Z,72);
  for(let i=-3;i<=3;i++)loop(barrel,i===0?brass:silver,0,0,i*.06-.059,.707,.023);
  for(let i=0;i<12;i++){
    const a=(i+.5)*tau/12;
    box(barrel,i===2||i===8?red:white,Math.cos(a)*.716,Math.sin(a)*.716,-.033,.111,.298,.422).rotateZ(a);
  }
  cylinder(barrel,dark,0,0,.211,.779,.083,Z,64);
  const lensGroup=part('glass',0,0,1.958);
  put(lensGroup,disk,glass).scale.setScalar(.648);
  loop(lensGroup,silver,0,0,.021,.728,.05);
  loop(lensGroup,brass,0,0,.015,.654,.016);
  for(let i=0;i<32;i++){
    const a=i*tau/32;
    cylinder(lensGroup,i%8?rubber:red,.721*Math.cos(a),.721*Math.sin(a),.071,.015,.025,Z,6);
  }
  const spider=part('alloy',0,0,2.075);
  for(let i=0;i<3;i++){
    const a=i*tau/3+.35;
    rod(spider,silver,[0,0,.037],[Math.cos(a)*.69,Math.sin(a)*.69,-.072],.016);
  }
  cylinder(spider,dark,0,0,.035,.14,.064,Z,32);
  cylinder(spider,brass,0,0,.069,.114,.015,Z,24);
  cylinder(spider,rubber,0,0,.084,.09,.023,Z,24);
  for(const s of [-1,1]){
    const pod=part('alloy',s*.744,-.638,1.276);
    box(pod,dark,0,0,0,.258,.25,.233);
    box(pod,white,0,0,.102,.276,.26,.093);
    cylinder(pod,rubber,0,0,.185,.099,.112);
    cylinder(pod,s===1?blue:beacon,0,0,.246,.061,.012);
    loop(pod,silver,0,0,.244,.081,.012);
  }

  // Offset communications dish, with a parabolic profile, stiffening ribs
  // and a three-legged bridge supporting the receiver at the focal point.
  const stand=part('alloy',-.24,1.28,-.665);
  box(stand,white,.24,-.222,0,.638,.224,.497);
  for(const s of [-1,1]){
    rod(stand,silver,[.45,s*.018-.198,s*.178],[-.285,.388,s*.097],.049);
    rod(stand,dark,[-.025,-.186,s*.178],[-.285,.388,s*.097],.067);
  }
  cylinder(stand,brass,-.242,.323,0,.154,.352,Z,16);
  cable(stand,rubber,[[.05,-.22,.185],[-.417,-.025,.329],[-.472,.34,.129]],.025);
  const dish=part('alloy',-.57,1.704,-.599);
  dish.quaternion.setFromUnitVectors(Z,new V(-.69,.54,.61).normalize());
  const curve=Array.from({length:24},(_,i)=>{const r=.777*i/23;return new T.Vector2(r,r*r*.35);});
  const shell=mat(0xe9edea,.24,.51,{side:T.DoubleSide});
  put(dish,new T.LatheGeometry(curve,80),shell).rotateX(pi/2);
  loop(dish,silver,0,0,.21,.778,.019);
  for(const r of [.24,.48,.678])loop(dish,white,0,0,r*r*.35,r,.008);
  for(let i=0;i<16;i++){
    const a=i*tau/16;
    rod(dish,silver,[0,0,-.072],[Math.cos(a)*.77,Math.sin(a)*.77,.198],.02);
  }
  for(let i=0;i<3;i++){
    const a=i*tau/3+.2;
    rod(dish,dark,[Math.cos(a)*.728,Math.sin(a)*.728,.18],[0,0,.693],.014);
  }
  cylinder(dish,dark,0,0,.032,.138,.074,Z,24);
  cylinder(dish,brass,0,0,.674,.084,.115,Z,24);
  cylinder(dish,red,0,0,.751,.052,.064,Z,16);

  for(const side of [-1,1]){
    const p=part('alloy',side*.583,-1.106,-.374);
    box(p,white,-side*.126,.171,0,.36,.421,.378);
    cylinder(p,dark,0,0,0,.099,.386,Y,16);
    cylinder(p,silver,0,-.32,0,.052,.381,Y,16);
    cylinder(p,brass,0,-.483,0,.084,.076,Y,16);
    rod(p,silver,[0,-.46,0],[side*.296,-1.01,-.18],.017);
    put(p,new T.SphereGeometry(.052,12,8),side<0?beacon:blue,side*.296,-1.01,-.18);
  }

  // Merge repeated hardware per material inside each module only. No batch
  // crosses a breakaway seam, and ray picking still uses the true surfaces.
  for(const {mesh} of parts){
    const batches=new Map();
    for(const child of mesh.children){
      const list=batches.get(child.material)||[];
      list.push(child);batches.set(child.material,list);
    }
    for(const [m,list] of batches)if(list.length>1){
      let vertices=0,indices=0;
      for(const child of list){
        vertices+=child.geometry.attributes.position.count;
        indices+=child.geometry.index.count;
      }
      const positions=new Float32Array(vertices*3),normals=new Float32Array(vertices*3);
      const uv=new Float32Array(vertices*2),tri=new Uint32Array(indices);
      let v=0,j=0;
      const normalMatrix=new T.Matrix3(),point=new V();
      for(const child of list){
        const {geometry:g}=child,attrs=g.attributes;
        child.updateMatrix();normalMatrix.getNormalMatrix(child.matrix);
        for(let i=0;i<g.index.count;i++)tri[j++]=g.index.getX(i)+v;
        uv.set(attrs.uv.array,v*2);
        for(let i=0;i<attrs.position.count;i++,v++){
          point.fromBufferAttribute(attrs.position,i).applyMatrix4(child.matrix).toArray(positions,v*3);
          point.fromBufferAttribute(attrs.normal,i).applyNormalMatrix(normalMatrix).toArray(normals,v*3);
        }
        mesh.remove(child);
      }
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.BufferAttribute(positions,3));
      g.setAttribute('normal',new T.BufferAttribute(normals,3));
      g.setAttribute('uv',new T.BufferAttribute(uv,2));
      g.setIndex(new T.BufferAttribute(tri,1));
      put(mesh,g,m);
    }
  }
  root.updateMatrixWorld(true);
  return {root,parts};
}
