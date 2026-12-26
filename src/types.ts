export const grades = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const
export type Level = (typeof grades)[number] | ''
export type Cue = { start: number; end: number; text: string }
export type Mode = 'video' | 'audio'
export type Sub = 'en' | 'zh' | 'both' | 'off'
export type Material = {
  id: string
  title: string
  creator: string
  topics: string[]
  level: Level
  duration: number
  created: number
  origin: 'local' | 'edition'
  practiceMode?: 'reading'
  credit?: string
  license?: string
  url?: string
  book?: string
  video?: string
  audio?: string
  cover?: string
  synced?: boolean
  favorite: boolean
  en: Cue[]
  zh: Cue[]
}
export type Profile = {
  id: 'me'
  interests: string[]
  level: Level
  via: 'self' | 'sample' | 'unknown'
  minutes: number
  onboarded: boolean
  seed: boolean
  hidden: string[]
}
export const defaults: Profile = {
  id: 'me',
  interests: [],
  level: '',
  via: 'unknown',
  minutes: 0,
  onboarded: false,
  seed: true,
  hidden: [],
}
export type RangePair = [number, number]
export type Round = { spans: RangePair[]; validStart: boolean; settled: boolean }
export type ReadingMode = 'listen' | 'along' | 'alone'
export type ReadingRound = {
  id: string
  kind: 'audio' | 'alone'
  finished: number
  confirmation?: { at: number; basis: 'self-report' }
}
export type Progress = {
  reading?: {
    mode: ReadingMode
    pace: number
    solo: Round
    audioPosition: number
    soloPosition: number
  }
  id: string
  position: number
  rate: number
  mode: Mode
  sub: Sub
  updated: number
  round: Round
}
export type Day = {
  seconds: number
  complete: number
  shadow: number | null
  soloSeconds?: number
  soloComplete?: number
}
export type Session = {
  id: string
  mid: string
  title: string
  start: number
  end: number
  zone: string
  readings?: ReadingRound[]
  days: Record<string, Day>
}
export type Stats = Day & {
  dates: Set<string>
  last: number
  confirmed: number
  confirmedSolo: number
}
