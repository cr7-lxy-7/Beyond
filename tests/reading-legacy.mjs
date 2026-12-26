import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const b = await chromium.launch({executablePath:process.env.BROWSER_BIN||undefined})
try {
  const p=await b.newPage()
  const site='http://127.0.0.1:4818'
  await p.goto(site+'/player/road')
  await p.locator('.wood-top .save').click()
  await p.locator('.wood-top .kept').waitFor()
  await p.getByLabel('返回',{exact:true}).click()
  await p.locator('.intro').waitFor()
  await p.evaluate(async()=>{
    const db=await new Promise(resolve=>{
      const req=indexedDB.open('beyond-founder')
      req.onsuccess=()=>resolve(req.result)
    })
    const tx=db.transaction(['materials','sessions','progress'],'readwrite')
    const records=tx.objectStore('materials')
    const req=records.get('road')
    req.onsuccess=()=>{
      const m=req.result
      delete m.practiceMode
      m.en[1].start=2.3
      m.en[4].text='old snapshot'
      m.topics=['自定义']
      records.put(m)
    }
    tx.objectStore('sessions').put({id:'old',mid:'road',title:'The Road Not Taken',start:12000,end:24000,zone:'Asia/Shanghai',days:{'2026-12-23':{seconds:61,complete:1,shadow:12}}})
    tx.objectStore('progress').put({id:'road',position:7,rate:.75,mode:'audio',sub:'en',updated:12345,round:{validStart:true,spans:[[0,7]],settled:false}})
    await new Promise(resolve=>{tx.oncomplete=resolve})
    db.close()
  })
  await p.goto(site+'/player/road')
  await p.locator('.wood-top .kept').waitFor()
  await p.waitForFunction(()=>document.querySelector('video')?.currentTime>6.95)
  assert.equal(await p.locator('.wood-rate select').inputValue(),'0.75')
  assert.ok((await p.locator('.verse').nth(4).innerText()).endsWith('undergrowth;'))
  await p.getByLabel('返回',{exact:true}).click()
  await p.getByText(/完整播放 1 次/).first().waitFor()
  console.log('PASS v1 favorite, updated captions, position, playback rate and previous count')
}finally{await b.close()}
