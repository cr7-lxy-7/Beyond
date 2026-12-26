import Dexie, { type Table } from 'dexie'
import { useEffect, useState } from 'react'
import { defaults, type Material, type Profile, type Progress, type Session } from './types.ts'
import { edition } from './edition.ts'
import { dateKey } from './logic.ts'

type Asset = { id: string; mid: string; blob: Blob }
class Beyond extends Dexie {
  materials!: Table<Material, string>
  assets!: Table<Asset, string>
  profiles!: Table<Profile, string>
  sessions!: Table<Session, string>
  progress!: Table<Progress, string>
  constructor() {
    super('beyond-founder')
    this.version(1).stores({
      materials: 'id,created',
      profiles: 'id',
      assets: 'id,mid',
      sessions: 'id,mid,start',
      progress: 'id,updated',
    })
  }
}
export const db = new Beyond()
export async function start() {
  await db.open()
  return db.transaction('rw', db.profiles, async () => {
    if (!(await db.profiles.get('me'))) {
      const cleared = localStorage.getItem('beyond-created')
      await db.profiles.put({ ...defaults })
      localStorage.setItem('beyond-created', '1')
      return !!cleared
    }
    return false
  })
}
export function catalog(profile: Profile, local: Material[]) {
  return [
    ...local.filter((m) => m.origin === 'local').sort((a, b) => b.created - a.created),
    ...(profile.seed
      ? edition
          .filter((m) => !profile.hidden.includes(m.id))
          .map((m) => {
            const saved = local.find((x) => x.id === m.id)
            if (!saved) return m
            // Favorites in v1 contain a full snapshot, including obsolete captions.
            return m.practiceMode === 'reading'
              ? { ...saved, practiceMode: m.practiceMode, en: m.en, zh: m.zh }
              : saved
          })
      : []),
  ]
}
export function failure(e: unknown) {
  if (e instanceof Error && /quota|disk|space|capacity/i.test(e.name + e.message))
    return '此浏览器的本地空间不足。请先导出记录并腾出空间，再重试。'
  return e instanceof Error && /[\u4e00-\u9fa5]/.test(e.message)
    ? e.message
    : '本地存储不可用或写入失败。请检查可用空间和浏览器隐私设置，退出无痕模式后重试。'
}
export async function setFavorite(m: Material) {
  await db.transaction('rw', db.materials, async () => {
    const prev = await db.materials.get(m.id)
    if (!prev && m.origin === 'local') throw Error('素材已在另一页面中移除。')
    await db.materials.put({ ...(prev || m), favorite: !(prev || m).favorite })
  })
}
export async function writeSession(s: Session, p: Progress) {
  const data = structuredClone({ s, p })
  await db.transaction('rw', db.sessions, db.progress, async () => {
    await db.sessions.put(data.s)
    await db.progress.put(data.p)
  })
}
export function exclusive<T>(fn: () => Promise<T>) {
  if (!navigator.locks)
    return Promise.reject(Error('此浏览器缺少多标签页保护，请使用新版 Safari 或 Chrome。'))
  return navigator.locks.request('beyond-practice', { ifAvailable: true }, (lock) => {
    if (!lock) throw Error('另一个标签页正在练习。请先退出那里的播放器。')
    return fn()
  })
}
export async function remove(m: Material, records: boolean) {
  return exclusive(() =>
    db.transaction('rw', db.tables, async () => {
      await db.materials.delete(m.id)
      await db.assets.where('mid').equals(m.id).delete()
      await db.progress.delete(m.id)
      if (m.origin === 'edition') {
        const profile = (await db.profiles.get('me'))!
        await db.profiles.update('me', { hidden: [...profile.hidden, m.id] })
      }
      if (records) await db.sessions.where('mid').equals(m.id).delete()
    }),
  )
}
export function clearHistory() {
  return exclusive(() =>
    db.transaction('rw', db.sessions, db.progress, async () => {
      await db.sessions.clear()
      await db.progress.clear()
    }),
  )
}
export async function exportData() {
  const dump = await db.transaction(
    'r',
    db.profiles,
    db.materials,
    db.progress,
    db.sessions,
    async () => {
      const profile = (await db.profiles.get('me'))!
      const materials = catalog(profile, await db.materials.toArray()).map(
        ({ en, zh, cover, video, audio, ...m }) => ({
          ...m,
          hasAudio: !!audio,
          hasVideo: !!video,
          tracks: { en: en.length, zh: zh.length },
        }),
      )
      return {
        schema: 1,
        exportedAt: new Date().toISOString(),
        includesMedia: false,
        profile,
        materials,
        sessions: await db.sessions.toArray(),
        progress: await db.progress.toArray(),
      }
    },
  )
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' }),
  )
  a.download = 'beyond-' + dateKey() + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
