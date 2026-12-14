import {bed,surface} from './street.js';
// ───────────────────────── particles, dust, fire/smoke, block model builder & shared FX primitives
import * as THREE from 'three';
import { VS, HALF, G, STEEL, GLASS, WOOD, FUEL, SAND, hash3 } from './constants.js';
import { fuelQ, hole, lamps } from './state.js';
import { scene, camera, boxGeo, solidMat, mistU, SUN_DIR } from './render.js';
import { W, inst, LS, LG, layerOf, solidW, placeRubble } from './world.js';

// ───────────────────────── shared FX primitives (used by weapons, vehicles, mission, ai)
export const hotMat = new THREE.MeshBasicMaterial({ color: 0xffa040, toneMapped: false, fog: false });
export const chargeGeo = new THREE.BoxGeometry(.16, .16, .16);
export function rayMesh(r, c, o) {   // a unit-length additive column, used for beams
  const m = new THREE.Mesh(rayMesh.g, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide }));
  m.scale.set(r, 1, r); return m;
}
rayMesh.g = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).translate(0, .5, 0);

// ───────────────────────── fragments (instanced, pooled)
export const MAXP = 7000, STR = 16, PA = new Float32Array(MAXP * STR);
let pc = 0, colorsDirty = false;
export const getPc = () => pc;
export const PM = new THREE.InstancedMesh(boxGeo, solidMat, MAXP);
PM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
PM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 3), 3);
PM.instanceColor.setUsage(THREE.DynamicDrawUsage);
PM.count = 0; PM.frustumCulled = false; PM.castShadow = PM.receiveShadow = true; scene.add(PM);

export function resetParticles() { pc = 0; PM.count = 0; }

const chipType=new Uint8Array(MAXP);
export function emit(x, y, z, vx, vy, vz, r, g, b, s, big,material=0) {
  if (pc >= MAXP) { if (big === 2) placeRubble(x, y, z, r, g, b, SAND); else if (big && Math.random() < .5) placeRubble(x, y, z, r * .85, g * .85, b * .85); return; }
  chipType[pc]=material;
  const o = pc * STR;
  PA[o] = x; PA[o + 1] = y; PA[o + 2] = z; PA[o + 3] = vx; PA[o + 4] = vy; PA[o + 5] = vz;
  let ax = Math.random() - .5, ay = Math.random() - .5, az = Math.random() - .5; const l = Math.hypot(ax, ay, az) || 1;
  PA[o + 6] = ax / l; PA[o + 7] = ay / l; PA[o + 8] = az / l; PA[o + 9] = Math.random() * 6.28; PA[o + 10] = (Math.random() - .5) * 16;
  PA[o + 11] = s; PA[o + 12] = 0; PA[o + 13] = 0; PA[o + 14] = big === 2 ? 2 : big ? 1 : 0; PA[o + 15] = 0;   // 1 lands as rubble, 2 lands as sand
  const C = PM.instanceColor.array; C[pc * 3] = r; C[pc * 3 + 1] = g; C[pc * 3 + 2] = b;
  pc++; colorsDirty = true;
}

export function killP(i) {
  const last = pc - 1;
  if (i !== last) {
    colorsDirty = true;
    chipType[i]=chipType[last];
    PA.copyWithin(i * STR, last * STR, last * STR + STR);
    PM.instanceMatrix.array.copyWithin(i * 16, last * 16, last * 16 + 16);
    PM.instanceColor.array.copyWithin(i * 3, last * 3, last * 3 + 3);
  }
  pc = last;
}

export function writeP(i, o, s) { // Rodrigues rotation * scale + translation
  const A = PM.instanceMatrix.array, a = i * 16, ax = PA[o + 6], ay = PA[o + 7], az = PA[o + 8];
  const c = Math.cos(PA[o + 9]), sn = Math.sin(PA[o + 9]), t = 1 - c;
  A[a] = (t * ax * ax + c) * s; A[a + 1] = (t * ax * ay + sn * az) * s; A[a + 2] = (t * ax * az - sn * ay) * s; A[a + 3] = 0;
  A[a + 4] = (t * ax * ay - sn * az) * s; A[a + 5] = (t * ay * ay + c) * s; A[a + 6] = (t * ay * az + sn * ax) * s; A[a + 7] = 0;
  A[a + 8] = (t * ax * az + sn * ay) * s; A[a + 9] = (t * ay * az - sn * ax) * s; A[a + 10] = (t * az * az + c) * s; A[a + 11] = 0;
  // Timber splinters along the grain, windows shed thin flakes.
  if(chipType[i]===WOOD || chipType[i]===GLASS){
    const wood=chipType[i]===WOOD;
    for(let k=0;k<3;k++){
      A[a+k]*=wood ? .32 : 1.45;
      A[a+4+k]*=wood?2.15:.95;
      A[a+8+k]*=wood ? .36 : .14;
    }
  }
  A[a + 12] = PA[o]; A[a + 13] = PA[o + 1]; A[a + 14] = PA[o + 2]; A[a + 15] = 1;
}

