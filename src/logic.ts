import {
  grades,
  type Cue,
  type Day,
  type Material,
  type Profile,
  type RangePair,
  type Round,
  type Session,
  type Stats,
} from './types.ts'
export function parseSubtitles(source: string): Cue[] {
  const rows: Cue[] = []
  const time = (str: string) => {
    const p = str.replace(',', '.').split(':').map(Number)
    return p.at(-1)! + p.at(-2)! * 60 + (p.at(-3) ?? 0) * 3600
  }
  const lines = source
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim()
    .split(/\n[ \t]*\n+/)
  for (const block of lines) {
    if (/^(WEBVTT|NOTE|STYLE|REGION)(\s|$)/.test(block)) continue
    const parts = block.trim().split('\n')
    const k = parts.findIndex((s) => s.includes('-->'))
    if (k < 0 || k > 1) continue
    const m = parts[k].match(
      /^\s*((?:\d+:)?[0-5]\d:[0-5]\d[.,]\d{1,3})\s*-->\s*((?:\d+:)?[0-5]\d:[0-5]\d[.,]\d{1,3})(?:\s|$)/,
    )
    if (!m) continue
    const text = parts
      .slice(k + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/&nbsp;/g, ' ')
      .trim()
    if (text && time(m[1]) < time(m[2])) rows.push({ start: time(m[1]), end: time(m[2]), text })
  }
  if (!rows.length) throw Error('没有找到可用的时间轴，请检查 SRT 或 WebVTT 格式及 UTF-8 编码。')
  return rows.sort((a, b) => a.start - b.start)
}
export function cueAt(cues: Cue[], t: number) {
  let lo = 0,
    hi = cues.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (cues[mid].start <= t) lo = mid + 1
    else hi = mid
  }
  return lo && cues[lo - 1].end > t ? cues[lo - 1].text : ''
}
export const freshRound = (): Round => ({ spans: [], validStart: false, settled: false })
export function union(spans: RangePair[], a: number, b: number): RangePair[] {
  const result: RangePair[] = []
  for (const [start, end] of [...spans, [a, b] as RangePair].sort((x, y) => x[0] - y[0])) {
    const prev = result.at(-1)
    if (prev && start <= prev[1] + 0.00001) prev[1] = Math.max(end, prev[1])
    else result.push([start, end])
  }
  return result
}
export function dateKey(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export const blank = (): Day => ({ seconds: 0, complete: 0, shadow: null })
export function bucket(s: Session, at: number) {
  return (s.days[dateKey(new Date(at))] ??= blank())
}
export function allocate(s: Session, end: number, seconds: number, solo = false) {
  let pos = end - seconds * 1000
  while (pos < end) {
    const next = new Date(pos)
    next.setHours(24, 0, 0, 0)
    const until = Math.min(next.getTime(), end)
    const day = bucket(s, pos)
    const key = solo ? 'soloSeconds' : 'seconds'
    day[key] = (day[key] || 0) + (until - pos) / 1000
    pos = until
  }
  s.end = end
}
// Integrate only uninterrupted 'playing' spans. Event boundaries rebase the clock.
// Performance time bounds the actual duration; media time prevents counting stalls.
export class Meter {
  round: Round
  anchor?: { pos: number; now: number; rate: number }
  solo: boolean
  constructor(round = freshRound(), solo = false) {
    this.solo = solo
    this.round = structuredClone(round)
  }
  begin(pos: number, now: number, rate: number) {
    this.anchor = { pos, now, rate }
  }
  stop() {
    this.anchor = undefined
  }
  tick(s: Session, pos: number, now: number, wall: number, duration: number) {
    const base = this.anchor
    if (!base || this.round.settled) return
    const elapsed = (now - base.now) / 1000,
      delta = pos - base.pos
    if (elapsed <= 0) return
    this.begin(pos, now, base.rate)
    if (!(delta > 0 && delta <= elapsed * base.rate + 0.12) || !Number.isFinite(duration)) return
    if (!this.round.spans.length) this.round.validStart = base.pos <= Math.min(1, duration * 0.05)
    this.round.spans = union(this.round.spans, base.pos, Math.min(duration, pos))
    allocate(s, wall, Math.min(elapsed, delta / base.rate), this.solo)
  }
  end(s: Session, duration: number, wall: number) {
    const natural = !!this.anchor && this.anchor.pos >= duration - 0.12
    this.stop()
    if (this.round.settled) return false
    this.round.settled = true
    const sum = this.round.spans.reduce((v, p) => v + p[1] - p[0], 0)
    if (natural && this.round.validStart && duration > 0 && sum / duration >= 0.95) {
      const d = bucket(s, wall)
      if (this.solo) d.soloComplete = (d.soloComplete || 0) + 1
      else d.complete++
      s.end = wall
      return true
    }
    return false
  }
}
export function addDay(d: Day, v: Day) {
  d.seconds += v.seconds
  d.complete += v.complete
  d.soloComplete = (d.soloComplete || 0) + (v.soloComplete || 0)
  d.soloSeconds = (d.soloSeconds || 0) + (v.soloSeconds || 0)
  if (v.shadow != null) d.shadow = (d.shadow ?? 0) + v.shadow
  return d
}
export function daily(sessions: Session[]) {
  const map: Record<string, Day> = {}
  for (const s of sessions)
    for (const [date, d] of Object.entries(s.days)) addDay((map[date] ??= blank()), d)
  return map
}
export function summarize(list: Session[]): Stats {
  const days = daily(list)
  const reported = list.flatMap((s) => s.readings || []).filter((r) => r.confirmation)
  return {
    ...Object.values(days).reduce(addDay, blank()),
    confirmed: reported.filter((r) => r.kind === 'audio').length,
    confirmedSolo: reported.filter((r) => r.kind === 'alone').length,
    dates: new Set(Object.keys(days).filter((k) => practiced(days[k]))),
    last: list.reduce((x, s) => Math.max(x, s.end), 0),
  }
}
export function streak(days: Set<string>, today = new Date()) {
  const d = new Date(today)
  d.setHours(12, 0, 0, 0)
  if (!days.has(dateKey(d))) d.setDate(d.getDate() - 1)
  let n = 0
  while (days.has(dateKey(d))) {
    n++
    d.setDate(d.getDate() - 1)
  }
  return n
}
export const weights = { interest: 40, level: 25, behavior: 15, quality: 10, length: 10 }
export const common = [
  '足球',
  '影视',
  '科技',
  '历史',
  '哲学',
  '成长',
  '旅行',
  '自然',
  '文学',
  '演讲',
  '太空',
  '运动',
]
const links = [
  ['足球', '运动', '成长'],
  ['旅行', '自然', '太空'],
  ['太空', '科技', '历史'],
  ['演讲', '历史', '成长'],
  ['影视', '文学', '哲学'],
  ['哲学', '成长', '文学'],
]
export function near(a: string[], b: string[]) {
  return links.some((set) => a.some((v) => set.includes(v)) && b.some((v) => set.includes(v)))
}
const matches = (a: string[], b: string[]) => a.find((x) => b.includes(x))
export function recommend(items: Material[], p: Profile, stats: Record<string, Stats>) {
  const affinity = new Map<string, number>()
  for (const m of items) {
    const st = stats[m.id]
    const signal = Math.min(
      1,
      (m.favorite ? 0.65 : 0) +
        Math.min(st?.complete || 0, 4) * 0.13 +
        Math.max(0, (st?.dates.size || 0) - 1) * 0.22,
    )
    for (const t of m.topics) affinity.set(t, Math.max(affinity.get(t) || 0, signal))
  }
  const scored = items
    .map((m, index) => {
      const hit = matches(m.topics, p.interests),
        related = near(m.topics, p.interests)
      const gap = Math.abs(grades.indexOf(m.level as any) - grades.indexOf(p.level as any))
      const pref = Math.max(0, ...m.topics.map((t) => affinity.get(t) || 0))
      let val = 0,
        max = 0
      function part(k: keyof typeof weights, v: number) {
        val += weights[k] * v
        max += weights[k]
      }
      if (p.interests.length && m.topics.length) part('interest', hit ? 1 : related ? 0.38 : 0)
      if (m.level && p.level) part('level', Math.max(0, 1 - gap * 0.42))
      if ([...affinity.values()].some(Boolean))
        part('behavior', Math.min(1, pref + (m.favorite ? 0.28 : 0)))
      part('quality', 0.5 + (m.en.length ? 0.32 : 0) + (m.zh.length ? 0.18 : 0))
      if (p.minutes && m.duration) part('length', Math.min(1, (p.minutes * 60) / m.duration))
      const reason = hit
        ? '因为你喜欢' + hit
        : pref
          ? '根据你的收藏与复练'
          : related
            ? '从兴趣延伸到' + m.topics[0]
            : p.level && m.level && gap === 0
              ? '符合你的 ' + p.level + ' 水平'
              : m.origin === 'local'
                ? '来自你的素材库'
                : '编辑精选'
      return {
        m,
        reason,
        score: val / max,
        adjacent: !!p.interests.length && !hit && related,
        index,
      }
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
  const result: typeof scored = []
  while (scored.length) {
    const i = scored.findIndex(
      (r) =>
        !result
          .slice(-2)
          .some(
            (x) => (x.m.creator && x.m.creator === r.m.creator) || x.m.topics[0] === r.m.topics[0],
          ) && r.score >= scored[0].score - 0.14,
    )
    result.push(...scored.splice(Math.max(i, 0), 1))
  }
  return result
}
export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds || 0))
  return (
    (s >= 3600 ? Math.floor(s / 3600) + ':' : '') +
    String(Math.floor(s / 60) % 60).padStart(2, '0') +
    ':' +
    String(s % 60).padStart(2, '0')
  )
}
export function elapsed(s: number | null) {
  return s === null
    ? '未确认'
    : s < 1 && s > 0
      ? '不足 1 秒'
      : s < 60
        ? Math.floor(s) + ' 秒'
        : s < 3600
          ? Math.floor(s / 60) + ' 分 ' + Math.floor(s % 60) + ' 秒'
          : Math.floor(s / 3600) + ' 小时 ' + Math.floor((s / 60) % 60) + ' 分'
}

export const practiced = (d?: Day) => !!(d?.seconds || d?.soloSeconds)
export const unfinished = (p: import('./types.ts').Progress) =>
  !(p.reading?.mode === 'alone' ? p.reading.solo : p.round).settled

// Session-level wall time is a separate estimate from per-round confirmations.
export function estimateShadow(s: Session, amount: number) {
  const total = summarize([s]).seconds
  if (!Number.isInteger(amount) || amount < 0 || amount > Math.ceil(total)) return false
  let left = amount
  const days = Object.values(s.days).filter((d) => d.seconds)
  days.forEach((d, i) => {
    const share = i === days.length - 1 ? left : (amount * d.seconds) / total
    d.shadow = amount ? share : null
    left -= share
  })
  return true
}
