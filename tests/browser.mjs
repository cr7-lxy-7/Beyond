import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFile, mkdir } from 'node:fs/promises'
const browser = await chromium.launch({ executablePath: process.env.BROWSER_BIN || undefined })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 970 }, acceptDownloads: true })
const host = 'http://127.0.0.1:4818',
  p = await ctx.newPage(),
  errors = []
p.setDefaultTimeout(6000)
p.on('pageerror', (e) => {
  errors.push(e.message)
  console.log('page error', e.message)
})
p.on('console', (m) => {
  if (m.type() === 'error') {
    errors.push(m.text())
    console.log('console', m.text().slice(0, 260))
  }
})
p.on('request', (r) => {
  if (/^https?:/.test(r.url()) && !r.url().startsWith(host + '/')) errors.push(r.url())
})
const loc = (s) => p.locator(s),
  btn = (n) => p.getByRole('button', { name: n, exact: true }),
  txt = (t) => p.getByText(t, { exact: true })
const wait = (t) => p.waitForTimeout(t)
const medium = () =>
  p.evaluate(() => {
    const v = document.querySelector('video')
    return [v.currentTime, v.duration, v.playbackRate, v.paused, v.ended]
  })
const read = async (store) =>
  await p.evaluate(async (store) => {
    const request = indexedDB.open('beyond-founder')
    return new Promise((ok, fail) => {
      request.onsuccess = () => {
        const db = request.result,
          r = db.transaction(store).objectStore(store).getAll()
        r.onsuccess = () => {
          db.close()
          ok(r.result)
        }
        r.onerror = fail
      }
    })
  }, store)
const data = async () => {
  const sessions = await read('sessions'),
    days = sessions.flatMap((x) => Object.values(x.days))
  return days.reduce(
    (a, d) => ({ t: a.t + d.seconds, n: a.n + d.complete, shadow: a.shadow + (d.shadow || 0) }),
    { t: 0, n: 0, shadow: 0 },
  )
}
const clickPlay = () => loc('.bigplay').click()
const pause = () => loc('[data-plyr=play]').first().click()
const typeSub = async (file, content) =>
  p
    .getByLabel(file, { exact: true })
    .setInputFiles({
      name: file === '英文原文' ? 'en.srt' : 'zh.vtt',
      mimeType: 'text/plain',
      buffer: Buffer.from(content),
    })
