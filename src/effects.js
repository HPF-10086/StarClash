import * as T from 'three'

const V=T.Vector3,PI=Math.PI
const {clamp,smoothstep}=T.MathUtils
const green=new T.Color(.05,2.35,.07),red=new T.Color(3.36,.019,.009),gold=new T.Color(4.7,2.04,.48)

function hazeMap(){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=192
  const ctx=canvas.getContext('2d')
  const g=ctx.createRadialGradient(96,96,0,96,96,96)
  for(const [u,a] of [[0,1],[.14,.78],[.42,.32],[.8,.032],[1,0]])g.addColorStop(u,'rgba(255,255,255,'+a+')')
  ctx.fillStyle=g;ctx.fillRect(0,0,192,192)
  return new T.CanvasTexture(canvas)
}

function embers(scene,rand){
  const xyz=[],seeds=[]
  for(let i=0;i<460;i++){
    const side=i%2?1:-1
    xyz.push(side*(1.65+4.1*rand()),rand(),-4.5+6.5*rand())
    seeds.push(rand(),rand(),rand())
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('seed',new T.Float32BufferAttribute(seeds,3))
  const clock={value:0}
  const flecks=new T.Points(g,new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,uniforms:{clock},
    vertexShader:`
      attribute vec3 seed;
      varying vec3 tint;
      uniform float clock;
      void main(){
        float life=fract(position.y+clock*(.13+seed.y*.38));
        vec3 p=position;
        p.y=.03+life*(1.4+seed.x*3.8);
        p.x+=.27*sin(5.*life+seed.z*40.)-sign(p.x)*life*.53;
        tint=mix(vec3(.05,1.8,.09),vec3(2.4,.067,.017),step(0.,p.x));
        tint*=sin(life*3.14159)*(.06+seed.z*seed.z);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize=2.+6.*seed.x;
      }`,
    fragmentShader:`
      varying vec3 tint;
      void main(){
        float d=length(gl_PointCoord-.5);
        gl_FragColor=vec4(tint,exp(-d*d*78.)+.16*exp(-d*d*16.));
      }`
  }))
  flecks.frustumCulled=false
  scene.add(flecks)
  return t=>clock.value=t
}

// The ribbon is anchored to a bone at one end and the contested point
// at the other. Both endpoints move independently throughout the attack.
function plasma(scene,emitter,tint,glow){
  const light=glow()
  light.material.color.copy(tint)
  const u={from:{value:new V()},to:{value:new V()},hue:{value:tint},age:{value:0},gain:{value:0}}
  const ray=new T.Mesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
    uniforms:u,
    vertexShader:`
      uniform vec3 from,to;
      varying vec2 p;
      void main(){
        p=vec2(uv.x,uv.y*2.-1.);
        vec3 delta=to-from;
        vec3 vertical=normalize(vec3(-delta.y,delta.x,0.));
        vec3 pos=from+p.x*delta+vertical*p.y*.81;
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
      }`,
    fragmentShader:`
      varying vec2 p;
      uniform float age,gain;
      uniform vec3 hue;
      void main(){
        float x=p.x;
        float w=sin(x*15.-age*36.);
        float swirl=x*12.-age*17.;
        float ripple=sin(x*65.-age*29.)+.5*cos(x*131.+age*49.);
        float y=p.y-.039*w-.016*ripple;
        float fall=sin(3.14159*x);
        float d=abs(y)/(.99+.13*w+.13*sin(x*30.-age*51.));
        float core=exp(-d*19.);
        float outer=exp(-d*5.4);
        float threads=0.;
        for(int i=0;i<4;i++){
          float f=float(i);
          float v=y+(.37+.021*f)*fall*sin(swirl+1.57*f)+.031*sin(x*97.+f*1.74+age*26.);
          threads+=exp(-abs(v)*114.);
        }
        float hot=exp(-distance(p,vec2(1.,0.))*12.);
        vec3 flare=hue*(outer*.64+core*.81+1.02*threads+hot*.65)+vec3(1.,.92,.75)*(core*1.45+hot);
        gl_FragColor=vec4(flare,gain*(1.-smoothstep(.68,.98,abs(p.y))));
      }`
  }))
  ray.frustumCulled=false
  scene.add(ray)
  return (t,act)=>{
    const {pulse,beam,point}=act
    ray.visible=beam>.001
    light.visible=pulse>.001
    if(!light.visible)return
    emitter.getWorldPosition(u.from.value)
    light.position.copy(u.from.value)
    light.scale.setScalar((1.22+.12*Math.cos(t*23))*pulse)
    light.material.opacity=pulse*1.09
    u.to.value.copy(point)
    u.age.value=t
    u.gain.value=beam
  }
}