// Test intermediate positions only on fast travel. At 90 Hz, a fragment above
// 18 m/s can otherwise cross a whole wall between samples.
function blockedPath(x,y,z,dx,dy,dz) {
  const steps = Math.min(16, Math.ceil(Math.max(Math.abs(dx),Math.abs(dy),Math.abs(dz)) / VS));
  for (let k=1; k<steps; k++) {
    const t = k / steps;
    if (solidW(x+dx*t,y+dy*t,z+dz*t)) return true;
  }
  return false;
}
export function stepParticles(dt) {
  if (!pc) { PM.count = 0; return; }
  const lifetime = 10 * Math.sqrt(9.81 / G), C = PM.instanceColor.array;
  for (let i = pc - 1; i >= 0; i--) {
    const o = i * STR, s = PA[o + 11];
    if (hole.r2) {   // a black hole is open: fragments in reach wake up and spiral into it
      const ex = hole.x - PA[o], ey = hole.y - PA[o + 1], ez = hole.z - PA[o + 2], d2 = ex * ex + ey * ey + ez * ez;
      if (d2 < hole.c2) { killP(i); continue; }
      if (d2 < hole.r2) {
        const d = Math.sqrt(d2), vin = (9 + 20 * (1 - d / (hole.r + 4))) / d, k = 1 - Math.exp(-5 * dt);
        PA[o + 3] += (ex * vin - ez / d * 7 - PA[o + 3]) * k; PA[o + 4] += (ey * vin - PA[o + 4]) * k + G * dt; PA[o + 5] += (ez * vin + ex / d * 7 - PA[o + 5]) * k;
        PA[o + 13] = 0; PA[o + 15] = 0;
      }
    }
    if (PA[o + 13]) { // settled: either becomes a rubble voxel or shrinks away
      PA[o + 12] -= dt;
      if (PA[o + 12] <= 0) { if (PA[o + 14] > 1) placeRubble(PA[o], PA[o + 1], PA[o + 2], C[i * 3], C[i * 3 + 1], C[i * 3 + 2], SAND); else if (PA[o + 14]) placeRubble(PA[o], PA[o + 1], PA[o + 2], C[i * 3] * .85, C[i * 3 + 1] * .85, C[i * 3 + 2] * .85); killP(i); }
      else if (!PA[o + 14] && PA[o + 12] < .5) writeP(i, o, s * PA[o + 12] * 2);
      continue;
    }
    if ((PA[o + 15] += dt) > lifetime) { killP(i); continue; }
    const x = PA[o], y = PA[o + 1], z = PA[o + 2], h = s * HALF;
    let vx = PA[o + 3], vy = PA[o + 4] - G * dt, vz = PA[o + 5], gr = false;
    let nx = x + vx * dt; if (solidW(nx, y, z) || (Math.abs(nx-x)>VS && blockedPath(x,y,z,nx-x,0,0))) { vx *= -.35; nx = x; }
    let nz = z + vz * dt; if (solidW(nx, y, nz) || (Math.abs(nz-z)>VS && blockedPath(nx,y,z,0,0,nz-z))) { vz *= -.35; nz = z; }
    let ny = y + vy * dt; const floor=bed.active && ny<1.6 ? surface(nx,nz):0;
    if (Math.abs(ny-y)>VS && blockedPath(nx,y-h,nz,0,ny-y,0)) {
      gr = vy < 0; vy = gr ? -vy * .3 : 0; ny = y;
    } else if (ny < h+floor) { ny = h+floor; gr = true; vy = vy < -1.5 ? -vy * .3 : 0; }
    else if (solidW(nx, ny - h, nz)) { if (vy < 0) { gr = true; vy = vy < -1.5 ? -vy * .3 : 0; } else vy = 0; ny = y; }
    if (gr) {
      vx *= .85; vz *= .85; PA[o + 10] *= .85;
      if (vx * vx + vy * vy + vz * vz < .2) { PA[o + 13] = 1; PA[o + 12] = PA[o + 14] ? .1 + Math.random() * .3 : 1.5 + Math.random() * 3; }
    }
    PA[o] = nx; PA[o + 1] = ny; PA[o + 2] = nz; PA[o + 3] = vx; PA[o + 4] = vy; PA[o + 5] = vz; PA[o + 9] += PA[o + 10] * dt;
    writeP(i, o, s);
  }
  PM.count = pc;
  if (!pc) return;
  const M = PM.instanceMatrix, color = PM.instanceColor;
  M.clearUpdateRanges(); M.addUpdateRange(0, pc * 16); M.needsUpdate = true;
  if (colorsDirty) {
    color.clearUpdateRanges(); color.addUpdateRange(0, pc * 3);
    color.needsUpdate = true; colorsDirty = false;
  }
}

