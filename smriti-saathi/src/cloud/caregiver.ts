import { DEFAULT_REMINDERS } from '../storage'
import type { MoodRecord, Reminder, SessionRecord } from '../types'
import { getFirebase, withTimeout } from './firebase'

/**
 * The people who sign in with email and password:
 *  - the person in charge of the care home ('caregiver'): one home, its residents,
 *    the shared devices, reminders, and invites for each resident's family;
 *  - a family member ('family'): reads the residents they were invited to, nothing more.
 * Each has its own Firebase sign-in, so both can be open in one browser for a demo.
 */

export type Account = 'caregiver' | 'family'

export interface CaregiverUser {
  uid: string
  name: string
  email: string
}

export interface Home {
  id: string
  name: string
  tablets: string[]
  tabletCode: string | null
  residents: Record<string, string>
}

/** One resident of the home ("family" in the database: the resident and their people). */
export interface Family {
  id: string
  elderName: string
  /** The care home's name. */
  caregiverName: string
  viewers: string[]
  viewerNames: Record<string, string>
  inviteCode: string | null
  createdAt?: Date
}

export interface ElderMeta {
  name?: string
  levels?: Record<string, number>
  lastSeen?: Date
}

export interface ReminderStatusDoc {
  status: Reminder['status']
  statusDate: string | null
}

/** One day's answer to one reminder, kept for the weekly report. */
export interface ReminderLogEntry {
  date: string
  rid: string
  status: Reminder['status']
}

export interface LiveFamily {
  meta: ElderMeta | null
  sessions: SessionRecord[]
  moods: MoodRecord[]
  reminders: Pick<Reminder, 'id' | 'type' | 'kn' | 'en' | 'time'>[]
  statuses: Record<string, ReminderStatusDoc>
  log: ReminderLogEntry[]
}

/* ---------------- accounts ---------------- */

const toUser = (u: import('firebase/auth').User | null, who: Account): CaregiverUser | null =>
  u
    ? {
        uid: u.uid,
        name: u.displayName || u.email || (who === 'family' ? 'Family member' : 'In charge'),
        email: u.email || '',
      }
    : null

export function watchUser(onChange: (u: CaregiverUser | null) => void, who: Account = 'caregiver'): () => void {
  let stop = () => {}
  let cancelled = false
  getFirebase(who)
    .then(({ auth, au }) => {
      if (!cancelled) stop = au.onAuthStateChanged(auth, (u) => onChange(toUser(u, who)))
    })
    .catch(() => onChange(null))
  return () => {
    cancelled = true
    stop()
  }
}

/** Firebase's error codes, said in plain words. */
export function authMessage(e: unknown): string {
  const code = (e as { code?: string })?.code ?? ''
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found'))
    return 'Email or password is not right.'
  if (code.includes('email-already-in-use')) return 'An account with this email already exists. Sign in instead.'
  if (code.includes('weak-password')) return 'Use a password of at least 6 characters.'
  if (code.includes('too-many-requests')) return 'Too many tries. Wait a few minutes and try again.'
  if (code.includes('invalid-email')) return 'This email address does not look right.'
  if (code.includes('network') || (e as Error)?.message === 'timeout') return 'No connection. Check the internet and try again.'
  return 'Something went wrong. Please try again.'
}

export async function signIn(email: string, password: string, who: Account = 'caregiver'): Promise<void> {
  const { auth, au } = await getFirebase(who)
  await withTimeout(au.signInWithEmailAndPassword(auth, email.trim(), password))
}

export async function signUp(
  name: string,
  email: string,
  password: string,
  who: Account = 'caregiver',
): Promise<CaregiverUser> {
  const { auth, au } = await getFirebase(who)
  const cred = await withTimeout(au.createUserWithEmailAndPassword(auth, email.trim(), password))
  await au.updateProfile(cred.user, { displayName: name.trim() })
  // The sign-in event fired before the name was set, so hand back the user with its name.
  await cred.user.reload()
  return toUser(auth.currentUser, who)!
}

