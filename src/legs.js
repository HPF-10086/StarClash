import * as T from 'three'
import {joint,sculpt} from './sculpt.js'

const V=T.Vector3
const {min,max,sqrt,sin}=Math
const {lerp}=T.MathUtils
// Points are shoulder/hip, elbow/stifle, wrist/hock, with lateral separation.
const limbs={
  foreOx:[[486,447,102],[508,550,120],[677,653,120]],
  hindOx:[[239,455,87],[143,558,100],[110,651,107]],
  foreBear:[[1221,414,111],[1290,523,138],[1164,562,141]],
  hindBear:[[1410,453,89],[1469,544,109],[1541,653,117]]
}

function segment(a,b,radii,curve){
  return radii.map((r,i)=>{
    const f=i/(radii.length-1),k=sin(Math.PI*f)
    return [lerp(a[0],b[0],f)+k*curve,lerp(a[1],b[1],f),lerp(a[2],b[2],f),r,r*.91]
  })
}
function limbMesh(a,b,bull,front,upper){
  return ({loft,scales,oval,ruff})=>{
    const radii=upper?
      bull?[55,77,73,62,49,38]:[71,82,89,81,69,54]:
      bull?[37,42,35,27,26,27]:[53,63,60,58,51,41]
    const bulk=loft('fur',segment(a,b,radii,upper?13:front?-2:-9),{sides:32,groove:2.4})
    ruff(bulk,.06,.96,bull?320:730,bull?-.46:.47,bull?12:20)
    if(upper){
      oval('fur',a,radii[0],radii[0],radii[0])
      oval('fur',b,radii.at(-1),radii.at(-1),radii.at(-1)*.96)
    }else if(bull){
      scales(bulk,.23,.65,1,[-1.1,0,1.1],.67,.68,9,.11)
    }else if(front){
      scales(bulk,.04,.68,3,[-.87,-.07,.69],.46,.5,14,.24)
    }
  }
}

// Float the mantle on the scapula / hip. It glides with the joint without
// turning end-over-end with the upper limb on the backswing.
function mantle([x,y,z],bull,front){
  return ({loft,plate,ruff,oval})=>{
    const dir=bull?1:-1
    const scale=(front?1:.87)*(bull?1:1.11)
    const section=(u,v,r,w)=>[x+dir*u*scale,y+(v-u*.18)*scale,z,r*scale,w*scale]
    const cap=loft('fur',[
      section(-109,9,7,9),section(-81,3,49,43),section(-28,-2,78,68),
      section(21,-6,86,77),section(68,-6,63,58),section(91,9,7,8)
    ],{vertical:true,sides:38,groove:1.3})
    ruff(cap,.11,.95,bull?560:1080,-dir,bull?16:26)
    const edge=z>0?1:-1
    if(!bull&&front){
      oval('graphite',[x-63,y-12,z+edge*77],23,24,15)
      oval('chrome',[x-65,y-12,z+edge*86],18,18,9)
      oval('graphite',[x-65,y-12,z+edge*90],16,16,9)
      oval('core',[x-66,y-12,z+edge*95],12,12,9)
    }
    const count=front?(bull?3:4):(bull?2:3)
    for(let j=0;j<count;j++){
      const a=-1.12+(bull?.65:.48)*j
      const mid=edge>0?a:Math.PI-a
      plate(cap,.94-j*.035,mid,bull?-.55:-.52,edge*(bull?.54:.345),22-j*2,edge*.43)
      plate(cap,.68-j*.033,mid,bull?-.56:-.52,edge*(bull?.47:.36),25-j*1.7,edge*.39)
    }
  }
}
function hoof([x,y,z]){
  return ({loft})=>{
    const boot=(a,b,c,r,d)=>[x+a,y+b,z+c,r,d]
    loft('graphite',[boot(-3,-9,0,26,26),boot(0,0,0,32,29),boot(4,10,0,30,30)])
    for(const s of [1,-1]){
      loft('graphite',[boot(2,1,14*s,26,13),boot(9,15,16*s,32,14),boot(15,35,17*s,36,15),boot(15,39,17*s,36,15)])
      loft('graphite',[boot(15,34,17*s,36,15),boot(15,39,17*s,36,15)],{steps:2})
    }
  }
}
function paw([x,y,z],raised){
  return ({loft,ruff})=>{
    const palm=loft('fur',[[x-54,y+14,z,12,39],[x-26,y+5,z,32,56],[x,y,z,37,52],[x+33,y-5,z,17,37]])
    ruff(palm,.13,.9,380,1,12)
    for(let i=0;i<5;i++){
      const u=i-2,w=z+u*21
      const toe=x-43+5*u*u
      loft('fur',[[toe-17,y+14,w,10,11],[toe,y+9,w,19,15],[toe+23,y+6,w,13,12]],{sides:14,steps:9})
      loft('ivory',[[toe-6,y+5,w,8],[toe-17,y+10,w,7],
        [toe-27,y+24,w+u*2,5],[toe-30,y+(raised?43:36),w+u*3,.45]],{steps:17,sides:12,shade:.46})
    }
  }
}

