import { useMemo, useState } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ALERT_RECENT_DAYS, checkDecline, explain } from '../adaptive'
import { statusToday, todayISO, type AppState } from '../storage'
import { generateCohort, scoreAlertRule } from '../synthetic'
import type { SyntheticPatient } from '../types'
import { cloudEnabled } from '../cloud/config'
import { signOut } from '../cloud/caregiver'
import { HomePanel, SignInScreen, useCaregiverUser } from './CloudPanel'

const LINE = '#257de0'

function pct(x: number): string {
  return `${Math.round(x * 100)}%`
}

function shortDate(iso: string): string {
  // Read the date as a calendar day; `new Date('YYYY-MM-DD')` would be UTC midnight
  // and show the previous day in timezones west of UTC.
  return new Date(iso + 'T00:00:00Z').toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
}

const MOOD_TEXT: Record<number, { glyph: string; text: string }> = {
  3: { glyph: '🙂', text: 'Feeling good' },
  2: { glyph: '😐', text: 'Feeling okay' },
  1: { glyph: '🙁', text: 'Not feeling good' },
}

type Tab = 'family' | 'alert'

/**
 * The care home page. With the cloud set up, it opens on the sign-in screen of the person
 * in charge and, once signed in, shows the home's residents live from the shared devices.
 * The simulated cohort lives in its own tab: it is the test of the check-in alert,
 * not anyone's real data. Without the cloud, the page shows this phone's day instead.
 */
export default function Dashboard({ state, onExit }: { state: AppState; onExit: () => void }) {
  const [user, setUser] = useCaregiverUser()
  const [tab, setTab] = useState<Tab>('family')
  const [guestAlert, setGuestAlert] = useState(false)

  if (cloudEnabled && user === undefined) {
    return (
      <div className="cg">
        <p className="cg-text">Loading…</p>
      </div>
    )
  }

  if (cloudEnabled && !user) {
    if (!guestAlert) {
      return (
        <div className="cg">
          <SignInScreen
            onSignedUp={setUser}
            onShowAlertTest={() => setGuestAlert(true)}
            onBack={onExit}
          />
        </div>
      )
    }
    return (
      <div className="cg">
        <div className="cg-topbar">
          <h1 className="cg-title">How the check-in alert was tested</h1>
          <button className="cg-btn" onClick={() => setGuestAlert(false)}>
            ← Care home sign in
          </button>
        </div>
        <AlertTest state={state} />
      </div>
    )
  }

  return (
    <div className="cg">
      <div className="cg-topbar">
        <h1 className="cg-title">Care home page</h1>
        {user && (
          <span className="cg-text cg-signed-in">
            Signed in as <b>{user.name}</b> ·{' '}
            <button
              className="cg-link"
              onClick={() => {
                setGuestAlert(false)
                setTab('family')
                signOut()
                onExit()
              }}
            >
              Sign out
            </button>
          </span>
        )}
        {!user && (
          <button className="cg-btn" onClick={onExit}>
            ← Back
          </button>
        )}
      </div>
      <div className="cg-tabs" role="tablist" aria-label="Care home page sections">
        <button role="tab" aria-selected={tab === 'family'} className="cg-tab" onClick={() => setTab('family')}>
          {user ? 'Residents and devices' : 'This device'}
        </button>
        <button role="tab" aria-selected={tab === 'alert'} className="cg-tab" onClick={() => setTab('alert')}>
          How the alert was tested <span className="cg-tab-note">example data</span>
        </button>
      </div>

      {tab === 'alert' ? (
        <AlertTest state={state} />
      ) : user ? (
        <HomePanel user={user} />
      ) : (
        <ThisPhone state={state} />
      )}
    </div>
  )
}

