import { useEffect, useRef, useState } from 'react'
import Plyr from 'plyr'
import 'plyr/dist/plyr.css'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ArrowLeft,
  Headphones,
  Maximize,
  Minimize,
  Repeat,
  Video,
  Subtitles,
  Check,
  ChevronDown,
  ArrowUpRight,
} from 'lucide-react'
import { db, exclusive, useAsset, writeSession, failure } from './db.ts'
import { Mark, Modal, go, tell, Picture } from './common.tsx'
import { Meter, cueAt, elapsed, freshRound, summarize } from './logic.ts'
import type { Material, Progress, Session, Sub } from './types.ts'

const rates = [0.75, 1, 1.25, 1.5, 1.75, 2]
const names = { en: '英文原文', zh: '中文译文', both: '双语字幕', off: '关闭字幕' }
const subModes = Object.keys(names) as Sub[]
function supported(m: Material, s: Sub) {
  return s === 'off' || (s === 'both' ? m.en.length && m.zh.length : m[s].length) > 0
}
const back = () =>
  go(['/', '/space', '/practice'].includes(history.state?.from) ? history.state.from : '/practice')
export default function Player({ m }: { m: Material }) {
  const [ready, R] = useState<{ p?: Progress; prior: ReturnType<typeof summarize> }>(),
    [err, E] = useState('')
  useEffect(() => {
    let release = () => {},
      gone = false
    exclusive(async () => {
      const [p, prev] = await Promise.all([
        db.progress.get(m.id),
        db.sessions.where('mid').equals(m.id).toArray(),
      ])
      if (gone) return
      R({ p, prior: summarize(prev) })
      await new Promise<void>((resolve) => {
        release = resolve
      })
    }).catch((e) => E(failure(e)))
    return () => {
      gone = true
      queueMicrotask(() => release())
    }
  }, [m.id])
  if (!ready)
    return (
      <main className="frame">
        <button onClick={back}>
          <ArrowLeft />
          返回
        </button>
        <p role="status">{err || '正在读取练习进度…'}</p>
      </main>
    )
  return <Room m={m} prior={ready.prior} previous={ready.p} />
}
function Room({
  m,
  prior,
  previous,
}: {
  m: Material
  prior: ReturnType<typeof summarize>
  previous?: Progress
}) {
  const init: Progress = {
    id: m.id,
    rate: previous?.rate ?? 1,
    position: previous?.round.settled ? 0 : previous?.position || 0,
    round: previous?.round.settled ? freshRound() : (previous?.round ?? freshRound()),
    mode: m.video ? previous?.mode || 'video' : 'audio',
    updated: previous?.updated || 0,
    sub:
      previous && supported(m, previous.sub)
        ? previous.sub
        : m.en.length
          ? 'en'
          : m.zh.length
            ? 'zh'
            : 'off',
  }
  const p = useRef(init).current
  const session = useRef<Session>({
    id: crypto.randomUUID(),
    mid: m.id,
    title: m.title,
    start: Date.now(),
    end: Date.now(),
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    days: {},
  }).current
  const [meter] = useState(() => new Meter(p.round))
  const [, render] = useState(0),
    refresh = () => render((x) => x + 1)
  const video = useRef<HTMLVideoElement | null>(null),
    mount = useRef<HTMLDivElement>(null),
    screen = useRef<HTMLDivElement>(null)
  const [fullscreen, FS] = useState(false),
    [loop, L] = useState(false),
    loopRef = useRef(false)
  const [error, E] = useState(''),
    [storeError, SE] = useState(''),
    [confirm, C] = useState(false),
    [amount, N] = useState('')
  const [active, Playing] = useState(false)
  const resume = useRef(false)
  const urlRef = p.mode === 'audio' && m.audio ? m.audio : m.video
  const { url, error: missing } = useAsset(urlRef)
  const totals = summarize([session])
  const sourceError = missing ? '找不到本地文件，请回到素材库重新导入。' : error
  const live = useLiveQuery(() => db.materials.get(m.id), [m.id])
  const save = () => {
    if (!Object.keys(session.days).length) return
    p.round = meter.round
    p.updated = session.end
    writeSession(session, p)
      .then(() => SE(''))
      .catch((e) => {
        video.current?.pause()
        SE(failure(e))
      })
  }
  const tick = (el: HTMLVideoElement) => {
    if (!el.seeking) meter.tick(session, el.currentTime, performance.now(), Date.now(), el.duration)
    p.position = el.currentTime
  }
  useEffect(() => {
    if (!url || !mount.current) return
    const host = mount.current
    const el = document.createElement('video')
    video.current = el
    el.preload = 'auto'
    el.playsInline = true
    el.setAttribute('aria-label', m.title)
    host.appendChild(el)
    const ply = new Plyr(el, {
      controls: [
        'rewind',
        'play',
        'fast-forward',
        'progress',
        'current-time',
        'duration',
        'mute',
        'volume',
      ],
      seekTime: 10,
      clickToPlay: true,
      keyboard: { focused: false, global: false },
      fullscreen: { enabled: false },
      resetOnEnd: false,
      hideControls: false,
      invertTime: false,
      toggleInvert: false,
      disableContextMenu: false,
      iconUrl: '/plyr.svg',
      loadSprite: false,
      blankVideo: 'data:video/mp4;base64,',
      storage: { enabled: false },
      speed: { selected: p.rate, options: rates },
      i18n: {
        play: '播放',
        pause: '暂停',
        seek: '播放进度',
        mute: '静音',
        unmute: '取消静音',
        volume: '音量',
        rewind: '后退 10 秒',
        fastForward: '前进 10 秒',
        currentTime: '当前时间',
        duration: '总时长',
      },
    })
    const abort = new AbortController()
    function on(name: string, fn: () => void) {
      el.addEventListener(name, fn, { signal: abort.signal })
    }
    const play = () =>
      el.play().catch((e) => {
        if (e.name !== 'AbortError') E('浏览器暂停了播放。请点击播放，或检查文件编码。')
      })
    const begin = () => {
      if (el.seeking || el.paused || el.ended || el.readyState < 2) return
      if (meter.round.settled) meter.round = freshRound()
      meter.begin(el.currentTime, performance.now(), el.playbackRate)
      Playing(true)
    }
    const stop = () => {
      if (!el.seeking) tick(el)
      meter.stop()
      save()
      refresh()
    }
    let loaded = false
    on('loadedmetadata', () => {
      loaded = true
      el.playbackRate = p.rate
      if (p.position > 0 && p.position < el.duration) el.currentTime = p.position
      if (resume.current) {
        resume.current = false
        play()
      }
      refresh()
    })
    on('playing', () => {
      E('')
      begin()
    })
    on('timeupdate', () => {
      if (loaded) {
        tick(el)
        refresh()
      }
    })
    on('waiting', () => {
      if (!el.ended) stop()
    })
    on('seeking', () => {
      meter.stop()
      p.position = el.currentTime
      refresh()
    })
    on('seeked', () => {
      p.position = el.currentTime
      if (!el.ended && !el.paused) begin()
      save()
      refresh()
    })
    on('ratechange', () => {
      if (meter.anchor) {
        tick(el)
        begin()
      }
    })
    on('pause', () => {
      Playing(false)
      if (!el.ended && loaded) stop()
    })
    on('ended', () => {
      if (meter.round.settled || !el.ended) return
      tick(el)
      meter.end(session, el.duration, Date.now())
      p.position = 0
      save()
      Playing(false)
      refresh()
      if (loopRef.current) {
        el.currentTime = 0
        play()
      }
    })
    on('error', () => {
      meter.stop()
      Playing(false)
      E('这段文件无法解码或已损坏，请更换编码或重新导入。')
    })
    const flush = () => {
      if (loaded && meter.anchor) {
        tick(el)
        save()
      }
    }
    const timer = setInterval(flush, 1250)
    document.addEventListener('visibilitychange', flush, { signal: abort.signal })
    window.addEventListener('pagehide', flush, { signal: abort.signal })
    document.addEventListener('fullscreenchange', () => FS(!!document.fullscreenElement), {
      signal: abort.signal,
    })
    window.addEventListener(
      'keydown',
      (e) => {
        if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return
        if (e.key === 'Escape') FS(false)
        if ((e.target as HTMLElement)?.closest('button,input,select,a,textarea')) return
        if (e.code === 'Space' || e.key === 'k') {
          e.preventDefault()
          el.paused ? play() : el.pause()
        }
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault()
          el.currentTime = Math.max(
            0,
            Math.min(el.duration || 0, el.currentTime + (e.key === 'ArrowRight' ? 10 : -10)),
          )
        }
      },
      { signal: abort.signal },
    )
    el.src = url
    return () => {
      flush()
      abort.abort()
      clearInterval(timer)
      meter.stop()
      el.pause()
      ply.destroy()
      el.removeAttribute('src')
      host.replaceChildren()
      video.current = null
    }
  }, [url])
  function changeMode() {
    const el = video.current
    if (!el || !m.video) return
    if (m.audio && !m.synced) return tell('这两份文件还未确认时间轴，不能同步切换。')
    if (!el.ended && el.readyState >= 1) tick(el)
    if (m.audio) {
      resume.current = !el.paused && !el.ended
      el.pause()
      meter.stop()
    }
    p.mode = p.mode === 'video' ? 'audio' : 'video'
    save()
    refresh()
  }
  function full() {
    if (document.fullscreenElement) {
      document.exitFullscreen()
      return
    }
    if (fullscreen) return FS(false)
    if (screen.current?.requestFullscreen) screen.current.requestFullscreen().catch(() => FS(true))
    else FS(true)
  }
  function shadow() {
    const n = Number(amount)
    const max = Math.ceil(totals.seconds)
    if (!(Number.isInteger(n) && n > 0 && n <= max)) return
    // An estimate is attributed to the same dates in proportion to played wall time.
    let left = n,
      days = Object.values(session.days).filter((d) => d.seconds)
    days.forEach((d, i) => {
      d.shadow = i === days.length - 1 ? left : (n * d.seconds) / totals.seconds
      left -= d.shadow
    })
    save()
    C(false)
    refresh()
  }
  const time = video.current?.currentTime || 0
  const text1 = ['en', 'both'].includes(p.sub) && cueAt(m.en, time),
    text2 = ['zh', 'both'].includes(p.sub) && cueAt(m.zh, time)
  return (
    <div className="player">
      <main className="room">
        <div className="between roomtop">
          <button onClick={back}>
            <ArrowLeft />
            返回
          </button>
          <div className="logo">
            beyond<span>.</span>
          </div>
          <Mark m={live || m} />
        </div>
        <div ref={screen} className={'theater ' + p.mode + (fullscreen ? ' full' : '')}>
          <div className="stage">
            <div className="mount" ref={mount} />
            {p.mode === 'audio' && (
              <div className="album">
                <Picture m={m} />
                <div>
                  <Headphones />
                  <h2>{m.title}</h2>
                  <p>{m.creator || '本地音频'}</p>
                </div>
              </div>
            )}
            {!active && !sourceError && (
              <button
                className={'bigplay' + (p.position > 0 ? ' resume' : '')}
                aria-label="开始播放"
                onClick={() => video.current?.play().catch(() => E('无法播放，请检查文件。'))}
              >
                <svg viewBox="0 0 24 24" fill="currentColor">
                  <path d="M6 3.8Q6 2 8 3L21 11Q22 12 21 13L8 21Q6 22 6 20Z" />
                </svg>
              </button>
            )}
            {sourceError && (
              <p className="mediaerror" role="alert">
                {sourceError}
              </p>
            )}
            {p.sub !== 'off' && (
              <div className="subs" aria-live="off">
                {text1 && <span lang="en">{text1}</span>}
                {text2 && <span>{text2}</span>}
              </div>
            )}
          </div>
          <div className="tools">
            <button
              disabled={!m.video || !url}
              aria-label={!m.video ? '仅音频' : p.mode === 'video' ? '切换到音频' : '切换到视频'}
              onClick={changeMode}
            >
              {p.mode === 'video' ? <Video /> : <Headphones />}
              {p.mode === 'video' ? '视频' : '音频'}
            </button>
            <label>
              <select
                aria-label="播放速度"
                value={p.rate}
                onChange={(e) => {
                  p.rate = +e.target.value
                  if (video.current) video.current.playbackRate = p.rate
                  save()
                  refresh()
                }}
              >
                {rates.map((n) => (
                  <option key={n} value={n}>
                    {n}×
                  </option>
                ))}
              </select>
              <ChevronDown />
            </label>
            <button
              aria-label="整段循环"
              aria-pressed={loop}
              onClick={() => {
                loopRef.current = !loop
                L(!loop)
              }}
            >
              <Repeat />
              <span>循环</span>
            </button>
            <label>
              <Subtitles />
              <select
                aria-label="字幕"
                value={p.sub}
                onChange={(e) => {
                  p.sub = e.target.value as Sub
                  save()
                  refresh()
                }}
              >
                {subModes.map((k) => (
                  <option key={k} disabled={!supported(m, k)} value={k}>
                    {names[k] + (supported(m, k) ? '' : '（缺少字幕）')}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </label>
            <button aria-label="全屏" onClick={full}>
              {fullscreen ? <Minimize /> : <Maximize />}
            </button>
          </div>
        </div>
        {storeError && (
          <div role="alert">
            {storeError} <button onClick={save}>重新保存</button>
          </div>
        )}
        <div className="after">
          <div>
            <h1>{m.title}</h1>
            <p>{[m.creator, m.level && m.level + ' 估计', ...m.topics].filter(Boolean).join(' · ')}</p>
          </div>
          <button
            className="confirm"
            disabled={totals.seconds <= 0}
            onClick={() => {
              N(totals.shadow ? String(Math.round(totals.shadow)) : '')
              C(true)
            }}
          >
            <Check />
            {totals.shadow ? '跟读已确认 · ' + elapsed(totals.shadow) : '本次进行了跟读'}
          </button>
        </div>
        <div className="figures">
          <div>
            本次有效播放<strong>{elapsed(totals.seconds)}</strong>
          </div>
          <div>
            累计有效播放<strong>{elapsed(prior.seconds + totals.seconds)}</strong>
          </div>
          <div>
            累计完整播放<strong>{prior.complete + totals.complete} 次</strong>
          </div>
          <div>
            本次跟读 · 自报<strong>{elapsed(totals.shadow)}</strong>
          </div>
        </div>
        <div className="credits">
          {m.url ? (
            <>
              <a target="_blank" rel="noreferrer" href={m.url}>
                {m.credit}
                <ArrowUpRight />
              </a>{' '}
              ·{' '}
              {m.license?.includes('CC') ? (
                <a
                  target="_blank"
                  rel="noreferrer"
                  href="https://creativecommons.org/licenses/by-sa/4.0/"
                >
                  {m.license}
                </a>
              ) : (
                m.license
              )}
              <p>
                {m.id === 'time'
                  ? '封面为档案画面'
                  : m.id === 'moon'
                    ? '封面为 NASA / Bill Anders《地出》'
                    : '封面为 AI 创作的主题配图'}{' '}
                · 字幕由 Beyond 整理
              </p>
            </>
          ) : (
            <>
              本地导入 · 播放数据仅保存在此浏览器中。
              {!m.en.length && !m.zh.length ? ' 未添加字幕，可在 My Space 中补充。' : ''}
            </>
          )}
        </div>
        {confirm && (
          <Modal title="本次进行了跟读" onClose={() => C(false)}>
            <p>
              这次实际播放了 {elapsed(totals.seconds)}
              。请估计其中开口跟读的时间，记录可在本次离开前修改。
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                shadow()
              }}
            >
              <label>
                跟读秒数
                <input
                  type="number"
                  required
                  min="1"
                  max={Math.ceil(totals.seconds)}
                  value={amount}
                  onChange={(e) => N(e.target.value)}
                  placeholder={'1 – ' + Math.ceil(totals.seconds)}
                />
              </label>
              <div className="actions">
                <button className="primary">确认记录</button>
              </div>
            </form>
          </Modal>
        )}
      </main>
    </div>
  )
}