export function shed(i, spd, vx, vy, vz, p) { // static voxel -> maybe a flying fragment (call before delVox)
  const NX = W.NX, NZ = W.NZ, NXZ = W.NXZ, m = W.mat[i];
  if (m === FUEL) {   // a ruptured tank goes up a moment later (one blast per tank)
    const x = (i % NX + .5) * VS, y = (((i / NXZ) | 0) + .5) * VS, z = (((i / NX) | 0) % NZ + .5) * VS;
    if (!fuelQ.some(f => Math.abs(f.x - x) + Math.abs(f.z - z) < 1.5)) fuelQ.push({ x, y, z, t: .08 + Math.random() * .18 });
  }
  if (m > SAND || (m !== SAND && Math.random() > p)) return;   // a liquid that is blown apart is simply gone; sand is always thrown, never lost
  const c = inst(i) * 3, C = layerOf(m).m.instanceColor.array;
  const x = i % NX, z = ((i / NX) | 0) % NZ, y = (i / NXZ) | 0, gl = m === GLASS;
  if(bed.active && m===STEEL && vx*vx+vy*vy+vz*vz>16 && Math.random()<.16)
    sparks((x+.5)*VS,(y+.5)*VS,(z+.5)*VS,3,vx*.36,vz*.36);
  emit((x + .5) * VS, (y + .5) * VS, (z + .5) * VS, vx + (Math.random() - .5) * spd, vy + (Math.random() - .3) * spd, vz + (Math.random() - .5) * spd,
    C[c], C[c + 1], C[c + 2], gl ? .25 + Math.random() * .25 : .45 + Math.random() * .45, m === SAND ? 2 : !gl && Math.random() < .45,m);
}

// ───────────────────────── dust
const MAXD = 2600, dPos = new Float32Array(MAXD * 3), dSize = new Float32Array(MAXD), dAlpha = new Float32Array(MAXD);
const dVel = new Float32Array(MAXD * 3), dLife = new Float32Array(MAXD), dMax = new Float32Array(MAXD).fill(1), dS0 = new Float32Array(MAXD);
let dHead = 0;
export const dustGeo = new THREE.BufferGeometry();
dustGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3).setUsage(THREE.DynamicDrawUsage));
dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dSize, 1).setUsage(THREE.DynamicDrawUsage));
dustGeo.setAttribute('aAlpha', new THREE.BufferAttribute(dAlpha, 1).setUsage(THREE.DynamicDrawUsage));
// Periodic density field. Precompute the octaves once instead of evaluating
// 8 hashes per fragment under heavy overlapping street-level plumes.
function turbulence(){
  const n=128, field=new Float32Array(n*n);
  for(let bands=4;bands<=64;bands*=2){
    const cells=new Float32Array(bands*bands);
    for(let i=0;i<cells.length;i++)cells[i]=hash3(i,bands,123);
    const sample=(x,y)=>cells[(y%bands)*bands+(x%bands)];
    const ease=t=>t*t*(3-2*t);
    const mix=(a,b,t)=>a+(b-a)*t;
    const weight=2/bands;
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const x=i*bands/n, y=j*bands/n, u=x|0, v=y|0, f=ease(x-u);
      field[j*n+i]+=weight*mix(mix(sample(u,v),sample(u+1,v),f),
        mix(sample(u,v+1),sample(u+1,v+1),f),ease(y-v));
    }
  }
  const data=new Uint8Array(n*n*4);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=j*n+i;
    data[4*k]=field[k]*255;
    data[4*k+1]=field[((i+29)%n)*n+j]*255;
    data[4*k+2]=field[(k+5999)%(n*n)]*255;
    data[4*k+3]=255;
  }
  const tex=new THREE.DataTexture(data,n,n);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.magFilter=THREE.LinearFilter;
  tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;tex.needsUpdate=true;
  return tex;
}
const dAge=new Float32Array(MAXD), dHeavy=new Uint8Array(MAXD);
const dSeed=Float32Array.from({length:MAXD},(_,i)=>i);
dustGeo.setAttribute('aSeed',new THREE.BufferAttribute(dSeed,1));
dustGeo.setAttribute('aAge',new THREE.BufferAttribute(dAge,1).setUsage(THREE.DynamicDrawUsage));
export const dustMat = new THREE.ShaderMaterial({
  transparent:true,depthWrite:false,
  uniforms:{uSun:{value:SUN_DIR},uScale:{value:1},uLin:{value:0},uField:{value:turbulence()}},
  vertexShader: `attribute float aSize,aAlpha,aAge,aSeed;
    uniform float uScale;
    uniform vec3 uSun;
    varying vec3 vSun;
    varying vec2 vSeed;
    varying float vA,vAge;
    void main(){
      vec4 mv=modelViewMatrix*vec4(position,1.);
      float d=max(.1,-mv.z);
      vAge=aAge;
      vA=aAlpha*(1.-smoothstep(.22,1.,aSize/d))*(1.-.62*smoothstep(55.,155.,d));
      if(vA<.001){ gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return; }
      vSeed=fract(aSeed*vec2(.618034,.414214));
      vSun=(viewMatrix*vec4(uSun,0.)).xyz;
      gl_PointSize=aSize*uScale/d;
      gl_Position=projectionMatrix*mv;
    }`,
  fragmentShader: `varying vec3 vSun;
    varying vec2 vSeed;
    varying float vA,vAge;
    uniform float uLin;
    uniform sampler2D uField;
    void main(){
      vec2 q=vec2(gl_PointCoord.x-.5,.5-gl_PointCoord.y)*2.;
      float r=dot(q,q);
      if(r>1.)discard;
      vec3 field=texture2D(uField,q*.44+vSeed-vec2(.06,.23)*vAge).rgb-.48;
      float fine=texture2D(uField,q*.87+vSeed+field.gb*.21+vec2(.12,.2)*vAge).r-.48;
      float density=field.r+fine*.44;
      float a=1.-smoothstep(.0,1.,r-density*.56);
      vec3 normal=normalize(vec3(q+field.gb*.79,sqrt(1.-r)));
      float light=dot(normal,vSun)*.5+.5;
      float rim=max(0.,-vSun.z)*smoothstep(.12,.8,r);
      vec3 k=mix(vec3(.36,.37,.43),vec3(1.08,.89,.67),light);
      k+=vec3(.52,.33,.15)*rim+q.y*.1+density*.28;
      gl_FragColor=vec4(mix(k,k*k,uLin),a*a*vA*clamp(.88+density*1.65,.15,1.4));
    }`
});
export const dust = new THREE.Points(dustGeo, dustMat); dust.frustumCulled = false; scene.add(dust);
dust.visible = false;