/** Today on this phone: used only when the cloud backend is not set up. */
function ThisPhone({ state }: { state: AppState }) {
  /* ---------- the elder on this device: today ---------- */
  const name = state.profile.name
  const today = todayISO()
  const played = state.sessions.filter((s) => s.date === today).length
  const daily = state.reminders.filter((r) => r.type !== 'appointment')
  const done = daily.filter((r) => statusToday(r, today) === 'taken').length
  const todayMood = state.moods.find((m) => m.date === today)
  const mood = todayMood ? MOOD_TEXT[todayMood.mood] : undefined

  const summary =
    todayMood?.mood === 1
      ? `${name} answered "not feeling good" today. A short call or visit may help.`
      : done < daily.length && played === 0
        ? `${daily.length - done} reminders are still waiting and no activity has been played yet today.`
        : done < daily.length
          ? `${daily.length - done} reminders are still waiting for today.`
          : 'Everything looks normal today.'


  return (
    <>
      <p className="cg-lead">
        The cloud backend is not set up in this copy of the app, so this page shows the elder
        using this same device. With it set up, the person in charge of the care home signs in here
        and follows every resident from the shared tablets (see &ldquo;Cloud backend&rdquo; in the README).
      </p>
      {/* ================= 1. Today ================= */}
      <section className="cg-section">
        <h2>{name} today</h2>
        <div className="cg-cards">
          <div className="cg-card">
            <div className="cg-icon">🧩</div>
            <div className="cg-big">{played === 0 ? 'None yet' : `${played} played`}</div>
            <div className="cg-small">Activities</div>
          </div>
          <div className="cg-card">
            <div className="cg-icon">💊</div>
            <div className="cg-big">
              {done} of {daily.length} done
            </div>
            <div className="cg-small">Medicines and reminders</div>
          </div>
          <div className="cg-card">
            <div className="cg-icon">{mood ? mood.glyph : '💬'}</div>
            <div className="cg-big">{mood ? mood.text : 'Not asked yet'}</div>
            <div className="cg-small">Mood</div>
          </div>
        </div>
        <p className={'cg-summary ' + (summary.startsWith('Everything') ? 'ok' : 'warn')}>
          {summary}
        </p>
      </section>

    </>
  )
}

/**
 * The test of the check-in alert on 100 made-up elders. Kept apart from real families:
 * a real elder needs 20 days of play before the alert can run, so this is the only
 * place the rule can be shown working.
 */
