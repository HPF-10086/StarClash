import * as T from 'three'
import {compositor} from './stage.js'
import {cast} from './eclipseModels.js'
import {eclipseArena} from './eclipseArena.js'

const {clamp,lerp,smoothstep,radToDeg}=T.MathUtils
// Each shot is a baked 3D performance. Both short exchanges start and end
// at the long take's last pose, which also begins both reaction clips.
const moves={
  grapple:[1,240,[
    [55,-2.1,.05,.69,'step'],[81,.35,1.84,-1.17,'clash'],[109,.4,1.51,-1.15,'grind'],
    [146,.67,2.23,-1.14,'uppercut'],[161,2.69,.04,.87,'step'],
    [196,.14,1.73,1.12,'claw'],[211,1.33,.04,.87,'step']]],
  bull:[473,592,[[511,.5,1.73,-1.11,'ram'],[527,.71,2.26,-1.15,'uppercut'],[540,2.89,.04,-.87,'step']]],
  bear:[593,712,[[626,.04,1.71,1.26,'claw'],[643,1.17,.04,.87,'step'],
    [667,0,1.92,-1.17,'slam'],[677,-.15,1.32,-.9,'grind'],[690,1.08,.04,-.87,'step']]],
  bullWins:[241,356,[[241,.08,1.4,0,'ram'],[262,1.9,.07,.77,'step']]],
  bearWins:[357,472,[[357,.08,1.4,0,'slam'],[378,-1.9,.07,.77,'step']]],
  draw:[224,240,[[224,0,1.55,0,'clash']]]
}
const schedule=[0,10,15,20,24,32,37,42,46.5,51.5,56,60,64.8]
const opposite=side=>side==='bull'?'bear':'bull'
function initiative(match,seconds){
  const sample=ms=>{
    for(let j=match.samples.length-1;j>=0;j--)if(match.samples[j].ms<=ms)return match.samples[j].cents
    return match.open
  }
  const now=sample(seconds*1000)
  return now-sample(seconds*1000-2100)+.16*(now-match.open)>=0?'bull':'bear'
}
export function performanceAt(match,time){
  const index=time>=60?11:schedule.findIndex(v=>time<v)-1
  const start=schedule[index],duration=schedule[index+1]-start
  let move
  if(index===11)move=match.winner==='draw'?'draw':match.winner+'Wins'
  else if(index===0||index===4)move='grapple'
  else if([2,6,9].includes(index))move=opposite(initiative(match,schedule[index-1]))
  else move=initiative(match,start)
  const [from,to,hits]=moves[move]
  const progress=clamp((time-start)/duration,0,1)
  const bridge=(index===4||move==='draw') ? .38 : 0
  const span=duration-bridge
  const blend=bridge?smoothstep(time-start,0,bridge):1
  const frame=Math.min(to,from+Math.max(0,time-start-bridge)*(to-from+1)/span)
  return {index,progress,move,frame,blend,events:hits.map(([f,x,y,z,kind])=>({
    at:start+bridge+(f-from)*span/(to-from+1),x,y,z,kind
  }))}
}

function sparks(scene){
  const count=102
  const points=new T.BufferGeometry()
  const positions=new T.BufferAttribute(new Float32Array(count*6),3)
  const colors=new T.BufferAttribute(new Float32Array(count*6),3)
  points.setAttribute('position',positions)
  points.setAttribute('color',colors)
  const lines=new T.LineSegments(points,new T.LineBasicMaterial({vertexColors:true,
    transparent:true,blending:T.AdditiveBlending,depthWrite:false}))
  lines.frustumCulled=false
  scene.add(lines)
  return (p,age,water)=>{
    lines.visible=age>=0&&age<.58
    if(!lines.visible)return
    for(let i=0;i<count;i++){
      const a=i*2.39996,s=.25+.75*Math.abs(Math.cos(7.162*i))
      const vx=Math.sin(a)*s*(water?1.69:5.06),vz=Math.cos(a)*s*(water?1.92:3.21)
      const vy=water?1+s*2.7:Math.sin(i*7.31)*5
      const fade=Math.max(0,1-age/(.24+s*.34))
      for(let j=0;j<2;j++){
        const t=Math.max(0,age-(1-j)*(water?.012:.026)*s)
        const y=p.y+vy*t-8*t*t
        positions.setXYZ(2*i+j,p.x+vx*t,Math.max(.012,y),p.z+vz*t)
        const q=(y>0?fade:0)*(j?1:.21)
        colors.setXYZ(2*i+j,q*(water?1.6:7),q*(water?2.3:2),q*(water?2.6:.22))
      }
    }
    colors.needsUpdate=positions.needsUpdate=true
  }
}

function orbitControls(screen){
  let pointer,dragged=false,angle=0,lift=0,last=0
  screen.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0)return
    pointer={id:e.pointerId,x:e.clientX,y:e.clientY}
    dragged=false
    screen.setPointerCapture(e.pointerId)
  })
  screen.addEventListener('pointermove',e=>{
    if(pointer?.id!==e.pointerId)return
    const x=e.clientX-pointer.x,y=e.clientY-pointer.y
    if(Math.hypot(x,y)<6&&!dragged)return
    dragged=true
    angle=clamp(x*3.3/screen.clientWidth,-1.13,1.13)
    lift=clamp(-y*1.25/screen.clientHeight,-.15,.66)
  })
  screen.addEventListener('lostpointercapture',e=>{if(e.pointerId===pointer?.id)pointer=null})
  return {dragged:()=>dragged,moving:()=>!!pointer||Math.abs(angle)+Math.abs(lift)>.0004,
    update(camera,focus){
      const now=performance.now()
      if(!pointer){
        const k=Math.exp(-.005*(now-last))
        angle*=k
        lift*=k
      }
      last=now
      const delta=camera.position.sub(focus)
      const sphere=new T.Spherical().setFromVector3(delta)
      sphere.theta+=angle
      sphere.phi=clamp(sphere.phi-lift,.28,1.64)
      camera.position.setFromSpherical(sphere).add(focus)
      camera.position.y=Math.max(.23,camera.position.y)
    }}
}

