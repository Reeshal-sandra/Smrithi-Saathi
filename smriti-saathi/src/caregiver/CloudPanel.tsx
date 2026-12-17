import { useEffect, useMemo, useState } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ALERT_BASELINE_DAYS, ALERT_CALIBRATION_DAYS, ALERT_RECENT_DAYS, checkDecline } from '../adaptive'
import {
  authMessage,
  createFamily,
  createHome,
  deleteReminder,
  newInvite,
  newReminderId,
  newTabletCode,
  removeTablet,
  removeViewer,
  resetPassword,
  saveReminder,
  signIn,
  signUp,
  watchFamilies,
  watchFamily,
  watchHome,
  watchUser,
  type Account,
  type CaregiverUser,
  type Family,
  type Home,
  type LiveFamily,
} from '../cloud/caregiver'
import WeeklyReport from './WeeklyReport'
import { cloudEnabled } from '../cloud/config'
import { todayISO } from '../storage'
import type { GameId, Reminder, ReminderType } from '../types'

/**
 * The care home's side: the person in charge signs in, links the shared devices, adds
 * residents, sets their reminders and invites their families. Family members get a
 * read-only view of their own resident (see FamilyPage.tsx), which reuses LiveView.
 */

const GAME_NAMES: Record<GameId, string> = {
  memoryMatch: 'Find the pairs',
  pictureRecall: 'Look and remember',
  oddOneOut: 'Which one is different',
  countItems: 'Count them',
  routineRecall: 'Order of the day',
  objectNaming: 'What is this',
  sortGroups: 'Put in groups',
}

const MOOD_TEXT: Record<number, string> = { 3: '🙂 Feeling good', 2: '😐 Feeling okay', 1: '🙁 Not feeling good' }
const TYPE_TEXT: Record<ReminderType, string> = {
  medicine: 'Medicine',
  water: 'Water',
  activity: 'Activity',
  appointment: 'Appointment',
}
const MIN_ALERT_DAYS = ALERT_CALIBRATION_DAYS + ALERT_BASELINE_DAYS + ALERT_RECENT_DAYS

/** The signed-in person: undefined while Firebase is still checking, null when signed out. */
export function useCaregiverUser(
  who: Account = 'caregiver',
): [CaregiverUser | null | undefined, (u: CaregiverUser) => void] {
  const [user, setUser] = useState<CaregiverUser | null | undefined>(cloudEnabled ? undefined : null)
  useEffect(() => (cloudEnabled ? watchUser(setUser, who) : undefined), [who])
  return [user, setUser]
}

/* ---------------- sign-in screen ---------------- */

type AuthMode = 'in' | 'up' | 'reset'

/**
 * The front door for the person in charge and for family members: sign in, create an
 * account, or get a password-reset email. Nothing about any resident is shown until
 * the person is signed in.
 */
