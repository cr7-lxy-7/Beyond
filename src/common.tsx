import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Bookmark,
  Check,
  Headphones,
  Play,
  X,
  AudioLines,
  Video,
  Plus,
  ArrowUpRight,
} from 'lucide-react'
import { setFavorite, useAsset, failure } from './db.ts'
import { clock, unfinished } from './logic.ts'
import type { Material, Progress } from './types.ts'

export function go(path: string) {
  if (path === location.pathname) return
  history.pushState({ from: location.pathname }, '', path)
  dispatchEvent(new Event('beyond-nav'))
  window.scrollTo(0, 0)
}
export function tell(msg: string) {
  dispatchEvent(new CustomEvent('notice', { detail: msg }))
}
export function run(job: Promise<unknown>, ok = '') {
  job
    .then(() => {
      if (ok) tell(ok)
    })
    .catch((e) => tell(failure(e)))
}
export const playerPath = (m: Material) => '/player/' + m.id
export function Mark({ m }: { m: Material }) {
  return (
    <button
      className={'icon save' + (m.favorite ? ' kept' : '')}
      aria-label={(m.favorite ? '取消收藏' : '收藏') + m.title}
      aria-pressed={m.favorite}
      onClick={() => run(setFavorite(m), m.favorite ? '已取消收藏' : '已收藏至 My Space')}
    >
      <Bookmark fill={m.favorite ? 'currentColor' : 'none'} />
    </button>
  )
}
export function Picture({ m }: { m: Material }) {
  const { url } = useAsset(m.cover)
  return url ? (
    <img alt="" src={url} />
  ) : (
    <span className="art">
      <AudioLines />
    </span>
  )
}
export function Tile({
  m,
  why,
  progress,
  edit,
}: {
  m: Material
  why?: string
  progress?: Progress
  edit?: () => void
}) {
  const resume = progress && unfinished(progress) && progress.position > 0
  return (
    <article className="tile">
      <button className="tileopen" onClick={() => go(playerPath(m))}>
        <div className="photo">
          <Picture m={m} />
          <span className="duration">
            {m.video ? <Video /> : <Headphones />}
            {clock(Math.round(m.duration))}
          </span>
          <span className="hoverplay">
            <Play fill="currentColor" />
          </span>
          {resume && (
            <span className="rail">
              <i style={{ width: (100 * progress.position) / m.duration + '%' }} />
            </span>
          )}
        </div>
        <div className="desc">
          <span>{m.level || '未知'}</span> {m.topics[0] || '本地'}
          <b>·</b>
          {m.creator || '本地导入'}
        </div>
        <h3>{m.title}</h3>
        {why && <div className="reason">{why}</div>}
      </button>
      <Mark m={m} />
      {edit && (
        <button className="text manage" onClick={edit}>
          管理素材 <ArrowUpRight />
        </button>
      )}
    </article>
  )
}
export function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = ref.current!
    node.showModal()
    return () => {
      node.close()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <div className="modal-body">
        <div className="between">
          <h2>{title}</h2>
          <button className="icon" aria-label="关闭" onClick={onClose}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Empty({ children, onImport }: { children: ReactNode; onImport?: () => void }) {
  return (
    <div className="empty">
      <Headphones size={30} />
      <p>{children}</p>
      {onImport && (
        <button className="primary" onClick={onImport}>
          <Plus />
          导入素材
        </button>
      )}
    </div>
  )
}
export function Notice() {
  const [msg, set] = useState('')
  useEffect(() => {
    let to = 0
    const fn = (e: Event) => {
      clearTimeout(to)
      set((e as CustomEvent).detail)
      to = window.setTimeout(() => set(''), 3800)
    }
    addEventListener('notice', fn)
    return () => {
      removeEventListener('notice', fn)
      clearTimeout(to)
    }
  }, [])
  return msg ? (
    <div role="status" className="notice">
      <Check size={16} />
      {msg}
    </div>
  ) : null
}
