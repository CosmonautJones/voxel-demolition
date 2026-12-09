// ───────────────────────── tilt-shift: a sharp band across the middle of the frame, blur growing above and below it,
// then the miniature grade: richer colour, a little extra contrast, warm highlights and a soft vignette.
import * as THREE from 'three';
import { renderer, scene, camera } from '../render.js';
import { dustMat } from '../fx.js';

export const TS = { on: true, amount: .75, focus: .5, band: .12, comp: null, tiltH: null, tiltV: null, grade: null, bloom: null, ready: false };

const blurFrag = `uniform sampler2D tDiffuse;uniform vec2 uDir;uniform vec2 uRes;uniform float uAmt,uFocus,uBand;varying vec2 vUv;
  float coc(float y){float d=abs(y-uFocus)-uBand;return clamp(d/(.5-uBand),0.,1.);}
  void main(){
    float c=coc(vUv.y);c=c*c*(3.-2.*c);
    float r=c*uAmt*14.;
    if(r<.25){gl_FragColor=texture2D(tDiffuse,vUv);return;}
    vec2 st=uDir/uRes*r/6.;vec4 acc=vec4(0.);float wt=0.;
    for(int i=-6;i<=6;i++){float f=float(i);float w=exp(-f*f/18.);vec2 q=vUv+st*f;float cq=coc(q.y);w*=.25+.75*cq;acc+=texture2D(tDiffuse,q)*w;wt+=w;}
    gl_FragColor=acc/wt;
  }`;
const vert = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const gradeFrag = `uniform sampler2D tDiffuse;uniform float uT,uSat,uVig;varying vec2 vUv;
  void main(){
    vec3 c=texture2D(tDiffuse,vUv).rgb;
    float l=dot(c,vec3(.299,.587,.114));
    c=mix(vec3(l),c,uSat);
    c=mix(c,c*c*(3.-2.*c),.22);
    c*=mix(vec3(.98,1.,1.04),vec3(1.05,1.01,.95),smoothstep(.35,.9,l));
    vec2 d=vUv-.5;c*=1.-uVig*dot(d,d)*1.6;
    c+=(fract(sin(dot(gl_FragCoord.xy+uT,vec2(12.9898,78.233)))*43758.5453)-.5)*.018;
    gl_FragColor=vec4(c,1.);
  }`;

export async function initTilt() {
  try {
    const [E, RP, B, O, SP] = await Promise.all(['EffectComposer', 'RenderPass', 'UnrealBloomPass', 'OutputPass', 'ShaderPass'].map(n => import(`three/addons/postprocessing/${n}.js`)));
    const P = new E.EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
    P.addPass(new RP.RenderPass(scene, camera));
    TS.bloom = new B.UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .38, .55, .92); P.addPass(TS.bloom);
    const mk = dir => new SP.ShaderPass({ uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2(...dir) }, uRes: { value: new THREE.Vector2(1, 1) }, uAmt: { value: 1 }, uFocus: { value: .5 }, uBand: { value: .12 } }, vertexShader: vert, fragmentShader: blurFrag });
    TS.tiltH = mk([1, 0]); TS.tiltV = mk([0, 1]); P.addPass(TS.tiltH); P.addPass(TS.tiltV);
    P.addPass(new O.OutputPass());
    TS.grade = new SP.ShaderPass({ uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uSat: { value: 1.28 }, uVig: { value: .55 } }, vertexShader: vert, fragmentShader: gradeFrag });
    P.addPass(TS.grade);
    for (const p of [TS.tiltH, TS.tiltV, TS.grade]) { p.material.depthTest = false; p.material.depthWrite = false; }   // the engine renders with autoClear off, so stale depth must not hide a full-screen pass
    TS.comp = P; TS.ready = true; resizeTilt();
  } catch (e) { TS.ready = false; console.warn('tilt-shift unavailable', e); }
}

export function resizeTilt() {
  if (!TS.comp) return;
  TS.comp.setPixelRatio(renderer.getPixelRatio()); TS.comp.setSize(innerWidth, innerHeight);
  const w = innerWidth * renderer.getPixelRatio(), h = innerHeight * renderer.getPixelRatio();
  for (const p of [TS.tiltH, TS.tiltV]) p.uniforms.uRes.value.set(w, h);
}

let fN = 0;
export function renderFrame(zoomK) {   // zoomK: 0 close in, 1 far out; the further out, the narrower the sharp band
  if (TS.ready && TS.on) {
    const amt = TS.amount * (.55 + .7 * zoomK) * renderer.getPixelRatio(), band = TS.band * (1.25 - .55 * zoomK);
    for (const p of [TS.tiltH, TS.tiltV]) { const u = p.uniforms; u.uAmt.value = amt; u.uFocus.value = TS.focus; u.uBand.value = band; }
    TS.tiltH.enabled = TS.tiltV.enabled = TS.amount > .01;
    TS.grade.uniforms.uT.value = (fN++) % 61; TS.grade.uniforms.uSat.value = 1 + .35 * Math.min(1, TS.amount * 1.3);
    dustMat.uniforms.uLin.value = 1; TS.comp.render();
  } else { dustMat.uniforms.uLin.value = 0; renderer.clear(); renderer.render(scene, camera); }
}
