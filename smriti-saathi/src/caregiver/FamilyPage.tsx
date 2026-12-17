import { useEffect, useMemo, useState } from 'react'
import {
  joinWithInvite,
  signOut,
  watchFamilies,
  type CaregiverUser,
  type Family,
  type LiveFamily,
} from '../cloud/caregiver'
import { GUEST_KEY, loadState, type AppState } from '../storage'
import { cloudEnabled } from '../cloud/config'
import { LiveView, SignInScreen, useCaregiverUser } from './CloudPanel'

/**
 * The family's page: a family member signs in with their own account, joins their
 * relative with the invite code from the care home, and then sees that one resident,
 * read-only, with the weekly report to download.
 */
export default function FamilyPage({ onExit }: { onExit: () => void }) {
  const [user, setUser] = useCaregiverUser('family')

  if (!cloudEnabled) return <OfflineFamily onExit={onExit} />
  if (user === undefined) return <p className="cg-text">Loading…</p>
  if (!user)
    return (
      <div className="cg">
        <SignInScreen who="family" onSignedUp={setUser} onBack={onExit} />
      </div>
    )

  return (
    <div className="cg">
      <div className="cg-topbar">
        <h1 className="cg-title">Family page</h1>
        <span className="cg-text cg-signed-in">
          Signed in as <b>{user.name}</b> ·{' '}
          <button
            className="cg-link"
            onClick={() => {
              signOut('family')
              onExit()
            }}
          >
            Sign out
          </button>
        </span>
      </div>
      <Followed user={user} />
    </div>
  )
}

function Followed({ user }: { user: CaregiverUser }) {
  const [families, setFamilies] = useState<Family[] | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  useEffect(() => watchFamilies(user.uid, setFamilies, 'family'), [user.uid])

  if (families === null) return <p className="cg-text">Loading…</p>
  const selected = families.find((f) => f.id === selectedId) ?? families[0] ?? null

  return (
    <>
      {selected ? (
        <section className="cg-section">
          {families.length > 1 && (
            <div className="resident-tabs" role="tablist" aria-label="Choose a relative">
              {families.map((f) => (
                <button
                  key={f.id}
                  role="tab"
                  aria-selected={f.id === selected.id}
                  className="resident-tab"
                  onClick={() => setSelectedId(f.id)}
                >
                  {f.elderName}
                </button>
              ))}
            </div>
          )}
          <p className="cg-caption">At {selected.caregiverName}</p>
          <LiveView key={selected.id} family={selected} homeName={selected.caregiverName} who="family" />
        </section>
      ) : null}
      <JoinCard user={user} first={families.length === 0} />
    </>
  )
}

function JoinCard({ user, first }: { user: CaregiverUser; first: boolean }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function join(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await joinWithInvite(user, code)
      setCode('')
    } catch (err) {
      const m = (err as Error).message
      setError(
        m === 'notFound'
          ? 'This code was not found. Please check it.'
          : m === 'used'
            ? 'This code was already used or has expired. Ask the care home for a new one.'
            : 'That did not work. Check the internet and try again.',
      )
    }
    setBusy(false)
  }

  return (
    <section className="cg-section">
      <h2>{first ? 'Join your relative' : 'Follow another relative'}</h2>
      <p className="cg-text">
        Type the 6-digit invite code the care home gave you. Each code works once, for one family member.
      </p>
      <form className="cg-form cg-inline" onSubmit={join}>
        <label>
          Invite code
          <input
            className="cg-input"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            required
          />
        </label>
        <button className="cg-btn primary" type="submit" disabled={busy || code.length !== 6}>
          {busy ? 'Checking…' : 'Join'}
        </button>
      </form>
      {error && (
        <p className="cg-error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}

/**
 * Without the cloud backend (a copy of the app with no Firebase project), the family page
 * shows the records kept on this device, read-only, with the weekly report. This is for
 * demonstrating the family side on one computer; with the cloud, families see their
 * relative from their own phone instead.
 */
function OfflineFamily({ onExit }: { onExit: () => void }) {
  const [state, setState] = useState<AppState>(() => loadState(GUEST_KEY))

  // Pick up games played in another tab, or after switching back to this one.
  useEffect(() => {
    const reload = () => setState(loadState(GUEST_KEY))
    const onVisible = () => document.visibilityState === 'visible' && reload()
    window.addEventListener('storage', reload)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('storage', reload)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  const homeName = 'the care home'
  const family: Family = useMemo(
    () => ({
      id: 'local',
      elderName: state.profile.name,
      caregiverName: homeName,
      viewers: [],
      viewerNames: {},
      inviteCode: null,
    }),
    [state.profile.name],
  )
  const live: LiveFamily = useMemo(() => {
    const at = (id: string) => Number(id.split('-').pop()) || 0
    const times = state.sessions.map((x) => at(x.id)).filter((n) => n > 0)
    return {
      meta: {
        name: state.profile.name,
        levels: state.levels,
        lastSeen: times.length ? new Date(Math.max(...times)) : undefined,
      },
      sessions: [...state.sessions].sort((a, b) => a.date.localeCompare(b.date) || at(a.id) - at(b.id)),
      moods: state.moods,
      reminders: state.reminders.map(({ id, type, kn, en, time }) => ({ id, type, kn, en, time })),
      statuses: Object.fromEntries(
        state.reminders.map((r) => [r.id, { status: r.status, statusDate: r.statusDate ?? null }]),
      ),
      log: state.reminderLog,
    }
  }, [state])

  return (
    <div className="cg">
      <div className="cg-topbar">
        <h1 className="cg-title">Family page</h1>
        <button className="cg-link" onClick={onExit}>
          ← Back
        </button>
      </div>
      <p className="cg-text">
        Offline demo: the cloud backend is not set up in this copy of the app, so this page shows
        the records kept on this device. With the cloud, a family member signs in on their own
        phone and sees only their relative.
      </p>
      <section className="cg-section">
        <LiveView family={family} homeName={homeName} who="family" local={live} />
      </section>
    </div>
  )
}
