import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ executablePath: process.env.BROWSER_BIN || undefined })
const site = 'http://127.0.0.1:4818'
const errors = []
try {
  const ctx = await browser.newContext({ timezoneId: 'Asia/Shanghai' })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(6500)
  await p.addInitScript(() => {
    const realNow = Date.now.bind(Date)
    Date.now = () => realNow() + Number(sessionStorage.getItem('testClock') || 0)
    window.setNearMidnight = () => {
      sessionStorage.setItem('testClock', new Date(2026, 11, 31, 23, 59, 58, 850).valueOf() - realNow())
    }
  })
  await p.goto(site + '/player/everest')
  await p.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
  await p.evaluate(() => window.setNearMidnight())
  await p.locator('.bigplay').click()
  await p.waitForTimeout(2450)
  await p.locator('button[data-plyr=play]').first().click()
  await p.waitForTimeout(280)
  await p.goto(site + '/space')
  const record = p.locator('.records')
  await record.waitFor()
  console.log(await record.innerText())
  assert.ok(
    (await record.innerText()).includes('2026-12-31') &&
      (await record.innerText()).includes('2027-01-01'),
  )
  const downloaded = p.waitForEvent('download')
  await p.getByText('导出 JSON').click()
  const { readFile } = await import('node:fs/promises')
  const doc = JSON.parse(await readFile(await (await downloaded).path(), 'utf8'))
  const a = doc.sessions[0].days
  assert.ok(a['2026-12-31'].seconds > 0.5 && a['2027-01-01'].seconds > 0.5)
  assert.ok(Math.abs(a['2026-12-31'].seconds + a['2027-01-01'].seconds - 2.45) < 0.38)
  console.log('PASS local midnight in actual browser, mocked time', a)
  await p.goto(site + '/practice')
  await p.locator('.row').first().click()
  await p.waitForFunction(() => document.querySelector('video')?.currentTime > 2)
  console.log('PASS cross-date resume')
  await p.goto(site)
  await p.keyboard.press('Meta+k')
  await p.locator('dialog').waitFor()
  await p.keyboard.press('Escape')
  await p.locator('dialog').waitFor({ state: 'hidden' })
  await p.goto(site + '/player/road')
  await p.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
  await p.keyboard.press('Space')
  await p.waitForFunction(() => !document.querySelector('video').paused)
  await p.keyboard.press('Space')
  await p.waitForFunction(() => document.querySelector('video').paused)
  console.log('PASS keyboard search, escape and play/pause')
  await ctx.close()
  const off = await browser.newPage()
  off.on('pageerror', (e) => errors.push(e.message))
  await off.addInitScript(() =>
    Object.defineProperty(window, 'indexedDB', {
      get() {
        return undefined
      },
      configurable: true,
    }),
  )
  await off.goto(site)
  await off.getByText(/本地存储不可用/).waitFor({ timeout: 4000 })
  console.log('PASS blocked storage message')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