// Solve falling and bouncing from the contact clock, so the pieces stop with
// the actors during hit stop and follow the same path at any frame rate.
function splinters(scene,rand){
  const shards=Array.from({length:12},()=>({
    x:rand()*7-3.5,y:rand()*6.8-2.1,z:rand()*6-2.3,
    spin:rand()*27+10,size:.032+.061*rand(),life:.52+.23*rand()
  }))
  const geometry=new T.OctahedronGeometry(1)
  const p=geometry.attributes.position
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    p.setXYZ(i,x*.49+y*.2,y>0?1.24*y:y*.76,z*.17+Math.abs(x)*.08)
  }
  geometry.computeVertexNormals()
  const mat=new T.ShaderMaterial({
    uniforms:{heat:{value:0},tint:{value:new T.Color()}},
    vertexShader:`
      varying vec3 N;
      void main(){
        N=normalMatrix*mat3(instanceMatrix)*normal;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 N;
      uniform vec3 tint;
      uniform float heat;
      void main(){
        vec3 r=reflect(vec3(0.,0.,-1.),normalize(N));
        float glint=exp(-abs(r.y-.55)*10.);
        vec3 steel=vec3(.036,.042,.051)+vec3(1.76,1.68,1.54)*glint;
        gl_FragColor=vec4(steel+tint*(.03+.08*abs(r.x))+vec3(1.7,.54,.13)*heat,1.);
      }`
  })
  const flakes=new T.InstancedMesh(geometry,mat,shards.length)
  flakes.instanceMatrix.setUsage(T.DynamicDrawUsage)
  flakes.frustumCulled=false
  scene.add(flakes)
  const piece=new T.Object3D()
  return ({age,point,power,side,ranged,miss},lift)=>{
    flakes.visible=!miss&&!ranged&&age>=0&&age<.75
    if(!flakes.visible)return
    mat.uniforms.heat.value=Math.exp(-age*10)
    mat.uniforms.tint.value.copy(side>0?red:side<0?green:gold)
    let count=0
    for(const {x,y,z,spin,size,life} of shards){
      if(age>=life)continue
      const vy=y+lift*2.5
      const radius=1.26*size
      const h=Math.max(0,point.y-radius)
      const speed=Math.sqrt(vy*vy+40*h)
      const fall=(vy+speed)/20
      const bounce=clamp(age-fall,0,.029*speed)
      const flight=Math.min(age,fall)+.46*bounce
      const height=bounce>0?bounce*(.29*speed-10*bounce):h+age*(vy-10*age)
      piece.position.set(point.x+(x+side*2.4)*flight*power,radius+Math.max(0,height),point.z+z*flight)
      piece.rotation.set(spin*flight,y+spin*flight*.73,x+z*flight*4)
      piece.scale.setScalar(size*(1-smoothstep(age,life-.14,life)))
      piece.updateMatrix()
      flakes.setMatrixAt(count++,piece.matrix)
    }
    flakes.count=count
    flakes.instanceMatrix.needsUpdate=true
  }
}

// Trace the moving joint in world space. A dodge therefore leaves its streak
// where the paw actually passed, even if the opponent is already elsewhere.
function swingTrail(scene,marker,tint,claw){
  const steps=24,strip=new T.PlaneGeometry(1,1,1,steps)
  const pos=strip.attributes.position.setUsage(T.DynamicDrawUsage)
  const intensity={value:0}
  const ribbon=new T.Mesh(strip,new T.ShaderMaterial({
    side:T.DoubleSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{gain:intensity,hue:{value:tint},claw:{value:claw}},
    vertexShader:`
      varying vec2 p;
      void main(){
        p=vec2(1.-uv.y,uv.x*2.-1.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 p;
      uniform float gain;
      uniform vec3 hue;
      uniform bool claw;
      void main(){
        float d=abs(p.y);
        float line=exp(-d*7.);
        if(claw)line+=.76*exp(-abs(d-.58)*9.);
        vec3 ink=hue*(line+.12*(1.-d))+vec3(1.,.94,.85)*line*line;
        gl_FragColor=vec4(ink,gain*smoothstep(0.,.88,p.x));
      }`
  }))
  ribbon.frustumCulled=false
  scene.add(ribbon)
  const pool=Array.from({length:32},()=>new V()),times=[],points=[]
  const arc=new T.CatmullRomCurve3(points),a=new V(),b=new V()
  return (t,gain=0)=>{
    if(gain<=.001||t<times.at(-1)){
      ribbon.visible=false
      while(points.length)pool.push(points.pop())
      times.length=0
      if(gain<=.001)return
    }
    intensity.value=gain
    if(t===times.at(-1))return
    while(!pool.length||times[0]<t-.145){
      pool.push(points.shift())
      times.shift()
    }
    points.push(marker.getWorldPosition(pool.pop()))
    times.push(t)
    ribbon.visible=points.length>=2
    if(!ribbon.visible)return
    a.copy(points[0])
    for(let i=0;i<=steps;i++){
      const u=i/steps
      if(i<steps){
        if(points.length===2)b.lerpVectors(points[0],points[1],(i+1)/steps)
        else arc.getPoint((i+1)/steps,b)
      }
      const dx=b.x-a.x,dy=b.y-a.y
      const w=(claw?.169:.11)*(.26+.74*Math.sin(PI*u))/Math.max(.001,Math.hypot(dx,dy))
      pos.setXYZ(i*2,a.x-dy*w,a.y+dx*w,a.z)
      pos.setXYZ(i*2+1,a.x+dy*w,a.y-dx*w,a.z)
      a.copy(b)
    }
    pos.needsUpdate=true
  }
}