// A single additive batch, parented to the dust so replay and scene swaps
// hide both together. Project velocity into view space for foreshortened trails.
const MAXS=384, sparkPos=new Float32Array(MAXS*3),sparkV=new Float32Array(MAXS*3);
const sparkLife=new Float32Array(MAXS),sparkGeo=new THREE.BufferGeometry();
for(const [name,data,width] of [['position',sparkPos,3],['aVel',sparkV,3],['aLife',sparkLife,1]])
  sparkGeo.setAttribute(name,new THREE.BufferAttribute(data,width).setUsage(THREE.DynamicDrawUsage));
const sparkPts=new THREE.Points(sparkGeo,new THREE.ShaderMaterial({
  transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:dustMat.uniforms,
  vertexShader:`attribute vec3 aVel;
    attribute float aLife;
    varying vec2 vDir;
    varying float vHeat,vShape;
    uniform float uScale;
    void main(){
      vec4 p=modelViewMatrix*vec4(position,1.);
      vec3 v=(modelViewMatrix*vec4(aVel,0.)).xyz;
      float d=max(.1,-p.z);
      vec2 proj=v.xy+p.xy*v.z/d;
      float speed=length(proj);
      vDir=proj/max(speed,.001);
      vHeat=smoothstep(0.,.39,aLife)*(1.-smoothstep(50.,115.,d));
      float span=clamp((.082+.028*speed)*uScale/d,3.,48.);
      vShape=clamp(span/(1.4+.023*uScale/d),1.,12.);
      gl_PointSize=span;
      gl_Position=aLife>0.?projectionMatrix*p:vec4(2.,2.,2.,1.);
    }`,
  fragmentShader:`varying vec2 vDir;
    varying float vHeat,vShape;
    void main(){
      vec2 p=vec2(gl_PointCoord.x-.5,.5-gl_PointCoord.y)*2.;
      vec2 q=vec2(dot(p,vDir),dot(p,vec2(-vDir.y,vDir.x))*vShape);
      float intensity=max(0.,1.-dot(q,q));
      gl_FragColor=vec4(vec3(3.,.48+vHeat*.87,.27*vHeat),intensity*vHeat);
    }`
}));
sparkPts.visible=false;sparkPts.frustumCulled=false;sparkPts.renderOrder=3;dust.add(sparkPts);
let sparkHead=0;
function sparks(x,y,z,n,vx,vz){
  dust.visible=sparkPts.visible=true;
  for(let j=0;j<n;j++){
    const i=sparkHead,o=3*i;
    sparkHead=(sparkHead+1)%MAXS;
    sparkPos[o]=x;sparkPos[o+1]=y;sparkPos[o+2]=z;
    const a=Math.random()*Math.PI*2,speed=3+Math.random()*8;
    sparkV[o]=vx+Math.cos(a)*speed;sparkV[o+1]=1+Math.random()*6;sparkV[o+2]=vz+Math.sin(a)*speed;
    sparkLife[i]=.19+Math.random()*.45;
  }
}
function stepSparks(dt){
  let count=0;
  const drag=Math.exp(-1.65*dt);
  for(let i=0;i<MAXS;i++){
    if(sparkLife[i]<=0 || (sparkLife[i]-=dt)<=0)continue;
    const o=3*i;
    sparkV[o+1]-=G*dt;
    for(let k=o;k<o+3;k++)sparkPos[k]+=(sparkV[k]*=drag)*dt;
    if(sparkPos[o+1]<surface(sparkPos[o],sparkPos[o+2])||solidW(sparkPos[o],sparkPos[o+1],sparkPos[o+2])){
      sparkLife[i]=0;continue;
    }
    count=i+1;
  }
  sparkGeo.setDrawRange(0,count);sparkPts.visible=count>0;
  if(count){
    const a=sparkGeo.attributes;
    a.position.needsUpdate=a.aVel.needsUpdate=a.aLife.needsUpdate=true;
  }
}
export function resetDust() { sparkLife.fill(0);sparkPts.visible=false;sparkHead=0;dLife.fill(0); dAlpha.fill(0); dHead = 0; dust.visible = false; }
export function puff(x, y, z, n, spread, size) {
  dust.visible = true;
  for (let k = 0; k < n; k++) {
    const i = dHead; dHead = (dHead + 1) % MAXD;
    dPos[i * 3] = x + (Math.random() - .5) * spread; dPos[i * 3 + 1] = y + (Math.random() - .5) * spread; dPos[i * 3 + 2] = z + (Math.random() - .5) * spread;
    dVel[i * 3] = (Math.random() - .5) * 1.2; dVel[i * 3 + 1] = .1 + Math.random() * .6; dVel[i * 3 + 2] = (Math.random() - .5) * 1.2;
    dMax[i] = dLife[i] = 1.2 + Math.random() * 2; dS0[i] = size * (.6 + Math.random() * .8); dHeavy[i] = 0;
  }
}
// A collapse throws out a dense surge that hugs the street and rolls on for
// many seconds, with finer material climbing above it. The particles are
// visual only: they slow, spread, part around walls and settle out.
export function collapseDust(x,y,z,strength,vx=0,vz=0){
  strength=Math.min(2.5,Math.max(.2,strength));
  const count=Math.round(Math.min(150,18+strength*52));
  const base=Math.max(surface(x,z),y-1.5);
  for(let j=0;j<count;j++){
    const i=dHead,plume=j%4===0;
    const angle=(j+Math.random())*Math.PI*2/count;
    const dx=Math.cos(angle),dz=Math.sin(angle);
    const reach=Math.random()*(1.2+strength);
    puff(x+dx*reach,(plume?y:base)+.4+Math.random()*.8,z+dz*reach,1,.6,1);
    const speed=plume?(.6+Math.random()*1.6)*strength:(3+Math.random()*5.5)*(.55+strength*.5);
    dVel[3*i]=dx*speed+vx*.35;
    dVel[3*i+1]=plume?1.4+Math.random()*2.6*Math.sqrt(strength):.05+Math.random()*.35;
    dVel[3*i+2]=dz*speed+vz*.35;
    dS0[i]=(plume?2.6:1.9)*(1+strength*.9)*(.7+Math.random()*.6);
    dMax[i]=dLife[i]=(plume?9:6)+Math.random()*(5+strength*3);
    dHeavy[i]=1;
  }
}
// Fast low dust front from a floor breaking apart. Use the existing
// particle ring and a stratified arc so bursts have a bounded cost.
export function impactDust(x,y,z,strength,vx,vz){
  if(strength>.5)sparks(x,y+.25,z,Math.round(strength*19),vx*.32,vz*.32);
  const count=Math.ceil(12+strength*16);
  for(let j=0;j<count;j++){
    const angle=(j+Math.random())*Math.PI*2/count;
    const dx=Math.cos(angle),dz=Math.sin(angle),speed=(4+Math.random()*6)*strength;
    const i=dHead;
    puff(x+dx*.55,y+.22,z+dz*.55,1,.35,1.3+strength*1.3);
    dVel[3*i]=dx*speed+vx*.27;
    // Coarse dust spreads low while finer material rises in the wake.
    const coarse=j%3!==0;
    dVel[3*i+1]=coarse?.32+Math.random()*.42:1.6+Math.random()*1.65;
    if(coarse)dS0[i]*=.72;
    dVel[3*i+2]=dz*speed+vz*.27;
    dMax[i]=dLife[i]=2+strength+Math.random();
  }
}
export function stepDust(dt) {
  if (!dust.visible) return;
  if(sparkPts.visible)stepSparks(dt);
  let alive = sparkPts.visible;
  const k = Math.max(0, 1 - 1.5 * dt);
  for (let i = 0; i < MAXD; i++) {
    if (dLife[i] <= 0) { dAlpha[i] = 0; continue; }
    alive = true; dLife[i] -= dt; const t = 1 - dLife[i] / dMax[i];
    if(bed.active && Math.abs(dVel[i*3])+Math.abs(dVel[i*3+2])>2){
      const x=dPos[i*3],y=dPos[i*3+1],z=dPos[i*3+2];
      if(solidW(x+dVel[i*3]*dt,y,z))dVel[i*3]*=-.18;
      if(solidW(x,y,z+dVel[i*3+2]*dt))dVel[i*3+2]*=-.18;
    }
    dPos[i * 3] += dVel[i * 3] * dt; dPos[i * 3 + 1] += dVel[i * 3 + 1] * dt; dPos[i * 3 + 2] += dVel[i * 3 + 2] * dt;
    if(bed.active && dPos[i*3+1]<3){
      const wind=Math.min(1,dt*1.7);
      dVel[i*3]+=(2.6+Math.sin(i*4.1+t*5))*wind;
      dVel[i*3+1]+=(.7+Math.sin(i+t*6)*.4)*wind;
      dVel[i*3+2]+=Math.cos(i*5.3+t*7)*wind;
    }
    if(dHeavy[i]){
      // Heavy dust: low drag so the surge carries down the street, buoyant
      // fines keep climbing slowly, and a cloud lingers before it thins.
      const kh=Math.max(0,1-.5*dt);
      dVel[i*3]*=kh;dVel[i*3+2]*=kh;dVel[i*3+1]=dVel[i*3+1]*Math.max(0,1-.35*dt)+(dVel[i*3+1]>.6?.35:0)*dt;
      const floor=surface(dPos[i*3],dPos[i*3+2])+.3;
      if(dPos[i*3+1]<floor){dPos[i*3+1]=floor;if(dVel[i*3+1]<0)dVel[i*3+1]=0;}
      dAge[i]=t*.35;
      dSize[i]=dS0[i]*(.55+2.7*Math.sqrt(t));
      dAlpha[i]=.5*Math.pow(Math.max(0,1-t),1.4)*Math.min(1,t*22);
      continue;
    }
    dVel[i * 3] *= k; dVel[i * 3 + 1] *= k; dVel[i * 3 + 2] *= k;
    dAge[i]=t;
    dSize[i]=dS0[i]*(.5+1.85*t);
    dAlpha[i]=.42*Math.max(0,1-t)*Math.min(1,t*16);
  }
  if (!alive) { dust.visible = false; return; }
  dustGeo.attributes.aAge.needsUpdate=dustGeo.attributes.position.needsUpdate = dustGeo.attributes.aSize.needsUpdate = dustGeo.attributes.aAlpha.needsUpdate = true;
}

