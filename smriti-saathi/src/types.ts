export type Lang = 'kn' | 'en'

export type Domain = 'memory' | 'attention' | 'routine' | 'recognition'

export type GameId =
  | 'memoryMatch'
  | 'oddOneOut'
  | 'routineRecall'
  | 'objectNaming'
  | 'pictureRecall'
  | 'sortGroups'
  | 'countItems'

export type Stage = 'mci' | 'mild' | 'moderate'

export type ReminderType = 'medicine' | 'water' | 'activity' | 'appointment'

export type ReminderStatus = 'pending' | 'taken' | 'snoozed' | 'missed'

export interface ContentItem {
  id: string
  category: 'food' | 'festival' | 'place' | 'household' | 'animal' | 'people' | 'nature'
  kn: string
  en: string
  /** Placeholder glyph. Replace with a real photo file before the presentation. */
  glyph: string
}

export interface RoutineStep {
  id: string
  kn: string
  en: string
  glyph: string
  /** Hour of the day, 24h, used to order the steps. */
  hour: number
}

export interface Reminder {
  id: string
  type: ReminderType
  kn: string
  en: string
  /** "HH:MM" local time. */
  time: string
  status: ReminderStatus
  /** Local date (YYYY-MM-DD) the status was last set. A status from an earlier
   *  day no longer counts: see statusToday() in storage.ts. */
  statusDate?: string
  /** When "Later" was tapped (ms since epoch), so the reminder returns after SNOOZE_MS. */
  snoozedAt?: number
}

export interface SessionRecord {
  id: string
  date: string
  game: GameId
  domain: Domain
  level: number
  accuracy: number
  avgResponseMs: number
  hintsUsed: number
  completed: boolean
}

export interface MoodRecord {
  date: string
  /** 1 sad, 2 neutral, 3 happy */
  mood: 1 | 2 | 3
}

export interface Profile {
  name: string
  lang: Lang
  stage: Stage
  district: string
  caregiverName: string
  setupDone: boolean
}

export interface SyntheticPatient {
  id: string
  /** Made-up name, so the demo reads like real people. */
  name: string
  age: number
  district: string
  stage: Stage
  lang: Lang
  caregiverRelation: string
  /** Hidden ground truth for scoring the alert rule. */
  plantedDecline: 'none' | 'gradual' | 'sudden'
  plantedStartDay?: number
  series: { day: number; date: string; accuracy: number }[]
  adherence: { day: number; taken: number; total: number }[]
}
