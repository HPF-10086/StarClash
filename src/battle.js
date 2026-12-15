import {MathUtils,Vector3} from 'three'
import {stage} from './stage.js'
import {createEffects} from './effects.js'

const {smoothstep:ease}=MathUtils
const envelope=(x,a,b,c,d)=>ease(x,a,b)*(1-ease(x,c,d))
const contacts=[2.1,4.7,6.42,9.12,11.3,13.05,16.4,19.1,21.02,22.68,25.83,28.3,31.6,
  33.28,35,37.65,40,42.3,44.9,46.8,48.46,50.24,52.6,54.2,55.83,57.53,60]

// Two exchanges use one continuous four-hit take. Keep the original price
// sampling indices outside these windows, including all three beam duels.
const exchanges=[]
for(let index=0;index<contacts.length;index++){
  const at=contacts[index]
  if(index===8||index===23){
    const times=[at,at+.52,at+1.02,contacts[++index]].map(value=>Math.round(value*1000)/1000)
    const frames=[13,28,41.8,65]
    const kinds=['claw','claw','uppercut','slam']
    times.forEach((time,i)=>{
      const pre=i?(time-times[i-1])/2:.68
      const post=i===3?.79:(times[i+1]-time)/2
      const from=i?(frames[i-1]+frames[i])/2:0
      const to=i===3?93:(frames[i]+frames[i+1])/2
      exchanges.push({index,at:time,pre,post,combo:{from,frame:frames[i],to,hand:i%2?'R':'L',kind:kinds[i]}})
    })
  }else exchanges.push({index,at,pre:.8,post:index===3?1.36:.79})
}

// These longer openings have room for an exchange before the main strike.
// Both motions share a clock, so the defender can counter before full recovery.
const counters=new Map([[2.1,'bind'],[4.7,'dodge'],[19.1,'dodge'],[28.3,'bind'],
  [37.65,'dodge'],[44.9,'bind']])

function attacker(match,index,windAt){
  if(index%5===0||index===contacts.length-1)return 0
  // Lock the initiative to the price action already known at wind-up.
  const at=windAt*1000
  const quotes=match.samples
  let i=quotes.length-1
  while(i>0&&quotes[i].ms>at)i--
  let j=i
  while(j>0&&quotes[j].ms>at-1800)j--
  const move=quotes[i].cents-quotes[j].cents
  const edge=quotes[i].cents-match.open
  const signal=move+.16*edge
  return index%4===2?-Math.sign(edge||1):Math.sign(signal||1)
}

// Contact freezes the actors briefly. Quotes and the 60 s settlement clock
// always use real elapsed time, including during this visual pause.
function motionTime(dt,hold){
  if(dt<0)return dt
  return Math.max(0,dt-hold)+hold*ease(dt,hold+.12,.77)
}
function aim(bull,bear,side,a,b,low){
  const left=low?bull.shin:side<0?bull.guard:bull.attack
  const right=side>0?bear.guard:bear.attack
  left.getWorldPosition(a)
  right.getWorldPosition(b)
}

export function battle(canvas,audio,bearAsset){
  const ring=stage(canvas,bearAsset)
  return animateFight(ring,createEffects(ring.scene,ring.bull,ring.bear),audio)
}

