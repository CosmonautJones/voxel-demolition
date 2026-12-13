// ───────────────────────── renderer, scene, sky, lighting, ground, skyline, post-processing
import * as THREE from 'three';
import { VS, HALF, NX0, NZ0, CX0, CZ0, TOD, hash3 } from './constants.js';
import { S, hooks } from './state.js';

export const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.16;
renderer.autoClear = false;
export const cv = renderer.domElement;
document.body.appendChild(cv);

export const R = { post: null, postVm: null, postGrade: null, slowG: 0, HEMI: 1.75, skyR: 0, skyClear: null, skyMesh: null, env: '' };

export const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcdd5d9, 70, 950);
export const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 2200);
camera.rotation.order = 'YXZ';

// Ground mist. The fog step every material already has is given a second term that thickens toward the ground, worked
// out per pixel from the eye's height and the surface's, so nothing is drawn for it and it cannot cut a line across a
// wall. mistU = [density at the ground per metre, how fast it thins with height, the most it may hide, unused]; a site
// that asks for mist sets the first. Every built-in material is handed the same four numbers. The mist is paler (mw)
// when the material tone-maps for itself than when the glow pass will do it afterwards.
export const mistU = new Float32Array([0, 1.4, .72, 0]);
for (const k in THREE.ShaderLib) { const u = THREE.ShaderLib[k].uniforms; if (u && u.fogColor) u.uMist = { value: mistU }; }
THREE.ShaderChunk.fog_pars_vertex += '\n#ifdef USE_FOG\nvarying float vFogY;\n#endif';
THREE.ShaderChunk.fog_vertex += '\n#ifdef USE_FOG\nvFogY=cameraPosition.y+dot(viewMatrix[1].xyz,mvPosition.xyz);\n#endif';
THREE.ShaderChunk.fog_pars_fragment += '\n#ifdef USE_FOG\nvarying float vFogY;uniform vec4 uMist;\n#endif';
THREE.ShaderChunk.fog_fragment += '\n#ifdef USE_FOG\nif(uMist.x>0.){float my=cameraPosition.y-vFogY,e0=exp(-uMist.y*max(cameraPosition.y,0.)),e1=exp(-uMist.y*max(vFogY,0.));float ma=abs(my)>.02?(e1-e0)/(uMist.y*my):e0;\n#ifdef TONE_MAPPING\nfloat mw=.4;\n#else\nfloat mw=.16;\n#endif\ngl_FragColor.rgb=mix(gl_FragColor.rgb,mix(fogColor,vec3(1.),mw),min(uMist.z,1.-exp(-uMist.x*ma*vFogDepth)));}\n#endif';

// viewmodel: its own scene so it never clips into walls
export const vmScene = new THREE.Scene();
export const vmCam = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, .01, 10);
vmScene.add(new THREE.HemisphereLight(0xffffff, 0x554b40, 1.3));
{ const l = new THREE.DirectionalLight(0xfff0d8, 2.6); l.position.set(-2, 3, 2); vmScene.add(l); }

// The sky is written in linear light and tone-mapped like everything else, so it looks the same with and without the
// glow pass: a gradient, the sun's disc and halo, and one layer of value-noise cloud projected onto a plane.
export const SUN_DIR = new THREE.Vector3(-26, 27, -21).normalize();
export const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1900, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { uSun: { value: SUN_DIR }, uHor: { value: new THREE.Vector3() }, uZen: { value: new THREE.Vector3() }, uHalo: { value: new THREE.Vector3() }, uCloud: { value: new THREE.Vector3() }, uDisc: { value: new THREE.Vector3() }, uMoon: { value: 0 }, uStar: { value: 0 } },
  vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec3 d;uniform vec3 uSun,uHor,uZen,uHalo,uCloud,uDisc;uniform float uStar,uMoon;
    float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1.,0.)),f.x),mix(h2(i+vec2(0.,1.)),h2(i+vec2(1.,1.)),f.x),f.y);}
    void main(){
      vec3 n=normalize(d);float h=max(n.y,0.),s=max(dot(n,uSun),0.);
      vec3 c=mix(uHor,uZen,pow(h,.48));
      c+=uHalo*(pow(s,5.)*.22+pow(s,60.)*.7);
      if(n.y>.02){vec2 q=n.xz/(n.y+.14)*1.5;c+=vec3(1.7)*uStar*step(.9988,h2(floor(q*95.)))*smoothstep(.04,.3,n.y);if(uMoon<.5){
        q*=vec2(.89,1.7);
        float cl=vn(q)*.46+vn(q*2.3+7.)*.29+vn(q*5.1+3.)*.16+vn(q*12.7)*.09;
        float rim=smoothstep(.43,.54,cl)*(1.-smoothstep(.54,.66,cl));
        vec3 bank=mix(uCloud,uZen,.55*smoothstep(.5,.76,cl))+uHalo*(.14+rim)*pow(s,3.);
        c=mix(c,bank,smoothstep(.41,.65,cl)*smoothstep(.02,.22,n.y)*.86);
      }}
      c+=uDisc*smoothstep(.9993,.9997,s);
      if(uMoon>.5){
        // Intersect the view ray with Earth so its normals and the Sun share world space.
        vec3 center=vec3(-.34,.265,-sqrt(1.-.34*.34-.265*.265));
        float along=dot(n,center);
        vec3 offset=(along*n-center)/.104;
        float r=dot(offset,offset);
        if(along>0. && r<1.){
          float facing=sqrt(1.-r);
          vec3 normalEarth=offset-facing*n;
          vec2 uv=normalEarth.xy*3.+normalEarth.z;
          float land=smoothstep(.48,.56,vn(uv)+.18*vn(uv*4.)-.09);
          vec3 earth=mix(vec3(.024,.19,.54),vec3(.18,.35,.21),land);
          float cloud=vn(uv*vec2(1.8,5.)+vn(uv*3.)*1.7);
          earth=mix(earth,vec3(.95),smoothstep(.53,.78,cloud));
          float daylight=dot(normalEarth,uSun);
          float rim=pow(1.-facing,3.)*smoothstep(-.12,.16,daylight);
          c=earth*(.009+2.*max(0.,daylight))+vec3(.12,.44,1.)*rim;
        }
      }
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
}));
skyDome.layers.enable(1); skyDome.frustumCulled = false; scene.add(skyDome);
skyDome.onBeforeRender = (r, sc, cam) => { skyDome.matrixWorld.elements[12] = cam.matrixWorld.elements[12]; skyDome.matrixWorld.elements[13] = cam.matrixWorld.elements[13]; skyDome.matrixWorld.elements[14] = cam.matrixWorld.elements[14]; };   // centred on whoever is looking, so the far plane never cuts into it

