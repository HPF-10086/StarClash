import {demoRound,duration} from './market.js'
import {eclipseFight} from './eclipseFight.js'
import {loadEclipse} from './eclipseModels.js'
import {createAudio} from './audio.js'
import {bullIcon,bearIcon} from './sigils.js'

const el=id=>document.getElementById(id)
const print=new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
const price=cents=>print.format(cents/100)
const colors={bull:'#48ffb0',bear:'#ff6468',draw:'#f3d59c'}
const intro=1290,cycle=duration+4800
const buttons=document.querySelectorAll('[data-mode]')
const audio=createAudio()
const graph=el('graph'),ctx=graph.getContext('2d')
el('bull').innerHTML=bullIcon
el('bear').innerHTML=bearIcon

function plot({samples,open},color){
  const w=graph.clientWidth,h=graph.clientHeight
  if(w<12||h<5)return
  const d=Math.min(devicePixelRatio,2)
  if(graph.width!==Math.round(w*d)||graph.height!==Math.round(h*d)){
    graph.width=Math.round(w*d)
    graph.height=Math.round(h*d)
    ctx.setTransform(d,0,0,d,0,0)
  }
  ctx.clearRect(0,0,w,h)
  let high=open+open*.00042,low=open-open*.00042
  for(const {cents} of samples){
    high=Math.max(high,cents)
    low=Math.min(low,cents)
  }
  const y=value=>6+(h-12)*(high-value)/(high-low)
  const span=Math.max(12000,samples.at(-1).ms)
  const x=ms=>5+(w-11)*ms/span
  ctx.lineWidth=1
  ctx.strokeStyle='#9dbbde26'
  ctx.beginPath()
  for(let i=1;i<6;i++){ctx.moveTo(i*w/6,2);ctx.lineTo(i*w/6,h-2)}
  ctx.stroke()
  ctx.strokeStyle='#b6c8df88'
  ctx.setLineDash([4,4])
  ctx.beginPath()
  ctx.moveTo(0,y(open));ctx.lineTo(w,y(open));ctx.stroke()
  ctx.setLineDash([])
  ctx.strokeStyle=color
  ctx.lineJoin='round'
  ctx.lineWidth=1.8
  ctx.beginPath()
  for(const q of samples)ctx.lineTo(x(q.ms),y(q.cents))
  ctx.stroke()
  const last=samples.at(-1)
  const tx=x(last.ms),ty=y(last.cents)
  const fill=ctx.createLinearGradient(0,0,0,h)
  fill.addColorStop(0,color+'47');fill.addColorStop(1,color+'00')
  ctx.lineTo(tx,h);ctx.lineTo(5,h)
  ctx.fillStyle=fill;ctx.fill()
  ctx.beginPath()
  ctx.arc(tx,ty,3.2,0,2*Math.PI)
  ctx.shadowColor=ctx.fillStyle=color;ctx.shadowBlur=8;ctx.fill();ctx.shadowBlur=0
}
function quote(match){
  const diff=match.price-match.open
  const color=diff>0?colors.bull:diff<0?colors.bear:colors.draw
  const n=100*diff/match.open
  const decimals=diff&&Math.abs(n)<.005?4:2
  el('open').textContent=price(match.open)
  el('price').textContent=price(match.price)
  el('change').textContent=(n>0?'+':'')+n.toFixed(decimals)+'%'
  el('change').style.color=color
  plot(match,color)
}