export async function resetPassword(email: string, who: Account = 'caregiver'): Promise<void> {
  const { auth, au } = await getFirebase(who)
  await withTimeout(au.sendPasswordResetEmail(auth, email.trim()))
}

export async function signOut(who: Account = 'caregiver'): Promise<void> {
  const { auth, au } = await getFirebase(who)
  await au.signOut(auth)
}

/* ---------------- one-time codes ---------------- */

const CODE_HOURS = 24

function randomCode(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000
  return String(n).padStart(6, '0')
}

async function freeCode(): Promise<string> {
  const { db, fs } = await getFirebase('caregiver')
  for (let i = 0; i < 5; i++) {
    const code = randomCode()
    const taken = await withTimeout(fs.getDoc(fs.doc(db, 'pairCodes', code)))
    if (!taken.exists()) return code
  }
  throw new Error('Could not find a free code')
}

async function dropCode(code: string | null): Promise<void> {
  if (!code) return
  const { db, fs } = await getFirebase('caregiver')
  await fs.deleteDoc(fs.doc(db, 'pairCodes', code)).catch(() => {})
}

/* ---------------- the care home (person in charge) ---------------- */

/** The in-charge person's home: null until it is set up, undefined while loading. */
export function watchHome(uid: string, onChange: (home: Home | null) => void): () => void {
  let stop = () => {}
  let cancelled = false
  getFirebase('caregiver').then(({ db, fs }) => {
    if (cancelled) return
    stop = fs.onSnapshot(
      fs.doc(db, 'homes', uid),
      (d) => {
        const x = d.data()
        onChange(
          x
            ? {
                id: d.id,
                name: x.name || 'Care home',
                tablets: x.tablets ?? [],
                tabletCode: x.tabletCode ?? null,
                residents: x.residents ?? {},
              }
            : null,
        )
      },
      () => onChange(null),
    )
  })
  return () => {
    cancelled = true
    stop()
  }
}

export async function createHome(user: CaregiverUser, name: string): Promise<void> {
  const { db, fs } = await getFirebase('caregiver')
  await withTimeout(
    fs.setDoc(fs.doc(db, 'homes', user.uid), {
      ownerUid: user.uid,
      ownerName: user.name,
      name: name.trim(),
      tablets: [],
      tabletCode: null,
      residents: {},
      createdAt: fs.serverTimestamp(),
    }),
  )
}

/** A fresh one-time code that links one more shared device to the home. */
export async function newTabletCode(home: Home): Promise<void> {
  const { db, fs } = await getFirebase('caregiver')
  const code = await freeCode()
  await withTimeout(
    fs.setDoc(fs.doc(db, 'pairCodes', code), {
      kind: 'tablet',
      homeId: home.id,
      caregiverUid: home.id,
      expiresAt: fs.Timestamp.fromMillis(Date.now() + CODE_HOURS * 3600_000),
    }),
  )
  await withTimeout(fs.updateDoc(fs.doc(db, 'homes', home.id), { tabletCode: code }))
  await dropCode(home.tabletCode)
}

export async function removeTablet(home: Home, tabletUid: string): Promise<void> {
  const { db, fs } = await getFirebase('caregiver')
  await withTimeout(fs.updateDoc(fs.doc(db, 'homes', home.id), { tablets: fs.arrayRemove(tabletUid) }))
}

/* ---------------- residents ---------------- */

const toFamily = (id: string, x: import('firebase/firestore').DocumentData): Family => ({
  id,
  elderName: x.elderName,
  caregiverName: x.caregiverName,
  viewers: x.viewers ?? [],
  viewerNames: x.viewerNames ?? {},
  inviteCode: x.inviteCode ?? null,
  createdAt: x.createdAt?.toDate?.(),
})

