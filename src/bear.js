import * as T from 'three'
import {collapseBear} from './bearDown.js'

const {smoothstep:ease,lerp,clamp}=T.MathUtils
// Contact frames sampled from the middle claw of the Blender takes (24 fps).
// Uppercuts first touch on the way up, before the arm reaches full extension.
const contacts={Left:18,Right:21,Uppercut:19,Slam:32.65,Swipe:24}

export function createBear(scene,{scene:model,animations}){
  const root=new T.Group()
  scene.add(root)
  root.add(model)
  model.scale.setScalar(.585)
  const mixer=new T.AnimationMixer(model)
  const clips={}
  for(const clip of animations){
    const action=mixer.clipAction(clip)
    action.setLoop(T.LoopOnce,1)
    action.clampWhenFinished=true
    clips[clip.name]=action
  }
  function play(name,frame,weight=1){
    const action=clips[name]
    action.reset().play()
    action.paused=true
    action.time=clamp(frame/24,0,action.getClip().duration)
    action.setEffectiveWeight(weight)
  }
  function marker(bone,x,y,z){
    const point=new T.Object3D()
    point.position.set(x,y,z)
    model.getObjectByName(bone).add(point)
    return point
  }
  const left=marker('ForepawToe3L',.171,.578,-.085)
  const right=marker('ForepawToe3R',.032,.638,-.163)
  const feet=[marker('ForepawL',.244,.808,-.391),marker('ForepawR',.013,.369,-.383),
    marker('HindpawL',.194,.491,-.300),marker('HindpawR',.052,.465,-.348)]
  const guard=marker('Chest',-.53,-.455,-1.19)
  const emitter=marker('Head',.096,1.813,-.537)
  const spine=model.getObjectByName('Spine'),head=model.getObjectByName('Head')
  const actor={root,feet,guard,emitter,left,right,attack:left,pose,upright:0}

  function pose(t,m){
    // Absolute sampling also restores all local tracks before applying recoil.
    // No advancing mixer clock during a pause, seek or repeated render.
    mixer.stopAllAction()
    const {age,first,move,parry,dodge,final,winner,comboFrame,hand}=m
    let upright=1,down=0
    actor.attack=hand==='R'?right:left
    function guardPose(weight=1){
      play('Guard',t*24%66,weight)
    }
    function stroke(name,dt,pre,post){
      const frame=contacts[name],end=clips[name].getClip().duration*24
      const f=dt<0?frame*(1+dt/pre):lerp(frame,end,dt/post)
      const weight=ease(dt,-pre,-pre+.11)*(final&&winner?1:1-ease(dt,post-.12,post))
      if(weight>0)play(name,f,weight)
      if(weight<1)guardPose(1-weight)
    }
    if(final&&winner&&age>=.54){
      const elapsed=age-.54
      if(winner===-1){
        // Drive up with the victory call, then hold the open-armed pose.
        play('Roar',elapsed<1.1?elapsed*20:22+7.5*(elapsed-1.1))
      }else{
        play('Drop',elapsed*50)
        upright=1-ease(elapsed,.09,.61)
        down=ease(elapsed,.84,1.56)
      }
    }else if(t<.68){
      play('Rise',45*t/.68)
      upright=ease(t,.12,.52)
    }else if(move==='Swipe'){
      if(age<-.92){
        const weight=ease(age,-1.91,-1.79)
        play('Drop',42*(age+1.91)/.99,weight)
        if(weight<1)guardPose(1-weight)
        upright=1-ease(age,-1.78,-1.17)
      }else if(age<.61){
        play('Swipe',age<0?24*(1+age/.92):24+47*age/.61)
        upright=0
      }else{
        const weight=1-ease(age,1.24,1.36)
        play('Rise',45*(age-.61)/.75,weight)
        if(weight<1)guardPose(1-weight)
        upright=ease(age,.73,1.19)
      }
    }else if(parry){
      // Hold the horn in the near paw, then lift both paws for the hammer blow.
      const lift=ease(first,.42,.77)
      const weight=(t<2?1:ease(first,-.64,-.54))*(1-ease(age,.66,.79))
      if(lift<1)play('Left',18*(1+Math.min(0,first)/(t<2?.38:.62)),(1-lift)*weight)
      if(lift>0)play('Slam',age<0?32.65*(1+age/.71):32.65+40.35*age/.79,lift*weight)
      if(weight<1)guardPose(1-weight)
    }else if(dodge){
      stroke('Left',first,.61,.62)
    }else if(move==='Combo'){
      const weight=ease(comboFrame,0,3)*(1-ease(comboFrame,88,93))
      if(weight>0)play('Combo',comboFrame,weight)
      if(weight<1)guardPose(1-weight)
    }else if(move){
      stroke(move,age,move==='Slam'?.83:.69,final&&winner?.54:.76)
    }else guardPose()
    mixer.update(0)
    if(down)collapseBear(model,down)
    const recoil=m.hurt*(1-down)
    spine.rotateX(.15*recoil)
    head.rotateX(.19*recoil-.11*m.pulse)
    // A short bound transfers the weight between the wide four-point stance
    // and the tucked upright stance. Lift only while the hind feet advance.
    model.position.x=-1.54*upright
    model.position.y=(final?.57:.78)*upright*(1-upright)
    actor.upright=upright
  }
  return actor
}
