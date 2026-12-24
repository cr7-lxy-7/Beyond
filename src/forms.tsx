import { useRef, useState } from 'react'
import { Check, FileText, Headphones, Plus, Trash, Upload, Video } from 'lucide-react'
import { db, inspect, storeMaterial, remove, failure } from './db.ts'
import { grades, type Profile, type Material, type Level } from './types.ts'
import { common, parseSubtitles } from './logic.ts'
import { Modal, go, tell } from './common.tsx'
import { edition } from './edition.ts'

function Levels({ value, onChange }: { value: string; onChange: (v: Level) => void }) {
  return (
    <select aria-label="难度估计" value={value} onChange={(e) => onChange(e.target.value as Level)}>
      <option value="">暂不确定</option>
      {grades.map((g) => (
        <option key={g}>{g}</option>
      ))}
    </select>
  )
}
const split = (s: string) => [
  ...new Set(
    s
      .split(/[、,，;；\n]/)
      .map((w) => w.trim())
      .filter(Boolean),
  ),
]
export function MaterialForm({ m, close }: { m?: Material; close: () => void }) {
  const [title, T] = useState(m?.title || ''),
    [creator, C] = useState(m?.creator || ''),
    [topics, P] = useState(m?.topics.join('，') || ''),
    [level, L] = useState<Level>(m?.level || '')
  const [files, F] = useState<Partial<Record<'video' | 'audio' | 'en' | 'zh', File>>>({}),
    [error, E] = useState(''),
    [busy, B] = useState(false)
  const [agree, A] = useState(false),
    [deleting, D] = useState(false),
    [history, H] = useState(false)
  const built = m?.origin === 'edition'
  const both = !!((files.video || m?.video) && (files.audio || m?.audio))
  const needsConfirm = both && (!m?.synced || !!files.video || !!files.audio)
  const inputs = [
    ['video', '视频', 'MP4 / WebM', 'video/*,.mp4,.webm', Video],
    ['audio', '音频', 'MP3 / M4A / WAV', 'audio/*,.mp3,.m4a,.wav', Headphones],
    ['en', '英文原文', 'SRT / VTT', '.vtt,.srt', FileText],
    ['zh', '中文译文', 'SRT / VTT', '.vtt,.srt', FileText],
  ] as const
  async function save() {
    if (busy) return
    E('')
    B(true)
    try {
      if (!m && !files.video && !files.audio) throw Error('请选择一个视频或音频文件。')
      if (!title.trim()) throw Error('请填写素材标题。')
      const id = m?.id || crypto.randomUUID()
      const next: Material = {
        created: Date.now(),
        duration: 0,
        origin: 'local',
        favorite: false,
        en: [],
        zh: [],
        ...m,
        id,
        title: title.trim(),
        creator: creator.trim(),
        topics: split(topics),
        level,
      }
      const assets: Record<string, Blob> = {},
        removed: string[] = []
      for (const k of ['en', 'zh'] as const) {
        const file = files[k]
        if (!file) continue
        if (!/\.(srt|vtt)$/i.test(file.name) || file.size > 8 * 1024 * 1024)
          throw Error('请使用 8 MB 以内的 SRT 或 VTT 字幕。')
        const lines = await file.text()
        if (lines.includes('�')) throw Error('字幕编码异常，请转换为 UTF-8 后重试。')
        next[k] = parseSubtitles(lines)
      }
      const add = (k: 'video' | 'audio' | 'cover', blob: Blob) => {
        if (next[k]) removed.push(next[k]!)
        const key = crypto.randomUUID()
        assets[key] = blob
        next[k] = key
      }
      let duration = (!files.video && m?.video) || (!files.audio && m?.audio) ? m?.duration : undefined
      for (const k of ['video', 'audio'] as const) {
        const f = files[k]
        if (!f) continue
        const info = await inspect(f, k)
        if (duration && both && Math.abs(duration - info.duration) > 0.5)
          throw Error('音视频时长相差超过 0.5 秒。请使用同时间轴的文件，或分开导入。')
        duration ??= info.duration
        if (k === 'video' || !next.video) next.duration = info.duration
        if (info.cover) add('cover', info.cover)
        add(k, f)
      }
      if (needsConfirm && !agree) throw Error('请确认两份文件起点一致且时间轴同步。')
      if (both) next.synced = true
      for (const key of ['en', 'zh'] as const)
        if (next[key].length && next[key][0].start >= next.duration)
          throw Error('字幕起点超出媒体时长，请核对文件。')
      await storeMaterial(next, assets, removed)
      close()
      tell(m ? '素材已更新' : '已存入本地素材库')
      if (!m) go('/player/' + id)
    } catch (e) {
      E(failure(e))
    } finally {
      B(false)
    }
  }
  if (deleting && m)
    return (
      <Modal title="删除素材？" onClose={() => D(false)}>
        <p>
          将移除《{m.title}》和保存的进度。{built ? '可在设置中恢复精选。' : '磁盘上的原文件不受影响。'}
        </p>
        <label className="check">
          <input type="checkbox" checked={history} onChange={(e) => H(e.target.checked)} />
          同时永久清除这段素材的学习记录
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button onClick={() => D(false)}>取消</button>
          <button
            className="danger"
            disabled={busy}
            onClick={async () => {
              B(true)
              try {
                await remove(m, history)
                close()
                tell('已删除素材')
              } catch (e) {
                E(failure(e))
              } finally {
                B(false)
              }
            }}
          >
            确认删除
          </button>
        </div>
      </Modal>
    )
  return (
    <Modal title={m ? '管理素材' : '导入本地素材'} onClose={() => !busy && close()} wide>
      <p className="muted">
        {built
          ? '精选原声保留出处，可自定义标题和标签。'
          : '请仅导入有权使用的文件。素材保存在此浏览器中，不会上传。'}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        {!built && (
          <div className="formgrid">
            {inputs.map(([k, label, desc, accept, I]) => {
              const present = k === 'video' || k === 'audio' ? !!m?.[k] : !!m?.[k].length
              return (
                <label key={k} className={'pickfile' + (files[k] || present ? ' filled' : '')}>
                  <I />
                  <span>
                    {label}
                    <small>{files[k]?.name || (present ? '已添加 · 点击替换' : desc)}</small>
                  </span>
                  <input
                    type="file"
                    aria-label={label}
                    accept={accept}
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      F({ ...files, [k]: f })
                      E('')
                      if (k === 'video' || k === 'audio') {
                        A(false)
                        if (f && (!title || title === files[k]?.name.replace(/\.[^.]+$/, '')))
                          T(f.name.replace(/\.[^.]+$/, ''))
                      }
                    }}
                  />
                  {files[k] || present ? <Check /> : <Upload />}
                </label>
              )
            })}
          </div>
        )}
        {needsConfirm && (
          <label className="check">
            <input type="checkbox" checked={agree} onChange={(e) => A(e.target.checked)} />
            我已核对音视频具有相同起点与时间轴
          </label>
        )}
        <label>
          标题
          <input
            value={title}
            maxLength={180}
            onChange={(e) => T(e.target.value)}
            placeholder="选择文件后自动填写"
          />
        </label>
        <div className="formgrid">
          <label>
            人物或作者
            <input
              value={creator}
              onChange={(e) => C(e.target.value)}
              maxLength={100}
              placeholder="选填"
            />
          </label>
          <label>
            难度估计
            <Levels value={level} onChange={L} />
          </label>
        </div>
        <label>
          主题
          <input
            value={topics}
            maxLength={180}
            onChange={(e) => P(e.target.value)}
            placeholder="例如：足球，成长，演讲"
          />
        </label>
        {!built && <small>字幕可选，需 UTF-8 编码。替换主文件会重置进度，保留历史统计。</small>}
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          {m && (
            <button type="button" className="text red" onClick={() => D(true)}>
              <Trash />
              删除素材
            </button>
          )}
          <button type="button" onClick={close} disabled={busy}>
            取消
          </button>
          <button className="primary" disabled={busy}>
            {busy ? '处理中…' : m ? '保存修改' : '导入并练习'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
export function ProfileForm({ p, close, topics }: { p: Profile; close: () => void; topics: string[] }) {
  const [v, V] = useState(p),
    [extra, X] = useState(''),
    [err, E] = useState('')
  const [test, S] = useState<number | null>(null),
    [seen, A] = useState<number[]>([]),
    [answers, R] = useState<number[]>([])
  const [ready, Q] = useState(false)
  const list = edition.filter((m) => m.video).sort((a, b) => a.level.localeCompare(b.level))
  const vid = useRef<HTMLVideoElement>(null)
  const toggle = (t: string) =>
    V({
      ...v,
      interests: v.interests.includes(t) ? v.interests.filter((x) => x !== t) : [...v.interests, t],
    })
  async function save(skip = false) {
    const interests = [...new Set([...v.interests, ...split(extra)])]
    try {
      await db.profiles.put({ ...(skip ? p : { ...v, interests }), onboarded: true })
      close()
      if (!skip) tell('已按你的偏好更新推荐')
    } catch (e) {
      E(failure(e))
    }
  }
  function answer(delta: number) {
    const i = test!,
      now = [...seen, i],
      scores = [...answers, grades.indexOf(list[i].level as any) + delta]
    if (now.length === 3) {
      const level = grades[Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)]
      V({ ...v, level, via: 'sample' })
      S(null)
      return
    }
    const remaining = list.map((m, k) => k).filter((k) => !now.includes(k))
    S(delta < 0 ? remaining[0] : remaining.at(-1)!)
    A(now)
    R(scores)
    Q(false)
  }
  if (test !== null)
    return (
      <Modal title={'试听 · ' + (seen.length + 1) + ' / 3'} onClose={() => S(null)}>
        <p>听一听这段原声，选出最接近的感受。试听不计入练习。</p>
        <video
          ref={vid}
          key={test}
          controls
          playsInline
          src={list[test].video}
          onTimeUpdate={(e) => {
            if (
              e.currentTarget.played.length &&
              e.currentTarget.played.end(0) - e.currentTarget.played.start(0) >= 3
            )
              Q(true)
          }}
          onError={() => E('当前浏览器无法播放测试片段，可以手动选择。')}
        />
        <p>你听懂了多少？</p>
        <div className="chips">
          {['有点吃力', '理解大意', '几乎全懂'].map((s, i) => (
            <button key={s} disabled={!ready} onClick={() => answer(i - 1)}>
              {s}
            </button>
          ))}
        </div>
        <small>{err || '至少听 3 秒后可选。结果仅为粗估，不是 CEFR 测试。'}</small>
        <div className="actions">
          <button onClick={() => S(null)}>返回手动选择</button>
        </div>
      </Modal>
    )
  return (
    <Modal title={p.onboarded ? '练习偏好' : '你想听什么？'} onClose={close} wide>
      <p className="muted">选择感兴趣的话题，或直接开始探索。随时可以在 My Space 修改。</p>
      <div className="chips">
        {[...new Set([...common, ...topics, ...v.interests])].map((t) => (
          <button key={t} aria-pressed={v.interests.includes(t)} onClick={() => toggle(t)}>
            {t}
          </button>
        ))}
      </div>
      <div className="line">
        <input
          aria-label="自定义兴趣"
          placeholder="自定义兴趣，用逗号分隔"
          value={extra}
          maxLength={90}
          onChange={(e) => X(e.target.value)}
        />
        <button
          aria-label="添加兴趣"
          onClick={() => {
            V({ ...v, interests: [...new Set([...v.interests, ...split(extra)])] })
            X('')
          }}
        >
          <Plus />
        </button>
      </div>
      <div className="formgrid">
        <label>
          英语听力{' '}
          <Levels
            value={v.level}
            onChange={(level) => V({ ...v, level, via: level ? 'self' : 'unknown' })}
          />
        </label>
        <label>
          每次可用时间
          <select value={v.minutes} onChange={(e) => V({ ...v, minutes: +e.target.value })}>
            <option value="0">不限</option>
            {[1, 3, 5, 10, 20, 30].map((n) => (
              <option value={n} key={n}>
                {n} 分钟
              </option>
            ))}
          </select>
        </label>
      </div>
      {list.length >= 3 && (
        <button
          className="text"
          onClick={() => {
            A([])
            S(1)
            R([])
            Q(false)
            E('')
          }}
        >
          <Headphones />
          试听 3 段演讲，估计难度
        </button>
      )}
      {v.via === 'sample' && (
        <p className="tip">根据你的三次反馈，建议从 {v.level} 附近开始。这是粗略估计，可自行调整。</p>
      )}
      <label className="check">
        <input type="checkbox" checked={v.seed} onChange={(e) => V({ ...v, seed: e.target.checked })} />
        显示 Beyond 精选原声
      </label>
      {v.hidden.length > 0 && (
        <button className="text" onClick={() => V({ ...v, seed: true, hidden: [] })}>
          恢复已移除的精选（{v.hidden.length}）
        </button>
      )}
      {err && <p role="alert">{err}</p>}
      <div className="actions">
        <button onClick={() => (p.onboarded ? close() : save(true))}>
          {p.onboarded ? '取消' : '跳过'}
        </button>
        <button className="primary" onClick={() => save()}>
          {p.onboarded ? '保存偏好' : '开始探索'}
        </button>
      </div>
    </Modal>
  )
}