export function useAsset(ref?: string) {
  const [result, set] = useState<{ ref: string; url?: string; error?: boolean }>()
  useEffect(() => {
    if (!ref || ref.startsWith('/')) return
    let disposed = false,
      obj = ''
    db.assets
      .get(ref)
      .then((row) => {
        if (disposed) return
        if (!row) throw Error('missing')
        obj = URL.createObjectURL(row.blob)
        set({ ref, url: obj })
      })
      .catch(() => {
        if (!disposed) set({ ref, error: true })
      })
    return () => {
      disposed = true
      if (obj) URL.revokeObjectURL(obj)
    }
  }, [ref])
  if (ref?.startsWith('/')) return { url: ref }
  return result?.ref === ref && result ? result : { url: undefined, error: false }
}
export function inspect(file: File, kind: 'video' | 'audio') {
  return new Promise<{ duration: number; cover?: Blob }>((resolve, reject) => {
    const el = document.createElement('video')
    const url = URL.createObjectURL(file)
    let done = false
    const timer = setTimeout(() => finish(false), 20000)
    function finish(valid: boolean, cover?: Blob) {
      if (done) return
      done = true
      clearTimeout(timer)
      const duration = el.duration
      el.onerror = null
      el.removeAttribute('src')
      el.load()
      URL.revokeObjectURL(url)
      if (!valid || !Number.isFinite(duration) || duration <= 0)
        reject(
          Error('无法解码「' + file.name + '」。请检查文件是否损坏，或换用当前浏览器支持的编码。'),
        )
      else resolve({ duration, cover })
    }
    el.muted = true
    el.preload = 'auto'
    el.playsInline = true
    el.onerror = () => finish(false)
    el.onloadeddata = () => {
      if (kind === 'audio') return finish(!el.videoWidth)
      if (!el.videoWidth) return finish(false)
      el.onseeked = () => {
        try {
          const frame = document.createElement('canvas')
          frame.width = Math.min(900, el.videoWidth)
          frame.height = Math.max(1, Math.round((frame.width * el.videoHeight) / el.videoWidth))
          frame.getContext('2d')?.drawImage(el, 0, 0, frame.width, frame.height)
          frame.toBlob((blob) => finish(true, blob || undefined), 'image/jpeg', 0.84)
        } catch {
          finish(true)
        }
      }
      el.currentTime = Math.min(el.duration * 0.23, 6)
    }
    el.src = url
  })
}
export async function storeMaterial(m: Material, assets: Record<string, Blob>, removed: string[]) {
  return exclusive(() =>
    db.transaction('rw', db.assets, db.materials, db.progress, async () => {
      const prior = await db.materials.get(m.id)
      // Replacing the main recording starts a new round. Pairing a second,
      // confirmed synchronous track preserves the original progress.
      if (
        prior &&
        ((prior.video && prior.video !== m.video) || (!prior.video && prior.audio !== m.audio))
      )
        await db.progress.delete(m.id)
      for (const key of removed) await db.assets.delete(key)
      for (const [key, blob] of Object.entries(assets))
        await db.assets.put({ id: key, mid: m.id, blob })
      await db.materials.put(m)
    }),
  )
}