function run(cache){
  const draw=eclipseFight(el('space'),audio,cache)
  let mode='auto',round=1,engine=demoRound(6842050)
  const scores={bull:0,bear:0}
  let elapsed=-intro,last=null,stopped=false,sound=false
  let dirty=true,painted=0
  const poster=el('opening')
  const pin=el('pinUI')
  const preference='starclash.pinUI'
  let hideTimer,pinned=true
  try{pinned=localStorage.getItem(preference)!=='false'}catch{/* Storage may be blocked on file URLs. */}
  function updatePin(){
    pin.setAttribute('aria-checked',String(pinned))
    pin.title=pinned?'关闭常显，闲置后自动隐藏':'开启常显，固定显示对战界面'
  }
  updatePin()
  function reveal(){
    document.body.classList.add('controls')
    clearTimeout(hideTimer)
    if(pinned)return
    hideTimer=setTimeout(()=>{
      if(!stopped&&!el('info').open)document.body.classList.remove('controls')
    },3200)
  }
  pin.onclick=()=>{
    pinned=!pinned
    updatePin()
    reveal()
    try{localStorage.setItem(preference,String(pinned))}catch{/* Keep the selection for this session. */}
  }
  document.addEventListener('click',event=>{
    if(event.target.closest('button,dialog')){
      if(event.detail)reveal()
    }
    else if(!pinned&&!frozen()&&!draw.dragged()){
      if(document.body.classList.contains('controls'))document.body.classList.remove('controls')
      else reveal()
    }
  })
  addEventListener('keydown',e=>{if(e.key==='Tab')reveal()})
  const frozen=()=>stopped||el('info').open||document.hidden
  function updateQuotes(){
    const settled=engine.match.winner
    const match=engine.advance(Math.max(0,elapsed))
    if(!settled&&match.winner){
      if(match.winner!=='draw'){
        const key=match.winner
        el(key+'Wins').textContent=++scores[key]
      }
      el('winner').textContent={bull:'苍星牛族胜',bear:'赤烬熊族胜',draw:'平局'}[match.winner]
      el('verdict').style.setProperty('--accent',colors[match.winner])
      el('summary').textContent=price(match.open)+'  →  '+price(match.price)
      el('controlLabel').textContent='下一局胜负'
    }
  }
  function advance(){
    const now=performance.now()
    const delta=last===null?0:now-last
    last=frozen()?null:now
    elapsed+=delta
    updateQuotes()
    if(elapsed<cycle)return
    // Carry any overshoot into the next round. After a whole round
    // without frames (e.g. system sleep) start fresh on return.
    elapsed=-intro+(delta>=cycle?0:elapsed-cycle)
    round++
    engine=demoRound(engine.match.price,mode)
    painted=0
    el('controlLabel').textContent='模拟胜负'
    el('round').textContent='第 '+String(round).padStart(2,'0')+' 局'
    updateQuotes()
  }
  function render(){
    const {match}=engine
    const playTime=Math.max(0,elapsed)
    const left=Math.max(0,Math.ceil((duration-playTime)/1000))
    const lead=draw(match,playTime/1000)
    if(elapsed>=0)audio.update(Math.min(playTime,duration)/1000,lead)
    if(dirty||painted!==match.samples.length){
      quote(match)
      painted=match.samples.length
    }
    el('up').style.width=(50+lead*49)+'%'
    el('down').style.width=(50-lead*49)+'%'
    const seconds=String(left).padStart(2,'0')
    if(el('seconds').textContent!==seconds)el('seconds').textContent=seconds
    el('seconds').parentElement.classList.toggle('closing',left<=10)
    if(poster.hidden!==(elapsed>=0)){
      poster.hidden=elapsed>=0
      if(pinned)document.body.classList.toggle('controls',poster.hidden||stopped||el('info').open)
    }
    if(!poster.hidden)poster.style.opacity=Math.min(1,-elapsed/290)
    const verdict=elapsed>=duration+780
    document.body.classList.toggle('result',verdict)
    el('verdict').hidden=stopped||!verdict
    if(!el('verdict').hidden){
      const next=Math.ceil((cycle-elapsed)/1000)
      el('next').textContent=next+' 秒后进入下一局'
      el('controlLabel').textContent='下一局胜负 · '+next+' 秒'
    }
    dirty=false
  }
  function frame(){
    if(dirty||!frozen()||(stopped&&draw.moving())){
      advance()
      render()
    }
    requestAnimationFrame(frame)
  }
  function sync(){
    advance()
    dirty=true
    if(stopped||el('info').open||document.body.classList.contains('controls'))reveal()
    audio.pause(frozen())
    el('paused').hidden=!stopped
    el('pause').setAttribute('aria-pressed',String(stopped))
    el('pause').setAttribute('aria-label',stopped?'继续对战':'暂停')
  }
  for(const button of buttons)button.onclick=()=>{
    advance()
    mode=button.dataset.mode
    for(const b of buttons)b.setAttribute('aria-pressed',String(b===button))
    if(!engine.match.winner)engine.select(mode)
    dirty=true
  }
  el('pause').onclick=el('resume').onclick=()=>{stopped=!stopped;sync()}
  el('rules').onclick=()=>{el('info').showModal();sync()}
  el('close').onclick=()=>el('info').close()
  el('info').onclose=sync
  el('sound').onclick=()=>{
    const next=audio.enable(!sound)
    if(!sound&&!next)el('sound').title='当前浏览器无法开启音频'
    sound=next
    el('sound').setAttribute('aria-label',sound?'关闭声音':'开启声音')
    el('sound').setAttribute('aria-pressed',String(sound))
  }
  el('full').hidden=!document.fullscreenEnabled
  el('full').onclick=async()=>{
    try{
      if(document.fullscreenElement)await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    }catch{el('full').title='当前窗口无法切换全屏'}
  }
  document.addEventListener('visibilitychange',sync)
  addEventListener('resize',()=>{dirty=true})
  el('space').addEventListener('webglcontextrestored',()=>{dirty=true})
  document.addEventListener('click',event=>{
    if(event.detail>0)event.target.closest('button')?.blur()
  },true)
  addEventListener('keydown',e=>{
    if(e.repeat||e.ctrlKey||e.altKey||e.metaKey||el('info').open)return
    if(e.code==='Space'&&!e.target.matches('button:focus-visible')){
      e.preventDefault()
      el('pause').click()
    }
    if(e.code==='KeyF')el('full').click()
    if(e.code==='KeyM')el('sound').click()
  })
  render()
  el('loader').hidden=true
  requestAnimationFrame(frame)
}

Promise.all([el('duelArt').decode(),loadEclipse()]).then(([,asset])=>run(asset)).catch(error=>{
  console.error(error)
  el('loader').querySelector('span').textContent='载入失败，请检查模型资源和 WebGL 2 硬件加速'
})
