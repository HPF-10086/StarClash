// At 128 BPM the 32-bar cue lands on its final downbeat at exactly one minute.
const eighth=60/128/2
const harmony=[
  [38,53,57,64],[34,53,57,62],[41,52,57,60],[36,55,58,62],
  [38,53,57,64],[34,53,57,62],[31,50,58,65],[33,52,57,61]
]
const hz=midi=>440*2**((midi-69)/12)
const impacts={
  bind:    {bass:66,weight:.66,ring:827,decay:.51},
  ram:     {bass:46,weight:1,ring:363,decay:.54},
  claw:    {bass:67,weight:.83,ring:624,decay:.34},
  uppercut:{bass:54,weight:.9,ring:459,decay:.43},
  slam:    {bass:37,weight:1.14,ring:193,decay:.71},
  clash:   {bass:44,weight:1.05,ring:487,decay:.68},
  beam:    {bass:52,weight:.86,ring:307,decay:.84}
}

function createMix(ctx,master){
  const bus=ctx.createDynamicsCompressor()
  bus.threshold.value=-13
  bus.knee.value=9
  bus.ratio.value=6
  bus.attack.value=.004
  bus.release.value=.18
  bus.connect(master)

  // The two halves of the ring share a short, diffuse metallic tail.
  const room=ctx.createConvolver()
  const impulse=ctx.createBuffer(2,ctx.sampleRate,ctx.sampleRate)
  for(let ch=0;ch<2;ch++){
    const data=impulse.getChannelData(ch)
    for(let i=0;i<data.length;i++){
      const t=i/ctx.sampleRate
      if(t>.032)data[i]=(Math.random()*2-1)*Math.exp(-5.6*t)
    }
  }
  room.buffer=impulse
  const wet=ctx.createGain()
  wet.gain.value=.22
  room.connect(wet).connect(bus)
  const sides=[-.58,.58].map(pan=>{
    const out=ctx.createStereoPanner()
    out.pan.value=pan
    out.connect(bus)
    out.connect(room)
    return out
  })
  const noise=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate)
  const samples=noise.getChannelData(0)
  for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1
  const wave=values=>ctx.createPeriodicWave(new Float32Array(values.length),new Float32Array(values))
  const brass=wave([0,1,.54,.33,.19,.12,.06,.04])
  const glass=wave([0,1,.22,0,.08,0,0,.036])
  const growl=wave([0,1,-.57,.33,.6,-.08,.21,.39,0,.11,-.31,.2,.09])

  function envelope(start,volume,duration,attack,out,hold=0){
    const gain=ctx.createGain()
    gain.connect(out)
    const a=gain.gain
    a.setValueAtTime(0,start)
    a.linearRampToValueAtTime(volume,start+attack)
    if(hold)a.linearRampToValueAtTime(volume*.79,start+hold)
    a.exponentialRampToValueAtTime(volume*.005,start+duration)
    a.linearRampToValueAtTime(0,start+duration+.01)
    return gain
  }
  function tone(wave,start,hz1,hz2,volume,duration,out=bus,attack=.004,hold=0){
    const osc=ctx.createOscillator()
    if(wave)osc.setPeriodicWave(wave)
    osc.frequency.setValueAtTime(hz1,start)
    if(hz2!==hz1)osc.frequency.exponentialRampToValueAtTime(hz2,start+duration*.43)
    osc.connect(envelope(start,volume,duration,attack,out,hold))
    osc.start(start)
    osc.stop(start+duration+.012)
  }
  function air(start,hz1,hz2,volume,duration,out,attack=.004){
    const source=ctx.createBufferSource()
    source.buffer=noise
    const filter=ctx.createBiquadFilter()
    filter.type='bandpass'
    filter.Q.value=.88
    filter.frequency.setValueAtTime(hz1,start)
    filter.frequency.exponentialRampToValueAtTime(hz2,start+duration*.68)
    source.connect(filter).connect(envelope(start,volume,duration,attack,out))
    source.start(start,Math.random()*.24)
    source.stop(start+duration+.012)
  }

  function score(i,start,lead){
    const bar=Math.floor(i/8),step=i%8
    const chord=harmony[Math.floor(bar/2)%8]
    const stage=Math.floor(bar/8)
    // Leave a half-bar of space for the finishing blow.
    if(i>=252)return
    if(i%16===0){
      for(let j=1;j<4;j++){
        const pitch=hz(chord[j])
        for(const s of [0,1]){
          tone(glass,start,pitch,pitch*(s?1.004:.996),.041,4.25,sides[s],.8,3.14)
        }
      }
    }
    if(step===0||step===4||(stage>0&&step===3)||(stage===3&&step===6)){
      const accent=step%4===0
      const bass=hz(chord[0]+(accent?0:12))
      tone(brass,start,bass,bass,accent?.129:.081,accent?.93:.34)
      tone(null,start,accent?143:176,accent?41:62,accent?.26:.135,.37)
    }
    if(stage>0&&(step===2||step===6)){
      air(start,1940,540,.14,.24,bus)
      tone(null,start,202,98,.09,.21)
    }
    if(stage===3||(stage>0&&step%2===1))air(start,6400,3450,.041,.076,sides[step%2])
    // Invert the repeating motif and shift the stereo emphasis with the lead.
    if(step===1||step===5||(stage>=2&&step%2===1)){
      const phrase=lead<0?[2,1,2,3]:[1,3,2,3]
      const pitch=hz(chord[phrase[(step-1)/2]]+(bar%4===3?12:0))
      tone(glass,start,pitch,pitch,.056,1.34,sides[lead<0?1:0],.019)
    }
  }

  let lastTime=-1,next=0,finished=false
  function update(t,lead,audible){
    if(t<lastTime){
      next=0
      finished=false
    }
    lastTime=t
    if(!audible||finished)return
    const now=ctx.currentTime
    // Skip missed beats after a tab change or a late unmute, never replay a backlog.
    next=Math.max(next,Math.floor(t/eighth))
    while(next<256&&next*eighth<=t+.1){
      score(next,now+Math.max(.003,next*eighth-t),lead)
      next++
    }
  }

  function windup(side,untilHit=.8){
    const now=ctx.currentTime,bull=side==='bull',out=side==='draw'?bus:sides[bull?0:1]
    air(now,135,bull?2900:985,.36,.53,out,.26)
    const end=bull?147:63
    tone(growl,now,bull?56:102,end,.142,.69,out,.115,.26)
    tone(growl,now+.025,bull?62:99,end*.945,.1,.55,out,.155)
    if(bull)tone(glass,now,172,634,.051,.47,out,.24)
    else air(now,510,187,.42,.64,out,.105)
    // The sweep crests just before contact, even if the windup started late.
    const rush=Math.min(.15,untilHit-.02)
    if(rush>.01)air(now+untilHit-rush-.02,440,bull?1780:3660,.38,rush+.047,out,rush)
  }
  function strike(side,power=1,kind){
    const now=ctx.currentTime,bull=side==='bull',out=side==='draw'?bus:sides[bull?0:1]
    if(kind==='dodge'){
      // The paw goes past the listener. No thud or ringing metal on a miss.
      air(now,3800,670,.42,.18,sides[1],.016)
      air(now+.051,2200,240,.38,.29,sides[0],.026)
      return
    }
    kind??=bull?'ram':side==='bear'?'claw':'clash'
    const {bass,weight,ring,decay}=impacts[kind]??impacts.clash
    const strength=Math.min(1.35,Math.max(.5,power))
    const pitch=ring*(.97+Math.random()*.06)
    // A short crack leads the centered thud. Only the armour rings out to the sides.
    air(now,5200,810,.65*strength,.085,out,.001)
    tone(null,now,191,bass,.62*strength*Math.sqrt(weight),.24,bus,.0015)
    tone(growl,now+.009,106,bass,.25*strength*weight,decay,bus,.004,.048)
    air(now+.008,1050,137,.53*strength,.36,bus)
    for(const ratio of [1,1.49,2.71,4.13]){
      tone(null,now,pitch*ratio,pitch*ratio*.954,.10*strength/Math.sqrt(ratio),decay/Math.sqrt(ratio),out,.001)
    }
    if(kind==='beam'){
      tone(glass,now+.03,632,86,.15*strength,.61,out,.02)
      air(now+.03,3200,214,.34*strength,.64,bus,.023)
      return
    }
    if(kind==='bind'){
      air(now+.046,780,2400,.26,.39,bus,.11)
      tone(glass,now+.08,671,527,.073,.426,bus,.056)
    }else if(kind==='claw'){
      for(const delay of [.033,.072])air(now+delay,6250,750,.39*strength,.114,out,.002)
    }else if(kind==='uppercut'){
      air(now+.013,620,3670,.45*strength,.27,out,.079)
    }else if(kind==='slam'){
      tone(null,now+.083,84,34,.17*strength,.49,bus,.009)
    }
    for(let i=0;i<3;i++){
      const time=now+.085+i*.068+Math.random()*.043
      const hz=1100+Math.random()*2300
      tone(glass,time,hz,hz*.96,.042*strength/(i+1),.18,sides[i%2],.001)
    }
  }
  function finish(side){
    if(finished)return
    finished=true
    const now=ctx.currentTime
    const motif=side==='bull'?[38,57,62,66,69]:side==='bear'?[38,72,69,65,62]:[38,57,62,64,69]
    for(const [i,midi] of motif.entries()){
      const pitch=hz(midi)
      tone(i?glass:brass,now+i*.115,pitch,pitch,i?.113:.2,2.55,sides[i%2],.043)
    }
    air(now,2600,460,.24,.69,bus)
    tone(null,now,119,38,.35,.96)
    if(side==='draw')return
    const bull=side==='bull',start=now+.95,out=sides[bull?0:1]
    const call=ctx.createOscillator()
    call.setPeriodicWave(growl)
    const contour=bull?[49,66,87,91,89,92,86,74,56]:[62,79,58,65,51,56,42,40,33]
    call.frequency.setValueCurveAtTime(contour,start,1.24)
    call.connect(envelope(start,.15,1.43,bull?.23:.08,out,bull?.83:.62))
    call.start(start)
    call.stop(start+1.45)
    tone(growl,start+.04,bull?52:83,bull?85:47,.077,1.12,out,.16,.49)
    air(start,bull?460:1050,195,bull?.22:.42,.72,out,.14)
    air(start+.47,bull?315:680,127,bull?.16:.36,.74,out,.11)
  }
  return {update,windup,strike,finish}
}

