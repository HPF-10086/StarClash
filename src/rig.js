import * as T from 'three'
import {enamel} from './sculpt.js'
import {anatomy,bullFrame,bearFrame} from './anatomy.js'
import {legs} from './legs.js'

const unit=941/6.5
export function createFighter(scene,bull){
  const frame=bull?bullFrame:bearFrame
  const root=new T.Group(),rig=new T.Group()
  rig.scale.setScalar(1/unit)
  root.add(rig)
  scene.add(root)
  const mat=enamel(bull)
  const {trunk,nape,head,jaw,whip,emitter,guard,horn}=anatomy(rig,frame,mat,bull)
  const stance=legs(rig,trunk,frame,mat,bull)
  const rest=trunk.position.clone(),neckX=nape.position.x,s=bull?1:-1
  function pose(t,m){
    const {wind,hit,hurt,win,roar,down,pulse,heaveUp,kind,age}=m
    const {duck=0,press=0,sweep=0,launch=0,crush=0,brace=0,bind=0}=m
    const breath=Math.sin(t*(bull?3.1:3.4)+(bull?0:1.7))*(1-.81*down)
    const tremor=roar*Math.sin(age*17.8)*.028
    const slam=kind==='slam'
    const rise=kind==='uppercut'
    const forward=s*(-wind*25+hit*(bull?48:39)-hurt*35+pulse*8+win*7+brace*9-duck*11)
    const lift=4*breath+wind*(slam&&!bull?32:-19)+hit*(bull?-5:6)-hurt*12+win*23+roar*11-down*(bull?96:117)+heaveUp*15
      -duck*31-crush*42-press*(bull?19:9)-brace*15+sweep*17
    trunk.position.copy(rest)
    trunk.position.x+=forward
    trunk.position.y+=lift
    trunk.rotation.set(.033*breath+wind*.036+hurt*.09+duck*.126-sweep*.14,s*(wind*.104+hit*(bull?.092:-.136)+.027*breath-sweep*.23),
      s*(.01*breath+wind*(slam&&!bull?.121:-.065)+hit*.054+hurt*.094+win*.112+roar*.061-down*(bull?.044:.086)
        +launch*.22-crush*.19-duck*.092-brace*.055))
    // A bear striking with its near arm draws the chin behind the wrist.
    if(!bull)nape.position.x=neckX+hit*24
    nape.rotation.set(.018*breath,s*(.044*Math.sin(t*2.6)*(1-down)-.059*wind+(bull?.218:.038)*hit),
      s*(.033*breath-(bull?.071:-.066)*wind+hit*(rise?.043:-.071)+.102*hurt+.376*win+.317*roar-down*(bull?.022:.154)+.119*heaveUp
        -.109*duck-.16*crush+.14*launch-press*(bull?.115:0)+(bull?(m.aimY||0)/254:.16*hit+.17*bind)))
    head.rotation.set(bull?.175+.033*breath+.142*duck:-.035*breath-.18*sweep,
      s*(-.077+.045*breath+.16*hurt-.128*win+2*tremor-.295*(1-hit)*(1-down)-.053*duck+.2*sweep),
      s*(.038*breath+wind*(bull?-.102:.14)+hit*(rise?.099:-.056)+.122*hurt+.191*win+.219*roar+tremor
        -(bull?-.017:.047)*down+.15*heaveUp-.048*duck-.133*crush+.126*launch+(bull?0:.09*bind)))
    if(jaw)jaw.rotation.z=.064*breath+.18*wind+.16*hit+.27*pulse+.096*win+.29*roar+2*tremor-.19*hurt-.45*down
    if(whip)whip.rotation.set(.24*Math.sin(t*3.2),.41*Math.sin(t*2.17)+wind*.3,-.18*breath+.28*hit-.15*hurt+1.73*down-.22*roar)
    stance.solve({...m,forward,offsetZ:root.position.z*unit,yaw:root.rotation.y})
    mat.uniforms.time.value=t
    mat.uniforms.charge.value=wind*.77+.49*pulse+.31*win+.33*roar
  }
  function illuminate(point,power){
    mat.uniforms.flash.value.copy(point)
    mat.uniforms.impact.value=power
  }
  return {root,pose,emitter,guard,shin:stance.shin,feet:stance.feet,attack:bull?horn:stance.contact,illuminate}
}
