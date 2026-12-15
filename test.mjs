import assert from 'node:assert/strict'
import {Scene,Vector3} from 'three'
import {gunzipSync} from 'node:zlib'
import {performanceAt} from './src/eclipseFight.js'
import {cast as eclipseCast} from './src/eclipseModels.js'
import {animateFight} from './src/battle.js'
import {createFighter} from './src/rig.js'
import {readFile} from 'node:fs/promises'
import {loadBearAsset} from './src/bearAsset.js'
import {createBear} from './src/bear.js'
import {demoRound,duration,openMatch} from './src/market.js'

const open=7500000
assert.equal(duration,60000)
for(const [delta,winner] of [[1,'bull'],[-1,'bear'],[0,'draw']]){
  const match=openMatch(open)
  match.quote(59999,open-delta*100)
  assert.equal(match.winner,null)
  match.quote(60000,open+delta)
  assert.equal(match.winner,winner)
  assert.throws(()=>match.quote(60000,open),RangeError)
  assert.equal(match.price,open+delta)
}

const checked=openMatch(open)
checked.quote(400,open+1)
for(const price of [0,-1,NaN,1.2,Infinity,Number.MAX_SAFE_INTEGER+1]){
  assert.throws(()=>openMatch(price),RangeError)
  assert.throws(()=>checked.quote(500,price),RangeError)
}
for(const time of [-1,399,400,60001,NaN,Infinity]){
  assert.throws(()=>checked.quote(time,open),RangeError)
}
assert.equal(checked.samples.length,2)
assert.equal(checked.price,open+1)
assert.throws(()=>demoRound(open).select('unknown'),RangeError)

// With the same input stream, dropped frames cannot change any quote.
for(const [roll,winner] of [[.2,'bear'],[.5,'draw'],[.8,'bull']]){
  const fine=demoRound(open,'auto',()=>roll)
  const coarse=demoRound(open,'auto',()=>roll)
  for(let t=0;t<60000;t+=17)fine.advance(t)
  assert.equal(fine.advance(59999).winner,null)
  assert.equal(fine.advance(60000).winner,winner)
  assert.deepEqual(coarse.advance(64000).samples,fine.match.samples)
  assert.equal(coarse.match.samples.at(-1).ms,60000)
}

for(const [at,before,after] of [[30000,'bull','bear'],[59999,'bear','bull']]){
  const round=demoRound(open,before,()=>.5)
  const history=structuredClone(round.advance(at).samples)
  round.select(after)
  assert.equal(round.advance(at).price,history.at(-1).cents)
  const result=round.advance(60000)
  assert.deepEqual(result.samples.slice(0,history.length),history)
  assert.equal(result.winner,after)
  assert.equal(result.price>open?'bull':result.price<open?'bear':'draw',after)
  const next=demoRound(result.price)
  assert.deepEqual(next.match.samples,[{ms:0,cents:result.price}])
  assert.equal(next.match.winner,null)
}

console.log('Market tests passed')

// Probe actual joint positions without a renderer. The opening catch, miss
// and counters must work for either settlement, even across dropped frames.
const asset=await loadBearAsset(await readFile('BearStudio/V5/Final/Bear-V5.glb'))
const scene=new Scene(),bull=createFighter(scene,true),bear=createBear(scene,asset)
const world=joint=>joint.getWorldPosition(new Vector3())
const touching=(a,b)=>assert.ok(world(a).distanceTo(world(b))<.055,'contact markers separated')
const grounded=actor=>actor.feet.some(f=>Math.abs(world(f).y)<.02)
const head=asset.scene.getObjectByName('Head')
const eye=asset.scene.getObjectByName('GazeL')
const eyeScale=eye.scale.clone()
assert.ok(asset.scene.getObjectByProperty('isSkinnedMesh',true))
assert.equal(bear.left.parent.name,'ForepawToe3L')
assert.equal(bear.right.parent.name,'ForepawToe3R')
for(const result of ['bear','bull']){
  const engine=demoRound(open,result,()=>.5)
  let action,flash
  const sounds=[]
  const draw=animateFight({bull,bear,render(t,lead,light){flash=light}},
    (t,a)=>{action=a},{windup(){},strike(s,p,k){sounds.push(k)},finish(s){sounds.push(s)}})
  const sample=t=>draw(engine.advance(Math.round(t*1000)),t)
  sample(0)
  const crouched=world(head).y
  assert.ok(eye.scale.distanceTo(eyeScale)<.001,'restore eyes after a defeat')
  sample(.9)
  assert.ok(world(head).y>crouched+1.5,'rise on the hind legs')
  assert.ok(grounded(bull)&&grounded(bear))
  sample(1.08)
  touching(bull.attack,bear.attack)
  const firstSpark=action.point.clone()
  sample(1.42)
  touching(bull.attack,bear.attack)
  assert.ok(firstSpark.equals(action.point),'released sparks must stay at the first contact')
  sample(1.8279)
  const releasing=bear.root.position.clone()
  sample(1.8281)
  assert.ok(bear.root.position.distanceTo(releasing)<.01,'release before following through')
  sample(2.1)
  touching(bull.guard,bear.attack)
  const rear=world(bear.feet[2])
  sample(2.20)
  assert.ok(world(bear.feet[2]).distanceTo(rear)<.15,'no foot snap after hammer strike')
  sample(2.35)
  assert.ok(Math.max(world(bear.left).y,world(bear.right).y)<.02,'both paws hit the floor')
  sample(3.98)
  assert.ok(action.miss&&flash===0&&action.bearSwing>0)
  assert.ok(world(bear.attack).y-world(bull.attack).y>.7,'sweep must clear the horn')
  sample(4.7)
  touching(bull.attack,bear.guard)
  sample(4.7)
  assert.deepEqual(sounds,['bind','slam','dodge','uppercut'])
  sample(4.98)
  assert.ok(!grounded(bear)&&grounded(bull))
  const airborne=bear.root.position.x
  sample(5.2)
  assert.ok(grounded(bear)&&bear.root.position.x>airborne,'land before recovering')
  sample(9.12)
  touching(bull.shin,bear.left)
  assert.ok(world(head).y<crouched+.15)
  for(const times of [[21.02,21.54,22.04,22.68],[54.2,54.72,55.22,55.83]]){
    const before=sounds.length
    times.forEach((t,i)=>{
      sample(t)
      assert.ok(action.age>=0&&flash>0)
      touching(bull.guard,i%2?bear.right:bear.left)
      sample(t)
    })
    assert.deepEqual(sounds.slice(before),['claw','claw','uppercut','slam'])
  }
  sample(59.999)
  assert.equal(engine.match.winner,null)
  sample(60)
  touching(bull.attack,bear.right)
  sample(60.28)
  assert.deepEqual(sounds.slice(-2),['clash',result])
  sample(61.5)
  const halfway=world(head).y
  for(const t of [62.4,62.4,64.7]){
    sample(t)
    if(result==='bear'){
      assert.ok(world(head).y>3.5&&world(bear.emitter).y>3.4)
      assert.ok(Math.min(world(bear.left).y,world(bear.right).y)>2.7,'hold the victory roar')
    }else{
      assert.ok(world(head).y<halfway-.5&&world(bear.emitter).y<.2)
      assert.ok(bear.feet.every(f=>Math.abs(world(f).y)<.02),'all four paws down')
      assert.ok(eye.scale.x<eyeScale.x*.1)
    }
  }
}
const tie=demoRound(open,'auto',()=>.5)
let cue
const tied=animateFight({bull,bear,render(){}},()=>{},{windup(){},strike(){},finish(s){cue=s}})
tied(tie.advance(60000),60)
tied(tie.match,63)
assert.equal(cue,'draw')
assert.ok(eye.scale.distanceTo(eyeScale)<.001&&world(head).y>3&&world(bear.left).y<2.5)
console.log('V5 contact, knockback, four-hit chains, both endings, reset and draw passed')

