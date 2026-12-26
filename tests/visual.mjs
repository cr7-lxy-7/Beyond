import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const b = await chromium.launch({ executablePath: process.env.BROWSER_BIN || undefined })
const dir = process.env.SHOTS || '.tmp/screens'
await mkdir(dir, { recursive: true })
const p = await b.newPage({ viewport: { width: 1440, height: 1000 } })
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 130))
})
const widths = [
  [1440, 1000],
  [768, 1024],
  [1024, 900],
  [390, 844],
  [320, 680],
]
const host = 'http://127.0.0.1:4818'
p.setDefaultTimeout(5500)
const btn = (n) => p.getByRole('button', { name: n, exact: true })
const pause = () => p.locator('button[data-plyr=play]').first().click()
async function sweep(page, save = true) {
  for (const [width, height] of widths) {
    await p.setViewportSize({ width, height })
    await p.evaluate(async () => {
      await document.fonts.ready
      await Promise.all([...document.images].map((i) => i.decode().catch(() => {})))
    })
    await p.waitForTimeout(170)
    const check = await p.evaluate(() => {
      const bad = [],
        w = innerWidth
      if (document.documentElement.scrollWidth > w + 1)
        bad.push('body ' + document.documentElement.scrollWidth)
      for (const el of document.querySelectorAll(
        'button,nav,dialog[open],.photo,h1,select,.plyr__controls,.plyr__time',
      )) {
        if (!el.getClientRects().length || el.closest('.plyr__menu__container')?.hidden) continue
        const box = el.getBoundingClientRect()
        if (box.width > 0 && (box.right > w + 2 || box.x < -2))
          bad.push(el.className + ' ' + Math.round(box.x) + ' ' + Math.round(box.right))
      }
      const caps = document.querySelector('.subs'),
        ctl = document.querySelector('.plyr__controls')
      if (caps && ctl && caps.getBoundingClientRect().bottom > ctl.getBoundingClientRect().top + 6)
        bad.push('subtitles overlap')
      if (caps && caps.scrollHeight > caps.clientHeight + 2) bad.push('caption clipped')
      return bad
    })
    if (check.length) errors.push([page, width, check])
    if (save && width !== 320)
      await p.screenshot({
        path: dir + '/' + page + '-' + width + '.png',
        fullPage: !['Importer', 'Interests', 'Search'].includes(page),
      })
  }
  console.log('checked', page, JSON.stringify(errors).slice(0, 260))
}
try {
  await p.goto(host)
  await p.locator('.hero').waitFor()
  await sweep('Explore')
  await btn('导入素材').click()
  await sweep('Importer')
  await btn('关闭').click()
  await p.locator('.welcome button').first().click()
  await sweep('Interests')
  await btn('试听 3 段演讲，估计难度').click()
  for (const choice of ['有点吃力', '几乎全懂', '理解大意']) {
    await p.locator('dialog video').evaluate(async (v) => {
      v.playbackRate = 2
      await v.play()
    })
    await btn(choice).click()
  }
  await p.locator('.tip').waitFor()
  console.log('adaptive sample', await p.locator('.tip').innerText())
  await btn('开始探索').click()
  await btn('搜索和筛选').click()
  await sweep('Search')
  await btn('关闭').click()
  await p.goto(host + '/player/everest')
  await p.locator('.bigplay').click()
  await p.locator('select[aria-label="字幕"]').selectOption('both')
  await p.waitForFunction(() => document.querySelector('video').currentTime > 2.5)
  await pause()
  assert.ok((await p.locator('.subs span').count()) === 2)
  await sweep('Player')
  await btn('全屏').click()
  await p.locator('.theater.full').waitFor()
  await btn('全屏').click()
  await p.locator('button[data-plyr="fast-forward"]').first().click()
  await p.waitForTimeout(180)
  assert.ok(await p.locator('video').evaluate((v) => v.currentTime > 12))
  await p.locator('button[data-plyr=rewind]').first().click()
  await p.waitForTimeout(180)
  assert.ok(await p.locator('video').evaluate((v) => v.currentTime < 4))
  const r = await p.locator('.plyr__progress').boundingBox()
  await p.mouse.click(r.x + 0.72 * r.width, r.y + r.height / 2)
  await p.waitForTimeout(230)
  assert.ok(await p.locator('video').evaluate((v) => v.currentTime > 10))
  console.log('PASS fullscreen, skip, timeline, bilingual')
  await btn('返回').click()
  await p.goto(host + '/practice')
  await p.locator('.row').first().waitFor()
  await sweep('Practice')
  await p.goto(host + '/space')
  await p.locator('.records').waitFor()
  await sweep('Space')
  for (const id of ['road', 'invictus', 'time', 'moon', 'address', 'alice']) {
    await p.goto(host + '/player/' + id)
    await p.locator(id === 'road' ? '.wood-play' : '.bigplay').click()
    await p.waitForFunction(() => document.querySelector('video').currentTime > 0.4)
    if (id !== 'road') await p.locator('select[aria-label="字幕"]').selectOption('both')
    if (id === 'road') await sweep('Audio')
    const m = p.locator('video')
    console.log('decoded', id, await m.evaluate((v) => [v.duration, v.currentSrc.split('/').pop()]))
  }
  console.log('finished', errors)
  assert.equal(errors.length, 0)
} finally {
  await b.close()
}
