import * as T from 'three'

// Evaluate the sky once in world directions. There are no UV seams on the planets.
export const noiseGLSL = /* glsl */`
uniform sampler2D noiseTex;
float n(vec3 p) {
  vec3 b=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  vec2 uv=(b.xy+vec2(37.,89.)*b.z+f.xy+.5)/256.;
  vec2 v=textureLod(noiseTex,uv,0.).rg;
  return mix(v.r,v.g,f.z);
}
float fBm(vec3 p) {
  float a=.48, v=0.;
  for (int i=0;i<10;i++){
    v+=a*(n(p)-.5);
    p=p.yzx*2.03+vec3(1.2,9.2,4.);
    a*=.56;
  }
  return v;
}
float band(float x,float lo,float hi,float k) {
  return smoothstep(lo-k,lo+k,x)*(1.-smoothstep(hi-k,hi+k,x));
}
`
const sky = /* glsl */`
varying vec3 dir;
${noiseGLSL}
vec3 stars(vec3 p,float density,float size) {
  vec3 g=floor(p), q=fract(p)-.5;
  vec3 h=fract(g*vec3(.1031,.1030,.0973));
  h+=dot(h,h.yxz+33.33);
  h=fract((h.xxy+h.yxx)*h.zyx);
  if(h.x>density) return vec3(0);
  q+=(h.yzy-.5)*.58;
  float d=length(q)/size;
  vec3 col=mix(vec3(.34,.61,1.),vec3(1.,.76,.58),h.z);
  return col*(exp(-d*d)*1.9+.085*exp(-d*.6))*(.18+pow(h.y,6.)*4.);
}
vec3 galaxy(vec3 d) {
  float u=dot(d,normalize(vec3(.6,1.,.04)));
  vec3 p=d*3.+vec3(.5,10.,6.1);
  float warp=fBm(p*1.7), m=fBm(p*3.7+3.*warp);
  float lane=u+.38*warp;
  float gas=fBm(6.8*p+vec3(warp,m,warp)*3.);
  float scale=exp(-2.7*abs(lane));
  float cloud=max(0.,.47+warp*.8+m*.7+gas)*scale;
  vec3 base=mix(vec3(.006,.01,.045),vec3(.025,.073,.17),.5+.5*sin(d.x*6.+d.y*5.));
  vec3 dust=mix(vec3(.17,.14,.72),vec3(.055,.59,1.),smoothstep(-.15,.32,u+warp));
  dust=mix(dust,vec3(.69,.09,.51),smoothstep(.01,1.05,-d.z+.54*d.x-2.*d.y+m*2.));
  float core=exp(-13.*abs(lane+.14*m));
  vec3 c=base*(.11+scale*.11)+dust*(cloud*cloud*.91+cloud*.017);
  c+=vec3(.95,.62,.78)*core*pow(max(0.,.62+gas+m+warp),3.)*.61;
  float dark=exp(-17.*abs(lane-.09+.18*m))*.85;
  c*=1.-dark*smoothstep(-.27,.13,gas-m);
  c+=stars(d*420.,.064,.185)*(.19+.92*cloud);
  c+=stars(d*290.,.025,.148)*(.49+1.38*cloud);
  c+=stars(d*127.,.032,.092)*(.67+1.36*cloud);
  return c;
}
vec3 sun=normalize(vec3(.01,-.136,-1.));

vec3 world(vec3 d,vec3 col) {
  vec3 axis=normalize(vec3(-.295,.95,.205));
  vec3 centre=normalize(vec3(-.033,.116,-1.));
  float radius=.171;
  float k=dot(d,centre);
  if(k<.6)return col;
  vec3 h=k*d-centre;
  float r=length(h)/radius;
  vec3 L=normalize(vec3(.29,-1.,-.34));
  float beam=max(0.,dot(h/length(h),L));
  vec3 air=mix(vec3(.117,.21,.66),vec3(.44,.61,1.),beam);
  col+=air*(.17+.84*beam)*(exp(-abs(r-1.)*14.)+.61*exp(-abs(r-1.)*64.));
  float t=k-radius*sqrt(max(0.,1.-r*r));
  if(r<1.){
    vec3 nor=normalize(t*d-centre);
    float light=max(0.,dot(nor,L));
    float u=dot(axis,nor)+.044*fBm(nor*6.);
    float rock=fBm(vec3(u*42.,.48,5.2)+.59*nor)*.8+fBm(nor*15.)*.29;
    vec3 pigment=mix(vec3(.027,.045,.18),vec3(.32,.47,.91),.52+rock);
    vec3 surface=pigment*(.031+light*.53)+vec3(.004,.008,.024);
    surface+=pow(r,19.)*air*(.057+.3*beam)+pow(r,129.)*vec3(.49,.82,1.2)*(.146+1.4*beam);
    col=mix(col,surface,smoothstep(.0,.005,1.-r));
  }
  if(abs(dot(d,axis))>.002){
    float rt=dot(centre,axis)/dot(d,axis);
    float q=length(centre-rt*d)/radius;
    if(rt>0.&&(r>1.||rt<t)&&q>1.12&&q<3.22){
      float a=fBm(vec3(q*76.,.54,8.7));
      float b=fBm(vec3(q*12.,.81,.2));
      float alpha=band(q,1.17,1.53,.06)*.13+.54*band(q,1.54,2.28,.021)+.28*band(q,2.32,2.68,.006)+.15*band(q,2.72,2.97,.09)+.5*band(q,2.84,2.858,.01);
      vec3 color=mix(vec3(.12,.23,.5),vec3(.6,.42,.45),smoothstep(-.35,.43,d.x));
      col=mix(col,color*(.54+b*.47),clamp(alpha*(1.+1.78*a+.89*b),0.,.86));
    }
  }
  return col;
}
void main(){
  vec3 d=normalize(dir);
  vec3 col=galaxy(d)*mix(vec3(.32,.73,.86),vec3(.73,.37,.41),smoothstep(-.12,.21,d.x));
  col+=stars(d*282.,.052,.14)*.52;
  col=world(d,col);
  vec3 moon=normalize(vec3(.327,.059,-1.));
  float r=length(d-moon)/.033;
  if(r<1.5){
    col+=vec3(.18,.26,.51)*exp(-abs(r-1.)*18.);
    if(r<1.){
      vec3 normal=normalize(d*dot(d,moon)-moon-.033*sqrt(1.-r*r)*d);
      float light=max(0.,dot(normal,normalize(sun-moon)));
      vec3 rock=vec3(.59,.45,.41)*(.75+fBm(normal*6.)+fBm(normal*44.));
      col=mix(col,rock*(.025+light*1.2)+vec3(.006,.006,.015),smoothstep(0.,.02,1.-r));
    }
  }
  float ds=length(d-sun);
  col+=vec3(.42,.55,1.)*(.028/(ds*10.+.112)+.58*exp(-ds*13.));
  col+=vec3(.74,.85,1.)*(11.*exp(-ds*102.)+7.*(1.-smoothstep(.009,.01,ds)));
  col+=vec3(.27,.44,1.)*exp(-abs(d.y-sun.y)*600.-ds*5.);
  gl_FragColor=vec4(col,1.);
}`