/** The residents this person may see: all of the home's (in charge) or the ones they joined (family). */
export function watchFamilies(
  uid: string,
  onChange: (families: Family[]) => void,
  who: Account = 'caregiver',
): () => void {
  let stop = () => {}
  let cancelled = false
  getFirebase(who).then(({ db, fs }) => {
    if (cancelled) return
    const q =
      who === 'caregiver'
        ? fs.query(fs.collection(db, 'families'), fs.where('caregiverUid', '==', uid))
        : fs.query(fs.collection(db, 'families'), fs.where('viewers', 'array-contains', uid))
    stop = fs.onSnapshot(
      q,
      (snap) =>
        onChange(
          snap.docs
            .map((d) => toFamily(d.id, d.data()))
            .sort((a, b) => a.elderName.localeCompare(b.elderName)),
        ),
      () => onChange([]),
    )
  })
  return () => {
    cancelled = true
    stop()
  }
}

/**
 * A new resident: their record, their place on the shared devices' "who is playing?" list,
 * and the starting reminder list (the app's six defaults, which can then be edited).
 */
export async function createFamily(home: Home, elderName: string): Promise<string> {
  const { db, fs } = await getFirebase('caregiver')
  const familyRef = fs.doc(fs.collection(db, 'families'))
  const name = elderName.trim()
  await withTimeout(
    fs.setDoc(familyRef, {
      caregiverUid: home.id,
      caregiverName: home.name,
      elderName: name,
      viewers: [],
      viewerNames: {},
      inviteCode: null,
      createdAt: fs.serverTimestamp(),
    }),
  )
  const batch = fs.writeBatch(db)
  batch.update(fs.doc(db, 'homes', home.id), { [`residents.${familyRef.id}`]: name })
  for (const r of DEFAULT_REMINDERS) {
    batch.set(fs.doc(db, 'families', familyRef.id, 'reminders', r.id), {
      type: r.type,
      kn: r.kn,
      en: r.en,
      time: r.time,
    })
  }
  await withTimeout(batch.commit())
  return familyRef.id
}

/** A one-time code that lets one family member follow this resident. */
export async function newInvite(family: Family): Promise<void> {
  const { auth, db, fs } = await getFirebase('caregiver')
  const code = await freeCode()
  await withTimeout(
    fs.setDoc(fs.doc(db, 'pairCodes', code), {
      kind: 'family',
      familyId: family.id,
      caregiverUid: auth.currentUser!.uid,
      expiresAt: fs.Timestamp.fromMillis(Date.now() + CODE_HOURS * 3600_000),
    }),
  )
  await withTimeout(fs.updateDoc(fs.doc(db, 'families', family.id), { inviteCode: code }))
  await dropCode(family.inviteCode)
}

export async function removeViewer(family: Family, uid: string): Promise<void> {
  const { db, fs } = await getFirebase('caregiver')
  await withTimeout(
    fs.updateDoc(fs.doc(db, 'families', family.id), {
      viewers: fs.arrayRemove(uid),
      [`viewerNames.${uid}`]: fs.deleteField(),
    }),
  )
}

export type JoinError = 'notFound' | 'used' | 'failed'

/** A family member types the invite code: they may now read that one resident. */
export async function joinWithInvite(user: CaregiverUser, code: string): Promise<void> {
  const { db, fs } = await getFirebase('family')
  let familyId: string
  try {
    const pair = await withTimeout(fs.getDoc(fs.doc(db, 'pairCodes', code)))
    if (!pair.exists() || pair.data().kind !== 'family') throw new Error('notFound')
    familyId = pair.data().familyId as string
  } catch (e) {
    throw new Error((e as Error).message === 'notFound' ? 'notFound' : 'failed')
  }
  const ref = fs.doc(db, 'families', familyId)
  try {
    await withTimeout(
      fs.updateDoc(ref, {
        viewers: fs.arrayUnion(user.uid),
        [`viewerNames.${user.uid}`]: user.name,
        inviteCode: null,
      }),
    )
  } catch {
    // Refused: already joined (fine), or the code was used by someone else or expired.
    const again = await withTimeout(fs.getDoc(ref)).catch(() => null)
    if (!again?.data()?.viewers?.includes(user.uid)) throw new Error('used')
  }
}