const binary=gunzipSync(await readFile('assets/eclipse.bin'))
const header=binary.readUInt32LE(0)
const manifest=JSON.parse(binary.subarray(4,4+header))
const view=(offset,type,count)=>new type(binary.buffer,binary.byteOffset+4+header+offset,count)
const sceneE=new Scene()
const actors=eclipseCast(sceneE,{manifest,read:view,fur:null},{value:null})
assert.equal(manifest.frames,712)
assert.equal(actors.feet.length,8)
const guards=manifest.limbs.map(leg=>{
  const skin=sceneE.getObjectByName(leg.name)
  const guard=sceneE.getObjectByName('Alloy • '+leg.name)
  assert.ok(guard&&skin,'Independent guard on '+leg.name)
  const finish=skin.geometry.attributes.brushed
  assert.ok(finish.array.some((v,i)=>i%4===3&&v>.5),'Tendon shading on '+leg.name)
  assert.ok(guard.geometry.attributes.coat.array.some((v,i)=>i%4===3&&v>80),'Signal inlay')
  return guard.geometry.attributes.position
})
for(const name of ['Face mantle','Ox | Cranium']){
  const shell=manifest.objects.find(p=>p.name==='Alloy • '+name)
  const base=manifest.objects.find(p=>p.name===name)
  assert.ok(shell.brush!=null&&shell.body===base.body&&shell.matrix===base.matrix)
  const ao=view(base.cavity,Uint8Array,base.count)
  assert.ok(ao.some(v=>v>160)&&ao.some(v=>v<20),'Baked crevices on '+name)
}
for(let f=1;f<=manifest.frames;f++){
  actors.pose(f)
  for(const guard of guards){
    const p=guard.array
    for(let i=0;i<p.length;i+=3){
      if(!Number.isFinite(p[i]+p[i+1]+p[i+2])||p[i+1]<-.003)
        assert.fail('Invalid or submerged guard at frame '+f)
    }
  }
}
console.log('Alloy: 8 fitted limb guards above the floor for 712 poses, brushed shells and cavity masks passed')
for(const winner of ['bull','bear','draw']){
  const match=openMatch(open)
  match.quote(59999,open+(winner==='bull'?3:-3))
  match.quote(60000,open+(winner==='bull'?1:winner==='bear'?-1:0))
  const sample=time=>{
    const pose=performanceAt(match,time)
    assert.ok(pose.frame>=1&&pose.frame<=manifest.frames)
    actors.pose(pose.frame,pose.blend)
    return actors.feet.map(p=>p.clone())
  }
  for(const t of [10,15,20,24,32,37,42,46.5,51.5,56,60]){
    const before=sample(t-.00001)
    const after=sample(t)
    assert.ok(before.every((p,i)=>p.distanceTo(after[i])<.002),winner+' stance at '+t)
  }
  assert.equal(performanceAt(match,62).move,winner==='draw'?'draw':winner+'Wins')
  sample(64.79)
  for(const obj of sceneE.children)assert.ok(obj.matrix.elements.every(Number.isFinite))
}
console.log('Eclipse cache, 8 feet, 11 clip transitions, bull/bear/draw results passed')
