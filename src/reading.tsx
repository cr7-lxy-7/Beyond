import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  BookOpen,
  BookOpenText,
  ChevronDown,
  ChevronLeft,
  Ellipsis,
  Headphones,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Check,
  Undo2,
} from 'lucide-react'
import { db } from './db.ts'
import { clock, elapsed, summarize } from './logic.ts'
import { Mark, Modal, run } from './common.tsx'
import type { Material, Progress, Sub } from './types.ts'
import { ReadingTransport } from './readingTransport.ts'
import './reading.css'

const modes = [
  ['listen', 'Listen', Headphones],
  ['along', 'Read Along', BookOpen],
  ['alone', 'Read Alone', BookOpenText],
] as const
const rates = [0.75, 0.9, 1, 1.25, 1.5, 1.75, 2]
const time = (t: number) => clock(t).replace(/^0/, '')
type ReaderProps = { m: Material; t: ReadingTransport; index: number }

const Verses = memo(function Verses({ m, t, index }: ReaderProps & { sub: Sub }) {
  const track = useRef<HTMLDivElement>(null)
  const windowRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const box = windowRef.current!,
      list = track.current!
    function align() {
      const row = list.children[index] as HTMLElement
      const center = row.offsetTop + row.offsetHeight / 2
      const focus = box.clientHeight * 0.46
      // At the opening, let the entire first stanza occupy the reading space.
      const offset = Math.min(0, focus - center)
      list.style.transform = 'translate3d(0,' + offset + 'px,0)'
    }
    const ro = new ResizeObserver(align)
    ro.observe(box)
    ro.observe(list)
    align()
    return () => ro.disconnect()
  }, [index, t.p.sub])
  const touch = useRef(0)
  const step = (n: number) => {
    const next = m.en[index + n]
    if (next) {
      t.pause()
      t.seek(next.start)
    }
  }
  return (
    <div
      ref={windowRef}
      className="poem-window"
      lang="en"
      aria-label="同步诗句"
      onTouchStart={(e) => {
        touch.current = e.touches[0].clientY
      }}
      onTouchEnd={(e) => {
        const dy = e.changedTouches[0].clientY - touch.current
        if (Math.abs(dy) > 32) step(dy > 0 ? -1 : 1)
      }}
    >
      <div className="poem-track" ref={track}>
        {m.en.map((line, i) => {
          const delta = Math.abs(index - i)
          const current = index === i
          return (
            <button
              key={i}
              tabIndex={current ? 0 : -1}
              aria-current={current ? 'true' : undefined}
              data-line={i + 1}
              className={'verse' + (i && !(i % 5) ? ' stanza' : '')}
              style={{ opacity: [1, 0.94, 0.78, 0.64, 0.55][delta] ?? 0.43 }}
              onClick={() => t.seek(line.start)}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
                e.preventDefault()
                const n = e.key === 'ArrowUp' ? -1 : 1
                step(n)
                ;(track.current?.children[index + n] as HTMLElement)?.focus({ preventScroll: true })
              }}
            >
              <span>
                {t.p.sub !== 'zh' && line.text}
                {(t.p.sub === 'both' || t.p.sub === 'zh') && (
                  <small lang="zh-CN">{m.zh[i].text}</small>
                )}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
})

function Details({ m, t, index, close }: ReaderProps & { close: () => void }) {
  const [tab, set] = useState(0)
  const list = useLiveQuery(() => db.sessions.where('mid').equals(m.id).toArray(), [m.id]) || []
  const stats = summarize(list)
  const active = summarize([t.session])
  const rounds = list
    .flatMap((s) => (s.readings || []).map((r) => ({ session: s.id, r })))
    .sort((a, b) => b.r.finished - a.r.finished)
  return (
    <Modal title="The Road Not Taken" onClose={close}>
      <div className="poem-details">
        <div className="pages">
          {['全文', '练习记录', '播放与来源'].map((v, i) => (
            <button key={i} aria-pressed={tab === i} onClick={() => set(i)}>
              {v}
            </button>
          ))}
        </div>
        {tab === 0 && (
          <>
            <p>点选任意一行，从那里继续。</p>
            {m.en.map((line, i) => (
              <button
                key={i}
                className="full-line"
                lang="en"
                aria-current={i === index}
                onClick={() => {
                  t.seek(line.start)
                  t.save()
                  close()
                }}
              >
                {line.text}
                <small lang="zh-CN">{m.zh[i].text}</small>
              </button>
            ))}
          </>
        )}
        {tab === 1 && (
          <>
            <p>
              完整播放 {stats.complete} 次 · {elapsed(stats.seconds)}
              <br />
              完整自读 {stats.soloComplete} 次 · {elapsed(stats.soloSeconds || 0)}
              <br />
              已确认跟读 {stats.confirmed} 次 · 朗读 {stats.confirmedSolo} 次
            </p>
            {active.seconds > 0 && (
              <form
                className="estimate"
                onSubmit={(e) => {
                  e.preventDefault()
                  t.estimate(Number(new FormData(e.currentTarget).get('estimate')))
                }}
              >
                <label>
                  本次跟读秒数 · 自报（{elapsed(active.shadow)}）
                  <input
                    type="number"
                    name="estimate"
                    min={0}
                    max={Math.ceil(active.seconds)}
                    placeholder={'0 – ' + Math.ceil(active.seconds) + ' 秒，填 0 清除'}
                    required
                  />
                </label>
                <button>保存</button>
              </form>
            )}
            <p>完整轮次可在这里补记或撤销开口确认。自报时长单独记录。</p>
            {rounds.map(({ session, r }) => (
              <button
                className="report"
                key={r.id}
                aria-pressed={!!r.confirmation}
                onClick={() => run(t.report(session, r.id, !r.confirmation))}
              >
                {new Date(r.finished).toLocaleString('zh-CN')}
                <span>
                  {r.confirmation ? '撤销' : '确认'}
                  {r.kind === 'alone' ? '朗读' : '跟读'}
                </span>
              </button>
            ))}
          </>
        )}
        {tab === 2 && (
          <>
            <label>
              字幕
              <select
                aria-label="字幕"
                value={t.p.sub}
                onChange={(e) => {
                  t.subtitles(e.target.value as Sub)
                }}
              >
                <option value="en">英文原文</option>
                <option value="both">双语字幕</option>
                <option value="zh">中文译文</option>
                <option value="off">关闭字幕</option>
              </select>
            </label>
            <label>
              朗诵音量
              <input
                type="range"
                min="0"
                max="1"
                step=".01"
                defaultValue={t.media.volume}
                onChange={(e) => {
                  t.media.volume = Number(e.target.value)
                }}
              />
            </label>
            <div className="pages">
              <button
                onClick={() => {
                  t.restart()
                  close()
                }}
              >
                从头读
              </button>
              <button
                onClick={() => {
                  t.seek(t.p.position - 10)
                  close()
                }}
              >
                后退 10 秒
              </button>
              <button
                onClick={() => {
                  t.seek(t.p.position + 10)
                  close()
                }}
              >
                前进 10 秒
              </button>
              {document.fullscreenEnabled && (
                <button
                  onClick={() => {
                    run(
                      document.fullscreenElement
                        ? document.exitFullscreen()
                        : document.documentElement.requestFullscreen(),
                    )
                    close()
                  }}
                >
                  全屏
                </button>
              )}
            </div>
            <p>
              空格播放或暂停，左右键跳转 10
              秒。上下滑动诗行可逐行定位。自读按行显示进度，节奏独立保存。
            </p>
            <p>
              Robert Frost ·{' '}
              <a
                href="https://www.gutenberg.org/files/29345/29345-h/29345-h.htm"
                target="_blank"
                rel="noreferrer"
              >
                Mountain Interval
              </a>{' '}
              (1916)
              <br />
              真人朗诵 ·{' '}
              <a href={m.url} target="_blank" rel="noreferrer">
                Neil Carmichael
              </a>{' '}
              (2020)
              <br />
              完整转码、中文字幕与校时 ·{' '}
              <a
                href="https://creativecommons.org/licenses/by-sa/4.0/"
                target="_blank"
                rel="noreferrer"
              >
                CC BY-SA 4.0
              </a>
              <br />
              秋林为 AI 创作的情境配图。
            </p>
          </>
        )}
      </div>
    </Modal>
  )
}

export default function Reading({
  m,
  previous,
  back,
}: {
  m: Material
  previous?: Progress
  back: () => void
}) {
  const [t] = useState(() => new ReadingTransport(m, previous))
  const [, render] = useState(0)
  const [details, open] = useState(false)
  const media = useRef<HTMLVideoElement>(null)
  useEffect(() => t.attach(media.current!, m.audio!, () => render((x) => x + 1)), [t, m.audio])
  const index = Math.max(
    0,
    m.en.findLastIndex((l) => l.start <= t.p.position + 0.0001),
  )
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        details ||
        (e.target as HTMLElement).closest('input,select')
      )
        return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        t.seek(t.p.position + (e.key === 'ArrowRight' ? 10 : -10))
      } else if (
        e.key === 'k' ||
        (e.code === 'Space' && !(e.target as HTMLElement).closest('button'))
      ) {
        e.preventDefault()
        t.toggle()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [t, details])
  const last = t.last
  return (
    <main className={'wood ' + t.settings.mode} lang="en">
      <picture aria-hidden="true" className="wood-scene">
        <source media="(min-aspect-ratio: 11/10)" srcSet="/library/wood-wide.webp" />
        <img src="/library/wood.webp" alt="" fetchPriority="high" />
      </picture>
      <video hidden playsInline preload="auto" ref={media} />
      <div className="wood-top">
        <button aria-label="返回" onClick={back}>
          <ChevronLeft />
        </button>
        <div>beyond.</div>
        <Mark m={m} />
        <button
          aria-label="全文、练习记录与设置"
          title="全文、练习记录与设置"
          onClick={() => {
            t.pause()
            open(true)
          }}
        >
          <Ellipsis />
        </button>
      </div>
      <div className="poem-title">
        <div>Immersive Reading</div>
        <h1>The Road Not Taken</h1>
        <p>Robert Frost</p>
        <em>Read aloud. Feel the language.</em>
      </div>
      {t.p.sub !== 'off' && <Verses m={m} index={index} t={t} sub={t.p.sub} />}
      <div className="wood-footer">
        {t.storageError ? (
          <button className="poem-hint" role="alert" onClick={t.save}>
            {t.storageError} 重试保存
          </button>
        ) : t.mediaError && !t.alone ? (
          <button className="poem-hint" role="alert" onClick={t.play}>
            {t.mediaError}
          </button>
        ) : (
          t.finished && (
            <div className="poem-hint">
              <button onClick={t.play}>
                <RotateCcw />
                再读一遍
              </button>
              {last && (
                <button
                  aria-pressed={!!last.confirmation}
                  onClick={() => run(t.report(t.session.id, last.id, !last.confirmation))}
                >
                  {last.confirmation ? <Undo2 /> : <Check />}
                  {last.confirmation
                    ? '撤销确认'
                    : last.kind === 'audio'
                      ? '本次有跟读'
                      : '本次有朗读'}
                </button>
              )}
            </div>
          )
        )}
        <div className="wood-glass">
          <div className="wood-modes" role="group" aria-label="阅读模式">
            {modes.map(([key, text, Icon]) => (
              <button
                key={key}
                aria-pressed={key === t.settings.mode}
                onClick={() => t.switchTo(key)}
              >
                <Icon />
                {text}
              </button>
            ))}
          </div>
          <div className="wood-controls">
            <button
              className="wood-play"
              aria-label={
                t.running ? '暂停' : t.finished ? '重新播放' : t.alone ? '开始自读' : '播放'
              }
              onClick={t.toggle}
            >
              {t.running ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
            </button>
            <button
              className="rewind"
              aria-label="重新开始"
              title="重新开始"
              onClick={() => t.restart()}
            >
              <RotateCcw />
            </button>
            <span>{t.alone ? 'Line ' + (index + 1) : time(t.p.position)}</span>
            <input
              type="range"
              aria-label={t.alone ? '自读位置' : '播放进度'}
              min="0"
              max={t.duration}
              step="0.01"
              aria-valuetext={t.alone ? '第 ' + (index + 1) + ' 行' : time(t.p.position)}
              value={t.p.position}
              onChange={(e) => t.seek(e.target.valueAsNumber)}
              style={
                { '--progress': (100 * t.p.position) / t.duration + '%' } as React.CSSProperties
              }
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                  e.preventDefault()
                  const d = e.key === 'ArrowLeft' ? -1 : 1
                  t.seek(t.alone ? (m.en[index + d]?.start ?? t.p.position) : t.p.position + d * 5)
                }
              }}
            />
            <span>{t.alone ? m.en.length : time(t.duration)}</span>
            <label className="wood-rate">
              {t.rate}×<ChevronDown />
              <select
                aria-label={t.alone ? '自读节奏' : '播放速度'}
                value={t.rate}
                onChange={(e) => t.rateTo(+e.target.value)}
              >
                {rates.map((n) => (
                  <option key={n} value={n}>
                    {n}×
                  </option>
                ))}
              </select>
            </label>
            <button
              className="repeat"
              aria-pressed={t.loop}
              aria-label="整篇循环"
              title="整篇循环"
              onClick={() => {
                t.loop = !t.loop
                t.draw()
              }}
            >
              <Repeat />
            </button>
          </div>
        </div>
      </div>
      {details && <Details m={m} index={index} t={t} close={() => open(false)} />}
    </main>
  )
}