export function SignInScreen({
  who = 'caregiver',
  onSignedUp,
  onShowAlertTest,
  onBack,
}: {
  who?: Account
  onSignedUp: (u: CaregiverUser) => void
  onShowAlertTest?: () => void
  /** Back to the start screen. */
  onBack: () => void
}) {
  const [mode, setMode] = useState<AuthMode>('in')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  function switchTo(m: AuthMode) {
    setMode(m)
    setError(null)
    setNotice(null)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      if (mode === 'up') onSignedUp(await signUp(name, email, password, who))
      else if (mode === 'in') await signIn(email, password, who)
      else {
        await resetPassword(email, who)
        setNotice(`If an account exists for ${email.trim()}, a link to set a new password has been sent to it.`)
      }
    } catch (err) {
      setError(authMessage(err))
    }
    setBusy(false)
  }

  const family = who === 'family'
  const title =
    mode === 'up'
      ? family
        ? 'Create a family account'
        : 'Create the care home account'
      : mode === 'reset'
        ? 'Reset your password'
        : family
          ? 'Family sign in'
          : 'Care home sign in'
  const button = mode === 'up' ? 'Create account' : mode === 'reset' ? 'Send reset link' : 'Sign in'

  return (
    <div className="auth-wrap">
      <section className="cg-section auth-card">
        <div className="auth-logo" aria-hidden="true">
          {family ? '👪' : '🏡'}
        </div>
        <h2 className="auth-title">{title}</h2>
        <p className="cg-text">
          {mode === 'reset'
            ? 'Type the email you signed up with. We will send a link to choose a new password.'
            : family
              ? 'See how your relative in the care home is doing: activities, medicines and reminders, mood, and a weekly report to download. You will need the invite code from the care home.'
              : 'For the person in charge of the care home: add residents, link the shared devices, set reminders, and invite each resident’s family.'}
        </p>
        <form className="cg-form" onSubmit={submit}>
          {mode === 'up' && (
            <label>
              {family ? 'Your name (the care home will see it)' : 'Your name'}
              <input
                className="cg-input"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </label>
          )}
          <label>
            Email
            <input
              className="cg-input"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          {mode !== 'reset' && (
            <label>
              Password
              <input
                className="cg-input"
                type="password"
                autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              {mode === 'up' && <span className="cg-caption">At least 6 characters.</span>}
            </label>
          )}
          {error && (
            <p className="cg-error" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="cg-notice" role="status">
              {notice}
            </p>
          )}
          <button className="cg-btn primary auth-submit" type="submit" disabled={busy}>
            {busy ? 'Please wait…' : button}
          </button>
        </form>
        <div className="auth-links">
          {mode === 'in' && (
            <>
              <button className="cg-link" type="button" onClick={() => switchTo('reset')}>
                Forgot password?
              </button>
              <button className="cg-link" type="button" onClick={() => switchTo('up')}>
                New here? Create an account
              </button>
            </>
          )}
          {mode !== 'in' && (
            <button className="cg-link" type="button" onClick={() => switchTo('in')}>
              ← Back to sign in
            </button>
          )}
          {mode === 'in' && (
            <button className="cg-link" type="button" onClick={onBack}>
              ← {family ? 'Not family? Go back' : 'Not the person in charge? Go back'}
            </button>
          )}
        </div>
      </section>
      {onShowAlertTest && (
      <p className="cg-text auth-foot">
        Presenting the project?{' '}
        <button className="cg-link" type="button" onClick={onShowAlertTest}>
          See how the check-in alert was tested
        </button>{' '}
        (example data, no sign-in needed).
      </p>
      )}
    </div>
  )
}

/* ---------------- the care home (person in charge) ---------------- */

export function HomePanel({ user }: { user: CaregiverUser }) {
  const [home, setHome] = useState<Home | null | undefined>(undefined)
  const [homeName, setHomeName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => watchHome(user.uid, setHome), [user.uid])

  if (home === undefined) return <p className="cg-text">Loading…</p>

  if (home === null) {
    return (
      <section className="cg-section">
        <h2>Set up your care home</h2>
        <p className="cg-text">
          One account runs the home. Next you will add the residents and link the shared devices.
        </p>
        <form
          className="cg-form cg-inline"
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            setError(null)
            try {
              await createHome(user, homeName)
            } catch {
              setError('Could not save. Check the internet and try again.')
            }
            setBusy(false)
          }}
        >
          <label>
            Name of the care home
            <input
              className="cg-input"
              placeholder="e.g. Shanti Elder Care Home"
              value={homeName}
              onChange={(e) => setHomeName(e.target.value)}
              required
            />
          </label>
          <button className="cg-btn primary" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Continue'}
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

  return (
    <>
      <Residents user={user} home={home} />
      <TabletsCard home={home} />
    </>
  )
}