function point(a,b){return new V(a[0]-b[0],b[1]-a[1],a[2]-b[2])}

export function legs(rig,trunk,frame,mat,bull){
  const {origin,chest}=frame
  const solvers=[],feet=[]
  let contact,shin
  for(const front of [true,false])for(const near of [true,false]){
    const type=front?(bull?'foreOx':'foreBear'):(bull?'hindOx':'hindBear')
    const axis=near?1:-1
    const [a,b,c]=limbs[type].map(([x,y,z])=>[x,y,z*axis])
    const upper=joint(rig,a,origin),lower=joint(rig,b,origin),foot=joint(rig,c,origin)
    const cap=joint(rig,a,origin)
    if(bull&&front&&near)shin=joint(foot,[c[0]-2,c[1]-30,c[2]-13],c)
    sculpt(cap,a,mat,mantle(a,bull,front))
    sculpt(upper,a,mat,limbMesh(a,b,bull,front,true))
    sculpt(lower,b,mat,limbMesh(b,c,bull,front,false))
    const sole=sculpt(foot,c,mat,bull?hoof(c):paw(c,front))
    const plant=bull?39:36
    feet.push(joint(foot,[c[0]+(bull?14:-31),c[1]+plant,c[2]],c))
    // Trim the curved hoof sweep and claw tips to the same contact plane.
    const vertices=sole.geometry.attributes.position
    for(let i=0;i<vertices.count;i++)if(vertices.getY(i)<-plant)vertices.setY(i,-plant)
    sole.geometry.computeVertexNormals()
    const raised=front&&(bull?!near:near)
    if(raised&&!bull)contact=joint(foot,[c[0]-70,c[1]+34,c[2]-14],c)
    const restA=point(a,chest),line1=point(b,a),line2=point(c,b)
    const len1=line1.length(),len2=line2.length()
    line1.normalize()
    line2.normalize()
    const delta=new V(),bend=new V(),target=new V()
    const neutralX=bull?(front?(near?642:484):(near?112:323)):(front?(near?1165:1043):(near?1540:1321))
    const sign=bull?1:-1
    solvers.push(m=>{
      const {wind,hit,hurt,forward,win,down,pulse,kind,age,attack,travel}=m
      const {bind=0,sweep=0,duck=0,launch=0,crush=0,press=0}=m
      const phase=near===front?0:.075
      const step=(from,to)=>T.MathUtils.smoothstep(age-phase,from,to)
      const advance=front?step(-.27,-.047)-step(.25,.63):step(-.226,.061)-step(.161,.522)
      const retreat=step(.024,.211)-step(.38,.705)
      const move=attack?advance:retreat
      let x=neutralX+sign*((attack?(front?88:134):-58)*move-32*pulse)-travel
      let y=plant+sin(Math.PI*move)*(front?34:22),z=c[2]
      // The trailing hind leg stays on the stone to resist the shove.
      if(front||!near){
        const reachIn=bind*(bull?.28:.26)+sweep
        x+=sign*(front?85:101)*reachIn
        y+=(front?21:15)*sin(Math.PI*(bind+sweep))
      }
      if(front)y+=launch*52
      let pitch=0
      if(raised){
        if(bull){
          x=419+forward-19*wind+104*hit+21*hurt
          y=67+wind*41+hit*49+hurt*24+24*pulse
          pitch=-.56+.25*wind-.41*hit
          // Catch weight on the other hoof when ducking or taking a blow.
          const support=max(duck,crush,press)
          x=lerp(x,544-travel,support)
          y=lerp(y,plant,support)
          pitch*=1-support
        }else{
          const slam=kind==='slam'
          const arc=slam?step(-.57,-.203)*(1-step(-.188,0)):0
          x=1105+forward+wind*24-hit*182+hurt*38-arc*72
          y=154+wind*(slam?121:76)+hit*(slam?127:103)-hurt*39+21*win-66*down+arc*176
          z-=hit*67-wind*31
          pitch=.133+wind*(slam?.42:.22)-hit*.38+hurt*.14
          y+=sweep*103+launch*75+(m.cock||0)*94
          z+=sweep*96+(m.cock||0)*49+arc*31
          pitch+=sweep*.38+press*.27-launch*.31
          y+=m.aimY||0
        }
      }
      // Both the raised and planted legs change support as the body settles.
      // A beaten bull folds its forelegs. The bear sprawls forward on its paws.
      const brace=win+down
      if(brace>0){
        const stand=bull?(front?(near?597:694):(near?123:286)):
          (front?(near?1126:994):(near?1551:1360))
        const prone=bull?(front?(near?517:609):(near?136:250)):
          (front?(near?1130:961):(near?1547:1415))
        x=lerp(x,win?stand:prone,brace)
        y=lerp(y,plant,brace)
        pitch*=1-brace
        z+=axis*(front?22:7)*brace
      }
      target.set(x-origin[0],y,z)
      if(!raised){
        // Undo the body's sideways shift without disturbing a planted foot.
        const cs=Math.cos(m.yaw),sn=Math.sin(m.yaw)
        const dx=target.x,dz=z-m.offsetZ
        target.set(dx*cs-dz*sn,y,dx*sn+dz*cs)
      }
      upper.position.copy(restA).applyQuaternion(trunk.quaternion).add(trunk.position)
      if(!near&&front&&!bull)upper.position.x-=37
      if(front&&!bull&&near)upper.position.x-=71*hit
      // Limit the stride before solving the elbow. At maximum extension the
      // foot must follow the torso rather than pull the hip out of its socket.
      const reach=len1+len2-2
      delta.subVectors(target,upper.position)
      if(!raised){
        const length=reach+(front?34:16)
        const span=sqrt(max(0,length*length-delta.y**2-delta.z**2))
        target.x=upper.position.x+T.MathUtils.clamp(delta.x,-span,span)
      }
      delta.subVectors(target,upper.position)
      const distance=delta.length()
      delta.normalize()
      if(distance>reach){
        const give=min(distance-reach,front?42:23)
        upper.position.addScaledVector(delta,give)
        target.copy(upper.position).addScaledVector(delta,reach)
      }
      const d=min(reach,max(Math.abs(len1-len2)+1,distance))
      const proj=(len1*len1-len2*len2+d*d)/(2*d)
      const height=sqrt(max(0,len1*len1-proj*proj))
      bend.set(delta.y*sign,-delta.x*sign,(.18+down*(front?1.17:1.31))*axis)
      bend.addScaledVector(delta,-bend.dot(delta)).normalize()
      lower.position.copy(upper.position).addScaledVector(delta,proj).addScaledVector(bend,height)
      foot.position.copy(target)
      cap.position.copy(upper.position)
      cap.quaternion.copy(trunk.quaternion)
      upper.quaternion.setFromUnitVectors(line1,delta.subVectors(lower.position,upper.position).normalize())
      lower.quaternion.setFromUnitVectors(line2,delta.subVectors(foot.position,lower.position).normalize())
      const yaw=bull?(front?.084:-.12):front?.54:.4
      foot.rotation.set(0,axis*yaw-(raised?0:m.yaw),pitch)
    })
  }
  return {contact,shin,feet,solve:m=>{for(const solve of solvers)solve(m)}}
}
