import * as T from 'three'
import {Reflector} from 'three/addons/objects/Reflector.js'

// Each channel is a different sheet of light. Bake the fine strokes just
// once, then move the sheets at different speeds in the backdrop shader.
function sheet(draw){
  const canvas=document.createElement('canvas')
  canvas.width=2048
  canvas.height=1024
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='black'
  ctx.fillRect(0,0,2048,1024)
  ctx.setTransform(102.4,0,0,-102.4,1024,1024)
  ctx.lineCap=ctx.lineJoin='round'
  ctx.globalCompositeOperation='lighter'
  draw(ctx)
  const map=new T.CanvasTexture(canvas)
  map.wrapS=map.wrapT=T.RepeatWrapping
  return map
}

function binary(random){
  return sheet(ctx=>{
    for(const [pitch,height,color] of [[.28,.12,'red'],[.49,.176,'lime']]){
      ctx.strokeStyle=color
      for(let x=-9.9;x<9.92;x+=pitch*(.68+.65*random())){
        const h=height*(.76+.45*random())
        const power=.47+.53*random()
      ctx.lineWidth=.106*h
        for(let y=.1+random()*1.6;y<10;){
          const n=8+Math.floor(24*random())
          for(let i=0;i<n&&y<10;i++,y+=1.36*h){
            ctx.globalAlpha=i===0?1:power*(1-i/n)**1.5*(.51+.49*random())
            ctx.beginPath()
            if(random()<.49){
              ctx.moveTo(x-.18*h,y+.24*h)
              ctx.lineTo(x,y+.48*h)
              ctx.lineTo(x,y-.48*h)
            }else ctx.ellipse(x,y,.265*h,.5*h,0,0,Math.PI*2)
            ctx.stroke()
          }
          y+=.29+1.3*random()
        }
      }
    }
    ctx.strokeStyle='blue'
    ctx.globalAlpha=.92
    for(let i=0;i<18;i++){
      const x=random()*19-9.5,y=.3+random()*9.4,h=.225+random()*.216
      ctx.save()
      ctx.translate(x,y)
      ctx.scale(h,h)
      ctx.lineWidth=.1
      ctx.beginPath()
      ctx.moveTo(-.38,.45)
      ctx.bezierCurveTo(.52,.52,.52,.0,.02,.0)
      ctx.lineTo(-.2,0)
      ctx.bezierCurveTo(.58,.08,.58,-.54,-.38,-.45)
      ctx.moveTo(-.2,.43)
      ctx.lineTo(-.2,-.43)
      for(const s of [-1,1])for(const a of [-.12,.08]){
        ctx.moveTo(a,.43*s)
        ctx.lineTo(a,.66*s)
      }
      ctx.stroke()
      ctx.restore()
    }
  })
}

function discharge(random){
  return sheet(ctx=>{
    function line(path,width,level){
      ctx.beginPath()
      for(const [x,y] of path)ctx.lineTo(x,y)
      for(const [n,opacity] of [[8,.004],[4,.016],[2,.042],[1,.94]]){
        ctx.globalAlpha=level*opacity
        ctx.lineWidth=n*width
        ctx.stroke()
      }
    }
    ctx.strokeStyle='red'
    for(const s of [-1,1]){
      const path=[[8.19,3.92],[7.26,4.88],[6.71,4.49],[5.86,5.29],
        [5.33,4.86],[4.43,5.71],[3.71,5.18],[2.26,6.42]].map(([x,y])=>[s*x,y])
      if(s>0)path.reverse()
      const [x,y]=path.at(-1)
      line(path,.032,.89)
      line([[x-.48,y-.05*s],[x,y],[x-.08,y+.46*s]],.051,.93)
    }
    function fork(a,b,depth){
      let path=[a,b]
      for(let i=0;i<8-depth*2;i++){
        const next=[]
        for(let j=1;j<path.length;j++){
          const [x,y]=path[j-1],[u,v]=path[j],offset=(random()-.5)*.42
          next.push([x,y],[(u+x)*.5+(v-y)*offset,(v+y)*.5-(u-x)*offset])
        }
        path=[...next,b]
      }
      const weight=.48**depth
      line(path,.031*weight,weight)
      if(depth===2)return
      for(let i=0;i<(depth?3:9);i++){
        const [x,y]=path[1+Math.floor(random()*(path.length-2))]
        const span=(.45+random()*1.58)*weight
        fork([x,y],[x+(random()<.5?span:-span),y-(.4+random())*span],depth+1)
      }
    }
    ctx.strokeStyle='lime'
    fork([1.52,9.89],[-.44,.04],0)
    ctx.strokeStyle='blue'
    fork([2.16,9.89],[-.82,.04],0)
  })
}

const tint=`
  vec3 neon(float x){
    return mix(vec3(.018,1.,.058),vec3(1.32,.016,.012),smoothstep(-.5,.5,x));
  }
`