export const hemi = new THREE.HemisphereLight(0xc8dcff, 0x9a8a74, R.HEMI); scene.add(hemi);
export const sun = new THREE.DirectionalLight(0xffe2bd, 3.3);
sun.position.set(CX0 - 26, 32, CZ0 - 21); sun.target.position.set(CX0, 5, CZ0);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
{ const s = sun.shadow.camera; s.left = -27; s.right = 27; s.top = 27; s.bottom = -27; s.near = 1; s.far = 120; }
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
renderer.shadowMap.autoUpdate = false;   // redrawn only on frames where something moved or changed
scene.add(sun, sun.target);

let ground, paveTex;
{ // ground: procedural paving texture
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#7d7f79'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) { const v = 100 + Math.random() * 60 | 0; g.fillStyle = `rgba(${v},${v},${v - 6},.35)`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
  g.strokeStyle = 'rgba(40,40,40,.55)'; g.lineWidth = 2; g.strokeRect(0, 0, 128, 128); g.strokeRect(128, 0, 128, 128); g.strokeRect(0, 128, 128, 128); g.strokeRect(128, 128, 128, 128);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1000, 1000); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }));
  m.rotation.x = -Math.PI / 2; m.receiveShadow = true; scene.add(m); ground = m; paveTex = t;
  // streets between the far towers, drawn on the ground itself: the towers stand on a 34 m grid, so a street runs down every line between them.
  // uSt: the middle of that grid (x, z), how far out the towers were cleared, and whether this ground has streets at all (sand has none)
  const stU = { value: new THREE.Vector4(CX0, CZ0, 0, 1) };
  m.material.onBeforeCompile = s => {
    Object.assign(s.uniforms,{uWet:wetView.enabled,uMirror:wetView.image,uReflect:wetView.matrix});
    s.uniforms.uSt = stU; s.uniforms.uTide=timeU; s.uniforms.uKey={value:SUN_DIR}; s.uniforms.uDistrict=architectureU;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;uniform vec4 uSt;uniform float uWet;uniform mat4 uReflect;uniform sampler2D uMirror;uniform float uTide;uniform vec3 uKey;uniform float uDistrict;float dsH(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float dsN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(dsH(i),dsH(i+vec2(1.,0.)),f.x),mix(dsH(i+vec2(0.,1.)),dsH(i+vec2(1.,1.)),f.x),f.y);}').replace('#include <map_fragment>', `#include <map_fragment>
{vec2 sp=vWp.xz-uSt.xy,sd=abs(fract(sp/34.)-.5)*34.;float sm=min(sd.x,sd.y),sM=max(sd.x,sd.y),fw=fwidth(sm)+.001;
float stOn=uSt.w*step(48.,max(abs(sp.x),abs(sp.y)))*step(uSt.z,length(sp)),road=stOn*(1.-smoothstep(2.6-fw,2.6+fw,sm)),kerb=stOn*(1.-smoothstep(3.-fw,3.+fw,sm))*(1.-road);
float stFar=1.-smoothstep(90.,200.,distance(vWp.xz,cameraPosition.xz)),dash=road*stFar*(1.-smoothstep(.1-fw,.1+fw,sm))*step(.5,fract((sd.x<sd.y?sp.y:sp.x)/5.))*step(3.4,sM);
diffuseColor.rgb=mix(diffuseColor.rgb*mix(1.,.6,kerb),mix(vec3(.036,.038,.043),vec3(.62,.58,.44),dash),road);
if(uDistrict==1.){
  // One continuous ocean. Terrain, shells of distant islands and bridges
  // cover it with depth-tested surfaces. Reflection reuses the road probe.
  vec2 sea=vWp.xz;
  vec3 view=normalize(cameraPosition-vWp);
  float range=distance(vWp,cameraPosition);
  float swell=dsN(sea*vec2(.17,.4)+uTide*vec2(.13,-.27));
  float closeWater=1.-smoothstep(26.,125.,range);
  float wave=dsN(sea*vec2(.64,2.16)+swell*1.4+uTide*vec2(-.25,.61));
  float chop=(wave-.5)*(.6+.4*closeWater)+.4*(swell-.5);
  vec3 ripple=normalize(vec3((swell-.5)*.18,1.,chop*.24));
  float sunward=max(0.,dot(reflect(-view,ripple),uKey));
  float fresnel=pow(1.-clamp(view.y,0.,1.),3.);
  vec2 shore=abs(sp)-64.;
  float bank=max(shore.x,shore.y);
  float foam=(1.-smoothstep(.05,1.3,max(0.,bank)))*smoothstep(.29,.82,wave);
  vec3 ocean=mix(vec3(.004,.021,.045),vec3(.014,.085,.13),swell);
  diffuseColor.rgb=ocean*(1.+chop*.46);
  vec3 refl=mix(vec3(.08,.22,.46),vec3(.8,.39,.19),pow(sunward,4.));
  if(uWet>.5){
    vec4 clip=uReflect*vec4(vWp.x,1.01,vWp.z,1.);
    vec2 uvp=clip.xy/max(.01,clip.w)*.5+.5;
    vec2 border=min(uvp,1.-uvp);
    float strength=smoothstep(.0,.09,min(border.x,border.y));
    vec2 offset=vec2((swell-.5)*.013,chop*.078);
    vec3 mirror=texture2D(uMirror,uvp+offset).rgb;
    refl=mix(refl,mirror,strength*.78);
  }
  totalEmissiveRadiance+=refl*(.16+.7*fresnel)+vec3(1.,.46,.14)*(pow(sunward,32.)*.43+pow(sunward,450.)*2.4);
  totalEmissiveRadiance+=vec3(.058,.17,.24)*foam;
  totalEmissiveRadiance+=vec3(.23,.13,.11)*smoothstep(180.,600.,range);
}
if(uSt.w<.5){float dn=dsN(vWp.xz*.018)*.6+dsN(vWp.xz*.06+7.)*.3+dsN(vWp.xz*.25+19.)*.1,rip=dsN(vec2(vWp.x*.012+vWp.z*.004,vWp.z*.11));   // open sand: broad light and dark drifts, and long streaks the wind has combed
diffuseColor.rgb*=.66+.62*dn;diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.08,.95,.8),smoothstep(.45,.75,rip)*.5);}}`);
  };
  m.onBeforeRender = () => { stU.value.set(CX0 + R.skyMesh.position.x, CZ0 + R.skyMesh.position.z, R.skyR || 0, R.env ? 0 : 1); };
}

export const roads = new THREE.Mesh(new THREE.PlaneGeometry(NX0 * VS, NZ0 * VS), new THREE.MeshStandardMaterial({ roughness: 0.9 }));
roads.rotation.x = -Math.PI / 2; roads.position.set(CX0, 0.01, CZ0); roads.receiveShadow = true; roads.visible = false; scene.add(roads);
// Only wet asphalt reflects the district. Excavated surfaces and paving stay matte.
export const wetView={image:{value:null},matrix:{value:new THREE.Matrix4()},enabled:{value:0}};
roads.material.onBeforeCompile=s=>{
  Object.assign(s.uniforms,{uWet:wetView.enabled,uMirror:wetView.image,uReflect:wetView.matrix});
  s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>
    varying vec3 pavement;`).replace('#include <project_vertex>',`#include <project_vertex>
    pavement=(modelMatrix*vec4(transformed,1.)).xyz;`);
  s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
    varying vec3 pavement;
    uniform sampler2D uMirror;
    uniform mat4 uReflect;
    uniform float uWet;
    float tar(vec2 pt){
      vec2 i=floor(pt),f=fract(pt);
      f=f*f*(3.-2.*f);
      vec4 a=fract(sin(dot(i,vec2(73.17,51.13))+vec4(0.,73.17,51.13,124.3))*1753.3);
      return mix(mix(a.x,a.y,f.x),mix(a.z,a.w,f.x),f.y);
    }`).replace('#include <opaque_fragment>',`
    if(uWet>.5){
      vec4 clip=uReflect*vec4(pavement,1.);
      vec2 uvp=clip.xy/max(.01,clip.w)*.5+.5;
      vec2 p=pavement.xz;
      float ripples=(tar(p*17.)-.5)*.83+(tar(p*6.5)-.5)*.4;
      float puddle=smoothstep(.28,.79,tar(p*.83)+ripples*.32);
      float wet=(.06+.44*puddle)*(1.-smoothstep(.018,.16,abs(pavement.y-1.01)));
      wet*=1.-smoothstep(.047,.14,diffuseColor.g);
      vec3 view=normalize(cameraPosition-pavement);
      float fresnel=pow(1.-abs(view.y),3.);
      vec3 mirror=texture2D(uMirror,uvp+vec2(.002,.021)*ripples).rgb;
      outgoingLight+=mirror*wet*(.23+.71*fresnel);
    }
    #include <opaque_fragment>`);
};
export function paintRoads(lots, lotW, nx = NX0) {   // asphalt, lane dashes down each street, kerbed paving under every lot
  const sz = nx===320 || architectureU.value===1 ? 2048 : 1024, k = sz / nx, c = document.createElement('canvas'); c.width = c.height = sz; const g = c.getContext('2d');
  g.fillStyle = '#34363a'; g.fillRect(0, 0, sz, sz);
  for (let i = 0; i < 26000; i++) { const v = 40 + Math.random() * 40 | 0; g.fillStyle = `rgba(${v},${v},${v + 3},.3)`; g.fillRect(Math.random() * sz, Math.random() * sz, 2, 2); }
  const mids = [lots[0] / 2]; for (let i = 0; i < lots.length; i++) mids.push(lots[i] + lotW + (i + 1 < lots.length ? (lots[i + 1] - lots[i] - lotW) / 2 : (nx - lots[i] - lotW) / 2));
  g.scale(k,k);
  for(let axis=0;axis<2;axis++){
    for(const m of mids){
      for(let t=1;t<nx;t+=7){
        if(mids.some(v=>Math.abs(v-t-1.6)<10))continue;
        g.fillStyle='#cfa45c';
        for(const side of [-1,1])g.fillRect(t,m+side*.48-.16,3.6,.32);
        g.fillStyle='#939699';
        for(const side of [-1,1])g.fillRect(t,m+side*8,6.9,.21);
      }
      for(const n of mids)for(const sign of [-1,1]){
        g.fillStyle='#c3c2b9';
        for(let j=-6;j<=6;j+=2)g.fillRect(n+sign*10-1.45,m+j-.52,2.9,1.04);
        g.fillRect(n+sign*12.5,m+(sign>0?-7:0),.48,7);
        g.fillStyle='#20242c';
        g.beginPath();g.arc(n+sign*15,m+5,.82,0,Math.PI*2);g.fill();
        g.strokeStyle='#656567';g.lineWidth=.11;g.stroke();
      }
    }
    g.transform(0,1,1,0,0,0);
  }
  g.setTransform(1,0,0,1,0,0);
  for (const lx of lots) for (const lz of lots) {
    g.fillStyle = '#5d5f5c'; g.fillRect((lx - 4) * k, (lz - 4) * k, (lotW + 8) * k, (lotW + 8) * k);
    g.fillStyle = '#8f918a'; g.fillRect((lx - 3) * k, (lz - 3) * k, (lotW + 6) * k, (lotW + 6) * k);
    g.strokeStyle = 'rgba(50,50,50,.35)'; g.lineWidth = 1;
    for (let t = -3; t <= lotW + 3; t += 8) { g.strokeRect((lx - 3) * k, (lz + t) * k, (lotW + 6) * k, 0); g.strokeRect((lx + t) * k, (lz - 3) * k, 0, (lotW + 6) * k); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (roads.material.map) roads.material.map.dispose();   // the outgoing layout's picture, or every change of site keeps one on the graphics card
  roads.material.map = t; roads.material.needsUpdate = true;
}

// ───────────────────────── distant skyline: static towers around the destructible grid (windows are drawn in the shader)
export const SKY = [], nightU = { value: 0 };
{
  const g = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), m4s = new THREE.Matrix4(), c = new THREE.Color(), list = [];
  for (let gx = -14; gx <= 14; gx++) for (let gz = -14; gz <= 14; gz++) {
    const r = Math.max(Math.abs(gx), Math.abs(gz)), h1 = hash3(gx, 7, gz), h2 = hash3(gx, 11, gz);
    if (r < 2 || h1 < .42) continue;
    const w = 12 + 12 * h2, d = 12 + 12 * hash3(gx, 13, gz), h = 8 + (r < 5 ? 22 : 38) * h1 * h1 + (r > 5 && h2 > .93 ? 50 : 0), x = CX0 + gx * 34 + (h2 - .5) * 8, z = CZ0 + gz * 34 + (h1 - .5) * 8;
    list.push(x, z, w, d, h); SKY.push(x - w / 2, x + w / 2, z - d / 2, z + d / 2, h);
  }
  const skyMat = new THREE.MeshStandardMaterial({ roughness: .9, flatShading: true }), SKYC = [[.5, .5, .5], [.58, .5, .4], [.46, .29, .24], [.3, .37, .46], [.27, .28, .31], [.62, .6, .56]];
  skyMat.onBeforeCompile = s => {
    s.uniforms.uNight = nightU;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;varying vec3 vNw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvNw=normal;vWp=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWp,vNw;
      uniform float uNight;
      float roomHash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }`).replace('#include <color_fragment>', `#include <color_fragment>
      float face=dot(abs(vNw.xz),vWp.xz);
      float id=roomHash(vec2(floor(face*10.+.5),7.));
      vec2 bay=vec2(dot(abs(vNw.zx),vWp.xz)/(1.1+.9*id),vWp.y/2.55);
      vec2 edge=abs(fract(bay)-.5),aa=max(fwidth(bay)*.5,vec2(.005));
      vec2 pane=1.-smoothstep(vec2(.43,.32)-aa,vec2(.43,.32)+aa,edge);
      float wm=pane.x*pane.y*(1.-abs(vNw.y));
      diffuseColor.rgb*=mix(vec3(.49,.54,.69),vec3(.055,.11,.2),wm);
      float office=roomHash(floor(bay*vec2(.36,1.))+id*43.);
      float lit=step(.7,office)*(.2+.8*roomHash(floor(bay)+id));
      lit=mix(lit,.08,smoothstep(.22,1.,aa.x));
      `).replace('#include <opaque_fragment>',`
      outgoingLight+=mix(vec3(.29,.56,.94),vec3(1.,.52,.21),step(.35,id))*wm*uNight*lit*.68;
      float haze=1.-exp(-max(0.,distance(cameraPosition,vWp)-30.)*.005);
      vec3 air=mix(vec3(.48,.62,.78),vec3(.43,.23,.21),smoothstep(.1,.89,uNight));
      air=mix(air,vec3(.026,.043,.095),smoothstep(.91,1.7,uNight));
      outgoingLight=mix(outgoingLight,air,haze);
      #include <opaque_fragment>`);
  };
  const sky = new THREE.InstancedMesh(g, skyMat, list.length / 5);
  for (let i = 0, k = 0; i < list.length; i += 5, k++) {
    m4s.makeScale(list[i + 2], list[i + 4], list[i + 3]).setPosition(list[i], 0, list[i + 1]); sky.setMatrixAt(k, m4s);
    const v = .55 + .35 * hash3(k, 3, 5), f = SKYC[(hash3(k, 9, 2) * SKYC.length) | 0]; sky.setColorAt(k, c.setRGB(f[0] * v, f[1] * v, f[2] * v));
  }
  sky.frustumCulled = false; scene.add(sky); R.skyMesh = sky;
  R.skyClear = rad => {   // no towers within rad metres of the middle (0 puts them all back)
    R.skyR = rad;
    for (let i = 0, k = 0; i < list.length; i += 5, k++) { const dx=Math.abs(list[i]-CX0), dz=Math.abs(list[i+1]-CZ0);
      const hidden=architectureU.value===1 ? Math.max(dx-list[i+2]/2,dz-list[i+3]/2)<86 : Math.hypot(dx,dz)<rad;
      const v=hidden?0:1; m4s.makeScale(list[i + 2] * v, list[i + 4] * v, list[i + 3] * v).setPosition(list[i], 0, list[i + 1]); sky.setMatrixAt(k, m4s); }
    sky.instanceMatrix.needsUpdate = true;
  };
}
// ───────────────────────── a desert, for the sites that ask for one: sand to the horizon, rocks near by, mesas where the towers were
export const MESA = [];
const SANDC = new THREE.Color(0xd8c39a);
const sandTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#c9a66d'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 11000; i++) { const v = Math.random(); g.fillStyle = `rgba(${150 + v * 90 | 0},${118 + v * 78 | 0},${70 + v * 60 | 0},.3)`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
  g.strokeStyle = 'rgba(120,88,50,.16)'; g.lineWidth = 3;   // wind ripples
  for (let y = 10; y < 256; y += 21) { g.beginPath(); for (let x = 0; x <= 256; x += 16) g.lineTo(x, y + Math.sin(x * .049 + y) * 5); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(500, 500); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
})();
const mesas = (() => {
  const g = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), m4 = new THREE.Matrix4(), c = new THREE.Color(), list = [];
  const ROCK = [[.74, .52, .34], [.66, .44, .3], [.8, .62, .42], [.6, .4, .28]];
  for (let gx = -14; gx <= 14; gx++) for (let gz = -14; gz <= 14; gz++) {
    const r = Math.max(Math.abs(gx), Math.abs(gz)), h1 = hash3(gx, 21, gz), h2 = hash3(gx, 23, gz), h3 = hash3(gx, 29, gz);
    const x = CX0 + gx * 34 + (h2 - .5) * 16, z = CZ0 + gz * 34 + (h3 - .5) * 16, f = ROCK[(h3 * ROCK.length) | 0];
    if (r >= 3 && r < 9 && h1 < .2) {   // low rocks and drifts out past the wire: nothing a jet could hit
      const w = 6 + 20 * h2, d = 6 + 20 * h3, h = .7 + 2.2 * h1 * 5;
      list.push(x, 0, z, w, h, d, f, .95); list.push(x + w * .12, h, z - d * .1, w * .55, h * .5, d * .5, f, 1.05);
    } else if (r >= 9 && h1 < .3) {     // mesas: two or three stepped tiers
      const w = 44 + 60 * h2, d = 44 + 60 * h3, h = 9 + 20 * h1 * 3.3, h2b = 5 + 12 * h3;
      list.push(x, 0, z, w, h, d, f, .9); list.push(x + w * .06, h, z - d * .05, w * .68, h2b, d * .66, f, 1);
      if (h2 > .55) list.push(x - w * .08, h + h2b, z + d * .04, w * .36, h2b * .7, d * .34, f, 1.08);
      MESA.push(x - w / 2, x + w / 2, z - d / 2, z + d / 2, h + h2b * 1.7);
    }
  }
  const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), list.length / 8);
  // rock is laid down in beds: bands of its own colour by height, bent a little along each face, with gullies run down the sides and a paler cap
  m.material.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMw;varying float vMt;').replace('#include <project_vertex>', '#include <project_vertex>\nvMw=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;vMt=step(.5,normal.y);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMw;varying float vMt;float dsH(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float dsN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(dsH(i),dsH(i+vec2(1.,0.)),f.x),mix(dsH(i+vec2(0.,1.)),dsH(i+vec2(1.,1.)),f.x),f.y);}').replace('#include <color_fragment>', `#include <color_fragment>
{float wp=dsN(vMw.xz*.03)*5.,y=vMw.y+wp,bed=dsH(vec2(floor(y*.45),1.)),thin=dsH(vec2(floor(y*1.7+3.),2.)),gul=dsN(vec2((vMw.x+vMw.z)*.32,vMw.y*.03));
vec3 side=diffuseColor.rgb*(.52+.6*bed+.2*thin)*(.74+.4*gul);side=mix(side,side*vec3(1.2,.8,.62),step(.62,bed));
diffuseColor.rgb=mix(side,diffuseColor.rgb*(.95+.2*dsN(vMw.xz*.12)),vMt);}`);
  };
  for (let i = 0, k = 0; i < list.length; i += 8, k++) {
    m4.makeScale(list[i + 3], list[i + 4], list[i + 5]).setPosition(list[i], list[i + 1], list[i + 2]); m.setMatrixAt(k, m4);
    const f = list[i + 6], v = list[i + 7] * (.86 + .22 * hash3(k, 5, 9)); m.setColorAt(k, c.setRGB(f[0] * v, f[1] * v, f[2] * v));
  }
  m.frustumCulled = false; m.visible = false; scene.add(m); return m;
})();
export function setEnv(env) {   // what lies round a site: '' is the city, 'desert' is open sand
  const d = !!env; R.env = env;
  ground.material.color.setHex(env === 'moon' ? 0x7289cb : 0xffffff);
  mesas.material.color.setHex(env === 'moon' ? 0x748fc2 : 0xffffff);
  ground.material.map = d ? sandTex : paveTex; ground.material.needsUpdate = true;
  R.skyMesh.visible = !d; mesas.visible = d; mesas.position.copy(R.skyMesh.position);
  setTod(S.tod);   // the haze takes the colour of the ground
}

export function skyHit(x, y, z) {
  x -= R.skyMesh.position.x; z -= R.skyMesh.position.z;
  if (R.env) { for (let i = 0; i < MESA.length; i += 5) if (y < MESA[i + 4] && x > MESA[i] && x < MESA[i + 1] && z > MESA[i + 2] && z < MESA[i + 3]) return true; return false; }
  if (!R.skyMesh.visible) return false;
  for (let i = 0; i < SKY.length; i += 5) if (y < SKY[i + 4] && x > SKY[i] && x < SKY[i + 1] && z > SKY[i + 2] && z < SKY[i + 3]) return !R.skyR || Math.hypot((SKY[i] + SKY[i + 1]) / 2 - CX0, (SKY[i + 2] + SKY[i + 3]) / 2 - CZ0) >= R.skyR;
  return false;
}

// ───────────────────────── shared voxel geometry & materials
// one cube = 8 shared corners instead of 24 vertices: flat shading derives the face normals in the fragment shader,
// the corner normals only steer the shadow bias
export const boxGeo = new THREE.BufferGeometry();
{
  const p = [], q = [];
  for (let i = 0; i < 8; i++) { const x = i & 1 ? 1 : -1, y = i & 2 ? 1 : -1, z = i & 4 ? 1 : -1; p.push(x * HALF, y * HALF, z * HALF); q.push(x * .5774, y * .5774, z * .5774); }
  boxGeo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); boxGeo.setAttribute('normal', new THREE.Float32BufferAttribute(q, 3));
  boxGeo.setIndex([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]);
}
export const solidMat = new THREE.MeshStandardMaterial({ roughness: 0.93, metalness: 0, flatShading: true });
// Surface detail without textures, worked out in the fragment shader from where the fragment lies on its cube and from
// what the cube is made of (aMat, one byte an instance; a mesh without it gets the plain treatment): brick has courses
// and mortar, concrete weathers in streaks and pits, timber has grain, steel has seams, rivets and a sheen, sand and
// lava lose the outline of the cube, and lava crawls and gives off its own light. It is laid out in the body's own
// space, so it stays put on a piece that is falling, and it fades with distance (by the screen-space derivative)
// before it could shimmer.
export const timeU = { value: 0 };
scene.onBeforeRender = () => { timeU.value = S.clock; };
const D_VPARS = '#include <common>\nattribute float aMat;varying float vWear;varying float vMat;varying vec3 vLp;varying vec3 vWq;';
const D_VSET = '#include <begin_vertex>\nvMat=mod(aMat,16.);vWear=floor(aMat/16.)/15.;vLp=position;\n#ifdef USE_INSTANCING\nvWq=(instanceMatrix*vec4(position,1.)).xyz;\n#else\nvWq=(modelMatrix*vec4(position,1.)).xyz;\n#endif';
const D_FPARS = `#include <common>
varying float vMat;varying vec3 vLp;varying vec3 vWq;varying float vWear;uniform float uTime;
float dh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float dh3(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}
float dvn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(dh(i),dh(i+vec2(1.,0.)),f.x),mix(dh(i+vec2(0.,1.)),dh(i+vec2(1.,1.)),f.x),f.y);}`;
const D_FRAG = `{
vec3 la=abs(vLp)*10.;float lm=la.x+la.y+la.z-max(la.x,max(la.y,la.z))-min(la.x,min(la.y,la.z));float lf=clamp(1.-fwidth(lm)*2.4,0.,1.);
int mt=int(vMat+.5);vec3 lp=vLp*5.+.5;
vec2 fu=la.x>.999?lp.zy:la.y>.999?lp.xz:lp.xy,fm=la.x>.999?vWq.zy:la.y>.999?vWq.xz:vWq.xy;
float fwu=max(fwidth(fu.x),fwidth(fu.y)),fwm=fwidth(fm.y);
float ed=.2,e0=.8,gr=.08,tn=1.;
if(mt==2){
  float rw=floor(fu.y*4.),bf=clamp(1.-fwu*9.,0.,1.);vec2 b=vec2(fract(fu.x+.5*mod(rw,2.)),fract(fu.y*4.));
  float jn=max(1.-smoothstep(.06,.14,min(b.y,1.-b.y)),1.-smoothstep(.015,.035,min(b.x,1.-b.x)));
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.3,.5,.2)))*1.3+.03,.62*mix(.24,jn,bf));
  tn=1.+(dh(vec2(floor(fm.x*5.+.5*mod(rw,2.)),floor(fm.y*20.)))-.5)*.16*bf*(1.-jn);ed=0.;
}else if(mt==1){tn=1.+(dvn(vec2(fm.x*2.2,fm.y*.28))-.5)*.2-.14*step(.984,dh3(floor(vWq*50.)+.5))*lf;ed=.16;}
else if(mt==3){float wf=clamp(1.-fwm*60.,0.,1.);tn=(1.+(dh(vec2(floor(fm.y*80.),floor(fm.x*1.3)+7.))-.5)*.3*wf)*(1.-.3*step(.985,fract(fm.x*.8+dh(vec2(floor(fm.y*5.+.01),3.))))*wf);}
else if(mt==5){gr=.2;ed=.14;}
else if(mt==6){tn=(1.+(dh(vec2(floor(fm.y*160.),floor(fm.x*.9)))-.5)*.08*clamp(1.-fwm*120.,0.,1.))*(1.-.4*(1.-smoothstep(.03,.06,length(abs(fu-.5)-.36)))*lf);ed=.3;e0=.9;}
else if(mt==8){ed=0.;gr=.2;}
else if(mt==10){float k=dh3(floor(vWq*9.)+.5),f=.5+.5*sin(uTime*(1.+k*2.)+k*40.);f*=f;tn=mix(.3,1.3,f);ed=0.;totalEmissiveRadiance+=diffuseColor.rgb*(.12+.7*f);}
// Broken aggregate and ragged paint edges stay in object space as slabs turn.
if(vWear>.03 && (mt==1||mt==2||mt==6)){
  float noise=dvn(fm*36.);
  float scar=abs(fract(fm.x*2.9+fm.y*1.35+dvn(fm*7.)*.58+noise*.18)-.5);
  float cut=1.-smoothstep(.014,.028+fwu*.6,scar);
  vec3 exposed=mt==6?vec3(.54,.59,.65):vec3(.36,.3,.23);
  float chip=smoothstep(1.03-vWear*.37,1.1,lm*.78+noise*.42);
  diffuseColor.rgb=mix(diffuseColor.rgb,exposed*(.42+noise),chip*vWear*.86);
  diffuseColor.rgb*=1.-cut*vWear*lf*.87;
}
diffuseColor.rgb*=(1.-ed*smoothstep(e0,1.,lm)*lf)*(1.+(dh3(floor(vWq*40.))-.5)*gr*lf)*tn;
}`;
const D_ROUGH = '#include <roughnessmap_fragment>\nif(vMat>5.5&&vMat<6.5)roughnessFactor=.5;';
solidMat.onBeforeCompile = s => {
  s.uniforms.uTime = timeU;
  s.uniforms.uSkyProbe={value:skyCube.renderTarget.texture};
  s.uniforms.uSite=architectureU;
  s.vertexShader = s.vertexShader.replace('#include <common>', D_VPARS).replace('#include <begin_vertex>', D_VSET);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', D_FPARS+'\nuniform samplerCube uSkyProbe; uniform float uSite;').replace('#include <color_fragment>', '#include <color_fragment>\n' + D_FRAG).replace('#include <roughnessmap_fragment>', D_ROUGH)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
    // Moving panes share the opaque pass. The actual rotating face normal
    // steers the probe, so highlights move as the building rolls.
    if(abs(vMat-4.)<.5){
      vec3 eye=normalize(vViewPosition);
      vec3 ray=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
      float edge=pow(1.-clamp(dot(normal,eye),0.,1.),4.);
      vec3 tint=diffuseColor.rgb;
      diffuseColor.rgb*=vec3(.09,.16,.25);
      roughnessFactor=.14;
      totalEmissiveRadiance+=textureCube(uSkyProbe,ray).rgb*(.19+.52*edge);
      if(uSite==1. && tint.g>.78)
        totalEmissiveRadiance+=tint.r>.65?vec3(3.3,.84,.14):vec3(.05,1.34,2.6);
    }`);
};
export const stressU = { value: 0 };
export const lsMat = new THREE.MeshStandardMaterial({ roughness: 0.93, metalness: 0, flatShading: true });
lsMat.customProgramCacheKey = () => 'solid-stress';
lsMat.onBeforeCompile = s => {
  s.uniforms.uStressOn = stressU; s.uniforms.uTime = timeU;
  s.vertexShader = s.vertexShader.replace('#include <common>', D_VPARS + '\nattribute float aStress;\nvarying float vStress;').replace('#include <begin_vertex>', D_VSET + '\nvStress=aStress;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', D_FPARS + '\nuniform float uStressOn;\nvarying float vStress;').replace('#include <roughnessmap_fragment>', D_ROUGH)
    .replace('#include <color_fragment>', `#include <color_fragment>
if(uStressOn>.5){
  float st=max(vStress,0.);
  vec3 sc=st<.001?vec3(.24,.30,.38):st<.25?mix(vec3(.24,.30,.38),vec3(.12,.68,.32),st/.25):st<.65?mix(vec3(.12,.68,.32),vec3(.95,.82,.12),(st-.25)/.40):st<.85?mix(vec3(.95,.82,.12),vec3(.98,.42,.08),(st-.65)/.20):mix(vec3(.98,.42,.08),vec3(1.,.12,.08),min(1.,(st-.85)/.15));
  diffuseColor.rgb=mix(diffuseColor.rgb,sc,.88);
}
` + D_FRAG);
};
export const glassMat = new THREE.MeshStandardMaterial({ roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.5, depthWrite: false, flatShading: true, envMapIntensity: 1.5 });
// lit windows are not all alike: by storey, and along each front, some are dark and the rest differ in strength and in warmth. A block's own tint decides the rest: glass darker than plain (a car's, or sooted) is never lit, brighter (a lamp's) always is
export const architectureU={value:0};
glassMat.onBeforeCompile = s => {
  s.uniforms.uSite=architectureU;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGW;').replace('#include <project_vertex>', `#include <project_vertex>
  vec4 gw=vec4(transformed,1.);
  #ifdef USE_INSTANCING
  gw=instanceMatrix*gw;
  #endif
  vGW=(modelMatrix*gw).xyz;`);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vGW;
uniform float uSite;
float gwH(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float gwN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(gwH(i),gwH(i+vec2(1.,0.)),f.x),mix(gwH(i+vec2(0.,1.)),gwH(i+vec2(1.,1.)),f.x),f.y);}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {
    float level=uSite==1.?(vGW.y-1.)/2.2:vGW.y/(uSite==2.?2.4:3.);
    float fl=floor(level), t=fract(level);
    vec2 cell=floor(vGW.xz*.64+fl*.13);
    float occupancy=gwH(cell+fl*17.1);
    float warm=gwH(floor(cell*.5)+fl*.37);
    float tint=vColor.g/.52;
    vec3 lamp=mix(vec3(.24,.61,1.),vec3(1.,.55,.21),step(.48,warm));
    float u=(vGW.x+vGW.z)*1.25;
    float frame=smoothstep(.015,.045+min(.08,fwidth(u)*.25),abs(fract(u)-.5));
    float strip=1.-smoothstep(.012,.046+fwidth(t)*.25,abs(t-.78));
    float blind=step(.73,gwH(cell-fl))*smoothstep(.46,.51,t);
    float office=step(.47,occupancy)*(.23+occupancy*.37)*(.28+.72*smoothstep(.19,.55,t));
    office*=1.-blind*.73;
    float night=totalEmissiveRadiance.r;
    totalEmissiveRadiance=night*lamp*frame*office*(1.+strip*4.)*smoothstep(.6,.85,tint);
    diffuseColor.rgb*=mix(vec3(.045,.12,.22),vec3(.27,.46,.66),frame);
    // Recessed headers and a cooler, sharper grazing reflection.
    if(uSite==1. && tint<1.15){
      float rim=1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
      float reveal=smoothstep(.045,.18,t)*(1.-smoothstep(.82,.95,t));
      diffuseColor.rgb*=.62+.38*reveal;
      totalEmissiveRadiance*=.78+.22*reveal;
      totalEmissiveRadiance+=vec3(.09,.18,.30)*rim*rim*frame;
      roughnessFactor=mix(.19,.07,frame);
    }
    diffuseColor.a=uSite==1. && tint<1.15 ? .44 : .72;
    if(tint>1.15)totalEmissiveRadiance=vec3(1.,.55,.18)*(.5+night*3.);
    if(uSite==1. && vColor.g>.78)totalEmissiveRadiance=vColor.r>.65?vec3(3.3,.84,.14):vec3(.05,1.34,2.6);
  }`);
};
export const waterMat = new THREE.MeshStandardMaterial({ roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.66, depthWrite: false, flatShading: true });
// glass reflects the sky: one small cube map of the sky dome alone, redrawn when the time of day changes
export const skyCube = new THREE.CubeCamera(1, 3000, new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType })); skyCube.layers.set(1); glassMat.envMap = skyCube.renderTarget.texture;

