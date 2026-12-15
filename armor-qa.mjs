// Usage: node armor-qa.mjs ClashFilm/Alloy/before
// The first take follows the same 24 fps Blender camera track on each run.
import {chromium} from 'playwright-core'
import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

const directory=process.argv[2]||'shots/armor'
const remote=process.env.STARCLASH_QA_URL
const file=remote||pathToFileURL('StarClash.html').href
const shots=[
  // Name, source frame, horizontal and vertical pointer displacement.
  ['side',1,0,0],
  ['bull',52,0,0],
  ['contact',83,0,0],
  ['lock',114,0,0],
  ['bear',176,0,0],
  ['rear-bear',240,487,-124],
  ['rear-bull',240,-487,-124]
]
await mkdir(directory,{recursive:true})
const browser=await chromium.launch({channel:'chrome'})
const errors=[]
try{
  const page=await browser.newPage({viewport:{width:1920,height:1080},offline:!remote})
  page.on('pageerror',err=>errors.push(err.message))
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
  await page.addInitScript(()=>{
    localStorage.setItem('starclash.pinUI','false')
    let seed=8172,now=0,draw
    Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
    const tick=window.requestAnimationFrame.bind(window)
    performance.now=()=>now
    window.requestAnimationFrame=f=>{draw=f;return 1}
    window.seek=ms=>{now=ms;draw(now)}
    // Keep the production render path, pacing the sample by real browser frames.
    window.fps=()=>new Promise(resolve=>{
      let start,i=0
      function step(t){
        if(!i)start=t
        window.seek(now+1000/60)
        if(i++===60)resolve(Math.round(60000/(t-start)))
        else tick(step)
      }
      tick(step)
    })
  })
  await page.goto(file)
  await page.locator('#loader').waitFor({state:'hidden',timeout:remote?45000:12000})
  await page.evaluate(()=>window.seek(0))
  await page.mouse.move(960,540)
  await page.mouse.down()
  for(const [name,frame,x,y] of shots){
    await page.mouse.move(960+x,540+y)
    const jpeg=await page.evaluate(frame=>{
      window.seek(1290+(frame-1)*1000/24)
      const canvas=document.querySelector('#space')
      if(!document.querySelector('#opening').hidden||!canvas.getContext('webgl2'))
        throw Error('Expected the 3D battle')
      // Read before Chrome discards the WebGL buffer. Excludes DOM overlays.
      return canvas.toDataURL('image/jpeg',.97).split(',')[1]
    },frame)
    const data=Buffer.from(jpeg,'base64')
    assert.ok(data.length>80000,'Empty WebGL frame '+name)
    await writeFile(join(directory,name+'.jpg'),data)
    console.log(name,frame,data.length)
  }
  await page.mouse.up()
  const fps=await page.evaluate(()=>window.fps())
  console.log('Chrome 1920×1080, ~'+fps+' fps over 60 paced frames')
  assert.deepEqual(errors,[])
}finally{
  await browser.close()
}