const video = 'tests/fixtures/sample.webm'
try {
  await p.goto(host)
  await loc('.hero').waitFor()
  await loc('.import').click()
  await p
    .getByLabel('视频', { exact: true })
    .setInputFiles({
      name: 'broken.mp4',
      mimeType: 'video/mp4',
      buffer: Buffer.from('not a playable file'),
    })
  await btn('导入并练习').click()
  await loc('[role=alert]').filter({ hasText: '无法解码' }).waitFor()
  await p.getByLabel('视频', { exact: true }).setInputFiles(video)
  await p.getByPlaceholder('选择文件后自动填写').fill('Beyond Studio')
  await typeSub('英文原文', '1\r\n00:00:00,000 --> 00:00:03,500\r\nMany years ago,')
  await typeSub('中文译文', 'WEBVTT\n\n00:00.000 --> 00:03.500\n很多年前，')
  await btn('导入并练习').click()
  await loc('.bigplay').waitFor()
  await p.waitForFunction(() => document.querySelector('video').readyState >= 2)
  const url = p.url()
  await loc('[aria-label="字幕"]').selectOption('both')
  await loc('.subs span').first().waitFor()
  assert.equal(await loc('.subs span').count(), 2)
  console.log('PASS bad media, actual WebM, SRT, VTT, bilingual')
  await clickPlay()
  await wait(850)
  await pause()
  await wait(170)
  let d = await data()
  assert.ok(d.t > 0.5 && d.t < 1.55 && d.n === 0, JSON.stringify(d))
  await wait(600)
  assert.deepEqual(await data(), d)
  console.log('PASS partial and pause', d)
  await p.reload()
  await loc('.bigplay').waitFor()
  await p.waitForFunction(() => document.querySelector('video').currentTime > 0.4)
  let [start] = await medium()
  assert.ok(start < 1.65)
  const q = await ctx.newPage()
  await q.goto(url)
  await q.getByText(/另一个标签页/).waitFor({ timeout: 3500 })
  await q.close()
  await loc('select[aria-label="播放速度"]').selectOption('1.5')
  await clickPlay()
  await wait(240)
  const prev = await medium()
  await btn('切换到音频').click()
  await wait(200)
  const now = await medium()
  assert.equal(now[2], 1.5)
  assert.ok(!now[3] && now[0] > prev[0])
  await p.waitForFunction(() => document.querySelector('video').ended)
  await wait(200)
  d = await data()
  console.log('natural, restored partial, single-element audio, 1.5×, multi-tab', d)
  assert.equal(d.n, 1)
  assert.ok(d.t < 2.99 && d.t > 1.85)
  await btn('本次进行了跟读').click()
  await loc('input[type=number]').fill('1')
  await btn('确认记录').click()
  await wait(200)
  assert.equal((await data()).shadow, 1)
  await btn('切换到视频').click()
  await clickPlay()
  await wait(160)
  await p.evaluate(() => {
    const v = document.querySelector('video')
    v.currentTime = v.duration - 0.24
  })
  await wait(570)
  assert.equal((await data()).n, 1)
  console.log('PASS self report, seek to end rejected')
  await loc('[aria-label="播放速度"]').selectOption('2')
  await btn('整段循环').click()
  await clickPlay()
  await p.waitForFunction(
    () => document.querySelector('.figures div:nth-child(3) strong')?.textContent === '3 次',
    null,
    { timeout: 5500 },
  )
  await pause()
  await wait(150)
  assert.equal((await data()).n, 3)
  console.log('PASS loop twice', await data())
  await btn('返回').click()
  await p.getByRole('link', { name: 'Practice' }).click()
  await loc('.row h3').filter({ hasText: 'Beyond Studio' }).click()
  await loc('.bigplay').waitFor()
  // The saved rate is applied on loadedmetadata, after the play button first appears.
  await p.waitForFunction(() => document.querySelector('video')?.readyState >= 1)
  assert.equal((await medium())[2], 2)
  await btn('返回').click()
  await p.getByRole('link', { name: 'My Space' }).click()
  await btn('本地导入').click()
  await loc('.tile .save').click()
  await btn('收藏').click()
  await loc('.tile h3').filter({ hasText: 'Beyond Studio' }).waitFor()
  await btn('管理素材').click()
  await p.getByLabel('音频', { exact: true }).setInputFiles('tests/fixtures/sample.mp3')
  await btn('保存修改').click()
  await loc('[role=alert]').filter({ hasText: '时间轴' }).waitFor()
  await loc('dialog input[type=checkbox]').check()
  await btn('保存修改').click()
  await loc('dialog').waitFor({ state: 'hidden' })
  await loc('.tileopen').first().click()
  await loc('.bigplay').waitFor()
  await loc('[aria-label="播放速度"]').selectOption('1')
  await clickPlay()
  await wait(420)
  const old = await medium()
  await btn('切换到音频').click()
  await wait(430)
  const aud = await medium()
  console.log('paired', old, aud)
  assert.ok(!aud[3] && aud[0] > old[0] && aud[0] - old[0] < 1.1)
  await btn('切换到视频').click()
  await wait(350)
  await pause()
  await btn('返回').click()
  await loc('.figures').waitFor()
  const dl = p.waitForEvent('download')
  await btn('导出 JSON').click()
  const result = JSON.parse(await readFile(await (await dl).path(), 'utf8'))
  assert.ok(
    result.sessions.length >= 2 &&
      !result.includesMedia &&
      result.materials.some((m) => m.hasAudio && m.hasVideo),
  )
  console.log('PASS practice, favorite, independent audio sync, export')
  await btn('本地导入').click()
  await btn('管理素材').click()
  await btn('删除素材').click()
  await btn('确认删除').click()
  await loc('dialog').waitFor({ state: 'hidden' })
  assert.equal((await read('assets')).length, 0)
  assert.equal((await data()).n, 3)
  await btn('清除学习记录').click()
  await btn('确认清除').click()
  await loc('dialog').waitFor({ state: 'hidden' })
  assert.equal((await read('sessions')).length, 0)
  assert.equal((await read('progress')).length, 0)
  console.log('PASS deletion preserves history and separate history reset')
  await p.getByRole('link', { name: 'Explore' }).click()
  const before = await loc('h1').innerText()
  await loc('.welcome button').first().click()
  await btn('哲学').click()
  await loc('[aria-label="难度估计"]').selectOption('B2')
  await btn('开始探索').click()
  await p.waitForFunction((t) => document.querySelector('h1').innerText !== t, before)
  await btn('搜索和筛选').click()
  await loc('[aria-label="主题"]').selectOption('旅行')
  await loc('[aria-label="难度"]').selectOption('B1')
  assert.equal(await loc('.found').count(), 1)
  await loc('dialog input[type=search]').fill('nonefound')
  assert.equal(await loc('.found').count(), 0)
  await btn('关闭').click()
  await loc('footer .text').click()
  await loc('dialog input[type=checkbox]').uncheck()
  await btn('保存偏好').click()
  await loc('.empty').waitFor()
  console.log('PASS filtering, personalized ranking and empty collection')
  await loc('header .import').click()
  await p.getByLabel('视频', { exact: true }).setInputFiles(video)
  await p.evaluate(() => {
    const old = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...a) {
      if (this.name === 'assets') throw new DOMException('Quota exceeded', 'QuotaExceededError')
      return old.apply(this, a)
    }
  })
  await btn('导入并练习').click()
  await loc('[role=alert]').filter({ hasText: '空间不足' }).waitFor()
  assert.equal((await read('assets')).length, 0)
  console.log('PASS simulated storage quota failure rollback')
  assert.deepEqual(errors, [])
  console.log('BROWSER PASS')
} catch (e) {
  console.log((await loc('body').innerText()).slice(0, 900), await data(), await read('progress'))
  throw e
} finally {
  await browser.close()
}
