export const duration=60000
const interval=200
const modes=['auto','bull','bear']

// The match accepts timestamped integer cents. Neither control state nor
// visual momentum participates in settlement.
export function openMatch(cents){
  if(!Number.isSafeInteger(cents)||cents<=0)throw RangeError('开局价格无效')
  const samples=[{ms:0,cents}]
  const match={open:cents,price:cents,samples,winner:null}
  match.quote=(ms,price)=>{
    if(match.winner||!Number.isFinite(ms)||ms<=samples.at(-1).ms||ms>duration||
       !Number.isSafeInteger(price)||price<=0)throw RangeError('行情时间或价格无效')
    samples.push({ms,cents:price})
    match.price=price
    if(ms===duration)match.winner=price>cents?'bull':price<cents?'bear':'draw'
  }
  return match
}

// Replace just this producer with a feed of elapsed-ms quotes when a data
// service is chosen. Demo steering only shapes future samples.
export function demoRound(open,mode='auto',random=Math.random){
  const match=openMatch(open)
  const count=duration/interval
  let index=0,phase=random()*Math.PI*2,velocity=0,offset=0,goal=0
  const autoGoal=(random()-.5)*.014
  function select(value){
    if(!modes.includes(value))throw RangeError('未知模式')
    mode=value
    goal=mode==='auto'?autoGoal:(mode==='bull'?1:-1)*(.004+random()*.006)
  }
  select(mode)
  function advance(ms){
    const end=Math.min(count,Math.floor(ms/interval))
    while(index<end){
      const left=count-index++
      const fraction=index/count
      const surge=Math.sin(phase+index*.126)+.53*Math.cos(index*.057)
      velocity=velocity*.62+surge*.000048+(random()-.5)*.000423
      // A price bridge lets a late switch converge from the current quote.
      const pull=mode==='auto'?fraction**3:1.3
      offset+=(velocity-.0031*offset)*(1-1/left)+(goal-offset)*Math.min(1,pull/left)
      const price=Math.max(1,Math.round(open*(1+offset)))
      match.quote(index*interval,price)
    }
    return match
  }
  return {match,advance,select}
}

