import * as T from 'three'
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js'
import {makeSky} from './sky.js'
import {createArena} from './arena.js'
import {createFleet} from './fleet.js'
import {ImprovedNoise} from 'three/addons/math/ImprovedNoise.js'
import {createFighter} from './rig.js'
import {createBear} from './bear.js'

export function compositor(renderer,mobile){
  // Linear HDR through the light pass, then a five-stop bloom pyramid.
  const type=renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType
  const target=new T.WebGLRenderTarget(1,1,{type,samples:mobile?0:4})
  const levels=Array.from({length:5},()=>new T.WebGLRenderTarget(1,1,{type,depthBuffer:false}))
  function pass(uniforms,code){
    return new FullScreenQuad(new T.ShaderMaterial({uniforms,depthTest:false,depthWrite:false,
      vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:'varying vec2 v;uniform sampler2D source;'+code}))
  }
  const blur={source:{value:null},stepUV:{value:new T.Vector2()},threshold:{value:false}}
  const down=pass(blur,`
    uniform vec2 stepUV;
    uniform bool threshold;
    void main(){
      vec2 a=stepUV,b=vec2(a.x,-a.y);
      vec3 c=texture2D(source,v).rgb*4.;
      c+=texture2D(source,v+a).rgb+texture2D(source,v-a).rgb;
      c+=texture2D(source,v+b).rgb+texture2D(source,v-b).rgb;
      c*=.125;
      if(threshold)c*=smoothstep(.61,1.57,max(c.r,max(c.g,c.b)));
      gl_FragColor=vec4(c,1.);
    }`)
  const resolve=pass({source:{value:target.texture},layers:{value:levels.map(l=>l.texture)}},`
    uniform sampler2D layers[5];
    void main(){
      vec3 a=texture2D(source,v).rgb;
      vec3 light=texture2D(layers[0],v).rgb*.10+texture2D(layers[1],v).rgb*.15+
        texture2D(layers[2],v).rgb*.19+texture2D(layers[3],v).rgb*.24+texture2D(layers[4],v).rgb*.34;
      vec3 c=(a+light*.38)*.82;
      c*=1.-.92*dot(v-.5,v-.5);
      c=clamp(c*(2.51*c+.03)/(c*(2.43*c+.59)+.14),0.,1.);
      float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))-.5;
      gl_FragColor=vec4(pow(c,vec3(.4545))+dither/255.,1.);
    }`)
  return {
    size(w,h){
      renderer.setSize(w,h,false)
      target.setSize(w,h)
      levels.forEach((t,i)=>t.setSize(Math.ceil(w/(2<<i)),Math.ceil(h/(2<<i))))
    },
    render(scene,camera){
      renderer.setRenderTarget(target)
      renderer.render(scene,camera)
      let src=target
      for(const dest of levels){
        blur.threshold.value=src===target
        blur.source.value=src.texture
        blur.stepUV.value.set(1.4/src.width,1.4/src.height)
        renderer.setRenderTarget(dest)
        down.render(renderer)
        src=dest
      }
      renderer.setRenderTarget(null)
      resolve.render(renderer)
    }
  }
}

function asteroidBelt(scene){
  const field=new T.Group(),noise=new ImprovedNoise(),matrix=new T.Object3D(),p=new T.Vector3()
  const material=new T.MeshStandardMaterial({color:4539226,metalness:.42,roughness:.79,flatShading:true})
  let seed=74123
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223)>>>0)/4294967296
  for(let i=0;i<4;i++){
    const g=new T.IcosahedronGeometry(1,i===0?3:1)
    const pos=g.attributes.position
    for(let j=0;j<pos.count;j++){
      p.fromBufferAttribute(pos,j)
      p.multiplyScalar(.8+.36*noise.noise(i+p.x*2,p.y*2,p.z*2))
      pos.setXYZ(j,p.x,p.y,p.z)
    }
    g.computeVertexNormals()
    const group=new T.InstancedMesh(g,material,i===0?14:42)
    for(let j=0;j<group.count;j++){
      const x=(random()-.5)*52,z=-(random()*22+8.5)
      const r=(.07+random()**4*(i===0?1.33:.37))*(Math.abs(x)<6?.42:1)
      matrix.position.set(x,1.2+.12*x+random()*4.7-2.35,z)
      matrix.rotation.set(random()*6,random()*6,random()*6)
      matrix.scale.set(r,r*(.43+.48*random()),r*.81)
      matrix.updateMatrix()
      group.setMatrixAt(j,matrix.matrix)
    }
    field.add(group)
  }
  scene.add(field)
  return t=>{
    field.rotation.z=.066*Math.sin(t*.087)
    field.position.x=Math.sin(t*.135)*.85
  }
}