// ───────────────────────── fire and smoke (one point cloud: heat runs from white-hot through orange down to soot)
const MAXF = 6000, fPos = new Float32Array(MAXF * 3), fVel = new Float32Array(MAXF * 3), fSize = new Float32Array(MAXF), fHeat = new Float32Array(MAXF), fAl = new Float32Array(MAXF);
const fLife = new Float32Array(MAXF), fMax = new Float32Array(MAXF).fill(1), fS0 = new Float32Array(MAXF), fH0 = new Float32Array(MAXF), fUp = new Float32Array(MAXF);
let fHead = 0, fLive = false;
export const fxGeo = new THREE.BufferGeometry();
fxGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3).setUsage(THREE.DynamicDrawUsage));
fxGeo.setAttribute('aSize', new THREE.BufferAttribute(fSize, 1).setUsage(THREE.DynamicDrawUsage));
fxGeo.setAttribute('aHeat', new THREE.BufferAttribute(fHeat, 1).setUsage(THREE.DynamicDrawUsage));
fxGeo.setAttribute('aAlpha', new THREE.BufferAttribute(fAl, 1).setUsage(THREE.DynamicDrawUsage));
export const fxMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: dustMat.uniforms,
  vertexShader: 'attribute float aSize;attribute float aHeat;attribute float aAlpha;uniform float uScale;uniform vec3 uSun;varying vec2 vSun;varying float vA;varying float vH;void main(){vH=aHeat;vec4 mv=modelViewMatrix*vec4(position,1.);float d=max(.1,-mv.z);vA=aAlpha*(1.-smoothstep(.6,1.3,aSize/d)*(1.-smoothstep(.05,.3,aHeat)));gl_PointSize=aSize*uScale/d;gl_Position=projectionMatrix*mv;}',   // smoke thins the same way; flame does not
  fragmentShader: 'varying float vA;varying float vH;uniform float uLin;void main(){vec2 c=gl_PointCoord-.5;float a=smoothstep(1.,0.,dot(c,c)*4.);vec3 k=mix(vec3(.11,.1,.095),mix(vec3(2.6,.75,.08),vec3(3.2,2.8,2.),smoothstep(.55,1.,vH)),smoothstep(0.,.5,vH));gl_FragColor=vec4(mix(k,k*k,uLin),a*a*vA);}'
});
export const fxPts = new THREE.Points(fxGeo, fxMat); fxPts.frustumCulled = false; fxPts.renderOrder = 2; scene.add(fxPts);
export function resetFx() { fLife.fill(0); fLive = true; fires.length = 0; tr.length = 0; trM.count = 0; spI = 0; spM.count = 0; }
export function fx(x, y, z, vx, vy, vz, size, life, heat, up) {
  const i = fHead, o = i * 3; fHead = (fHead + 1) % MAXF; fLive = true;
  fPos[o] = x; fPos[o + 1] = y; fPos[o + 2] = z; fVel[o] = vx; fVel[o + 1] = vy; fVel[o + 2] = vz;
  fS0[i] = size; fMax[i] = fLife[i] = life; fH0[i] = heat; fUp[i] = up;
}
export function burst(x, y, z, s) {   // a fireball that cools into a rising column of smoke
  for (let k = 0, n = 14 + 10 * s; k < n; k++) {
    const a = Math.random() * 6.28, e = Math.random() * 1.4 - .2, v = (2 + Math.random() * 5) * s, c = Math.cos(e);
    fx(x, y, z, Math.cos(a) * c * v, Math.sin(e) * v + 1, Math.sin(a) * c * v, (1.6 + Math.random() * 2) * s, .5 + Math.random() * .7, 1, 2);
    if (k & 1) fx(x + (Math.random() - .5) * s, y, z + (Math.random() - .5) * s, Math.cos(a) * v * .3, 1 + Math.random() * 2, Math.sin(a) * v * .3, (2.4 + Math.random() * 2.5) * s, 3 + Math.random() * 4, .25, 1.2);
  }
}
export const effectsActive=()=>fLive||dust.visible||pc>0||fires.length>0;
export function stepFx(dt) {
  if (!fLive) return;
  const k = Math.max(0, 1 - 1.8 * dt); let live = false;
  for (let i = 0; i < MAXF; i++) {
    if (fLife[i] <= 0) { fAl[i] = 0; continue; }
    live = true; fLife[i] -= dt; const t = 1 - fLife[i] / fMax[i], o = i * 3;
    fVel[o + 1] += fUp[i] * dt; fPos[o] += fVel[o] * dt; fPos[o + 1] += fVel[o + 1] * dt; fPos[o + 2] += fVel[o + 2] * dt;
    fVel[o] *= k; fVel[o + 1] *= k; fVel[o + 2] *= k;
    fHeat[i] = fH0[i] * (1 - t) * (1 - t); fSize[i] = fS0[i] * (.45 + 1.9 * t); fAl[i] = .75 * Math.max(0, 1 - t) * Math.min(1, t * 12);
  }
  fLive = live;
  const A = fxGeo.attributes; A.position.needsUpdate = A.aSize.needsUpdate = A.aHeat.needsUpdate = A.aAlpha.needsUpdate = true;
}
export const fires = [];   // what keeps burning after a blast: [x, y, z, seconds left, size]
export function stepFires(dt) {
  for (let i = fires.length - 1; i >= 0; i--) {
    const f = fires[i]; if ((f[3] -= dt) <= 0) { fires.splice(i, 1); continue; }
    if (Math.random() < dt * 14) fx(f[0] + (Math.random() - .5) * f[4], f[1], f[2] + (Math.random() - .5) * f[4], Math.random() - .5, 1.5 + Math.random() * 2, Math.random() - .5, f[4] * (1 + Math.random()), 2.5 + Math.random() * 3, Math.random() < .4 ? .7 : .12, 1.6);
  }
}