export function placeSun() {
  const sk = hooks.getSceneExt() / 27;
  const cx = CX0 + R.skyMesh.position.x, cz = CZ0 + R.skyMesh.position.z;
  sun.position.copy(SUN_DIR).multiplyScalar(43 * sk);
  sun.position.x += cx; sun.position.y += 5; sun.position.z += cz;
  sun.target.position.set(cx, 5, cz);
}

export function setTod(i) {
  const T = TOD[S.tod = i % TOD.length], U = skyDome.material.uniforms;
  SUN_DIR.set(T.dir[0], T.dir[1], T.dir[2]).normalize(); U.uHor.value.fromArray(T.hor); U.uZen.value.fromArray(T.zen); U.uHalo.value.fromArray(T.halo); U.uCloud.value.fromArray(T.cloud); U.uDisc.value.fromArray(T.disc); U.uStar.value = T.star;
  sun.color.setHex(T.sun[0]); sun.intensity = T.sun[1]; hemi.color.setHex(T.hemi[0]); hemi.groundColor.setHex(T.hemi[1]); hemi.intensity = R.HEMI = T.hemi[2];
  scene.fog.color.setHex(T.fog); if (R.env) scene.fog.color.lerp(SANDC, .4); renderer.toneMappingExposure = T.exp;
  glassMat.emissive.setRGB(1, .7, .36); glassMat.emissiveIntensity = T.win * .5; nightU.value = T.win;
  U.uMoon.value = R.env === 'moon' ? 1 : 0;
  if (U.uMoon.value) {
    U.uHor.value.set(.018,.023,.04); U.uZen.value.set(.0004,.001,.005);
    U.uHalo.value.set(.03,.03,.04); U.uStar.value = 1;
    scene.fog.color.setHex(0x1b2235);
    hemi.color.setHex(0xb3ceff); hemi.groundColor.setHex(0x9997aa); hemi.intensity = R.HEMI = .82;
    sun.intensity = 3.6; sun.color.setHex(0xfff5e8); renderer.toneMappingExposure = 1.05;
  }
  skyCube.update(renderer, scene); placeSun(); S.shadowDirty = true;
}