function lightArena(renderer,scene,mobile){
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  scene.add(new T.HemisphereLight(13227263,6046839,1.06))
  const sun=new T.DirectionalLight(16773861,3.26)
  sun.position.set(2,7,4)
  sun.castShadow=true
  sun.shadow.normalBias=.018
  sun.shadow.bias=-.00032
  sun.shadow.mapSize.setScalar(mobile?1024:2048)
  Object.assign(sun.shadow.camera,{left:-6,right:6,bottom:-5,top:5,near:.3,far:21})
  sun.shadow.camera.updateProjectionMatrix()
  const rim=new T.DirectionalLight(10800895,3.2)
  rim.position.set(-.4,4,-2.6)
  const flash=new T.PointLight(16762484,0,6)
  scene.add(sun,rim,flash)
  for(const s of [-1,1]){
    const lamp=new T.PointLight(s<0?1179552:16722997,42,8)
    lamp.position.set(s*5.4,2.4,-1.85)
    scene.add(lamp)
  }
  return flash
}

export function stage(canvas,bearAsset){
  const renderer=new T.WebGLRenderer({canvas,powerPreference:'high-performance'})
  const scene=new T.Scene()
  const mobile=matchMedia('(pointer:coarse)').matches
  const camera=new T.PerspectiveCamera(33,16/9,.08,260)
  const screen=canvas.parentElement
  let pointer=null,dragged=false,orbit=0,dolly=0,lastFrame=0
  screen.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0)return
    pointer={id:e.pointerId,x:e.clientX,y:e.clientY}
    dragged=false
    screen.setPointerCapture(e.pointerId)
  })
  screen.addEventListener('pointermove',e=>{
    if(e.pointerId!==pointer?.id)return
    const x=e.clientX-pointer.x,y=e.clientY-pointer.y
    if(Math.hypot(x,y)>6)dragged=true
    if(dragged){
      orbit=T.MathUtils.clamp(x*3.3/screen.clientWidth,-1.23,1.23)
      dolly=T.MathUtils.clamp(-y*.43/screen.clientHeight,-.157,.143)
    }
  })
  screen.addEventListener('lostpointercapture',e=>{
    if(e.pointerId===pointer?.id)pointer=null
  })
  const post=compositor(renderer,mobile)
  makeSky(renderer,scene,mobile)
  scene.backgroundIntensity=.82
  const bull=createFighter(scene,true),bear=createBear(scene,bearAsset)
  const arena=createArena(scene,mobile,[...bull.feet,...bear.feet])
  const fleet=createFleet(scene,mobile),belt=asteroidBelt(scene),flash=lightArena(renderer,scene,mobile)
  const focus=new T.Vector3()
  function resize(){
    const w=canvas.clientWidth||innerWidth,h=canvas.clientHeight||innerHeight
    const d=Math.min(devicePixelRatio,2,Math.sqrt((mobile?1.45e6:3.4e6)/(w*h)))
    post.size(Math.round(w*d),Math.round(h*d))
    camera.aspect=w/h
  }
  resize()
  window.addEventListener('resize',resize)
  function render(t,lead,impact,zoom,yaw,shake,point,celebrate,overhead){
    arena(t,lead,impact)
    fleet(t,lead,impact)
    belt(t)
    flash.position.copy(point)
    flash.intensity=impact*21
    const now=performance.now()
    if(!pointer){
      const decay=Math.exp(-.006*(now-lastFrame))
      orbit*=decay
      dolly*=decay
    }
    lastFrame=now
    yaw=T.MathUtils.clamp(yaw+orbit,-.91,.91)
    const height=Math.max(6.5,11.76/camera.aspect)/(zoom+dolly-.085*Math.abs(orbit))
    const distance=11.8
    camera.fov=T.MathUtils.radToDeg(2*Math.atan(height/(2*distance)))
    camera.updateProjectionMatrix()
    focus.set(lead*.106+shake,1.52+.59*bear.upright+shake*.55+.09*celebrate,0)
    camera.position.set(Math.sin(yaw)*distance,2.69+.174*Math.sin(t*.51)-.25*celebrate+3.2*overhead,Math.cos(yaw)*distance)
    camera.lookAt(focus)
    post.render(scene,camera)
  }
  return {bull,bear,scene,render,dragged:()=>dragged,
    moving:()=>!!pointer||Math.abs(orbit)+Math.abs(dolly)>.0004}
}