// ───────────────────────── tracers
// Every bullet draws a bright streak from the muzzle to where it lands, long enough to follow by eye. A streak a long
// way off is drawn thicker, so a shot from across the yard is as easy to see as one from beside you.
const TRN = 192, tr = [], trM = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0, -.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.9, .7), fog: false, toneMapped: false }), TRN);
trM.count = 0; trM.frustumCulled = false; scene.add(trM);
const _trM = new THREE.Matrix4(), _trQ = new THREE.Quaternion(), _trP = new THREE.Vector3(), _trS = new THREE.Vector3(), _trD = new THREE.Vector3(), _trF = new THREE.Vector3(0, 0, -1);
export function tracer(x, y, z, dx, dy, dz, dist, w = .045, spd = 200, len = 8) { if (tr.length >= TRN) tr.shift(); tr.push([x, y, z, dx, dy, dz, dist, w, spd, len, 0]); }
export function stepTracers(dt) {
  let n = 0; const cp = camera.position;
  for (let i = tr.length - 1; i >= 0; i--) {
    const b = tr[i], far = (b[10] += dt) * b[8], head = Math.min(b[6], far), tail = Math.max(0, far - b[9]);
    if (tail >= b[6]) { tr.splice(i, 1); continue; }
    const mid = (head + tail) / 2, w = b[7] * Math.max(1, Math.hypot(b[0] + b[3] * mid - cp.x, b[1] + b[4] * mid - cp.y, b[2] + b[5] * mid - cp.z) / 12);
    _trQ.setFromUnitVectors(_trF, _trD.set(b[3], b[4], b[5]));
    trM.setMatrixAt(n++, _trM.compose(_trP.set(b[0] + b[3] * tail, b[1] + b[4] * tail, b[2] + b[5] * tail), _trQ, _trS.set(w, w, Math.max(.05, head - tail))));
  }
  trM.count = n; if (n) trM.instanceMatrix.needsUpdate = true;
}

