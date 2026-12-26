import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
const out=process.env.SHOTS||'.tmp/reading'
await mkdir(out,{recursive:true})
const b=await chromium.launch({executablePath:process.env.BROWSER_BIN||undefined})
const base='http://127.0.0.1:4818/player/road'
try{
for(const [width,height] of [[390,844],[768,1024],[1440,900],[320,640],[844,390]]){
  const p=await b.newPage({viewport:{width,height},deviceScaleFactor:width===390?2:1,hasTouch:width<1000,
    reducedMotion:width===320?'reduce':'no-preference'})
  p.setDefaultTimeout(8500)
  const error=[]
  p.on('pageerror',e=>error.push(e.message))
  await p.goto(base)
  await p.waitForSelector('.wood-play')
  await p.evaluate(async()=>{await document.fonts.ready;await document.querySelector('.wood-scene img').decode()})
  await p.mouse.move(2,2)
  await p.locator('.wood-play').click()
  await p.mouse.move(2,2)
  await p.waitForFunction(()=>document.querySelector('video').currentTime>=3.05)
  if(width>=390) await p.screenshot({path:out+'/Beyond-'+width+'.png'})
  assert.equal(await p.locator('.verse[aria-current]').getAttribute('data-line'),'2')
  await p.locator('.wood-play').click()
  if (width===320) assert.equal(await p.locator('.poem-track').evaluate(el=>getComputedStyle(el).transitionDuration),'0s')
  const bounds=await p.evaluate(()=>{
    const el=sel=>document.querySelector(sel).getBoundingClientRect()
    return [el('.poem-title em').bottom-el('.verse span').top,
      el('.poem-window').bottom-el('.wood-glass').top,
      el('.wood-controls input').width,document.documentElement.scrollWidth-innerWidth]
  })
  console.log(width,'title/verse overlap, verse/dock overlap, seek width, x overflow',bounds)
  assert.ok(bounds[0]<0 && bounds[1]<0 && bounds[2]>=44 && bounds[3]<=0)
  await p.locator('.wood-top button:last-child').click()
  assert.equal(await p.locator('.full-line').count(),20)
  await p.locator('.full-line').nth(16).click()
  await p.waitForTimeout(730)
  assert.equal(await p.locator('.verse[aria-current]').getAttribute('data-line'),'17')
  if(width===390) {
    await p.screenshot({path:out+'/Beyond-stanza4.png'})
    await p.locator('.wood-top button:last-child').click()
    await p.getByText('播放与来源',{exact:true}).click()
    await p.getByLabel('字幕',{exact:true}).selectOption('both')
    await p.keyboard.press('Escape')
    await p.locator('.verse[aria-current] small').waitFor()
    const r=await p.locator('.wood-controls input').boundingBox()
    await p.mouse.move(r.x+r.width*.8,r.y+22)
    await p.mouse.down()
    await p.mouse.move(r.x+r.width*.2,r.y+22,{steps:8})
    await p.mouse.up()
    await p.waitForFunction(()=>document.querySelector('video').currentTime<13)
  }
  assert.deepEqual(error,[])
  await p.close()
}
const p=await b.newPage()
await p.route('**/road.mp3',route=>route.abort())
await p.goto(base)
await p.locator('.poem-hint[role=alert]').waitFor({timeout:4500})
await p.getByText('Read Alone',{exact:true}).click()
await p.locator('.wood-play').click()
await p.waitForFunction(()=>Number(document.querySelector('.wood-controls input').value)>.3)
await p.locator('.wood-play').click()
await p.unroute('**/road.mp3')
await p.getByText('Read Along',{exact:true}).click()
await p.locator('.poem-hint').click()
await p.waitForFunction(()=>document.querySelector('video').currentTime>1)
console.log('PASS audio error, silent fallback and retry')
}finally{await b.close()}