/* ---------------- one resident, live ---------------- */

/** Everything the shared devices have sent for one resident, kept up to date as it changes. */
export function watchFamily(
  familyId: string,
  onChange: (live: LiveFamily) => void,
  onError: (message: string) => void = () => {},
  who: Account = 'caregiver',
): () => void {
  const live: LiveFamily = { meta: null, sessions: [], moods: [], reminders: [], statuses: {}, log: [] }
  const stops: (() => void)[] = []
  let cancelled = false
  getFirebase(who).then(({ db, fs }) => {
    if (cancelled) return
    const col = (name: string) => fs.collection(db, 'families', familyId, name)
    const emit = () => onChange({ ...live })
    // Without this, a refused listener would leave the page on "Connecting…" for ever.
    const fail = (e: { code?: string; message?: string }) => onError(e.code || e.message || 'unknown error')
    stops.push(
      fs.onSnapshot(fs.doc(db, 'families', familyId, 'meta', 'elder'), (d) => {
        const x = d.data()
        live.meta = x ? { name: x.name, levels: x.levels, lastSeen: x.lastSeen?.toDate?.() } : null
        emit()
      }, fail),
      fs.onSnapshot(col('sessions'), (s) => {
        // Oldest first. An id is "<game>-<time>", so sort on the date and then the time part.
        const at = (x: SessionRecord) => Number(x.id.split('-').pop()) || 0
        live.sessions = s.docs
          .map((d) => d.data() as SessionRecord)
          .sort((a, b) => a.date.localeCompare(b.date) || at(a) - at(b))
        emit()
      }, fail),
      fs.onSnapshot(col('moods'), (s) => {
        live.moods = s.docs.map((d) => d.data() as MoodRecord)
        emit()
      }, fail),
      fs.onSnapshot(col('reminders'), (s) => {
        live.reminders = s.docs
          .map((d) => {
            const x = d.data()
            return { id: d.id, type: x.type, kn: x.kn, en: x.en, time: x.time }
          })
          .sort((a, b) => a.time.localeCompare(b.time))
        emit()
      }, fail),
      fs.onSnapshot(col('reminderStatus'), (s) => {
        live.statuses = Object.fromEntries(
          s.docs.map((d) => [d.id, { status: d.data().status, statusDate: d.data().statusDate ?? null }]),
        )
        emit()
      }, fail),
      fs.onSnapshot(col('reminderLog'), (s) => {
        live.log = s.docs.map((d) => d.data() as ReminderLogEntry)
        emit()
      }, fail),
    )
  }).catch((e) => onError(String(e?.message ?? e)))
  return () => {
    cancelled = true
    stops.forEach((s) => s())
  }
}

export async function saveReminder(
  familyId: string,
  r: Pick<Reminder, 'id' | 'type' | 'kn' | 'en' | 'time'>,
): Promise<void> {
  const { db, fs } = await getFirebase('caregiver')
  await withTimeout(
    fs.setDoc(fs.doc(db, 'families', familyId, 'reminders', r.id), {
      type: r.type,
      kn: r.kn.trim() || r.en.trim(),
      en: r.en.trim() || r.kn.trim(),
      time: r.time,
    }),
  )
}

export async function deleteReminder(familyId: string, id: string): Promise<void> {
  const { db, fs } = await getFirebase('caregiver')
  await withTimeout(fs.deleteDoc(fs.doc(db, 'families', familyId, 'reminders', id)))
}

export function newReminderId(): string {
  return 'r' + Date.now().toString(36)
}
