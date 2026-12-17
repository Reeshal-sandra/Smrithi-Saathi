import { DEFAULT_RATINGS, type Ratings } from './adaptive'
import type { MoodRecord, Profile, Reminder, ReminderStatus, SessionRecord } from './types'

/**
 * Everything an elder does is written to the device's own storage first, so the app
 * works with no internet. On a shared device each resident has their own record
 * (`smriti.v1.<residentId>`); before the device is linked to a care home, one local
 * record (`smriti.v1`) is used. The cloud sync (src/cloud/elder.ts) empties each
 * record's outbox when there is a connection.
 */

const KEY = 'smriti.v1'

export interface AppState {
  profile: Profile
  reminders: Reminder[]
  sessions: SessionRecord[]
  moods: MoodRecord[]
  ratings: Ratings
  levels: Record<string, number>
  /** Records not yet synced: the outbox the cloud sync empties (src/cloud/elder.ts). */
  /** Each day's answer to each reminder, kept on the device for the weekly report. */
  reminderLog: { date: string; rid: string; status: ReminderStatus }[]
  pendingSync: string[]
  /** The resident this record belongs to (familyId) and the home's name; null before linking. */
  link: { familyId: string; caregiverName: string } | null
  /** Before linking: "use on this device for now" was chosen on the first-run screen. */
  linkSkipped: boolean
}

export const DEFAULT_REMINDERS: Reminder[] = [
  { id: 'r1', type: 'medicine', kn: 'ಬೆಳಗಿನ ಮಾತ್ರೆ', en: 'Morning tablet', time: '08:00', status: 'pending' },
  { id: 'r2', type: 'water', kn: 'ನೀರು ಕುಡಿಯಿರಿ', en: 'Drink water', time: '11:00', status: 'pending' },
  { id: 'r3', type: 'medicine', kn: 'ಮಧ್ಯಾಹ್ನದ ಮಾತ್ರೆ', en: 'Afternoon tablet', time: '14:00', status: 'pending' },
  { id: 'r4', type: 'activity', kn: 'ಸಂಜೆ ವಾಕಿಂಗ್', en: 'Evening walk', time: '17:30', status: 'pending' },
  { id: 'r5', type: 'medicine', kn: 'ರಾತ್ರಿ ಮಾತ್ರೆ', en: 'Night tablet', time: '20:30', status: 'pending' },
  { id: 'r6', type: 'appointment', kn: 'ವೈದ್ಯರ ಭೇಟಿ — ಗುರುವಾರ', en: 'Doctor visit — Thursday', time: '10:00', status: 'pending' },
]

export const DEFAULT_STATE: AppState = {
  profile: {
    name: 'ಶಾಂತಮ್ಮ',
    lang: 'kn',
    stage: 'mild',
    district: 'Tumakuru',
    caregiverName: 'ಸುಮಾ',
    setupDone: true,
  },
  reminders: DEFAULT_REMINDERS,
  sessions: [],
  moods: [],
  ratings: { ...DEFAULT_RATINGS },
  levels: {
    memoryMatch: 1,
    oddOneOut: 1,
    routineRecall: 1,
    objectNaming: 1,
    pictureRecall: 1,
    sortGroups: 1,
    countItems: 1,
  },
  reminderLog: [],
  pendingSync: [],
  link: null,
  linkSkipped: false,
}

export function loadState(key: string = KEY): AppState {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return structuredClone(DEFAULT_STATE)
    const parsed = JSON.parse(raw) as Partial<AppState>
    return {
      ...structuredClone(DEFAULT_STATE),
      ...parsed,
      profile: { ...DEFAULT_STATE.profile, ...parsed.profile },
      ratings: { ...DEFAULT_RATINGS, ...parsed.ratings },
      levels: { ...DEFAULT_STATE.levels, ...parsed.levels },
    }
  } catch {
    return structuredClone(DEFAULT_STATE)
  }
}

export function saveState(state: AppState, key: string = KEY): void {
  try {
    localStorage.setItem(key, JSON.stringify(state))
  } catch {
    // Storage full or blocked: the app keeps working for this session.
  }
}

export function resetState(key: string = KEY): void {
  try {
    localStorage.removeItem(key)
  } catch {
    /* ignore */
  }
}

/* ---------------- shared device ---------------- */

/** The record used before the device is linked to a care home. */
export const GUEST_KEY = KEY

export function residentKey(residentId: string): string {
  return `${KEY}.${residentId}`
}

export interface TabletState {
  homeId: string
  homeName: string
  residents: { id: string; name: string }[]
  /** Records made before linking have been given to a resident (or left out). */
  guestHandled: boolean
  /** The person in charge took this device out of the home. */
  removed?: boolean
}

const TABLET_KEY = 'smriti.tablet'

export function loadTablet(): TabletState | null {
  try {
    const raw = localStorage.getItem(TABLET_KEY)
    return raw ? (JSON.parse(raw) as TabletState) : null
  } catch {
    return null
  }
}

export function saveTablet(t: TabletState | null): void {
  try {
    if (t) localStorage.setItem(TABLET_KEY, JSON.stringify(t))
    else localStorage.removeItem(TABLET_KEY)
  } catch {
    /* storage full or blocked */
  }
}

/** Anything played or answered on this record that the home has not seen. */
export function hasRecords(s: AppState): boolean {
  return s.sessions.length > 0 || s.moods.length > 0 || s.pendingSync.some((e) => e.startsWith('reminder:'))
}

/** One resident's record on this device, with their current name and the home's. */
export function residentState(
  resident: { id: string; name: string },
  homeName: string,
): AppState {
  const s = loadState(residentKey(resident.id))
  const first = !s.link
  return {
    ...s,
    profile: { ...s.profile, name: resident.name, caregiverName: homeName },
    link: { familyId: resident.id, caregiverName: homeName },
    linkSkipped: true,
    // A first check-in, so the home sees "Last active: just now" at once.
    pendingSync: first ? [...s.pendingSync, 'hello:first'] : s.pendingSync,
  }
}

/**
 * Give the records made before linking to one resident: their activities, moods,
 * reminder answers and levels join that resident's record and are sent from there.
 */
export function adoptGuest(guest: AppState, resident: AppState): AppState {
  const fresh = resident.sessions.length === 0
  const moods = new Map(guest.moods.map((m) => [m.date, m]))
  for (const m of resident.moods) moods.set(m.date, m)
  return {
    ...resident,
    sessions: [...guest.sessions, ...resident.sessions],
    moods: [...moods.values()],
    reminderLog: [...guest.reminderLog, ...resident.reminderLog],
    reminders: fresh ? guest.reminders : resident.reminders,
    ratings: fresh ? guest.ratings : resident.ratings,
    levels: fresh ? guest.levels : resident.levels,
    profile: { ...resident.profile, lang: guest.profile.lang },
    pendingSync: [...new Set([...guest.pendingSync, ...resident.pendingSync])],
  }
}

/**
 * The date on the elder's own clock, as YYYY-MM-DD. Not UTC: in India, UTC is
 * still "yesterday" until 5:30 in the morning.
 */
export function localISODate(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function todayISO(): string {
  return localISODate()
}

/** How long "Later" hides a reminder before it is shown again. */
export const SNOOZE_MS = 30 * 60 * 1000

/**
 * A reminder's status for today. A status is stored with the date it was set,
 * so yesterday's "taken" counts as pending again today.
 */
export function statusToday(r: Reminder, today: string = todayISO()): ReminderStatus {
  return r.statusDate === today ? r.status : 'pending'
}