// ───────────────────────── glow: an optional bloom pass. The add-ons load on demand, so the game runs without them.
export async function initPost() {
  try {
    const [E, RP, B, O, H, G] = await Promise.all(['EffectComposer', 'RenderPass', 'UnrealBloomPass', 'OutputPass', 'ShaderPass', 'GTAOPass'].map(n => import(`three/addons/postprocessing/${n}.js`)));
    const P = new E.EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
    P.addPass(new RP.RenderPass(scene, camera));
    {   // contact shade: corners, the foot of a wall and the hollows in rubble go darker. It reads depth and facing from a second plain drawing of the solid things only
      const ao = new G.GTAOPass(scene, camera, innerWidth, innerHeight), vis = ao.overrideVisibility;
      ao.overrideVisibility = function () { vis.call(this); scene.traverse(o => { const m = o.material; if (m && (m.transparent || m.depthWrite === false)) o.visible = false; }); };
      ao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1, thickness: 1.5, distanceFallOff: 1, scale: 1.8, samples: 16 }); P.addPass(ao); R.postAO = ao;
    }
    R.postVm = new RP.RenderPass(vmScene, vmCam); R.postVm.clear = false; R.postVm.clearDepth = true; P.addPass(R.postVm);   // the view model, over a cleared depth buffer
    P.addPass(new B.UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .42, .5, .95)); P.addPass(new O.OutputPass());
    R.postGrade = new H.ShaderPass({
      uniforms: { tDiffuse: { value: null }, uT: { value: 0 } },
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: 'uniform sampler2D tDiffuse;uniform float uT;varying vec2 vUv;void main(){vec2 d=vUv-.5;float r=dot(d,d)*.0016;vec3 c=vec3(texture2D(tDiffuse,vUv+d*r).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,vUv-d*r).b);c=mix(vec3(dot(c,vec3(.299,.587,.114))),c,1.1);c+=(fract(sin(dot(gl_FragCoord.xy+uT,vec2(12.9898,78.233)))*43758.5453)-.5)*.008;c*=1.-.34*dot(d,d);gl_FragColor=vec4(c,1.);}'
    });
    P.addPass(R.postGrade);
    R.post = P; hooks.resize();
  } catch (e) { S.glowOn = false; hooks.drawHud(); }
}
