import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { cloudEnabled } from './cloud/config'
import { mergeReminders, pushPending, watchHome, watchReminders, type HomeLink, type Resident } from './cloud/elder'
import { t } from './i18n'
import ElderApp from './patient/ElderApp'
import { AssignGuest, LinkScreen, ResidentPicker, TabletRemoved } from './patient/Tablet'
import StartScreen, { type Role } from './StartScreen'
import {
  adoptGuest,
  GUEST_KEY,
  hasRecords,
  loadState,
  loadTablet,
  residentKey,
  residentState,
  resetState,
  saveState,
  saveTablet,
  type AppState,
  type TabletState,
} from './storage'
import type { Lang } from './types'

// The care home and family pages carry the chart library, most of the app's code.
// Loading them only when opened keeps the device quick to start. The service worker
// still precaches them, so they open offline too.
const Dashboard = lazy(() => import('./caregiver/Dashboard'))
const FamilyPage = lazy(() => import('./caregiver/FamilyPage'))

const ROLE_KEY = 'smriti.role'
/** A shared device goes back to "who is playing?" after this long without a touch. */
const IDLE_MS = 10 * 60 * 1000

/**
 * The side this device opens on: from the address, else remembered, else the start screen.
 * Only a care home's device (with the cloud) remembers its side; a copy with no cloud is a
 * demo on one computer, so it always opens on the start screen.
 */