export function createAudio(){
  let ctx,master,mix,timer
  let enabled=false,paused=false
  const playing=()=>enabled&&!paused
  function sync(){
    if(!ctx)return
    clearTimeout(timer)
    const live=playing()
    master.gain.setTargetAtTime(live ? .75 : 0,ctx.currentTime,live ? .048 : .018)
    if(live)ctx.resume().catch(console.warn)
    // Pause freezes the cue. Muting lets the last chord and reverb expire in
    // silence so a later unmute cannot resurrect a hit from a different round.
    else timer=setTimeout(()=>ctx.suspend().catch(console.warn),enabled ? 140 : 5400)
  }
  return {
    enable(on){
      if(on&&!ctx){
        try{
          const Audio=window.AudioContext||window.webkitAudioContext
          ctx=new Audio()
          master=ctx.createGain()
          master.gain.value=0
          master.connect(ctx.destination)
          mix=createMix(ctx,master)
        }catch(error){
          console.warn('无法初始化音频',error)
          ctx?.close().catch(console.warn)
          ctx=null
          return false
        }
      }
      enabled=!!on
      sync()
      return enabled
    },
    pause(value){
      if(paused===value)return
      paused=value
      sync()
    },
    update(t,lead){mix?.update(t,lead,playing())},
    strike(side,power,kind){if(playing())mix.strike(side,power,kind)},
    windup(side,untilHit){if(playing())mix.windup(side,untilHit)},
    finish(side){if(playing())mix.finish(side)}
  }
}