export function makeSky(renderer,scene,mobile) {
  const data = new Uint8Array(256*256*4)
  let seed=73
  for(let i=0;i<65536;i++)data[i*4]=(seed=Math.imul(seed,1664525)+1013904223)>>>24
  for(let y=0;y<256;y++)for(let x=0;x<256;x++)
    data[(y*256+x)*4+1]=data[(((y+89)&255)*256+((x+37)&255))*4]
  const noise=new T.DataTexture(data,256,256)
  noise.magFilter=noise.minFilter=T.LinearFilter
  noise.wrapS=noise.wrapT=T.RepeatWrapping
  noise.needsUpdate=true
  const material=new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{noiseTex:{value:noise}},
    vertexShader:'varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:sky
  })
  const box=new T.Mesh(new T.BoxGeometry(2,2,2),material)
  function renderCube(size,mips){
    const target=new T.WebGLCubeRenderTarget(size,{
      type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,
      depthBuffer:false,generateMipmaps:mips,minFilter:mips?T.LinearMipmapLinearFilter:T.LinearFilter
    })
    new T.CubeCamera(.1,5,target).update(renderer,box)
    return target.texture
  }
  function bake(){
    scene.background=renderCube(mobile?768:1536,true)
    scene.environment=renderCube(128,false)
    scene.environmentIntensity=.85
    box.geometry.dispose()
    material.dispose()
  }
  bake()
  renderer.domElement.addEventListener('webglcontextrestored',bake)
  return noise
}