function Residents({ user, home }: { user: CaregiverUser; home: Home }) {
  const [families, setFamilies] = useState<Family[] | null>(null)
  // Remember which resident was open, across screens and reloads.
  const pickKey = `smriti.cg.family.${user.uid}`
  const [selectedId, setSelectedIdState] = useState<string | null>(() => localStorage.getItem(pickKey))
  const setSelectedId = (id: string) => {
    setSelectedIdState(id)
    try {
      localStorage.setItem(pickKey, id)
    } catch {
      /* storage full or blocked: only the choice is forgotten */
    }
  }
  const [newName, setNewName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => watchFamilies(user.uid, setFamilies), [user.uid])

  const selected = families?.find((f) => f.id === selectedId) ?? families?.[0] ?? null

  async function addResident(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const id = await createFamily(home, newName)
      setSelectedId(id)
      setNewName('')
    } catch {
      setError('Could not add the resident. Check the internet and try again.')
    }
    setBusy(false)
  }

  return (
    <section className="cg-section">
      <h2>{home.name} · residents</h2>

      {families === null ? (
        <p className="cg-text">Loading…</p>
      ) : (
        <>
          {families.length > 0 && (
            <div className="resident-tabs" role="tablist" aria-label="Choose a resident">
              {families.map((f) => (
                <button
                  key={f.id}
                  role="tab"
                  aria-selected={f.id === selected?.id}
                  className="resident-tab"
                  onClick={() => setSelectedId(f.id)}
                >
                  {f.elderName}
                </button>
              ))}
            </div>
          )}

          {selected ? (
            <LiveView key={selected.id} family={selected} homeName={home.name} who="caregiver" />
          ) : (
            <p className="cg-text">Add the first resident to get started.</p>
          )}

          <form className="cg-form cg-inline" onSubmit={addResident}>
            <label>
              {families.length === 0 ? 'Resident’s name' : 'Add another resident'}
              <input
                className="cg-input"
                placeholder="e.g. Shanthamma"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
              />
            </label>
            <button className="cg-btn primary" type="submit" disabled={busy}>
              {busy ? 'Adding…' : 'Add resident'}
            </button>
          </form>
          {error && (
            <p className="cg-error" role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  )
}

function codeText(code: string | null): string {
  return code ? code.replace(/(\d{3})(\d{3})/, '$1 $2') : '— — —'
}

function TabletsCard({ home }: { home: Home }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <section className="cg-section">
      <h2>Shared devices</h2>
      <p className="cg-text">
        {home.tablets.length === 0
          ? 'No shared device is linked yet. Link each tablet or phone the residents use, once.'
          : `${home.tablets.length} shared device${home.tablets.length === 1 ? ' is' : 's are'} linked. Every resident can play on any of them.`}
      </p>
      {home.tablets.length > 0 && (
        <ul className="viewer-list">
          {home.tablets.map((uid, i) => (
            <li key={uid}>
              <span>📱 Shared device {i + 1}</span>
              <button
                className="cg-btn"
                onClick={() => {
                  if (window.confirm(`Remove shared device ${i + 1} from the home? It will stop sending records until it is linked again.`))
                    removeTablet(home, uid).catch(() => setError('Could not remove. Check the internet and try again.'))
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {home.tabletCode ? (
        <div className="pair-card">
          <h3>Link a shared device</h3>
          <div className="pair-code" aria-label="Device code">
            {codeText(home.tabletCode)}
          </div>
          <ol className="cg-steps">
            <li>On the shared device, open Smriti Saathi.</li>
            <li>
              On the start screen, tap <b>ಹಿರಿಯರು · Elder</b>.
            </li>
            <li>Type this code. It links one device and expires after 24 hours.</li>
          </ol>
        </div>
      ) : null}
      <button
        className="cg-btn"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          setError(null)
          await newTabletCode(home).catch(() => setError('Could not make a code. Check the internet and try again.'))
          setBusy(false)
        }}
      >
        {home.tabletCode ? 'Make a new code' : home.tablets.length ? 'Link another device' : 'Link a shared device'}
      </button>
      {error && (
        <p className="cg-error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}

/* ---------------- family access to one resident ---------------- */

function FamilyAccess({ family }: { family: Family }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const viewers = family.viewers.map((uid) => ({ uid, name: family.viewerNames[uid] || 'Family member' }))
  return (
    <>
      <h3>Family access</h3>
      <p className="cg-text">
        Family members can see {family.elderName}&rsquo;s activities, reminders and mood, and download a
        weekly report. They cannot change anything. Invite them only with the family&rsquo;s agreement.
      </p>
      {viewers.length > 0 && (
        <ul className="viewer-list">
          {viewers.map((v) => (
            <li key={v.uid}>
              <span>👪 {v.name}</span>
              <button
                className="cg-btn"
                onClick={() => {
                  if (window.confirm(`Stop ${v.name} from seeing ${family.elderName}'s records?`))
                    removeViewer(family, v.uid).catch(() => setError('Could not remove. Check the internet and try again.'))
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {family.inviteCode && (
        <div className="pair-card">
          <h3>Invite code for {family.elderName}&rsquo;s family</h3>
          <div className="pair-code" aria-label="Family invite code">
            {codeText(family.inviteCode)}
          </div>
          <ol className="cg-steps">
            <li>Give this code to one family member.</li>
            <li>
              On their own phone they open Smriti Saathi, tap <b>ಕುಟುಂಬ · Family</b> and create an account.
            </li>
            <li>They type the code. It works once and expires after 24 hours.</li>
          </ol>
        </div>
      )}
      <button
        className="cg-btn"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          setError(null)
          await newInvite(family).catch(() => setError('Could not make a code. Check the internet and try again.'))
          setBusy(false)
        }}
      >
        {family.inviteCode ? 'Make a new invite code' : 'Invite a family member'}
      </button>
      {error && (
        <p className="cg-error" role="alert">
          {error}
        </p>
      )}
    </>
  )
}

/* ---------------- live view of a linked elder ---------------- */

function sinceText(d?: Date): string {
  if (!d) return 'not yet'
  const min = Math.round((Date.now() - d.getTime()) / 60000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  const h = Math.round(min / 60)
  if (h < 24) return `${h} h ago`
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

/**
 * One resident, live from the shared devices. The person in charge also edits reminders and
 * family access here; a family member sees the same page without those controls.
 */
export function LiveView({
  family,
  homeName,
  who,
  local,
}: {
  family: Family
  homeName: string
  who: Account
  /** Records from this device, for the offline demo; when given, the cloud is not used. */
  local?: LiveFamily
}) {
  const [cloudLive, setLive] = useState<LiveFamily | null>(null)
  const live = local ?? cloudLive
  const isLocal = Boolean(local)
  const [liveError, setLiveError] = useState<string | null>(null)
  const [report, setReport] = useState(false)
  const editable = who === 'caregiver'

  useEffect(() => {
    if (isLocal) return
    setLiveError(null)
    return watchFamily(family.id, setLive, setLiveError, who)
  }, [family.id, who, isLocal])

  // Re-render each minute so "last active" stays true.
  const [, setTick] = useState(0)
  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 60_000)
    return () => window.clearInterval(id)
  }, [])

  const daily = useMemo(() => {
    const byDate = new Map<string, number[]>()
    for (const s of live?.sessions ?? []) byDate.set(s.date, [...(byDate.get(s.date) ?? []), s.accuracy])
    return [...byDate.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, xs]) => ({ date, accuracy: xs.reduce((a, b) => a + b, 0) / xs.length }))
  }, [live?.sessions])

  if (!live && liveError) {
    return (
      <p className="cg-error" role="alert">
        Could not load {family.elderName}&rsquo;s data ({liveError}). Check the internet connection
        and reload the page.
      </p>
    )
  }
  if (!live) return <p className="cg-text">Loading {family.elderName}&rsquo;s records…</p>

  if (report)
    return <WeeklyReport family={family} homeName={homeName} live={live} onClose={() => setReport(false)} />

  const today = todayISO()
  const played = live.sessions.filter((s) => s.date === today).length
  const dailyReminders = live.reminders.filter((r) => r.type !== 'appointment')
  const done = dailyReminders.filter(
    (r) => live.statuses[r.id]?.statusDate === today && live.statuses[r.id]?.status === 'taken',
  ).length
  const mood = live.moods.find((m) => m.date === today)
  const name = family.elderName

  const summary =
    mood?.mood === 1
      ? `${name} answered "not feeling good" today. ${editable ? 'A few minutes with a staff member may help.' : 'A call or visit may help.'}`
      : done < dailyReminders.length && played === 0
        ? `${dailyReminders.length - done} reminders are still waiting and no activity has been played yet today.`
        : done < dailyReminders.length
          ? `${dailyReminders.length - done} reminders are still waiting for today.`
          : 'Everything looks normal today.'

  const alert = daily.length >= MIN_ALERT_DAYS ? checkDecline(daily) : null
  const chart = daily.slice(-30).map((d) => ({
    label: new Date(d.date + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
    score: Math.round(d.accuracy * 100),
  }))
  const recent = [...live.sessions].reverse().slice(0, 8)

  return (
    <div className="live">
      <div className="cg-row">
        <h3 className="live-title">{name} · {isLocal ? 'records on this device' : 'live from the shared devices'}</h3>
        <span className="live-badge">Last active: {sinceText(live.meta?.lastSeen)}</span>
      </div>
      <div className="report-cta">
        <div>
          <b>Weekly report</b>
          <span className="cg-caption">
            Activities, scores, medicines, reminders and mood for one week, as a PDF.
          </span>
        </div>
        <button className="cg-btn primary" onClick={() => setReport(true)}>
          📄 Open weekly report
        </button>
      </div>

      <div className="cg-cards">
        <div className="cg-card">
          <div className="cg-icon">🧩</div>
          <div className="cg-big">{played === 0 ? 'None yet' : `${played} played`}</div>
          <div className="cg-small">Activities today</div>
        </div>
        <div className="cg-card">
          <div className="cg-icon">💊</div>
          <div className="cg-big">
            {done} of {dailyReminders.length} done
          </div>
          <div className="cg-small">Medicines and reminders</div>
        </div>
        <div className="cg-card">
          <div className="cg-icon">💬</div>
          <div className="cg-big">{mood ? MOOD_TEXT[mood.mood] : 'Not asked yet'}</div>
          <div className="cg-small">Mood</div>
        </div>
      </div>
      <p className={'cg-summary ' + (summary.startsWith('Everything') ? 'ok' : 'warn')}>{summary}</p>

      <h3>Check-in alert</h3>
      <p className="cg-text">
        {alert
          ? alert.triggered
            ? `Scores dropped from about ${Math.round(alert.baselineMean * 100)}% to ${Math.round(alert.recentMean * 100)}% over the last ${ALERT_RECENT_DAYS} days of play. ${editable ? 'Worth a check-in: ask about sleep, illness or a change in medicine first.' : 'Worth asking the care home staff about. This is not a diagnosis.'}`
            : `Scores are steady, close to ${name}'s usual level of about ${Math.round(alert.baselineMean * 100)}%.`
          : `The check-in alert compares ${name} with their own usual level, so it starts after ${MIN_ALERT_DAYS} days of play (${daily.length} so far).`}
      </p>

      {chart.length > 0 && (
        <>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <LineChart data={chart} margin={{ top: 10, right: 12, bottom: 4, left: 0 }}>
                <CartesianGrid stroke="#e3d6bf" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 13, fill: '#463c32' }} stroke="#8a7861" />
                <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} unit="%" tick={{ fontSize: 13, fill: '#463c32' }} stroke="#8a7861" width={46} />
                {alert && <ReferenceLine y={Math.round(alert.baselineMean * 100)} stroke="#463c32" strokeDasharray="5 5" />}
                <Tooltip formatter={(v) => [`${v}%`, 'Average score']} />
                <Line type="monotone" dataKey="score" stroke="#257de0" strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="cg-caption">Average activity score for each day {name} played (real data).</p>
        </>
      )}

      {recent.length > 0 && (
        <>
          <h3>Recent activities</h3>
          <table className="data">
            <thead>
              <tr>
                <th>Date</th>
                <th>Activity</th>
                <th className="num">Level</th>
                <th className="num">Score</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((s) => (
                <tr key={s.id}>
                  <td>{s.date}</td>
                  <td>{GAME_NAMES[s.game] ?? s.game}</td>
                  <td className="num">{s.level}</td>
                  <td className="num">{Math.round(s.accuracy * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {editable ? (
        <>
          <RemindersEditor familyId={family.id} live={live} today={today} />
          <FamilyAccess family={family} />
        </>
      ) : (
        <RemindersList live={live} today={today} />
      )}
    </div>
  )
}

/* ---------------- reminders ---------------- */

/** The family's view: today's reminders and whether each is done, nothing to edit. */
function RemindersList({ live, today }: { live: LiveFamily; today: string }) {
  return (
    <>
      <h3>Today&rsquo;s reminders</h3>
      <table className="data">
        <thead>
          <tr>
            <th>Time</th>
            <th>Reminder</th>
            <th>Today</th>
          </tr>
        </thead>
        <tbody>
          {live.reminders.map((r) => {
            const st = live.statuses[r.id]?.statusDate === today ? live.statuses[r.id]?.status : 'pending'
            return (
              <tr key={r.id}>
                <td>{r.time}</td>
                <td>
                  {r.en} <span className="cg-caption">({TYPE_TEXT[r.type].toLowerCase()})</span>
                </td>
                <td>
                  <span className={'status-pill ' + (st ?? 'pending')}>
                    {r.type === 'appointment' ? 'Planned' : st === 'taken' ? 'Done' : st === 'snoozed' ? 'Later' : 'Not yet'}
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="cg-caption">Reminders are set by the care home.</p>
    </>
  )
}

type Draft = Pick<Reminder, 'id' | 'type' | 'kn' | 'en' | 'time'>

function RemindersEditor({ familyId, live, today }: { familyId: string; live: LiveFamily; today: string }) {
  const blank = (): Draft => ({ id: newReminderId(), type: 'medicine', kn: '', en: '', time: '09:00' })
  const [adding, setAdding] = useState<Draft>(blank)
  const [error, setError] = useState<string | null>(null)

  async function add(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    try {
      await saveReminder(familyId, adding)
      setAdding(blank())
    } catch {
      setError('Could not save. Check the internet and try again.')
    }
  }

  return (
    <>
      <h3>Reminders</h3>
      <p className="cg-text">Shown on the shared device when this resident is playing. Changes reach the devices within seconds, or as soon as they reconnect.</p>
      <div className="rem-list">
        {live.reminders.map((r) => (
          <ReminderRow
            key={r.id}
            familyId={familyId}
            reminder={r}
            status={live.statuses[r.id]?.statusDate === today ? live.statuses[r.id]?.status : 'pending'}
          />
        ))}
      </div>
      <form className="rem-row rem-new" onSubmit={add}>
        <ReminderFields draft={adding} onChange={setAdding} />
        <button className="cg-btn primary" type="submit" disabled={!adding.en.trim() && !adding.kn.trim()}>
          Add reminder
        </button>
      </form>
      {error && (
        <p className="cg-error" role="alert">
          {error}
        </p>
      )}
    </>
  )
}

function ReminderFields({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }) {
  return (
    <>
      <input
        className="cg-input rem-time"
        type="time"
        aria-label="Time"
        value={draft.time}
        onChange={(e) => onChange({ ...draft, time: e.target.value })}
        required
      />
      <select
        className="cg-input rem-type"
        aria-label="Type"
        value={draft.type}
        onChange={(e) => onChange({ ...draft, type: e.target.value as ReminderType })}
      >
        {(Object.keys(TYPE_TEXT) as ReminderType[]).map((k) => (
          <option key={k} value={k}>
            {TYPE_TEXT[k]}
          </option>
        ))}
      </select>
      <input
        className="cg-input rem-label"
        aria-label="Label in English"
        placeholder="English, e.g. Morning tablet"
        value={draft.en}
        onChange={(e) => onChange({ ...draft, en: e.target.value })}
      />
      <input
        className="cg-input rem-label"
        aria-label="Label in Kannada"
        placeholder="ಕನ್ನಡ (optional)"
        value={draft.kn}
        onChange={(e) => onChange({ ...draft, kn: e.target.value })}
      />
    </>
  )
}

function ReminderRow({
  familyId,
  reminder,
  status,
}: {
  familyId: string
  reminder: Draft
  status: Reminder['status'] | undefined
}) {
  const [draft, setDraft] = useState<Draft>(reminder)
  const [saving, setSaving] = useState(false)
  useEffect(() => setDraft(reminder), [reminder])
  const dirty = JSON.stringify(draft) !== JSON.stringify(reminder)

  return (
    <div className="rem-row">
      <ReminderFields draft={draft} onChange={setDraft} />
      <span className={'status-pill ' + (status ?? 'pending')}>
        {status === 'taken' ? 'Taken today' : status === 'snoozed' ? 'Later' : 'Pending'}
      </span>
      {dirty && (
        <button
          className="cg-btn primary"
          disabled={saving}
          onClick={async () => {
            setSaving(true)
            await saveReminder(familyId, draft).catch(() => {})
            setSaving(false)
          }}
        >
          Save
        </button>
      )}
      <button
        className="cg-btn"
        aria-label={`Delete ${reminder.en}`}
        onClick={() => {
          if (window.confirm(`Delete the reminder "${reminder.en}"?`))
            deleteReminder(familyId, reminder.id).catch(() => {})
        }}
      >
        Delete
      </button>
    </div>
  )
}
