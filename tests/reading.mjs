import assert from 'node:assert/strict'
import { chromium } from 'playwright'
const b = await chromium.launch({ executablePath: process.env.BROWSER_BIN || undefined })
try {
  const p = await b.newPage({ viewport: { width: 390, height: 844 } })
  p.setDefaultTimeout(9000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  const host = 'http://127.0.0.1:4818'
  const click = (s) => p.locator(s).click()
  const mode = (name) => p.getByRole('button', { name, exact: true }).click()
  const totals = () =>
    p.evaluate(async () => {
      const db = await new Promise((resolve) => {
        const r = indexedDB.open('beyond-founder')
        r.onsuccess = () => resolve(r.result)
      })
      const sessions = await new Promise((resolve) => {
        const r = db.transaction('sessions').objectStore('sessions').getAll()
        r.onsuccess = () => resolve(r.result)
      })
      db.close()
      const days = sessions.flatMap((s) => Object.values(s.days))
      const sum = (k) => days.reduce((a, v) => a + (v[k] || 0), 0)
      const rounds = sessions.flatMap((s) => s.readings || [])
      return {
        audio: sum('complete'),
        solo: sum('soloComplete'),
        wall: sum('seconds'),
        silent: sum('soloSeconds'),
        reported: rounds.filter((r) => r.confirmation).length,
        unique: new Set(rounds.map((r) => r.id)).size,
      }
    })
  const ready = () => p.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
  const waitEnd = () => p.getByText('再读一遍', { exact: true }).waitFor({ timeout: 45000 })
  const seek = async (pos) => {
    await p.locator('.wood-controls input').evaluate((el, pos) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, pos)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }, pos)
    await p.waitForTimeout(270)
  }
  await p.goto(host + '/practice')
  await p.getByText('The Road Not Taken', { exact: true }).first().click()
  await ready()
  await click('.wood-top .save')
  await p.locator('.wood-top .kept').waitFor()
  assert.equal(await p.locator('.verse').count(), 20)
  await click('.wood-play')
  await p.waitForFunction(() => document.querySelector('video').currentTime > 0.45)
  await mode('Listen')
  await mode('Read Along')
  await click('.wood-play')
  const at = await p.locator('video').evaluate((v) => v.currentTime)
  assert.ok(at > 0.4)
  await p.reload()
  await ready()
  await p.waitForFunction(() => document.querySelector('video').currentTime > 0.35)
  await seek(30)
  assert.equal(await p.locator('.verse[aria-current]').getAttribute('data-line'), '12')
  await click('.wood-play')
  await mode('Read Alone')
  assert.ok(await p.locator('video').evaluate((v) => v.paused))
  await p.waitForTimeout(800)
  await mode('Listen')
  await p.waitForFunction(
    () =>
      !document.querySelector('video').paused && document.querySelector('video').currentTime > 30.7,
  )
  await mode('Read Along')
  await seek(52.3)
  await waitEnd()
  await p.waitForTimeout(300)
  const start = await totals()
  console.log('Seek rejected, separate clocks, resume', start)
  assert.ok(!start.audio && !start.solo && !start.reported && start.silent > 0.6)
  await p.locator('.wood-rate select').selectOption('2')
  await click('.repeat')
  await click('.wood-play')
  await p.waitForFunction(() => document.querySelector('video').currentTime > 50, null, {
    timeout: 38000,
  })
  await p.waitForFunction(() => document.querySelector('video').currentTime < 10)
  await click('.repeat')
  console.log('First natural end', await totals())
  await waitEnd()
  await p.waitForTimeout(300)
  const after = await totals()
  console.log('Second natural end', after)
  assert.ok(after.audio === 2 && after.unique === 2 && !after.reported)
  assert.ok(after.wall - start.wall > 49 && after.wall - start.wall < 55)
  await click('.poem-hint button:last-child')
  await p.waitForTimeout(200)
  assert.equal((await totals()).reported, 1)
  await click('.poem-hint button:last-child')
  await p.waitForTimeout(200)
  assert.equal((await totals()).reported, 0)
  await mode('Read Alone')
  assert.equal(await p.locator('.wood-rate select').inputValue(), '1')
  await p.locator('.wood-rate select').selectOption('2')
  await click('.wood-play')
  await waitEnd()
  await p.waitForTimeout(300)
  const solo = await totals()
  console.log('Solo end', solo)
  assert.ok(
    solo.audio === 2 && solo.solo === 1 && solo.silent - start.silent > 25 && !solo.reported,
  )
  await click('.poem-hint button:last-child')
  await mode('返回')
  await p.waitForURL(host + '/practice')
  await p.getByText(/完整自读 1 次/).waitFor()
  await p.getByText('The Road Not Taken', { exact: true }).first().click()
  await ready()
  await click('.wood-top button:last-child')
  await mode('练习记录')
  await p.getByText('确认跟读', { exact: true }).first().click()
  await p.waitForTimeout(300)
  assert.equal((await totals()).reported, 2)
  await p.goto(host + '/space')
  await p.getByText(/已确认跟读 1 次 · 朗读 1 次/).waitFor()
  assert.deepEqual(errors, [])
  console.log('PASS reading, loop, retrospective confirmation, Practice, My Space')
} finally {
  await b.close()
}