// ───────────────────────── blood on the ground: flat squares on the block grid, the oldest painted over once there are enough
const SPN = 1000, _spC = new THREE.Color(), spM = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5c0909, roughness: .32, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), SPN);
spM.count = 0; spM.frustumCulled = false; spM.receiveShadow = true; scene.add(spM);
let spI = 0;
export function splat(x, z, n, spread, dx = 0, dz = 0) {   // n squares round (x, z), thrown the way (dx, dz) points
  for (let k = 0; k < n; k++) {
    const r = Math.random() * spread * 1.6, s = VS * (Math.random() < .3 ? 2 : 1), i = spI++ % SPN;
    const px = (Math.floor((x + dx * r + (Math.random() - .5) * spread) / VS) + (s > VS ? 1 : .5)) * VS, pz = (Math.floor((z + dz * r + (Math.random() - .5) * spread) / VS) + (s > VS ? 1 : .5)) * VS;
    spM.setMatrixAt(i, _trM.makeScale(s, 1, s).setPosition(px, .012 + (i % 7) * .0006, pz)); spM.setColorAt(i, _spC.setScalar(.6 + Math.random() * .55));   // no two squares quite the same red
  }
  spM.count = Math.min(SPN, spI); spM.instanceMatrix.needsUpdate = true; spM.instanceColor.needsUpdate = true;
}
export const fxCount = () => ({ tracers: tr.length, splats: spM.count });

// ───────────────────────── lamp light and ground mist
// A street lamp is a few blocks with a glass head; its light is a soft pool laid on the ground under it, there while
// the glass is and the hour is dusk or night. Mist is fog that lies near the ground (render.js), for a site that asks.
const blot = () => {   // a soft round texture, for a lamp's pool
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), q = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
};
const flat = () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const lampM = new THREE.InstancedMesh(flat(), new THREE.MeshBasicMaterial({ map: blot(), color: 0xffb060, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 32);
lampM.count = 0; lampM.frustumCulled = false; lampM.renderOrder = 1; scene.add(lampM);
export function setMist(on) { mistU[0] = on ? .085 : 0; }
export function stepAir(dt, night) {   // once a second: which lamps still have their glass, and how dark it is
  if ((stepAir.t = (stepAir.t || 0) - dt) > 0) return; stepAir.t = 1; let n = 0;
  for (const L of lamps) if (W.mat[L[3]] === GLASS) lampM.setMatrixAt(n++, _trM.makeScale(12, 1, 12).setPosition(L[0], .04, L[2]));
  lampM.count = n; lampM.visible = n > 0 && night > 0; lampM.material.opacity = Math.min(.55, .45 * night); lampM.instanceMatrix.needsUpdate = true;
}

// ───────────────────────── block models
// Soldiers, guns, vehicles, the jet and the brute are built the way the buildings are, from small blocks.
export const VOXM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78, metalness: .08 });
export const WRECKM = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x3a3733, roughness: .95 });
const _vbV = new THREE.Vector3();

