// Camera-relative Earth at orbital distances. Reconstruction from the view
// ray keeps the horizon fixed in the scene when the inspection camera moves.
import * as T from 'three';

export function limb(scene){
  let seed=124009;
  const values=new Uint8Array(512*512);
  for(let i=0;i<values.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    values[i]=seed>>>24;
  }
  const noise=new T.DataTexture(values,512,512,T.RedFormat);
  noise.wrapS=noise.wrapT=T.RepeatWrapping;
  noise.minFilter=noise.magFilter=T.LinearFilter;
  noise.needsUpdate=true;
  const uniforms={field:{value:noise},epoch:{value:0}};
  const atmosphere=new T.ShaderMaterial({
    depthWrite:false,depthTest:false,toneMapped:false,uniforms,
    vertexShader:`
    varying vec3 sight;
    void main(){
      vec3 ray=vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.);
      sight=ray*mat3(viewMatrix);
      gl_Position=vec4(position.xy,1.,1.);
    }`,
    fragmentShader:`
    uniform sampler2D field;
    uniform float epoch;
    varying vec3 sight;
    const mat2 R=mat2(.8,-.6,.6,.8);
    float grain(vec2 p){return texture2D(field,(p+.5)/512.).x;}
    float noise(vec2 p){
      vec2 f=fract(p);
      return grain(floor(p)+f*f*(3.-2.*f));
    }
    float fbm(vec2 p){
      float sum=0.,w=.47;
      for(int i=0;i<8;i++){
        sum+=w*noise(p);
        p=R*p*2.045+vec2(13.,7.);
        w*=.53;
      }
      return sum;
    }
    vec3 stars(vec3 d,float density,float chance){
      // Octahedral map, with a second staggered star layer for fainter stars.
      d/=dot(abs(d),vec3(1));
      vec2 uv=(d.z<0.?d.xy:(1.-abs(d.yx))*sign(d.xy))*density;
      vec2 id=floor(uv);
      float b=grain(id);
      vec2 center=.2+.6*vec2(grain(id+137.),grain(id-169.));
      vec2 q=fract(uv)-center;
      vec2 dx=dFdx(uv),dy=dFdy(uv);
      vec2 offset=vec2(q.x*dy.y-q.y*dy.x,dx.x*q.y-dx.y*q.x);
      float k=dot(offset,offset)/max(1e-10,pow(abs(dx.x*dy.y-dx.y*dy.x),2.));
      return step(chance,b)*mix(vec3(.5,.68,1.),vec3(1.,.74,.5),grain(id+38.))*
        (.041+.26*pow(grain(id-7.),3.)+.9*pow(grain(id-7.),24.))*(exp(-k*1.5)+.064*exp(-k*.175));
    }
    vec3 space(vec3 d,vec3 sun){
      float a=length(d-sun);
      vec3 c=vec3(.0006,.00135,.004);
      c+=stars(d,125.,.946)+stars(d.yzx,203.,.935)*.28;
      c+=vec3(1.,.85,.65)*(1.-smoothstep(.004,.005,a)+.54*exp(-a*78.)+.075*exp(-a*12.));
      return c;
    }
    vec3 surface(vec3 n,vec3 d,vec3 sun,float day,float dusk){
      // A polar stereographic chart covers the entire visible cap.
      vec2 uv=n.xz/(1.+n.y);
      uv.x+=epoch*.00009;
      vec2 p=uv*15.+vec2(2.,9.);
      float terrain=fbm(p*1.38+15.);
      float land=smoothstep(.546,.552,terrain);
      float coast=exp(-abs(terrain-.549)*105.);
      float glint=pow(max(0.,dot(reflect(-sun,n),-d)),72.);
      vec3 ocean=mix(vec3(.002,.021,.078),vec3(.005,.15,.24),coast);
      ocean+=vec3(1.,.92,.79)*glint*(.4+.42*grain(uv*1050.));
      vec3 ground=mix(vec3(.037,.067,.038),vec3(.23,.17,.094),
                      smoothstep(.3,.7,fbm(p*2.7)));
      ground*=.65+1.05*noise(p*94.);
      vec3 surface=mix(ocean,ground,land)*day;
      float cities=pow(grain(p*185.),8.)*smoothstep(.53,.72,noise(p*10.));
      surface+=(1.-dusk)*cities*land*(.55+2.*coast)*vec3(1.,.51,.12);
      // Rotating circulation with filamentary wind shear and a clear eye.
      vec2 q=uv-vec2(-.017,.028);
      float radius=length(q);
      float a=5.4*exp(-radius*54.);
      vec2 wind=mat2(cos(a),sin(a),-sin(a),cos(a))*q;
      wind+=vec2(epoch*.000021,0.);
      vec2 base=wind*30.;
      vec2 distort=vec2(fbm(base+9.),fbm(base-14.))-.5;
      vec2 clouds=base*vec2(.79,1.66)+distort*1.04;
      float detail=fbm(clouds*6.);
      float bank=fbm(clouds*.86+detail*.19);
      float spiral=exp(-radius*40.)*(.265+.06*sin(220.*radius+3.*atan(wind.y,wind.x)));
      float v=bank*.70+detail*.30+spiral+.036*(noise(uv*880.)-.5);
      float cover=smoothstep(.498,.69,v)*smoothstep(.00095,.0024,radius);
      float shade=fbm(clouds*.86+detail*.19+vec2(-.026,.012));
      float shadow=smoothstep(.48,.68,.7*shade+.3*detail+spiral);
      surface*=1.-.62*shadow;
      vec3 cloudColor=mix(vec3(.32,.11,.065),vec3(.94,.97,1.),day);
      cloudColor*=dusk*(.54+.74*detail+clamp(5.*(bank-shade),-.32,.32));
      return mix(surface,cloudColor,cover);
    }
    void main(){
      vec3 d=normalize(sight),sun=normalize(vec3(-6.,5.,4.));
      vec3 center=normalize(vec3(.044,-.962,-.27));
      const float radius=.875;
      float axis=dot(d,center);
      float horizon=sqrt(1.-radius*radius);
      float depth=axis-horizon;
      vec3 c=space(d,sun);
      vec3 n=normalize((axis-sqrt(max(0.,axis*axis+radius*radius-1.)))*d-center);
      float mu=dot(n,sun);
      float day=smoothstep(-.04,.65,mu),dusk=smoothstep(-.17,.13,mu);
      vec3 blue=mix(vec3(.94,.24,.083),vec3(.094,.45,1.),smoothstep(-.08,.23,mu))*dusk;
      if(depth>=0.){
        c=surface(n,d,sun,day,dusk);
        float grazing=1.-clamp(dot(n,-d),0.,1.);
        float optical=.022+pow(grazing,3.)*.82;
        c=mix(c,blue,optical);
        c+=dusk*exp(-depth*105.)*vec3(.49,.43,.32);
      }else{
        c+=blue*(.94*exp(depth*115.)+.074*exp(depth*26.));
        c+=dusk*vec3(.29,.32,.31)*exp(depth*310.);
      }
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`
  });
  const sky=new T.Mesh(new T.PlaneGeometry(2,2),atmosphere);
  sky.frustumCulled=false;sky.renderOrder=-10000;
  atmosphere.addEventListener('dispose',()=>noise.dispose());
  scene.add(sky);
  return function update(camera,seconds){
    uniforms.epoch.value=seconds;
  };
}