function groundWave(scene,rand){
  const u={radius:{value:0},gain:{value:0},hue:{value:new T.Color()}}
  const front=new T.Mesh(new T.CircleGeometry(5.5,48),new T.ShaderMaterial({
    uniforms:u,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 p;
      void main(){
        p=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 p;
      uniform float radius,gain;
      uniform vec3 hue;
      void main(){
        float noise=sin(p.x*15.+3.*p.y)*cos(9.*p.y)+.45*sin(p.y*37.-p.x*11.);
        float d=length(p)-radius+.055*noise;
        float crest=exp(-abs(d)*16.)+.24*exp(-abs(d+.29)*13.);
        vec3 light=hue*(.2*exp(-abs(d)*4.)+.74*crest)+vec3(.39,.52,.69)*crest;
        gl_FragColor=vec4(light,gain*(.64+.32*noise));
      }`
  }))
  front.rotation.x=-PI/2
  scene.add(front)
  // Each chip lifts only when the front reaches its radius, then follows a
  // ballistic arc. Time is relative to this strike, independent of frame rate.
  const chips=Array.from({length:46},(_,i)=>{
    const a=2*PI*(i+rand())/46
    return {x:Math.cos(a),z:Math.sin(a),r:.32+rand()*2.54,size:.027+.077*rand(),
      spin:rand()*23-11,vy:1.85+2.46*rand()}
  })
  const stones=new T.InstancedMesh(new T.IcosahedronGeometry(1),
    new T.MeshStandardMaterial({color:0x454855,flatShading:true,roughness:.64,metalness:.38}),chips.length)
  stones.frustumCulled=false
  stones.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(stones)
  const piece=new T.Object3D()
  return ({age,side,point,final,kind,miss},color)=>{
    const heavy=final||kind==='slam'||kind==='uppercut'||kind==='clash'
    const t=age-.026
    front.visible=stones.visible=heavy&&!miss&&t>=0&&t<.72
    if(!stones.visible)return
    const speed=final?11:9
    front.visible=t<.475
    front.position.set(point.x,.036,point.z)
    u.radius.value=speed*t
    u.gain.value=(final?1.5:.94)*(1-smoothstep(t,.15,.475))
    u.hue.value.copy(color)
    let count=0
    for(const {x,z,r,size,spin,vy} of chips){
      const flight=t-r/speed
      const h=flight*(vy*(final?1.21:1)-13*flight)
      if(h<=0)continue
      const d=r+flight*(.44+size*6)
      piece.position.set(point.x+x*d+side*flight*.6,h+size*.28,point.z+z*d)
      piece.rotation.set(spin*flight,z+spin*flight,x+r)
      piece.scale.set(1,.59,.84).multiplyScalar(size*smoothstep(h,0,.054))
      piece.updateMatrix()
      stones.setMatrixAt(count++,piece.matrix)
    }
    stones.count=count
    stones.instanceMatrix.needsUpdate=true
  }
}

export function createEffects(scene,bull,bear){
  let seed=74123
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223)>>>0)/4294967296
  const dust=embers(scene,rand)
  const map=hazeMap()
  const contacts=[bull,bear].map(hero=>{
    const contact=new T.Mesh(new T.PlaneGeometry(4.6,2.6),new T.MeshBasicMaterial({
      color:0x00010a,transparent:true,opacity:.96,map,depthWrite:false
    }))
    contact.rotation.x=-PI/2
    hero.root.add(contact)
    return contact
  })
  function glow(){
    const light=new T.Sprite(new T.SpriteMaterial({
      map,blending:T.AdditiveBlending,transparent:true,depthWrite:false
    }))
    scene.add(light)
    return light
  }
  const core=glow(),beam=glow(),aura=[glow(),glow()]
  const discharge=[plasma(scene,bull.emitter,green,glow),plasma(scene,bear.emitter,red,glow)]
  const debris=splinters(scene,rand),shock=groundWave(scene,rand)
  const horn=swingTrail(scene,bull.attack,green,false)
  const left=swingTrail(scene,bear.left,red,true),right=swingTrail(scene,bear.right,red,true)
  const trails=Array.from({length:64},()=>{
    const theta=rand()*2*PI
    return {v:new V(Math.cos(theta),Math.sin(theta)+.24,rand()*1.8-.74).multiplyScalar(3+rand()**2*12),life:.14+.34*rand(),hot:rand()}
  })
  const geom=new T.BufferGeometry()
  const pos=new T.BufferAttribute(new Float32Array(trails.length*6),3)
  const colors=new T.BufferAttribute(new Float32Array(trails.length*6),3)
  geom.setAttribute('position',pos)
  geom.setAttribute('color',colors)
  const rays=new T.LineSegments(geom,new T.LineBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
  rays.frustumCulled=false
  scene.add(rays)
  const color=new T.Color(),beamColor=new T.Color(),v=new V()
  return (t,act)=>{
    const {age,side,power,point,wind,kind,ranged,beam:flux}=act
    for(const stream of discharge)stream(t,act)
    dust(t)
    color.copy(side===0?gold:side>0?green:red)
    for(let i=0;i<2;i++){
      const lamp=aura[i]
      contacts[i].position.y=.017-contacts[i].parent.position.y
      lamp.material.color.copy(i===0?green:red)
      lamp.position.copy((i===0?bull:bear).root.position)
      lamp.position.setY(1.14).setZ(-1.33)
      lamp.scale.set(6,4.9,1)
      lamp.material.opacity=.18+(side===0||side===(i===0?1:-1)?.41*wind:0)
    }
    const lift=kind==='uppercut'?1.2:kind==='slam'?-1:kind==='claw'?-.45:0
    debris(act,lift)
    shock(act,color)
    horn(t,act.bullSwing)
    left(t,act.double||bear.attack===bear.left?act.bearSwing:0)
    right(t,act.double||bear.attack===bear.right?act.bearSwing:0)
    const hit=age>=0
    rays.visible=!act.miss&&((hit&&age<.48)||flux>0)
    core.visible=beam.visible=!act.miss&&((hit&&age<.24)||flux>0)
    if(core.visible){
      core.position.copy(point)
      if(hit)core.position.z+=.11
      beam.position.copy(core.position)
      const light=hit?Math.exp(-age*23)*power:flux
      core.scale.setScalar(hit?.83*power+age:1.28+.118*Math.sin(t*38))
      core.material.color.copy(hit?color:gold).lerp(gold,.56)
      core.material.opacity=light*(hit?1.11:.68)
      beam.scale.set(hit?2.38*power:5.36,hit?.066:.075,1)
      beam.material.rotation=hit?.53*lift*side:0
      beam.material.color.copy(gold)
      beam.material.opacity=light*(hit?.8:.56)
    }
    if(!rays.visible)return
    rays.position.copy(point)
    for(let i=0;i<trails.length;i++){
      const {v:direction,life,hot}=trails[i]
      const localAge=hit?age:(t+i*.372)%life
      const bright=clamp(1-localAge/life,0,1)
      beamColor.copy(hit?color:direction.x<0?green:red).lerp(gold,hot).multiplyScalar(bright*power*(hit?1.29:flux))
      for(let j=0;j<2;j++){
        const sec=Math.max(0,localAge+.009+.018*hot-j*.03*bright)*(hit?1:.58)
        v.copy(direction)
        if(hit&&!ranged){
          v.x+=side*4.8
          v.y+=lift*5.3
        }
        v.multiplyScalar(sec/(1+sec*1.6)*power)
        v.y-=9.8*sec*sec
        pos.setXYZ(i*2+j,v.x,Math.max(-point.y,v.y),v.z)
        const k=j===0&&v.y>=-point.y?1:0
        colors.setXYZ(i*2+j,beamColor.r*k,beamColor.g*k,beamColor.b*k)
      }
    }
    pos.needsUpdate=colors.needsUpdate=true
  }
}