export function eclipseFight(canvas,audio,cache){
  const renderer=new T.WebGLRenderer({canvas,powerPreference:'high-performance'})
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(33,16/9,.06,160)
  const mobile=matchMedia('(pointer:coarse)').matches
  const post=compositor(renderer,mobile),orbit=orbitControls(canvas.parentElement)
  const point=new T.Vector3(),focus=new T.Vector3(),flash={value:new T.Vector4(0,0,0,0)}
  const actors=cast(scene,cache,flash)
  const arena=eclipseArena(scene,mobile),spray=sparks(scene)
  function resize(){
    const w=canvas.clientWidth||innerWidth,h=canvas.clientHeight||innerHeight
    const d=Math.min(devicePixelRatio,2,Math.sqrt((mobile?1.32e6:2.35e6)/(w*h)))
    post.size(Math.round(w*d),Math.round(h*d))
    camera.aspect=w/h
  }
  resize()
  window.addEventListener('resize',resize)
  function direct(t,shot,impact,age){
    const {frame,index,progress:u,move}=shot
    const shake=impact*Math.sin(age*61)
    let fov
    if(index===0){
      // The Blender camera track uses a 36 mm horizontal sensor. Never blend
      // across a cut, even if the display refreshes between source frames.
      const i=Math.floor(frame)-1,off=i*7
      const blend=[43,65,97,132,166,185,240].includes(i+1)?0:frame-i-1
      const read=j=>lerp(actors.camera[off+j],actors.camera[off+j+(blend?7:0)],blend)
      camera.position.set(read(0),read(1),read(2))
      focus.set(read(3),read(4),read(5)).multiplyScalar(-Math.hypot(read(0),read(2))).add(camera.position)
      // Keep faces clear of the price panel on the three close lenses.
      const scrape=frame>=44&&frame<66
      const roar=frame>=167&&frame<186
      const lock=frame>=98&&frame<133
      const margin=roar?1.25:scrape?1.23:lock?1.27:1
      focus.y-=scrape ? .105 : roar ? .06 : lock ? .065 : 0
      fov=2*Math.atan(18*margin/(camera.aspect*read(6)))
    }else{
      const winner=move==='bullWins'?-1:move==='bearWins'?1:0
      const ending=index===11
      const pitch=ending?0:Math.sin(u*Math.PI)
      const left=move==='bull'?-1:1
      const swing=(index%2?1:-1)*Math.cos(u*Math.PI)
      const angle=ending?winner*.12*u:.29*swing+.23*left*pitch
      const dist=ending?13.6-u*.54:13.48-(index%3===0?4.98:3.41)*pitch
      camera.position.set(Math.sin(angle)*dist,1.28+pitch*(index%2?2.65:.1)+shake*.084,Math.cos(angle)*dist)
      focus.set((ending?.36*winner*u:-.31*left*pitch)+shake*.04,1.56+.1*winner*winner+.095*Math.sin(t*2.05),0)
      fov=2*Math.atan(.51/camera.aspect)
    }
    orbit.update(camera,focus)
    camera.lookAt(focus)
    camera.fov=radToDeg(fov)
    camera.updateProjectionMatrix()
  }
  let previous=-1,lead=0,lastMatch
  function draw(match,t){
    if(match!==lastMatch){lastMatch=match;previous=-1;lead=0}
    lead+=(Math.tanh(145*(match.price/match.open-1))-lead)*(1-Math.exp(-(t-previous)*5))
    const shot=performanceAt(match,t)
    actors.pose(shot.frame,shot.blend)
    let age=1,impact=0,water=false
    for(const {at,x,y,z,kind} of shot.events){
      const elapsed=t-at
      const side=kind==='ram'||kind==='uppercut'?'bull':kind==='slam'||kind==='claw'?'bear':'draw'
      const power=kind==='step'?.53:kind==='grind'?.37:shot.index===11?1.42:1.12
      if(previous<at-.48&&elapsed>=-.48&&elapsed<-.12&&power>=1)audio.windup(side,at-t)
      if(elapsed<0)continue
      if(previous<at&&elapsed<.29){
        audio.strike(side,power,kind==='step'?'slam':kind)
        if(shot.index===11&&at===shot.events[0].at)audio.finish(match.winner)
      }
      point.set(x,y,z)
      age=elapsed
      water=kind==='step'
      impact=power*Math.exp(-elapsed*13)
    }
    flash.value.set(point.x,point.y,point.z,impact)
    spray(point,age,water)
    arena({time:t,impact,point,feet:actors.feet,lead})
    direct(t,shot,impact,age)
    post.render(scene,camera)
    previous=t
    return lead
  }
  draw.dragged=orbit.dragged
  draw.moving=orbit.moving
  return draw
}