export function voxGeo(S, pal, list, ox = 0, oy = 0, oz = 0) {   // S: block size in metres; ox, oy, oz: where the part's origin is, in blocks
  const all = []; let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
  for (const b of list) { all.push(b); if (b[7]) all.push([2 * ox - b[0] - b[3], b[1], b[2], b[3], b[4], b[5], b[6]]); }
  for (const b of all) { x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); z0 = Math.min(z0, b[2]); x1 = Math.max(x1, b[0] + b[3]); y1 = Math.max(y1, b[1] + b[4]); z1 = Math.max(z1, b[2] + b[5]); }
  const X = x1 - x0, Y = y1 - y0, Z = z1 - z0, G = new Uint8Array(X * Y * Z), at = (x, y, z) => x < 0 || y < 0 || z < 0 || x >= X || y >= Y || z >= Z ? 0 : G[(y * Z + z) * X + x];
  for (const [bx, by, bz, w, h, d, c] of all) for (let y = by - y0; y < by - y0 + h; y++) for (let z = bz - z0; z < bz - z0 + d; z++) { const o = (y * Z + z) * X + bx - x0; G.fill(c, o, o + w); }
  const P = [], N = [], C = [], I = [], cells = [], col = pal.map(h => new THREE.Color(h)), q = [0, 0, 0], e = [0, 0, 0];
  for (let y = 0; y < Y; y++) for (let z = 0; z < Z; z++) for (let x = 0; x < X; x++) {
    const c = G[(y * Z + z) * X + x]; if (!c) continue;
    const k = col[c - 1], v = .9 + .2 * hash3(x + X, y + 3 * Y, z + 7 * Z), r = k.r * v, g = k.g * v, b = k.b * v; let open = false;
    for (let f = 0; f < 6; f++) {
      const a = f >> 1, sg = f & 1 ? 1 : -1, u = (a + 1) % 3, w = (a + 2) % 3;
      q[0] = x; q[1] = y; q[2] = z; q[a] += sg; if (at(q[0], q[1], q[2])) continue;
      open = true; const o = P.length / 3;
      for (let n = 0; n < 4; n++) {
        const du = n === 1 || n === 2 ? 1 : 0, dw = n > 1 ? 1 : 0, su = du ? 1 : -1, sw = dw ? 1 : -1;
        e[0] = x; e[1] = y; e[2] = z; if (sg > 0) e[a]++; e[u] += du; e[w] += dw;
        P.push((e[0] + x0 - ox) * S, (e[1] + y0 - oy) * S, (e[2] + z0 - oz) * S); N.push(a === 0 ? sg : 0, a === 1 ? sg : 0, a === 2 ? sg : 0);
        q[u] += su; const s1 = at(q[0], q[1], q[2]) ? 1 : 0; q[w] += sw; const cr = at(q[0], q[1], q[2]) ? 1 : 0; q[u] -= su; const s2 = at(q[0], q[1], q[2]) ? 1 : 0; q[w] -= sw;
        const ao = s1 && s2 ? .5 : 1 - (s1 + s2 + cr) * .16;   // the more blocks crowd a corner, the darker it is
        C.push(r * ao, g * ao, b * ao);
      }
      if (sg > 0) I.push(o, o + 1, o + 2, o, o + 2, o + 3); else I.push(o, o + 2, o + 1, o, o + 3, o + 2);
    }
    if (open) cells.push((x + .5 + x0 - ox) * S, (y + .5 + y0 - oy) * S, (z + .5 + z0 - oz) * S, r, g, b);
  }
  const B = new THREE.BufferGeometry(); B.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); B.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); B.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); B.setIndex(I);
  B.userData.cells = new Float32Array(cells); return B;
}

export const vox = (par, geo, x = 0, y = 0, z = 0) => { const b = new THREE.Mesh(geo, VOXM); b.position.set(x, y, z); b.castShadow = true; par.add(b); return b; };

export function voxBurst(obj, n, spd, size) {   // every part of a model throws off n of its blocks
  obj.updateWorldMatrix(true, true);
  obj.traverse(m => {
    const c = m.isMesh && m.geometry.userData.cells; if (!c) return;
    for (let k = 0; k < n; k++) {
      const j = ((Math.random() * c.length / 6) | 0) * 6; _vbV.set(c[j], c[j + 1], c[j + 2]).applyMatrix4(m.matrixWorld);
      emit(_vbV.x, Math.max(.2, _vbV.y), _vbV.z, (Math.random() - .5) * spd, Math.random() * spd, (Math.random() - .5) * spd, c[j + 3], c[j + 4], c[j + 5], size * (.7 + Math.random() * .6), false);
    }
  });
}
