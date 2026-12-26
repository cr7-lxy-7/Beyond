import { createRoot } from 'react-dom/client'
import { Component, useState, useEffect, useMemo, lazy, Suspense, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  Headphones,
  Play,
  Plus,
  Search,
  Settings2,
  SlidersHorizontal,
  Sun,
  UserRound,
  Video,
  X,
  Trash2,
  ChevronDown,
} from 'lucide-react'
import { start, db, catalog, exportData, clearHistory, failure } from './db.ts'
import {
  type Material,
  type Profile,
  type Session,
  type Progress,
  type Stats,
  grades,
  defaults,
} from './types.ts'
import {
  practiced,
  unfinished,
  clock,
  summarize,
  recommend,
  elapsed,
  daily,
  dateKey,
  streak,
} from './logic.ts'
import { go, Mark, run, Modal, Tile, Picture, tell, Empty, Notice, playerPath } from './common.tsx'
import { MaterialForm, ProfileForm } from './forms.tsx'
import './styles.css'
const Player = lazy(() => import('./player.tsx'))
const motto = "English is not the destination. It's your gateway to the world."
const routes = [
  ['/', 'Explore', Compass],
  ['/practice', 'Practice', Headphones],
  ['/space', 'My Space', UserRound],
] as const
const Logo = () => (
  <button className="logo" aria-label="Beyond 首页" onClick={() => go('/')}>
    beyond<span>.</span>
  </button>
)
function Header({ path, search, add }: { path: string; search: () => void; add: () => void }) {
  return (
    <header>
      <div className="frame bar">
        <Logo />
        <nav>
          {routes.map(([link, label, Icon]) => (
            <a
              key={link}
              aria-current={path === link ? 'page' : undefined}
              href={link}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey) return
                e.preventDefault()
                go(link)
              }}
            >
              <Icon />
              {label}
            </a>
          ))}
        </nav>
        <div className="right">
          <button className="icon" aria-label="搜索素材" title="搜索素材 ⌘ K" onClick={search}>
            <Search />
          </button>
          <button className="import" onClick={add}>
            <Plus />
            导入素材
          </button>
        </div>
      </div>
    </header>
  )
}
type View = {
  list: Material[]
  p: Profile
  sessions: Session[]
  progress: Record<string, Progress>
  stats: Record<string, Stats>
  add: () => void
  edit: (m: Material) => void
  profile: () => void
  search: () => void
}
function Explore(v: View) {
  const { list, p, progress, stats, profile, search } = v
  const [slide, slideTo] = useState(0),
    [kind, K] = useState('全部')
  const ranked = useMemo(() => recommend(list, p, stats), [list, p, stats])
  if (!list.length)
    return (
      <>
        <div className="intro">
          <h1>Explore</h1>
          <p>{motto}</p>
        </div>
        <Empty onImport={v.add}>素材库还是空的。导入一段喜欢的原声，或在偏好中开启精选。</Empty>
        <button className="text" onClick={profile}>
          练习偏好 <ArrowUpRight />
        </button>
      </>
    )
  const recent = ranked
    .filter(({ m }) => practiced(stats[m.id]))
    .sort((a, b) => stats[b.m.id].last - stats[a.m.id].last)
  const fresh = ranked.filter(({ m }) => !practiced(stats[m.id]))
  const stack = (fresh.length ? fresh : ranked).slice(0, 4)
  const index = slide % stack.length
  const { m, reason } = stack[index]
  const candidates = (fresh.length > 1 ? fresh : ranked).filter((r) => r.m !== m)
  const related =
    p.interests.length && candidates.length >= 5
      ? candidates.filter((r) => r.adjacent).slice(-2)
      : []
  const classics = candidates.filter(
    (r) =>
      r.m.origin === 'edition' &&
      !related.includes(r) &&
      !['everest', 'alice', 'invictus', 'moon', 'road'].includes(r.m.id),
  )
  const rest = candidates.filter((r) => !related.includes(r) && !classics.includes(r))
  const forYou =
    kind === '全部' ? rest : ranked.filter((r) => (kind === '视频' ? r.m.video : !r.m.video))
  const grid = (rows: typeof ranked, why = true) => (
    <div className={'grid' + (rows.length === 2 ? ' pair' : '')}>
      {rows.map(({ m, reason }) => (
        <Tile
          key={m.id}
          m={m}
          progress={progress[m.id]}
          why={why && reason !== '编辑精选' ? reason : undefined}
        />
      ))}
    </div>
  )
  return (
    <>
      <section className={'hero hero-' + m.id} aria-label="Today's Pick">
        <div className="backdrop" key={m.id}>
          <Picture m={m} />
        </div>
        <div className="herocopy">
          <div className="eyebrow">
            <Sun /> Today’s Pick <i /> 今日精选
          </div>
          <div className="headline">
            <h1>
              {m.id === 'everest' && m.title === 'Because It Is There' ? (
                <>
                  Because It Is <em>There</em>
                </>
              ) : (
                m.title
              )}
            </h1>
            <div className="meta">
              {m.creator && (
                <>
                  <span>{m.creator}</span>
                  <b>·</b>
                </>
              )}
              {m.video ? <Video /> : <Headphones />}
              {clock(Math.round(m.duration))}
              <b>·</b>
              {m.level || '未知'}
              <b>·</b>
              {m.topics[0] || '本地'}
            </div>
            <div className="herobtn">
              <button className="play" onClick={() => go(playerPath(m))}>
                <Play fill="currentColor" />
                {progress[m.id]?.position && unfinished(progress[m.id]) ? '继续练习' : '开始练习'}
              </button>
              <Mark m={m} />
              {reason !== '编辑精选' && <small>{reason}</small>}
            </div>
          </div>
        </div>
        {stack.length > 1 && (
          <div className="pager">
            <div>
              {stack.map((r, j) => (
                <button
                  key={r.m.id}
                  aria-label={'精选 ' + (j + 1)}
                  aria-current={index === j}
                  onClick={() => slideTo(j)}
                />
              ))}
            </div>
            <button
              className="icon"
              aria-label="上一段精选"
              onClick={() => slideTo((index + stack.length - 1) % stack.length)}
            >
              <ChevronLeft />
            </button>
            <button
              className="icon"
              aria-label="下一段精选"
              onClick={() => slideTo((index + 1) % stack.length)}
            >
              <ChevronRight />
            </button>
          </div>
        )}
      </section>
      {recent.length > 0 && (
        <section>
          <div className="sectiontitle">
            <h2>
              Continue Learning <small>继续练习</small>
            </h2>
            <button className="text" onClick={() => go('/practice')}>
              全部记录 <ArrowRight />
            </button>
          </div>
          <div className="continue">
            {recent.slice(0, 3).map(({ m }) => (
              <Row key={m.id} v={v} m={m} mini />
            ))}
          </div>
        </section>
      )}
      <section>
        <div className="sectiontitle">
          <h2>
            For You <small>为你推荐</small>
          </h2>
          <div className="filters">
            {['全部', '视频', '音频'].map((t) => (
              <button key={t} aria-pressed={kind === t} onClick={() => K(t)}>
                {t}
              </button>
            ))}
            <span />
            <button aria-label="搜索和筛选" onClick={search}>
              <SlidersHorizontal />
              筛选
            </button>
          </div>
        </div>
        {!p.onboarded && (
          <div className="welcome">
            <button onClick={profile}>
              <Settings2 />
              <strong>选择兴趣</strong>
              <span>从喜欢的话题开始，让推荐更适合你</span>
              <ArrowRight />
            </button>
            <button
              aria-label="跳过兴趣选择"
              onClick={() => run(db.profiles.update('me', { onboarded: true }))}
            >
              跳过 <X />
            </button>
          </div>
        )}
        {forYou.length ? (
          grid(forYou)
        ) : kind === '全部' && candidates.length ? (
          grid(candidates)
        ) : (
          <Empty onImport={v.add}>这里还没有更多{kind === '全部' ? '' : kind}素材。</Empty>
        )}
      </section>
      {kind === '全部' && rest.length > 0 && classics.length > 0 && (
        <section>
          <div className="sectiontitle">
            <h2>
              Timeless Classics <small>经典原声</small>
            </h2>
          </div>
          {grid(classics, false)}
        </section>
      )}
      {kind === '全部' && rest.length > 0 && related.length > 0 && (
        <section>
          <div className="sectiontitle">
            <h2>
              Beyond Your Interests <small>兴趣之外</small>
            </h2>
          </div>
          {grid(related)}
        </section>
      )}
    </>
  )
}
function Row({ v, m, mini = false }: { v: View; m: Material; mini?: boolean }) {
  const prog = v.progress[m.id],
    s = v.stats[m.id],
    pos = prog && unfinished(prog) ? prog.position : 0
  return (
    <article className={'row' + (mini ? ' mini' : '')}>
      <button onClick={() => go(playerPath(m))}>
        <div className="photo">
          <Picture m={m} />
          {pos > 0 && (
            <span className="rail">
              <i style={{ width: (100 * pos) / m.duration + '%' }} />
            </span>
          )}
        </div>
        <div>
          <h3>{m.title}</h3>
          <p>
            {prog?.reading?.mode === 'alone'
              ? '自读 ' + Math.round((pos * 100) / m.duration) + '%'
              : (pos > 0 ? clock(pos) + ' / ' : '') + clock(Math.round(m.duration))}
            {' · '}完整播放 {s?.complete || 0} 次
          </p>
          {m.practiceMode === 'reading' && s && <ReadingTotals stats={s} />}
        </div>
        {!mini && (
          <div className="rowstats">
            {s?.last ? dateKey(new Date(s.last)) : '尚未练习'}
            <p>{s?.seconds ? '有效播放 ' + elapsed(s.seconds) : m.creator}</p>
          </div>
        )}
        <div className="roundplay">
          <Play fill="currentColor" />
        </div>
      </button>
      {!mini && <Mark m={m} />}
    </article>
  )
}
function ReadingTotals({ stats: s }: { stats: Stats }) {
  return (
    <p className="reading-totals">
      自读 {elapsed(s.soloSeconds || 0)} · 完整自读 {s.soloComplete || 0} 次<br />
      已确认跟读 {s.confirmed} 次 · 朗读 {s.confirmedSolo} 次
    </p>
  )
}
function Practice(v: View) {
  const recent = v.list
    .filter((m) => practiced(v.stats[m.id]))
    .sort((a, b) => v.stats[b.id].last - v.stats[a.id].last)
  const ready = v.list.filter((m) => !practiced(v.stats[m.id]))
  return (
    <>
      <div className="intro">
        <h1>Practice</h1>
        <p>按自己的节奏，再听一遍。</p>
      </div>
      <section>
        <div className="sectiontitle">
          <h2>
            Continue Learning <small>最近练习</small>
          </h2>
          <button className="text" onClick={v.add}>
            <Plus />
            导入
          </button>
        </div>
        {recent.length ? (
          recent.map((m) => <Row key={m.id} v={v} m={m} />)
        ) : (
          <Empty onImport={v.add}>还没有播放记录。可以从精选开始，也可以导入自己的素材。</Empty>
        )}
      </section>
      {!!ready.length && (
        <section>
          <div className="sectiontitle">
            <h2>
              Up Next <small>待练习</small>
            </h2>
          </div>
          <div className="grid">
            {ready.map((m) => (
              <Tile key={m.id} m={m} />
            ))}
          </div>
        </section>
      )}
    </>
  )
}
function Space(v: View) {
  const { sessions, list, p, progress, profile } = v,
    [tab, T] = useState('全部'),
    [clear, C] = useState(false),
    [err, E] = useState(''),
    [all, A] = useState(false)
  const summary = summarize(sessions),
    days = daily(sessions)
  const items = list.filter((m) =>
    tab === '收藏' ? m.favorite : tab === '本地导入' ? m.origin === 'local' : true,
  )
  const dates = Object.keys(days).sort().reverse()
  return (
    <>
      <div className="intro between">
        <div>
          <h1>My Space</h1>
          <p>
            {p.interests.length ? p.interests.join(' · ') : '兴趣不限'}　/　
            {p.level ? p.level + (p.via === 'sample' ? ' 粗估' : ' 自选') : '难度不限'}
          </p>
        </div>
        <button className="outline" onClick={profile}>
          <Settings2 />
          练习偏好
        </button>
      </div>
      <div className="figures">
        <div>
          有效播放<strong>{elapsed(summary.seconds)}</strong>
        </div>
        <div>
          完整播放<strong>{summary.complete} 次</strong>
        </div>
        <div>
          学习天数<strong>{summary.dates.size} 天</strong>
          <small>连续 {streak(summary.dates)} 天</small>
        </div>
        <div>
          跟读时长 · 自报<strong>{elapsed(summary.shadow)}</strong>
        </div>
      </div>
      {v.stats.road && (
        <div className="reading-summary">
          <strong>The Road Not Taken</strong>
          <span>
            完整播放 {v.stats.road.complete} 次 · {elapsed(v.stats.road.seconds)}
          </span>
          <ReadingTotals stats={v.stats.road} />
        </div>
      )}
      {dates.length > 0 && (
        <div className="records">
          <div>
            <b>学习日期</b>
            <b>有效播放</b>
            <b>完整播放</b>
            <b>跟读自报</b>
          </div>
          {dates.slice(0, all ? undefined : 5).map((k) => (
            <div key={k}>
              <span>{k}</span>
              <span>
                {elapsed(days[k].seconds)}
                {!!days[k].soloSeconds && (
                  <small>
                    <br />
                    自读 {elapsed(days[k].soloSeconds!)}
                  </small>
                )}
              </span>
              <span>{days[k].complete} 次</span>
              <span>{elapsed(days[k].shadow)}</span>
            </div>
          ))}
          {dates.length > 5 && (
            <button className="text" onClick={() => A(!all)}>
              {all ? '收起' : '全部日期'}
              <ChevronDown />
            </button>
          )}
        </div>
      )}
      <section>
        <div className="sectiontitle">
          <h2>
            My Library <small>素材库</small>
          </h2>
          <div className="filters">
            {['全部', '收藏', '本地导入'].map((k) => (
              <button key={k} aria-pressed={tab === k} onClick={() => T(k)}>
                {k}
              </button>
            ))}
          </div>
        </div>
        {items.length ? (
          <div className="grid">
            {items.map((m) => (
              <Tile m={m} key={m.id} progress={progress[m.id]} edit={() => v.edit(m)} />
            ))}
          </div>
        ) : (
          <Empty onImport={v.add}>
            {tab === '收藏' ? '点击封面上的书签，保存喜欢的原声。' : '这里还没有素材。'}
          </Empty>
        )}
      </section>
      <section className="data">
        <h2>
          Local Data <small>本地数据</small>
        </h2>
        <p>
          仅存在本设备的当前浏览器。清理站点数据、浏览器回收空间或使用无痕模式都可能导致丢失。请保留原文件。
        </p>
        <p>
          导出包含偏好、素材信息、进度和学习记录，不含媒体或字幕文件。有效播放以实际耗时为准，完整播放需从开头附近开始、覆盖至少
          95% 并自然结束。
        </p>
        <div className="line">
          <button className="outline" onClick={() => run(exportData())}>
            <Download />
            导出 JSON
          </button>
          <button className="text red" onClick={() => C(true)}>
            <Trash2 />
            清除学习记录
          </button>
        </div>
      </section>
      {clear && (
        <Modal title="清除全部学习记录？" onClose={() => C(false)}>
          <p>
            这会永久删除播放进度、学习日期、完整次数和跟读记录。素材、收藏和偏好会保留，建议先导出记录。
          </p>
          {err && <p role="alert">{err}</p>}
          <div className="actions">
            <button onClick={() => C(false)}>取消</button>
            <button
              className="danger"
              onClick={async () => {
                try {
                  await clearHistory()
                  C(false)
                  tell('学习记录已清除')
                } catch (e) {
                  E(failure(e))
                }
              }}
            >
              确认清除
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
function Finder({ v, close }: { v: View; close: () => void }) {
  const [term, S] = useState(''),
    [topic, T] = useState(''),
    [level, L] = useState('')
  const rows = v.list.filter(
    (m) =>
      (!topic || m.topics.includes(topic)) &&
      (!level || m.level === level) &&
      [m.title, m.creator, m.credit, ...m.topics]
        .join(' ')
        .toLowerCase()
        .includes(term.toLowerCase().trim()),
  )
  return (
    <Modal title="搜索与筛选" onClose={close} wide>
      <div className="line">
        <Search />
        <input
          autoFocus
          type="search"
          placeholder="搜索标题、人物或主题"
          aria-label="搜索"
          value={term}
          onChange={(e) => S(e.target.value)}
        />
      </div>
      <div className="formgrid">
        <select aria-label="主题" value={topic} onChange={(e) => T(e.target.value)}>
          <option value="">全部主题</option>
          {[...new Set(v.list.flatMap((m) => m.topics))].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <select aria-label="难度" value={level} onChange={(e) => L(e.target.value)}>
          <option value="">全部难度</option>
          {grades.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      </div>
      <p className="muted">{rows.length} 个结果</p>
      {rows.map((m) => (
        <button
          key={m.id}
          className="found"
          onClick={() => {
            close()
            go(playerPath(m))
          }}
        >
          <div className="photo">
            <Picture m={m} />
          </div>
          <div>
            {m.title}
            <small>
              {m.creator} · {m.level || '未知'} · {clock(Math.round(m.duration))}
            </small>
          </div>
          <ArrowUpRight />
        </button>
      ))}
      {!rows.length && (
        <button
          className="text"
          onClick={() => {
            S('')
            T('')
            L('')
          }}
        >
          没有匹配结果，重置筛选
        </button>
      )}
    </Modal>
  )
}
function App() {
  const [path, P] = useState(location.pathname),
    [modal, M] = useState<Material | 'new' | 'profile' | 'search' | null>(null)
  const [cleared, W] = useState(false),
    [failureText, F] = useState(''),
    [open, O] = useState(false)
  useEffect(() => {
    start()
      .then((c) => {
        W(c)
        O(true)
      })
      .catch((e) => F(failure(e)))
    const change = () => {
      P(location.pathname)
      M(null)
    }
    function key(e: KeyboardEvent) {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key === 'k' &&
        !location.pathname.startsWith('/player/') &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault()
        M('search')
      }
    }
    addEventListener('keydown', key)
    addEventListener('popstate', change)
    addEventListener('beyond-nav', change)
    return () => {
      removeEventListener('keydown', key)
      removeEventListener('popstate', change)
      removeEventListener('beyond-nav', change)
    }
  }, [])
  const data = useLiveQuery(async () => {
    if (!open) return null
    const [p, local, sessions, progress] = await Promise.all([
      db.profiles.get('me'),
      db.materials.toArray(),
      db.sessions.toArray(),
      db.progress.toArray(),
    ])
    const list = catalog(p || defaults, local)
    const byId = new Map<string, Session[]>()
    for (const s of sessions) {
      if (!byId.has(s.mid)) byId.set(s.mid, [])
      byId.get(s.mid)!.push(s)
    }
    return {
      list,
      p: p || defaults,
      sessions,
      progress: Object.fromEntries(progress.map((p) => [p.id, p])),
      stats: Object.fromEntries([...byId].map(([id, set]) => [id, summarize(set)])),
    }
  }, [open])
  const inPlayer = path.startsWith('/player/'),
    m = data?.list.find((m) => playerPath(m) === path)
  useEffect(() => {
    document.title =
      (m?.title || routes.find((r) => r[0] === path)?.[1] || 'Explore') + ' — beyond.'
  }, [path, m?.title])
  if (!data)
    return (
      <main className="frame intro">
        <Logo />
        <p role="status">{failureText || '正在打开素材库…'}</p>
        {failureText && (
          <button className="outline" onClick={() => location.reload()}>
            重试
          </button>
        )}
      </main>
    )
  const v: View = {
    ...data,
    add: () => M('new'),
    profile: () => M('profile'),
    edit: M,
    search: () => M('search'),
  }
  const close = () => M(null)
  return (
    <>
      <Notice />
      {inPlayer ? (
        m ? (
          <Suspense fallback={<div className="player">正在打开练习室…</div>}>
            <Player m={m} key={m.id} />
          </Suspense>
        ) : (
          <main className="frame intro">
            <Logo />
            <p>找不到这段素材。请检查本地数据是否已清理，或在偏好中开启精选。</p>
            <button onClick={() => go('/space')}>返回素材库</button>
          </main>
        )
      ) : (
        <>
          <Header path={path} search={v.search} add={v.add} />
          <main className="frame">
            {cleared && (
              <p className="tip">
                之前的本地数据库不可用，可能已被浏览器清理。请从原文件重新导入。
                <button onClick={() => W(false)}>知道了</button>
              </p>
            )}
            {path === '/practice' ? (
              <Practice {...v} />
            ) : path === '/space' ? (
              <Space {...v} />
            ) : (
              <Explore {...v} />
            )}
            <footer>
              <Logo />
              <em>{motto}</em>
              <button className="text" onClick={v.profile}>
                练习偏好 <Settings2 />
              </button>
            </footer>
          </main>
          {modal === 'profile' ? (
            <ProfileForm p={v.p} close={close} topics={v.list.flatMap((m) => m.topics)} />
          ) : modal === 'search' ? (
            <Finder v={v} close={close} />
          ) : (
            modal && <MaterialForm m={modal === 'new' ? undefined : modal} close={close} />
          )}
        </>
      )}
    </>
  )
}
class StorageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="frame intro">
        <h1>beyond.</h1>
        <p role="alert">
          无法打开此页面。请检查本地服务和浏览器存储，再重新加载。原始文件不会被删除。
        </p>
        <button className="outline" onClick={() => location.reload()}>
          重新加载
        </button>
      </main>
    )
  }
}
createRoot(document.getElementById('root')!).render(
  <StorageBoundary>
    <App />
  </StorageBoundary>,
)
