import { db, failure, writeSession } from './db.ts'
import { estimateShadow, freshRound, Meter, unfinished } from './logic.ts'
import type { Material, Progress, ReadingMode, ReadingRound, Session } from './types.ts'

/** One transport, one media element. Only the silent reader runs a separate clock.
 * Position is always in score coordinates, even when the UI shows line numbers. */
export class ReadingTransport {
  p: Progress
  session: Session
  audio: Meter
  solo: Meter
  media!: HTMLVideoElement
  loop = false
  running = false
  finished = false
  mediaError = ''
  storageError = ''
  last?: ReadingRound
  draw = () => {}
  duration: number
  private dirty = false
  private lastFrame = 0
  private frame = 0
  private abort = new AbortController()
  constructor(m: Material, prev?: Progress) {
    this.duration = m.duration
    const position = prev && unfinished(prev) ? prev.position : 0
    this.p = {
      id: m.id,
      mode: 'audio',
      rate: prev?.rate || 1,
      updated: prev?.updated || 0,
      sub: prev?.sub || 'en',
      position,
      round: prev?.round ?? freshRound(),
      reading: prev?.reading ?? {
        mode: 'along',
        pace: 1,
        solo: freshRound(),
        audioPosition: position,
        soloPosition: 0,
      },
    }
    this.audio = new Meter(this.p.round)
    this.solo = new Meter(this.settings.solo, true)
    this.session = {
      id: crypto.randomUUID(),
      mid: m.id,
      title: m.title,
      start: Date.now(),
      end: Date.now(),
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      days: {},
      readings: [],
    }
  }
  get settings() {
    return this.p.reading!
  }
  get alone() {
    return this.settings.mode === 'alone'
  }
  get rate() {
    return this.alone ? this.settings.pace : this.p.rate
  }
  get meter() {
    return this.alone ? this.solo : this.audio
  }
  save = () => {
    if (!this.dirty) return
    this.dirty = false
    this.p.round = this.audio.round
    this.settings.solo = this.solo.round
    this.p.updated = Date.now()
    if (this.alone) this.settings.soloPosition = this.p.position
    else this.settings.audioPosition = this.p.position
    const job = Object.keys(this.session.days).length
      ? writeSession(this.session, this.p)
      : db.progress.put(structuredClone(this.p))
    job
      .then(() => {
        if (this.storageError) {
          this.storageError = ''
          this.draw()
        }
      })
      .catch((e) => {
        this.stopClock()
        this.media.pause()
        this.dirty = true
        this.storageError = failure(e)
        this.draw()
      })
  }
  estimate(seconds: number) {
    if (estimateShadow(this.session, seconds)) {
      this.dirty = true
      this.save()
      this.draw()
    }
  }
  async report(sessionId: string, id: string, checked: boolean) {
    const update = (s: Session) => {
      const r = s.readings?.find((r) => r.id === id)
      if (r) r.confirmation = checked ? { at: Date.now(), basis: 'self-report' } : undefined
    }
    if (sessionId === this.session.id) {
      update(this.session)
      this.dirty = true
      this.save()
      this.draw()
    } else {
      await db.sessions.where('id').equals(sessionId).modify(update)
    }
  }
  private sample(frame = false) {
    const el = this.media
    const now = performance.now()
    const a = this.meter.anchor
    if (!a || (!this.alone && el.seeking)) return
    const pos = this.alone
      ? Math.min(this.duration, a.pos + ((now - a.now) * a.rate) / 1000)
      : el.currentTime
    // Smooth the visual position frequently, integrate wall time on longer spans to
    // avoid undercounting due to decoder clock jitter on short animation frames.
    if (!frame || now - a.now >= 250 || pos >= this.duration)
      this.meter.tick(this.session, pos, now, Date.now(), this.duration)
    this.p.position = pos
    this.dirty = true
  }
  private stopClock() {
    this.meter.stop()
    this.running = false
    cancelAnimationFrame(this.frame)
  }
  private startClock() {
    if (this.meter.round.settled) this.meter.round = freshRound()
    this.running = true
    this.meter.begin(this.p.position, performance.now(), this.rate)
    cancelAnimationFrame(this.frame)
    this.frame = requestAnimationFrame(this.animate)
    this.draw()
  }
  private animate = (now: number) => {
    if (!this.running) return
    if (now - this.lastFrame >= 40) {
      this.lastFrame = now
      this.sample(true)
      if (this.alone && this.p.position >= this.duration) return this.end()
      this.draw()
    }
    this.frame = requestAnimationFrame(this.animate)
  }
  private end() {
    if (this.meter.round.settled || this.finished) return
    this.sample()
    this.last = undefined
    if (this.meter.end(this.session, this.duration, Date.now())) {
      this.last = {
        id: crypto.randomUUID(),
        finished: Date.now(),
        kind: this.alone ? 'alone' : 'audio',
      }
      this.session.readings!.push(this.last)
    }
    this.stopClock()
    this.p.position = this.duration
    this.finished = true
    this.dirty = true
    this.save()
    this.draw()
    if (this.loop) this.restart(true)
  }
  pause = () => {
    this.sample()
    this.stopClock()
    this.media.pause()
    this.save()
    this.draw()
  }
  play = () => {
    if (this.finished || this.p.position >= this.duration - 0.001) return this.restart(true)
    if (this.alone) return this.startClock()
    if (this.media.error) this.media.load()
    this.media.playbackRate = this.p.rate
    this.media.play().catch((e) => {
      if (e.name !== 'AbortError' && !this.alone) {
        this.mediaError = '未能播放，请重试或切换至 Read Alone。'
        this.draw()
      }
    })
  }
  toggle = () => {
    if (this.running || !this.media.paused) this.pause()
    else this.play()
  }
  restart = (resume = this.running) => {
    this.pause()
    this.meter.round = freshRound()
    this.seek(0)
    if (resume) this.play()
  }
  seek = (value: number) => {
    const resume = this.running
    this.sample()
    this.stopClock()
    this.finished = false
    this.last = undefined
    if (this.meter.round.settled) this.meter.round = freshRound()
    this.p.position = Math.max(0, Math.min(this.duration, value))
    if (!this.alone && this.media.readyState) this.media.currentTime = this.p.position
    if (this.alone && resume) this.startClock()
    this.dirty = true
    this.draw()
  }
  subtitles(value: Progress['sub']) {
    this.p.sub = value
    this.dirty = true
    this.save()
    this.draw()
  }
  rateTo(rate: number) {
    this.sample()
    if (this.alone) this.settings.pace = rate
    else this.media.playbackRate = this.p.rate = rate
    if (this.running) this.startClock()
    this.dirty = true
    this.save()
    this.draw()
  }
  switchTo(mode: ReadingMode) {
    if (this.settings.mode === mode) return
    const resume = this.running || !this.media.paused
    if (this.alone !== (mode === 'alone')) {
      this.pause()
      this.settings.mode = mode
      if (!this.alone && this.media.readyState) this.media.currentTime = this.p.position
      if (resume && !this.finished) this.play()
    } else this.settings.mode = mode
    this.dirty = true
    this.save()
    this.draw()
  }
  attach(el: HTMLVideoElement, src: string, draw: () => void) {
    this.media = el
    this.draw = draw
    const { signal } = (this.abort = new AbortController())
    const on = (event: string, cb: () => void) => el.addEventListener(event, cb, { signal })
    const playing = () => {
      if (this.alone || el.ended || el.paused || el.seeking || el.readyState < 2) return
      this.mediaError = ''
      this.p.position = el.currentTime
      this.startClock()
    }
    on('loadedmetadata', () => {
      if (Number.isFinite(el.duration)) this.duration = el.duration
      el.playbackRate = this.p.rate
      if (!this.alone && this.p.position > 0) el.currentTime = this.p.position
      draw()
    })
    on('playing', playing)
    on('seeked', playing)
    on('seeking', () => {
      if (!this.alone) {
        this.stopClock()
        this.p.position = el.currentTime
        this.dirty = true
        draw()
      }
    })
    const suspend = () => {
      if (this.alone || el.ended || !this.running) return
      this.sample()
      this.stopClock()
      this.save()
      draw()
    }
    on('pause', () => {
      if (el.paused) suspend()
    })
    on('waiting', suspend)
    on('ended', () => {
      if (!this.alone && el.ended) this.end()
    })
    on('error', () => {
      if (!this.alone) this.stopClock()
      this.mediaError = '朗诵载入失败，可重试或切换至 Read Alone。'
      draw()
    })
    const flush = () => {
      this.sample()
      this.save()
    }
    const timer = setInterval(flush, 1250)
    document.addEventListener(
      'visibilitychange',
      () => {
        if (this.alone && document.hidden) this.pause()
        else flush()
      },
      { signal },
    )
    window.addEventListener('pagehide', this.pause, { signal })
    el.src = src
    return () => {
      this.draw = () => {}
      this.pause()
      this.abort.abort()
      clearInterval(timer)
      el.removeAttribute('src')
      el.load()
    }
  }
}
