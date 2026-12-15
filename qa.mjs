import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'

await mkdir('shots',{recursive:true})
const browser=await chromium.launch({channel:'chrome'})
const remote=process.env.STARCLASH_QA_URL
const file=remote||pathToFileURL('StarClash.html').href
const errors=[]
try{
  const page=await browser.newPage({viewport:{width:1440,height:810},offline:!remote})
  page.on('pageerror',err=>errors.push(err.message))
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
  page.on('request',req=>{if(remote?!req.url().startsWith(file):req.url()!==file)errors.push(req.url())})
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
  // Drive the production loop deterministically, without a test mode in the game.
  await page.addInitScript(()=>{
    let now=0,callback
    performance.now=()=>now
    window.requestAnimationFrame=f=>{callback=f;return 1}
    window.advance=ms=>{
      now+=ms
      callback(now)
    }
  })
  const step=ms=>page.evaluate(ms=>window.advance(ms),ms)
  const read=id=>page.locator('#'+id).textContent()
  const click=selector=>page.locator(selector).evaluate(b=>b.click())
  const visible=id=>page.locator('#'+id).isVisible()
  const pin=page.locator('#pinUI')
  const hudOpacity=value=>page.evaluate(value=>['header','.console'].every(
    sel=>getComputedStyle(document.querySelector(sel)).opacity===value),value)
  const startRound=async()=>{
    assert.ok(await visible('duelArt')&&!await visible('verdict'))
    await step(1290)
    assert.ok(!await visible('duelArt'))
    assert.equal(await read('seconds'),'60')
    assert.equal(await read('price'),await read('open'))
  }
  const shot=async(name,opening=false)=>{
    assert.equal(await visible('duelArt'),opening,'Opening poster visibility during '+name)
    const row=await page.evaluate(()=>{
      window.advance(0)
      const gl=document.querySelector('#space').getContext('webgl2')
      const w=gl.drawingBufferWidth
      const px=new Uint8Array(w*4)
      gl.readPixels(0,gl.drawingBufferHeight>>1,w,1,gl.RGBA,gl.UNSIGNED_BYTE,px)
      return Array.from(px)
    })
    if(!opening)assert.ok(row.filter((val,i)=>i%4!==3&&val>45).length>60,'WebGL render '+name)
    await page.screenshot({path:'shots/'+(remote?'live-':'')+name+'.jpg',quality:95})
    return row
  }
  const result=async(name,winner)=>{
    await step(920)
    assert.ok(await visible('verdict'))
    assert.equal(await read('winner'),winner)
    const first=await shot(name+'-start')
    await step(2100)
    const last=await shot(name)
    // Sample the 3D canvas directly so a changing HUD cannot fake animation.
    assert.ok(last.filter((v,i)=>Math.abs(v-first[i])>20).length>last.length*.015,'Animated result '+name)
  }
  await page.goto(file)
  await page.locator('#loader').waitFor({state:'hidden',timeout:remote?45000:12000})
  assert.equal(await visible('loader'),false,errors.join(','))
  await step(0)
  assert.equal(await read('seconds'),'60')
  assert.equal(await page.locator('#bullArt,#bearArt').count(),0)
  assert.ok(await hudOpacity('0'),'Opening poster stays clear of the HUD')
  await shot('opening',true)
  await page.mouse.move(806,765)
  await startRound()
  assert.equal(await pin.getAttribute('role'),'switch')
  assert.equal(await pin.getAttribute('aria-checked'),'true')
  await page.mouse.click(804,419)
  await page.waitForTimeout(3500)
  assert.ok(await hudOpacity('1'),'Pinned HUD survives an arena click and the idle timeout')
  await pin.click()
  assert.equal(await pin.getAttribute('aria-checked'),'false')
  await page.locator('#sound').click({timeout:3500})
  assert.equal(await page.locator('#sound').getAttribute('aria-pressed'),'true')
  await page.mouse.move(804,419)
  await click('[data-mode=bull]')
  await step(4790)
  await shot('contact')
  await step(10910)
  await shot('charge')
  await page.keyboard.press('Space')
  await step(10700)
  assert.equal(await read('seconds'),'45')
  assert.ok(await visible('paused'))
  await page.waitForTimeout(3300)
  await page.keyboard.press('Space')
  await page.waitForTimeout(3500)
  assert.equal(await page.locator('body.controls').count(),0,'A long pause cannot leave the HUD open')
  assert.ok(await hudOpacity('0'),'Unpinned HUD fades out')
  await page.mouse.click(804,419)
  await pin.click({timeout:3500})
  assert.equal(await pin.getAttribute('aria-checked'),'true')
  await click('#rules')
  await step(25000)
  assert.ok(await visible('info'))
  assert.equal(await read('seconds'),'45')
  await page.evaluate(()=>new Promise(resolve=>{
    document.querySelector('#info').addEventListener('close',()=>resolve(),{once:true})
    document.querySelector('#close').click()
  }))
  await step(13700)
  assert.equal(await read('seconds'),'31')
  await shot('stand')
  await step(1500)
  await shot('energy')
  await step(21100)
  await shot('duel')
  await step(7999)
  assert.equal(await read('seconds'),'01')
  assert.equal(await read('bearWins'),'0')
  await click('[data-mode=bear]')
  await step(1)
  assert.equal(await read('seconds'),'00')
  assert.equal(await read('bearWins'),'1')
  const close=await read('price')
  const numeric=str=>Number(str.replaceAll(',',''))
  assert.ok(numeric(close)<numeric(await read('open')))
  await result('defeat','赤烬熊族胜')
  if(!await page.locator('body.controls').count())await page.mouse.click(734,420)
  await page.locator('[data-mode=bear]').focus()
  assert.ok(await page.evaluate(()=>document.body.classList.contains('controls')&&
    ['header','.veil'].every(selector=>getComputedStyle(document.querySelector(selector)).opacity==='0')&&
    getComputedStyle(document.querySelector('#verdict')).opacity!=='0'),
    'Only the result heading and controls remain over the arena')
  await click('#pause')
  await step(7000)
  assert.ok(await visible('paused')&&!await visible('verdict'))
  await click('#resume')
  await click('[data-mode=bull]')
  await step(0)
  assert.ok(await visible('verdict')&&!await visible('paused'))
  assert.equal(await read('price'),close)
  await step(1780)
  assert.equal(await read('open'),close)
  assert.equal(await read('round'),'第 02 局')
  assert.equal(await read('seconds'),'60')
  await shot('rollover',true)
  await startRound()
  await step(60000)
  assert.equal(await read('bullWins'),'1')
  assert.equal(await read('bearWins'),'1')
  assert.ok(numeric(await read('price'))>numeric(close))
  await result('victory','苍星牛族胜')
  await click('[data-mode=auto]')
  await step(1780)
  await startRound()
  await step(18800)
  assert.equal(await read('round'),'第 03 局')
  assert.equal(await read('seconds'),'42')
  assert.equal(await pin.getAttribute('aria-checked'),'true')
  assert.equal(await page.locator('body.controls').count(),1,'Pinned HUD returns after rollover')
  for(const [width,height] of [[390,844],[320,568],[768,1024],[812,375],[1024,768]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(80)
    await shot('size-'+width)
    const fits=await page.evaluate(()=>[...document.querySelectorAll('.console button')].every(b=>{
      const r=b.getBoundingClientRect()
      return b.hidden||r.width>0&&r.left>=0&&r.right<=innerWidth&&r.top>0&&r.bottom<=innerHeight
    }))
    assert.ok(fits,'controls fit at '+width)
    assert.ok(await pin.evaluate(b=>{
      const r=b.getBoundingClientRect()
      return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }),'HUD switch can be tapped at '+width)
  }
  await pin.click()
  await page.reload()
  await page.locator('#loader').waitFor({state:'hidden',timeout:remote?45000:12000})
  assert.equal(await pin.getAttribute('aria-checked'),'false','Auto-hide preference survives reload')
  assert.deepEqual(errors,[])
  console.log((remote?'Live':'Offline')+' browser passed: combat, audio toggle, pinned and auto-hide HUD, reload, quotes, timing, pause, rules, scores, animated results, rollover, 5 viewports.')
}finally{
  await browser.close()
}