function initialRole(linked: boolean): Role | null {
  const h = window.location.hash.replace(/^#\/?/, '')
  if (h === 'elder' || h === 'caregiver' || h === 'family') return h
  if (!cloudEnabled) return null
  const saved = localStorage.getItem(ROLE_KEY)
  if (saved === 'elder' || saved === 'caregiver' || saved === 'family') return saved
  return linked ? 'elder' : null
}

/** The record used before the device is linked (or with no cloud at all). */
function guestState(): AppState {
  return { ...loadState(GUEST_KEY), link: null }
}

/** Send the outboxes of residents who are not playing right now (saved on the device). */
async function syncOthers(residents: Resident[], activeId: string | undefined): Promise<void> {
  for (const r of residents) {
    if (r.id === activeId) continue
    const key = residentKey(r.id)
    const s = loadState(key)
    if (!s.link || s.pendingSync.length === 0) continue
    try {
      const sent = new Set(await pushPending(s))
      const now = loadState(key)
      saveState({ ...now, pendingSync: now.pendingSync.filter((e) => !sent.has(e)) }, key)
    } catch {
      return // offline or refused: try again later
    }
  }
}

export default function App() {
  const [tablet, setTablet] = useState<TabletState | null>(() => (cloudEnabled ? loadTablet() : null))
  const [resident, setResident] = useState<Resident | null>(null)
  // The record on screen and where it is saved: one resident's, or the guest record.
  const [slot, setSlot] = useState<{ key: string; state: AppState }>(() => ({ key: GUEST_KEY, state: guestState() }))
  const state = slot.state
  // Which side this device is signed in to. Chosen once on the start screen and
  // remembered; a linked shared device always opens on the elder's side.
  const [view, setView] = useState<Role | null>(() => initialRole(Boolean(tablet)))
  const [linking, setLinking] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)
  const [syncFailed, setSyncFailed] = useState(false)

  useEffect(() => {
    saveState(slot.state, slot.key)
  }, [slot])

  useEffect(() => {
    if (cloudEnabled) saveTablet(tablet)
  }, [tablet])

  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])

  useEffect(() => {
    if (view) localStorage.setItem(ROLE_KEY, view)
    else localStorage.removeItem(ROLE_KEY)
    history.replaceState(null, '', view ? '#' + view : window.location.pathname + window.location.search)
  }, [view])

  const exit = useCallback(() => setView(null), [])

  const update = useCallback((updater: (s: AppState) => AppState) => {
    setSlot((sl) => ({ ...sl, state: updater(sl.state) }))
  }, [])

  /* ---------------- shared device ---------------- */

  function pick(r: Resident) {
    if (!tablet) return
    setResident(r)
    setSlot({ key: residentKey(r.id), state: residentState(r, tablet.homeName) })
  }

  const finish = useCallback(() => {
    setResident(null)
    setSlot({ key: GUEST_KEY, state: guestState() })
  }, [])

  function linked(link: HomeLink) {
    setTablet({ ...link, guestHandled: !hasRecords(guestState()) })
    setLinking(false)
    setResident(null)
  }

  function assignGuest(r: Resident) {
    if (!tablet) return
    const merged = adoptGuest(guestState(), residentState(r, tablet.homeName))
    saveState(merged, residentKey(r.id))
    resetState(GUEST_KEY)
    setSlot({ key: GUEST_KEY, state: guestState() })
    setTablet({ ...tablet, guestHandled: true })
  }

  // The home's name and residents, kept current while online.
  const homeId = tablet?.homeId
  const removed = tablet?.removed
  useEffect(() => {
    if (!cloudEnabled || !homeId || removed) return
    return watchHome(
      homeId,
      (h) => setTablet((tb) => (tb ? { ...tb, ...h } : tb)),
      () => setTablet((tb) => (tb ? { ...tb, removed: true } : tb)),
    )
  }, [homeId, removed])

  // Nobody pressed "I'm done": after a while the device returns to "who is playing?",
  // so the next resident's activities are not saved under the wrong name.
  useEffect(() => {
    if (!resident) return
    let last = Date.now()
    const touch = () => {
      last = Date.now()
    }
    window.addEventListener('pointerdown', touch)
    window.addEventListener('keydown', touch)
    const id = window.setInterval(() => {
      if (Date.now() - last > IDLE_MS) finish()
    }, 30_000)
    return () => {
      window.removeEventListener('pointerdown', touch)
      window.removeEventListener('keydown', touch)
      window.clearInterval(id)
    }
  }, [resident, finish])

  /* ---------------- cloud sync ---------------- */

  // The resident playing now. Everything is already saved on the device; this empties
  // the outbox when there is a connection. An entry leaves the queue only after the
  // cloud has confirmed it, so nothing is lost offline.
  useEffect(() => {
    if (!cloudEnabled || !state.link || !online || state.pendingSync.length === 0) return
    const key = slot.key
    const timer = window.setTimeout(() => {
      pushPending(state)
        .then((done) => {
          setSyncFailed(false)
          if (done.length === 0) return
          const sent = new Set(done)
          setSlot((sl) =>
            sl.key === key ? { ...sl, state: { ...sl.state, pendingSync: sl.state.pendingSync.filter((e) => !sent.has(e)) } } : sl,
          )
        })
        .catch(() => setSyncFailed(true))
    }, 1200)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.pendingSync, state.link, online])

  // Everyone else who played on this device while it was offline.
  const residents = tablet?.residents
  useEffect(() => {
    if (!cloudEnabled || !residents || removed || !online) return
    const run = () => syncOthers(residents, resident?.id)
    run()
    const id = window.setInterval(run, 120_000)
    return () => window.clearInterval(id)
  }, [residents, resident?.id, online, removed])

  // Reminders the person in charge sets arrive live for the resident playing now.
  const familyId = state.link?.familyId
  useEffect(() => {
    if (!cloudEnabled || !familyId) return
    const key = residentKey(familyId)
    return watchReminders(familyId, (defs) =>
      setSlot((sl) => (sl.key === key ? { ...sl, state: { ...sl.state, reminders: mergeReminders(sl.state.reminders, defs) } } : sl)),
    )
  }, [familyId])

  const lang: Lang = state.profile.lang

  function setLang(next: Lang) {
    update((s) => ({ ...s, profile: { ...s.profile, lang: next } }))
  }

  /* ---------------- what the elder side shows ---------------- */

  let elder: React.ReactNode = null
  let elderChrome = true // online chip and language switcher
  if (view === 'elder') {
    if (!cloudEnabled) {
      elder = <ElderApp state={state} setState={update} onExit={exit} />
    } else if (tablet?.removed) {
      elderChrome = false
      elder = (
        <TabletRemoved
          onLinkAgain={() => {
            setTablet(null)
            finish()
          }}
        />
      )
    } else if (tablet && !tablet.guestHandled) {
      elderChrome = false
      elder = (
        <AssignGuest
          residents={tablet.residents}
          onAssign={assignGuest}
          onSkip={() => setTablet({ ...tablet, guestHandled: true })}
        />
      )
    } else if (tablet && !resident) {
      elderChrome = false
      elder = <ResidentPicker homeName={tablet.homeName} residents={tablet.residents} onPick={pick} onBack={exit} />
    } else if (tablet) {
      elder = <ElderApp key={slot.key} state={state} setState={update} onExit={exit} onFinish={finish} />
    } else if (linking) {
      elder = <LinkScreen lang={lang} onLinked={linked} onBack={() => setLinking(false)} />
    } else if (!state.linkSkipped) {
      // With the cloud set up, a shared device is linked to the care home with a 6-digit code
      // before anything else; after that it stays linked, with no password for anyone.
      // Checking the code needs the internet; a shared device without it can start at once
      // and be linked later.
      elder = (
        <LinkScreen
          lang={lang}
          firstRun
          onLinked={linked}
          onBack={exit}
          onSkip={() => update((s) => ({ ...s, linkSkipped: true }))}
        />
      )
    } else {
      elder = <ElderApp state={state} setState={update} onExit={exit} onConnect={() => setLinking(true)} />
    }
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <strong>{t('appName', lang)}</strong>
          <span>{t('tagline', lang)}</span>
        </div>
        <div className="topbar-right">
          {view === 'elder' && (
            <span className={'chip ' + (online ? 'online' : 'offline')}>
              {online ? '🌐' : '📴'} {online ? t('online', lang) : t('offline', lang)}
            </span>
          )}
          {state.link && view === 'elder' && (
            <span className={'chip ' + (state.pendingSync.length === 0 ? 'online' : 'offline')}>
              ☁️{' '}
              {state.pendingSync.length === 0
                ? t('cloudSynced', lang)
                : `${state.pendingSync.length} ${t(syncFailed ? 'cloudRetry' : 'cloudWaiting', lang)}`}
            </span>
          )}
          {view === 'elder' && elderChrome && (
            <div className="switcher" role="group" aria-label="Language">
              <button aria-pressed={lang === 'kn'} onClick={() => setLang('kn')}>
                ಕನ್ನಡ
              </button>
              <button aria-pressed={lang === 'en'} onClick={() => setLang('en')}>
                English
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="main">
        {view === null ? (
          <StartScreen onChoose={setView} />
        ) : view === 'elder' ? (
          elder
        ) : (
          <Suspense fallback={<p className="cg-text">Loading…</p>}>
            {view === 'family' ? <FamilyPage onExit={exit} /> : <Dashboard state={state} onExit={exit} />}
          </Suspense>
        )}
      </main>

      <p className="disclaimer">
        Smriti Saathi supports engagement and daily routines, and flags changes for a person to
        review. It does not diagnose, treat or improve dementia. Prototype for a community
        project presentation; the figures under &ldquo;How the alert was tested&rdquo; are simulated.
      </p>
    </div>
  )
}