export function animateFight(ring,effects,audio){
  const point=new Vector3(),a=new Vector3(),b=new Vector3()
  let previous=-1,lead=0,activeMatch,landed=-1,correction
  function draw(match,t){
    if(match!==activeMatch){previous=-1;lead=0;landed=-1;correction=null;activeMatch=match}
    const delta=t-previous
    lead+=(Math.tanh(145*(match.price/match.open-1))-lead)*(1-Math.exp(-delta*5))
    const step=exchanges.findIndex((e,i)=>t<e.at+e.post||i===exchanges.length-1)
    const {index,at,pre,post,combo}=exchanges[step],dt=t-at
    const final=index===contacts.length-1
    const low=index===3
    const ranged=index===6||index===12||index===22
    const opener=counters.get(at)
    const parry=opener==='bind',dodge=opener==='dodge'
    const windAt=at-(opener?.56:ranged?1.29:final?1.21:pre)
    const side=parry||combo||low?-1:dodge?1:attacker(match,index,windAt)
    const move=ranged?null:parry?'Slam':dodge?'Left':combo?'Combo':low?'Swipe':side>0?null:
      index===5||index===20?'Uppercut':index===10?'Left':index===16?'Slam':index%2||final?'Right':'Left'
    const hand=combo?.hand??(move==='Right'?'R':'L')
    const kind=combo?combo.kind:dodge?'uppercut':ranged?'beam':!side?'clash':side===1?(index%2?'ram':'uppercut'):
      move==='Slam'?'slam':move==='Uppercut'?'uppercut':'claw'
    const heavy=['clash','slam','uppercut'].includes(kind)
    const gap=parry?1.04:.72
    const start=Math.round((at-gap)*1000)/1000
    const winner=match.winner==='bull'?1:match.winner==='bear'?-1:0
    const power=final?1.48:heavy?1.19:.91+.085*(index%3)
    const strike=final?winner:side
    function poseAt(t){
      const dt=t-at
      const first=parry?motionTime(t-start,.066):t-start
      const elapsed=parry&&dt<0?first-gap:motionTime(dt,final?.112:combo?.041:ranged?.046:heavy?.077:.052)
      const time=at+elapsed
      const beat=combo?elapsed/(dt<0?pre:motionTime(post,.041)):0
      const comboFrame=combo?combo.frame+beat*(beat<0?combo.frame-combo.from:combo.to-combo.frame):0
      const age=combo?.79*beat:elapsed
      const opening=!!opener&&age<-.295
      const cock=opener?envelope(first,-.67,-.28,-.24,-.034):0
      const bind=parry?envelope(first,-.314,0,.408,.768):0
      const press=parry?envelope(first,0,.31,.46,.84):0
      const sweep=dodge?envelope(first,-.3,0,.02,.48):0
      const duck=dodge?envelope(first,-.25,-.035,.249,.56):0
      const pulse=ranged?ease(age,index===22?-1.56:-2.38,-1.09)*(1-ease(age,.012,.713)):0
      const beam=pulse*ease(age,-1.23,-.82)*(1-ease(age,.012,.142))
      const duel=index===10?envelope(age,-2.27,-1.64,-1.16,-.43):0
      const wind=ranged?.48*pulse:envelope(age,opener?-.58:final?-1.28:-.785,-.342,-.342,-.066)
      const acceleration=ease(age,heavy?-.333:-.263,0)
      const hit=ranged?0:acceleration*acceleration*(1-ease(age,.029,.549))
      const recoil=ease(age,0,combo?.27:.118)*(1-ease(age,combo?.33:.181,.705))
      const settle=final&&winner?ease(age,.16,1.22):0
      const rise=settle*ease(age,.55,1.47)
      const roar=rise*(1-.68*ease(age,2.41,3.35))+.21*settle*ease(age,3.38,4.36)
      const fall=final?ease(age,.167,.818)-.084*ease(age,.818,.996)+.084*ease(age,.996,1.23):0
      const caught=parry&&first>=0&&opening
      const impact=caught?.78*Math.exp(-(t-start)*13):dt<0?.174*beam:Math.exp(-dt*11.8)*power
      function drive(beast,s){
        const attack=!ranged&&(side===s||!side)
        const charge=wind*(attack||ranged?1:.215)+cock*(parry||s<0?1:.1)
        const lunge=(attack?hit:0)+bind+(s<0?sweep:0)
        const thrown=s<0&&side===1&&kind==='uppercut'
        const hurt=thrown?envelope(age,0,.143,.441,.71):recoil*(strike===s?0:strike===0?.66:combo?.71:1)
        const brace=!attack&&!ranged?wind*(1-duck):0
        const win=winner===s?rise:0
        const down=winner===-s?fall:0
        const heaveUp=low&&s>0?envelope(age,-.43,-.08,.06,.54):
          attack&&heavy?ease(age,-.01,.103)*(1-ease(age,.111,.51)):
          s>0&&kind==='uppercut'?recoil:0
        // A rising horn launches the shoulders, a descending paw buckles the knees.
        const flight=MathUtils.clamp(age/.445,0,1)
        const launch=thrown?4*flight*(1-flight):0
        const crush=s>0&&kind==='slam'?envelope(age,0,.133,.236,.55):0
        const landing=thrown?envelope(age,.39,.492,.495,.692):0
        const knockback=thrown?68*envelope(age,0,.445,.464,.743):52*hurt
        const push=side===0?(s===1?8:27):s===1?101:0
        const contest=bind*(s>0?0:-7)+press*(s>0?-26:26)
        const stepIn=combo&&s<0?92*envelope(comboFrame,0,10,72,93):0
        const travel=s*(-24*charge-66*pulse+push*(attack?hit:0)+stepIn-knockback+14*win-27*down+contest
          +(s<0?114*sweep:-13*duck))
        beast.root.position.set(-s*2.874+travel/145+lead*.106,
          .012*hurt+.287*launch,.062*Math.sin(time*2.45+s)-.12*lunge+(s>0?-.302*duck:.18*sweep))
        beast.root.rotation.y=-s*(.034*Math.sin(1.63*time+s)+.103*hurt+.075*win-.081*pulse+.09*press)
        const state={wind:charge,hit:lunge,hurt,win,roar:winner===s?roar:0,down,pulse,heaveUp,kind,age,attack,travel,
          cock,bind,press,brace,duck:s>0?duck*(1-.37*wind):0,sweep:s<0?sweep:0,launch,crush:crush+.51*landing}
        if(s<0){
          Object.assign(state,{first,parry,dodge,move,hand,comboFrame,final,winner})
          beast.root.rotation.y+=.21+.48*win-(low?.98*envelope(age,-.48,0,.05,.54):move==='Slam'?.43*hit:0)
          if(final&&down){
            beast.root.position.z*=1-down
            beast.root.rotation.y=MathUtils.lerp(beast.root.rotation.y,.26,down)
          }
          if(combo)beast.root.rotation.y-=.23*envelope(comboFrame,32,41,44,53)
        }
        beast.pose(time,state)
        return state
      }
      const ox=drive(ring.bull,1)
      drive(ring.bear,-1)
      return {ox,first,opening,cock,bind,pulse,beam,duel,age,elapsed,time,wind,hit,recoil,settle,caught,impact}
    }

    // Measure the contact pose once. Following the moving claw after impact
    // would drag the other fighter's head and pull both feet across the floor.
    function measure(ox,time,target){
      aim(ring.bull,ring.bear,target,a,b,low)
      for(let i=0;!low&&i<3&&Math.abs(b.y-a.y)>.006;i++){
        ox.aimY=(ox.aimY||0)+(target<0?204:146)*MathUtils.clamp(b.y-a.y,-.72,.72)
        ring.bull.pose(time,ox)
        aim(ring.bull,ring.bear,target,a,b,low)
      }
      return {step,dx:b.x-a.x,dz:b.z-a.z,neck:ox.aimY||0}
    }
    if(!ranged&&t>=windAt&&correction?.step!==step){
      correction=measure(poseAt(at).ox,at,side)
    }
    const {ox,first,opening,cock,bind,pulse,beam,duel,age,elapsed,time,wind,hit,recoil,settle,caught,impact}=poseAt(t)
    const target=bind>0?0:side
    // Approach only after the previous grip has released completely.
    const approach=parry?.768-gap:low?-.49:-.37
    const reach=combo?envelope(age,-.74,0,0,.73):envelope(age,approach,0,.02,.54)
    if(bind>0||(!ranged&&reach>0&&correction?.step===step)){
      const weight=bind>0?bind*bind:target===1?hit:reach
      const {dx,dz,neck}=bind>0?measure(ox,time,target):correction
      const share=target===0?.5:target>0?1:0
      ring.bull.root.position.x+=dx*weight*share
      ring.bull.root.position.z+=dz*weight*share
      ox.travel+=145*dx*weight*share
      ox.aimY=neck*weight
      ring.bull.pose(time,ox)
      ring.bear.root.position.x-=dx*weight*(1-share)
      ring.bear.root.position.z-=dz*weight*(1-share)
    }
    const event=2*step+(opening?0:1)
    const eventAge=opening?first:elapsed
    if(landed!==event){
      if(ranged)point.set(lead*.78+.132*Math.sin(14*time)+side*ease(age,-.17,.11)*.71,1.741+.061*Math.sin(14*time),.65)
      else{
        aim(ring.bull,ring.bear,target,a,b,low)
        point.lerpVectors(a,b,.5)
      }
      if(eventAge>=0)landed=event
    }
    ring.bull.illuminate(point,impact)
    const trail=!ranged?envelope(age,-.337,-.085,.054,.296):0
    const swing=opener?envelope(first,-.349,-.072,.055,.268):0
    effects(time,{age:eventAge,side:opening?0:strike,power:opening?.74:power,
      point,wind:wind+cock,final,ranged,pulse,beam,kind:opening?opener:kind,miss:opening&&dodge,
      double:move==='Slam'&&!opening,
      bullSwing:(parry?swing:0)+(side>=0?trail:0),bearSwing:swing+(side<=0?trail:0)})
    const cue=strike===1?'bull':strike===-1?'bear':'draw'
    if(opener){
      if(previous<start-.59&&first>=-.59&&first<-.14)audio.windup(parry?'bull':'bear',start-t)
      if(previous<start&&t>=start&&first<.24)audio.strike(parry?'draw':'bear',.78,opener)
    }
    if(previous<windAt&&t>=windAt&&age<-.15)audio.windup(cue,at-t)
    if(previous<at&&age>=0&&age<.51){
      audio.strike(cue,power,kind)
      if(final)audio.finish(cue)
    }
    previous=t
    const close=opener?envelope(first,-.56,.03,gap+.1,gap+.72):0
    const orbit=.047*Math.sin(time*.72)+.052*Math.sin(time*.339)+.081*pulse*Math.sin(age*2.6)+.146*duel
      +close*(parry?.19:-.16)-(low?.29*envelope(age,-1.35,-.22,.23,1.1):0)
    const yaw=MathUtils.lerp(orbit,winner*(.108-.067*Math.cos(1.07*age)),settle)
    const accent=combo?.36:1
    const zoom=.965+.012*Math.sin(time*1.067)+accent*(.052*hit-.052*wind-.098*recoil)-.088*settle-.108*pulse+duel*.214
    const kick=caught?Math.sin((t-start)*42)*impact:dt<0?0:Math.sin(dt*42)*impact
    const overhead=low?envelope(age,-1.36,-.09,.24,1.25):0
    ring.render(t,lead,impact,zoom+.026*kick+close*.077,yaw,.072*kick,point,settle,overhead)
    return lead
  }
  draw.dragged=ring.dragged
  draw.moving=ring.moving
  return draw
}