function wall(scene,uniforms,random){
  const curtain=new T.Mesh(new T.CylinderGeometry(8.5,8.5,21,128,1,true),
    new T.ShaderMaterial({
      uniforms:{...uniforms,rain:{value:binary(random)},chart:{value:discharge(random)}},
      side:T.BackSide,
      vertexShader:`
        varying vec3 p;
        void main(){
          p=(modelMatrix*vec4(position,1.)).xyz;
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`
        varying vec3 p;
        uniform sampler2D rain,chart,noiseMap;
        uniform float clock,flash,lead;
        ${tint}
        float vapor(vec2 q){
          vec2 a=vec2(clock*.041,-clock*.13);
          vec2 warp=texture2D(noiseMap,(q*1.6+a)/256.).rg-.5;
          q+=warp*.53;
          float f=texture2D(noiseMap,(q*1.24+a)/256.).g*.43;
          f+=texture2D(noiseMap,(q*3.13+a*1.45)/256.).r*.27;
          f+=texture2D(noiseMap,(q*7.65+a*3.2)/256.).b*.17;
          f+=texture2D(noiseMap,(q*16.1+a*5.)/256.).a*.09;
          f+=texture2D(noiseMap,(q*31.7+a*8.)/256.).r*.04;
          return pow(smoothstep(.32,.86,f),2.);
        }
        void main(){
          vec2 q=vec2(atan(p.x,-p.z)*8.5,p.y);
          vec2 uv=q*vec2(.05,.1)+vec2(.5,0.);
          vec3 color=neon(p.x);
          float brightness=(1.-lead*sign(p.x)*.17);
          float band=smoothstep(.3,3.5,p.y)*smoothstep(.36,2.4,abs(p.x));
          float digits=texture2D(rain,uv+vec2(0.,clock*.027)).r*.14;
          digits+=texture2D(rain,uv+vec2(0.,clock*.048)).g*.315;
          digits+=texture2D(rain,uv+vec2(0.,clock*.034)).b*.49;
          vec3 light=vec3(.00045,.00037,.00055)+color*digits*band*brightness;
          if(p.y<3.6){
            float veil=pow(1.-p.y/3.6,2.)*smoothstep(.05,2.7,abs(p.x));
            light+=color*veil*brightness*(.007+1.02*vapor(q));
          }
          if(abs(q.x)<9.8&&q.y<9.87){
            vec3 ink=texture2D(chart,uv).rgb;
            float chartLevel=.36+.69*(1.-smoothstep(.58,2.27,clock));
            light+=color*ink.r*chartLevel*brightness;
            float bolt=mix(ink.g,ink.b,step(.5,fract(clock*.13)));
            float start=.24*(1.-smoothstep(.24,1.3,clock));
            light+=(start+flash)*(bolt*vec3(12.,2.4,1.89)+vec3(.072,.007,.005)*exp(-abs(p.x)*1.54));
          }
          gl_FragColor=vec4(light,1.);
        }`
    }))
  curtain.position.y=10.49
  scene.add(curtain)
}

function wetMirror(scene,uniforms,mobile){
  const width=mobile?576:960
  const mirror=new Reflector(new T.PlaneGeometry(45,45),{
    textureWidth:width,textureHeight:width*9/16,multisample:0,
    shader:{
      name:'Eclipse • rainwater',
      uniforms:Reflector.ReflectorShader.uniforms,
      vertexShader:`
        uniform mat4 textureMatrix;
        varying vec4 reflected;
        varying vec3 p;
        void main(){
          p=(modelMatrix*vec4(position,1.)).xyz;
          reflected=textureMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`
        varying vec4 reflected;
        varying vec3 p;
        uniform sampler2D tDiffuse,noiseMap;
        uniform float clock,flash;
        uniform vec4 feet[8],ripples[8];
        uniform vec2 torso[2];
        uniform vec3 strike;
        ${tint}
        void main(){
          vec2 q=p.xz;
          float ambient=1.;
          for(int i=0;i<2;i++){
            vec2 under=(q-torso[i])*vec2(.49,.92);
            ambient*=1.-.62*exp(-dot(under,under));
          }
          float shade=1.;
          float rings=0.;
          for(int i=0;i<8;i++){
            // Cloven hooves have a narrower sole than the five-toed paws.
            vec2 dif=(q-feet[i].xy)*(i<4?vec2(2.28,2.71):vec2(1.91,1.74));
            float penumbra=exp(-.57*dot(dif,dif));
            shade*=1.-feet[i].z*penumbra*(.39+.61*smoothstep(.28,.86,penumbra));
            float age=clock-ripples[i].z;
            if(age<1.){
              float crest=length(q-ripples[i].xy)-.29-1.53*age;
              rings+=cos(crest*44.)*exp(-30.*crest*crest)*(1.-age)*ripples[i].w;
            }
          }
          vec2 wave=texture2D(noiseMap,(q*vec2(3.1,16.)+clock*.28)/256.).rg-.5;
          vec2 grain=texture2D(noiseMap,(q*vec2(14.,65.)-clock*.37)/256.).ba-.5;
          vec2 uv=reflected.xy/reflected.w;
          float facing=abs(normalize(cameraPosition-p).y);
          float grazing=1.-smoothstep(.055,.42,facing);
          // Preserve the silhouette where sole and reflected sole meet.
          // Distant reflections break up across the moving water.
          float rough=.07+.93*shade*shade;
          vec2 distortion=wave*vec2(.006,.014)+grain*vec2(.009,.034)+rings*vec2(.004,.024);
          uv+=distortion*rough*(.65+.45*grazing);
          vec3 ref=texture2D(tDiffuse,uv).rgb*.44;
          vec2 smear=vec2(.0019,.005)*(.65+1.72*abs(grain.y))*rough;
          ref+=.28*(texture2D(tDiffuse,uv-smear).rgb+texture2D(tDiffuse,uv+smear).rgb);
          float reflectivity=(.092+.29*grazing)*(1.+rough*(.7*grain.x+.32*wave.x));
          vec3 color=neon(p.x);
          vec3 light=color*(.0028+.017*grazing*(.5+wave.y));
          // The scene's low strip lights have no visible geometry. Their
          // elongated glints need to follow the eye and break up in the water.
          vec2 ray=q-cameraPosition.xz;
          vec2 box=q+ray*(.53/max(cameraPosition.y,.1));
          vec2 flecks=texture2D(noiseMap,(q*vec2(12.,24.)+clock*.4)/256.,-1.55).rg-.5;
          float sx=abs(box.x+box.y*ray.x/max(.1,-ray.y)+.68*flecks.x+.32*wave.x);
          float rail=min(abs(sx-.48),min(abs(sx-3.53),abs(sx-6.46)));
          float glint=exp(-rail*rail*7.-.049*box.y*box.y)*(.29+1.24*flecks.y+.36*wave.x);
          light+=color*max(0.,glint)*(.31+.47*grazing)*smoothstep(.015,.38,abs(p.x));
          light+=color*max(0.,rings)*(.13+.2*grain.x);
          light+=flash*vec3(1.25,.37,.14)*exp(-length(q-strike.xz)*1.66);
          gl_FragColor=vec4(light*shade*ambient+ref*reflectivity*(.59+.41*shade),1.);
        }`
    }
  })
  Object.assign(mirror.material.uniforms,uniforms)
  mirror.rotation.x=-Math.PI/2
  // Some mobile WebGL 2 implementations lack floating point color targets.
  const render=mirror.onBeforeRender
  mirror.onBeforeRender=function(renderer,...args){
    if(!renderer.extensions.has('EXT_color_buffer_float'))mirror.getRenderTarget().texture.type=T.UnsignedByteType
    mirror.onBeforeRender=render
    render.call(this,renderer,...args)
  }
  scene.add(mirror)
}

export function eclipseArena(scene,mobile){
  let seed=71247
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const noise=new T.DataTexture(Uint8Array.from({length:256*256*4},()=>random()*256),256,256)
  noise.wrapS=noise.wrapT=T.RepeatWrapping
  noise.magFilter=T.LinearFilter
  noise.minFilter=T.LinearMipmapLinearFilter
  noise.generateMipmaps=true
  noise.needsUpdate=true
  const anchors=Array.from({length:8},()=>new T.Vector4(0,0,0,1))
  const ripples=Array.from({length:8},()=>new T.Vector4(0,0,-1,0))
  const torso=[new T.Vector2(),new T.Vector2()]
  const uniforms={
    clock:{value:0},flash:{value:0},lead:{value:0},feet:{value:anchors},
    ripples:{value:ripples},torso:{value:torso},
    strike:{value:new T.Vector3()},noiseMap:{value:noise}
  }
  wall(scene,uniforms,random)
  wetMirror(scene,uniforms,mobile)
  let previous=-1
  return ({time,impact,point,feet,lead})=>{
    uniforms.clock.value=time
    uniforms.lead.value=lead
    uniforms.flash.value=Math.max(0,impact-.12)
    if(point)uniforms.strike.value.copy(point)
    const dt=time-previous
    torso[0].set(0,0)
    torso[1].set(0,0)
    for(let i=0;i<8;i++){
      // cast() returns the four bull controls followed by the four bear controls.
      // Matrix translations are the ankle pivots, not the centers of the soles.
      const a=anchors[i],foot=feet[i],bull=i<4
      const x=foot.x+(bull?.065:-.092),gap=foot.y-(bull?.217:.208)
      const weight=1-T.MathUtils.smoothstep(gap,.006,.22)
      const center=torso[bull?0:1]
      center.x+=foot.x*.25
      center.y+=foot.z*.25
      // Water stays at the landing spot, including while the next stride starts.
      if(previous<0||dt<0||dt>.25)ripples[i].set(0,0,-1,0)
      else if(dt>0&&gap<.02&&a.w>=.02){
        const power=Math.min(1.32,.46+.43*(a.w-gap)/dt)
        ripples[i].set(x,foot.z,time,power)
      }
      a.set(x,foot.z,weight,gap)
    }
    previous=time
  }
}
