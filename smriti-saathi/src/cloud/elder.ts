import type { AppState } from '../storage'
import type { Reminder } from '../types'
import { getFirebase, withTimeout } from './firebase'

/**
 * A shared device in the care home: link it to the home once with a 6-digit code,
 * send records waiting in each resident's `pendingSync` to the cloud, and receive the
 * reminders the person in charge sets for the resident who is playing.
 *
 * Offline first: every record is saved on the device before anything else. The queue
 * (`pendingSync`) is an outbox. When the device is online, its entries are uploaded in
 * one batch and removed from the queue only after the cloud confirms them.
 */

export interface Resident {
  id: string
  name: string
}

export interface HomeLink {
  homeId: string
  homeName: string
  residents: Resident[]
}

export type LinkError = 'notFound' | 'used' | 'offline' | 'failed'

export class LinkFailure extends Error {
  constructor(public reason: LinkError) {
    super(reason)
  }
}

const toResidents = (map: Record<string, string> | undefined): Resident[] =>
  Object.entries(map ?? {})
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name))

export async function linkTablet(code: string): Promise<HomeLink> {
  if (!navigator.onLine) throw new LinkFailure('offline')
  try {
    const { auth, db, au, fs } = await getFirebase('elder')
    if (!auth.currentUser) await withTimeout(au.signInAnonymously(auth))
    const uid = auth.currentUser!.uid

    const pair = await withTimeout(fs.getDoc(fs.doc(db, 'pairCodes', code)))
    if (!pair.exists() || pair.data().kind !== 'tablet') throw new LinkFailure('notFound')
    const homeId = pair.data().homeId as string
    const homeRef = fs.doc(db, 'homes', homeId)

    try {
      // Joining uses the code up in the same write, so it can never link a second device.
      await withTimeout(fs.updateDoc(homeRef, { tablets: fs.arrayUnion(uid), tabletCode: null }))
    } catch {
      // Refused: either this device is already in the home (fine), or the code
      // was used by another device, or it has expired.
      const again = await withTimeout(fs.getDoc(homeRef)).catch(() => null)
      if (!again?.data()?.tablets?.includes(uid)) throw new LinkFailure('used')
    }

    const home = (await withTimeout(fs.getDoc(homeRef))).data()
    return { homeId, homeName: (home?.name as string) || '', residents: toResidents(home?.residents) }
  } catch (e) {
    if (e instanceof LinkFailure) throw e
    throw new LinkFailure('failed')
  }
}

/**
 * The home's name and residents, kept up to date. `onRemoved` is called if the person in
 * charge takes this device out of the home.
 */
export function watchHome(
  homeId: string,
  onChange: (home: { homeName: string; residents: Resident[] }) => void,
  onRemoved: () => void,
): () => void {
  let stop = () => {}
  let cancelled = false
  getFirebase('elder')
    .then(({ auth, db, fs }) => {
      if (cancelled || !auth.currentUser) return
      stop = fs.onSnapshot(
        fs.doc(db, 'homes', homeId),
        (d) => {
          if (d.metadata.fromCache) return
          const x = d.data()
          if (x) onChange({ homeName: x.name || '', residents: toResidents(x.residents) })
        },
        (e) => {
          if ((e as { code?: string }).code === 'permission-denied') onRemoved()
        },
      )
    })
    .catch(() => {})
  return () => {
    cancelled = true
    stop()
  }
}

/**
 * Upload what is waiting in the outbox. Returns the queue entries that are now safely
 * in the cloud, so the caller can remove exactly those.
 */
export async function pushPending(state: AppState): Promise<string[]> {
  const link = state.link
  if (!link) return []
  const { auth, db, fs } = await getFirebase('elder')
  if (!auth.currentUser) return []

  const path = (...parts: string[]) => fs.doc(db, 'families', link.familyId, ...parts)
  const entries = [...new Set(state.pendingSync)].slice(0, 400) // a batch holds at most 500 writes
  const batch = fs.writeBatch(db)

  for (const entry of entries) {
    const [kind, key] = entry.split(':')
    if (kind === 'session') {
      const s = state.sessions.find((x) => x.id === key)
      if (s) batch.set(path('sessions', s.id), { ...s, syncedAt: fs.serverTimestamp() })
    } else if (kind === 'reminder') {
      const r = state.reminders.find((x) => x.id === key)
      if (r) {
        batch.set(path('reminderStatus', r.id), {
          status: r.status,
          statusDate: r.statusDate ?? null,
          snoozedAt: r.snoozedAt ?? null,
          updatedAt: fs.serverTimestamp(),
        })
        // The day's answer is also kept for good, for the weekly report.
        if (r.statusDate)
          batch.set(path('reminderLog', `${r.statusDate}_${r.id}`), {
            date: r.statusDate,
            rid: r.id,
            type: r.type,
            en: r.en,
            status: r.status,
            updatedAt: fs.serverTimestamp(),
          })
      }
    } else if (kind === 'mood') {
      const m = state.moods.find((x) => x.date === key)
      if (m) batch.set(path('moods', m.date), m)
    }
  }

  batch.set(
    path('meta', 'elder'),
    {
      name: state.profile.name,
      lang: state.profile.lang,
      stage: state.profile.stage,
      levels: state.levels,
      ratings: state.ratings,
      lastSeen: fs.serverTimestamp(),
    },
    { merge: true },
  )

  await withTimeout(batch.commit())
  return entries
}

export type ReminderDef = Pick<Reminder, 'id' | 'type' | 'kn' | 'en' | 'time'>

/** Live reminders set by the person in charge for one resident. Returns a function that stops listening. */
export function watchReminders(familyId: string, onChange: (defs: ReminderDef[]) => void): () => void {
  let stop = () => {}
  let cancelled = false
  getFirebase('elder')
    .then(({ db, fs }) => {
      if (cancelled) return
      stop = fs.onSnapshot(
        fs.collection(db, 'families', familyId, 'reminders'),
        (snap) => {
          // Only trust what the server sent, never a half-empty local cache.
          if (snap.metadata.fromCache) return
          onChange(
            snap.docs.map((d) => {
              const x = d.data()
              return { id: d.id, type: x.type, kn: x.kn || x.en, en: x.en || x.kn, time: x.time }
            }),
          )
        },
        () => {
          /* permission or network error: keep the reminders already on the phone */
        },
      )
    })
    .catch(() => {})
  return () => {
    cancelled = true
    stop()
  }
}

/** Apply the home's reminder list, keeping today's Done / Later answers. */
export function mergeReminders(local: Reminder[], defs: ReminderDef[]): Reminder[] {
  return defs.map((d) => {
    const old = local.find((r) => r.id === d.id)
    return {
      ...d,
      status: old?.status ?? 'pending',
      statusDate: old?.statusDate,
      snoozedAt: old?.snoozedAt,
    }
  })
}