function AlertTest({ state }: { state: AppState }) {
  const cohort = useMemo(() => generateCohort(), [])
  const score = useMemo(() => scoreAlertRule(cohort), [cohort])

  const flagged = useMemo(
    () =>
      cohort
        .map((p) => ({ p, a: checkDecline(p.series) }))
        .filter((x) => x.a.triggered)
        .sort((x, y) => y.a.drop - x.a.drop),
    [cohort],
  )

  const [selectedId, setSelectedId] = useState(flagged[0]?.p.id ?? cohort[0].id)
  const patient: SyntheticPatient = cohort.find((p) => p.id === selectedId) ?? cohort[0]
  const alert = checkDecline(patient.series)

  /* ---------- chart data for the chosen elder ---------- */
  const chartData = patient.series.map((d) => ({
    label: shortDate(d.date),
    score: Math.round(d.accuracy * 100),
  }))
  const usual = Math.round(alert.baselineMean * 100)
  const recentStart = chartData[chartData.length - ALERT_RECENT_DAYS]?.label
  const recentEnd = chartData[chartData.length - 1]?.label
  const week = patient.adherence.slice(-7)
  const weekAdherence =
    week.reduce((a, d) => a + d.taken, 0) / week.reduce((a, d) => a + d.total, 0)


  return (
    <>
      <p className="cg-lead">
        Everything in this tab is made up: 100 simulated elders, used to test whether the
        check-in alert finds a real drop and stays quiet otherwise. Real families appear under
        &ldquo;Your family&rdquo;.
      </p>
      {/* ================= 2. Needs a check-in ================= */}
      <section className="cg-section">
        <div className="cg-row">
          <h2>Needs a check-in</h2>
          <span className="sim-badge">Example data: 100 made-up elders</span>
        </div>
        <p className="cg-text">
          {flagged.length === 0
            ? 'Nobody needs a check-in right now.'
            : `${flagged.length} of ${cohort.length} elders have scored clearly lower than usual over the last ${ALERT_RECENT_DAYS} days.`}
        </p>

        <div className="cg-list">
          {flagged.map(({ p, a }) => (
            <button
              key={p.id}
              className={'cg-person ' + (p.id === selectedId ? 'active' : '')}
              onClick={() => setSelectedId(p.id)}
            >
              <div className="cg-person-name">
                {p.name}, {p.age}
                <span>{p.district}</span>
              </div>
              <div className="cg-person-text">
                Usually scores about <b>{pct(a.baselineMean)}</b>. Last {ALERT_RECENT_DAYS} days:{' '}
                <b className="down">{pct(a.recentMean)}</b>
              </div>
              <div className="cg-person-link">See chart →</div>
            </button>
          ))}
        </div>

        <p className="cg-hint">
          💡 Ask about sleep, illness or a change in medicine first. A drop is a reason to check
          in, not a diagnosis.
        </p>
      </section>

      {/* ================= 3. Over time ================= */}
      <section className="cg-section">
        <div className="cg-row">
          <h2>
            {patient.name}, {patient.age} · {patient.district}
          </h2>
          <select
            className="cg-select"
            aria-label="Choose an elder"
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
          >
            {cohort.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}, {p.age} · {p.district}
              </option>
            ))}
          </select>
        </div>

        <p className={'cg-summary ' + (alert.triggered ? 'warn' : 'ok')}>
          {alert.triggered
            ? `Scores dropped from about ${usual}% to ${pct(alert.recentMean)} in the last ${ALERT_RECENT_DAYS} days. Worth a check-in.`
            : `Scores are steady, close to the usual level of about ${usual}%.`}{' '}
          Medicines taken this week: {pct(weekAdherence)}.
        </p>

        <div className="cg-legend">
          <span>
            <i style={{ background: LINE }} /> Daily activity score
          </span>
          <span>
            <i className="dash" /> Usual level ({usual}%)
          </span>
          <span>
            <i style={{ background: 'rgba(156,42,42,0.18)' }} /> Last {ALERT_RECENT_DAYS} days
          </span>
        </div>

        <div style={{ width: '100%', height: 300 }}>
          <ResponsiveContainer>
            <LineChart data={chartData} margin={{ top: 10, right: 12, bottom: 4, left: 0 }}>
              <CartesianGrid stroke="#e3d6bf" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 13, fill: '#463c32' }}
                stroke="#8a7861"
                interval={Math.ceil(chartData.length / 6)}
              />
              <YAxis
                domain={[0, 100]}
                ticks={[0, 25, 50, 75, 100]}
                unit="%"
                tick={{ fontSize: 13, fill: '#463c32' }}
                stroke="#8a7861"
                width={46}
              />
              {recentStart && recentEnd && (
                <ReferenceArea x1={recentStart} x2={recentEnd} fill="#9c2a2a" fillOpacity={0.12} />
              )}
              <ReferenceLine y={usual} stroke="#463c32" strokeDasharray="5 5" />
              <Tooltip
                contentStyle={{ borderRadius: 10, border: '1px solid #8a7861', fontSize: 15 }}
                formatter={(v) => [`${v}%`, 'Score']}
              />
              <Line
                type="monotone"
                dataKey="score"
                stroke={LINE}
                strokeWidth={2.5}
                dot={false}
                isAnimationActive={false}
                activeDot={{ r: 6, strokeWidth: 2, stroke: '#fff' }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <p className="cg-caption">Example data. Hover or tap the line to see any day.</p>
      </section>

      {/* ================= 4. How it works ================= */}
      <details className="cg-details">
        <summary>How it works (for the presentation)</summary>

        <h3>How the activities get easier or harder</h3>
        <p>{explain()} The level never jumps more than one step, and there are no timers.</p>
        <table className="data">
          <thead>
            <tr>
              <th>Activity</th>
              <th className="num">Level now (this phone)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Find the pairs (memory)</td>
              <td className="num">{state.levels.memoryMatch}</td>
            </tr>
            <tr>
              <td>Which one is different (attention)</td>
              <td className="num">{state.levels.oddOneOut}</td>
            </tr>
            <tr>
              <td>Order of the day (routine)</td>
              <td className="num">{state.levels.routineRecall}</td>
            </tr>
            <tr>
              <td>What is this (recognition)</td>
              <td className="num">{state.levels.objectNaming}</td>
            </tr>
            <tr>
              <td>Look and remember (memory)</td>
              <td className="num">{state.levels.pictureRecall}</td>
            </tr>
            <tr>
              <td>Put in groups (recognition)</td>
              <td className="num">{state.levels.sortGroups}</td>
            </tr>
            <tr>
              <td>Count them (attention)</td>
              <td className="num">{state.levels.countItems}</td>
            </tr>
          </tbody>
        </table>

        <h3>How a check-in is flagged</h3>
        <p>
          Each elder is compared with their <b>own usual level</b> from their first two weeks,
          not with other people, because ability varies a lot with age and schooling. An elder
          is flagged when the last {ALERT_RECENT_DAYS} days are clearly and unusually lower: at
          least 7 points down, and more than normal day-to-day ups and downs.
        </p>

        <h3>How we tested it</h3>
        <p>
          We secretly added a decline to {score.planted} of the {cohort.length} made-up elders,
          then checked whether the rule found them.
        </p>
        <div className="cg-cards">
          <div className="cg-card">
            <div className="cg-big">
              {score.caught} of {score.planted}
            </div>
            <div className="cg-small">declines found</div>
          </div>
          <div className="cg-card">
            <div className="cg-big">{score.falseAlarms}</div>
            <div className="cg-small">
              false alarms among {cohort.length - score.planted} steady elders
            </div>
          </div>
        </div>
        <p className="cg-caption">
          All figures in this tab are made up for the demo, except the activity levels, which
          come from this phone.
        </p>
      </details>
    </>
  )
}
