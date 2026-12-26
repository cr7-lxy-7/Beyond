import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseSubtitles,
  cueAt,
  union,
  Meter,
  streak,
  summarize,
  recommend,
  allocate,
  dateKey,
} from '../src/logic.ts'
import { defaults } from '../src/types.ts'
const ses = () => ({ id: 'a', mid: 'm', start: 1, end: 1, days: {} })
test('SRT BOM, multiline, tags and cue boundary', () => {
  const rows = parseSubtitles(
    '\uFEFF1\r\n00:00:01,100 --> 00:00:02,000\r\n<i>Hi</i>\r\nthere\r\n\r\n2\n00:00:02,000 --> 00:00:05,300\nNext',
  )
  assert.equal(cueAt(rows, 0), '')
  assert.equal(cueAt(rows, 1.1), 'Hi\nthere')
  assert.equal(cueAt(rows, 2), 'Next')
  assert.equal(cueAt(rows, 5.3), '')
})
test('VTT settings, note, sort and bad input', () => {
  const rows = parseSubtitles(
    'WEBVTT\n\nNOTE do not display\n\nID\n00:20.00 --> 00:23.000 align:left\nhello\n\n00:01.250 --> 00:06.100\n&amp;',
  )
  assert.equal(rows.length, 2)
  assert.equal(cueAt(rows, 2), '&')
  assert.throws(() => parseSubtitles('x'))
  assert.throws(() => parseSubtitles('00:22.500 --> 00:09.000\nBad'))
})
test('union ignores repeat and preserves an actual gap', () => {
  assert.deepEqual(
    union(
      [
        [2, 5],
        [7, 10],
        [14, 19],
      ],
      3,
      8,
    ),
    [
      [2, 10],
      [14, 19],
    ],
  )
})
test('wall seconds at 2x ignore pause, seek, waiting and stall', () => {
  const s = ses(),
    m = new Meter()
  m.begin(0, 0, 2)
  m.tick(s, 4, 2000, 2000, 100)
  m.stop()
  m.tick(s, 4, 7000, 7000, 100)
  m.begin(4, 8000, 2)
  m.tick(s, 4, 11000, 11000, 100)
  m.tick(s, 96, 11200, 11200, 100)
  m.tick(s, 100, 13200, 13200, 100)
  assert.equal(m.end(s, 100, 13200), false)
  assert.equal(summarize([s]).seconds, 4)
})
test('a single natural end per round and continuous resume over reload', () => {
  const a = ses(),
    m = new Meter()
  m.begin(0, 0, 1)
  m.tick(a, 45, 45000, 45000, 100)
  m.stop()
  const resume = new Meter(m.round)
  resume.begin(45, 0, 1)
  resume.tick(a, 100, 55000, 100000, 100)
  assert.ok(resume.end(a, 100, 100000))
  assert.equal(resume.end(a, 100, 100000), false)
  const result = summarize([a])
  assert.equal(result.complete, 1)
  assert.equal(result.shadow, null)
})
test('95% coverage is inclusive, gaps and seeking straight to end fail', () => {
  function round(pct, manual = false) {
    const m = new Meter(),
      s = ses()
    m.begin(0, 0, 1)
    m.tick(s, 50, 50000, 50000, 100)
    m.stop()
    m.begin(150 - pct, 50000, 1)
    m.tick(s, 100, 100000, 100000, 100)
    if (manual) m.stop()
    return m.end(s, 100, 100000)
  }
  assert.ok(round(95))
  assert.ok(!round(94.9))
  assert.ok(!round(99, true))
})
test('starting late cannot count even if union covers 98%', () => {
  const m = new Meter(),
    s = ses()
  m.begin(2, 0, 1)
  m.tick(s, 100, 98000, 98000, 100)
  assert.equal(m.end(s, 100, 98000), false)
})
test('local midnight and year boundary, active days and streak', () => {
  const s = ses()
  allocate(s, new Date(2027, 0, 1, 0, 0, 2).getTime(), 5)
  assert.equal(s.days['2026-12-31'].seconds, 3)
  assert.equal(s.days['2027-01-01'].seconds, 2)
  const set = summarize([s]).dates
  assert.equal(streak(set, new Date(2027, 0, 2)), 2)
  assert.equal(streak(set, new Date(2027, 0, 3)), 0)
})
test('day length follows local timezone in DST weeks', () => {
  const s = ses(),
    d = new Date(2026, 2, 9)
  allocate(s, d.getTime(), (d - new Date(2026, 2, 8)) / 1000)
  assert.deepEqual([...summarize([s]).dates], ['2026-03-08'])
})
const a = { id: 'a', topics: ['旅行'], en: [], zh: [], level: 'A2', duration: 340 },
  b = { ...a, id: 'b', topics: ['历史'], level: 'C1', duration: 40 }
const pick = (p, items = [a, b], stats = {}) => recommend(items, { ...defaults, ...p }, stats)[0]
test('empty and unknown profiles do not fake a level', () => {
  assert.equal(pick({}, []), undefined)
  assert.equal(pick({}).m, a)
  assert.equal(pick({}).reason, '编辑精选')
})
test('topic, level, time and editorial diversification', () => {
  assert.equal(pick({ interests: ['历史'] }).m, b)
  assert.equal(pick({ level: 'C1' }).m, b)
  assert.equal(pick({ minutes: 1 }).m, b)
  assert.equal(pick({ interests: ['太空'] }, [b]).adjacent, true)
  assert.equal(pick({ interests: ['旅行'] }).reason, '因为你喜欢旅行')
  assert.equal(recommend([a, { ...a, id: 'c' }, b], defaults, {})[1].m, b)
})
test('favorites, repetition and learning days change recommendations without assigning a level', () => {
  assert.equal(pick({}, [a, { ...b, favorite: true }]).m.id, 'b')
  assert.equal(pick({}, [a, b], { b: { complete: 3, dates: new Set(['x', 'y']) } }).m.id, 'b')
  assert.equal(defaults.level, '')
})
test('silent practice is a learning day without adding playback or self-reports', () => {
  const session = ses()
  const solo = new Meter(undefined, true)
  solo.begin(0, 0, 2)
  solo.tick(session, 10, 5000, 100000, 10)
  assert.ok(solo.end(session, 10, 100000))
  assert.equal(solo.end(session, 10, 100000), false)
  const stats = summarize([session])
  assert.equal(stats.seconds, 0)
  assert.equal(stats.complete, 0)
  assert.equal(stats.soloComplete, 1)
  assert.equal(stats.soloSeconds, 5)
  assert.equal(stats.dates.size, 1)
  assert.equal(stats.confirmedSolo, 0)
})
test('legacy and newly confirmed rounds remain independent', () => {
  const s = ses()
  s.days['2026-12-24'] = { seconds: 65, complete: 1, shadow: 28 }
  const extra = ses()
  extra.readings = [{ kind: 'audio', confirmation: { basis: 'self-report' } }, { kind: 'alone' }]
  const stats = summarize([s, extra])
  assert.equal(stats.confirmed, 1)
  assert.equal(stats.confirmedSolo, 0)
  assert.equal(stats.shadow, 28)
  assert.equal(stats.complete, 1)
})
