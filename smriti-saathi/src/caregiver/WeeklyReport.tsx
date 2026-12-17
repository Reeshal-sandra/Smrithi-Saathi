import { useEffect, useMemo, useState } from 'react'
import { ALERT_BASELINE_DAYS, ALERT_CALIBRATION_DAYS, ALERT_RECENT_DAYS, checkDecline } from '../adaptive'
import type { Family, LiveFamily } from '../cloud/caregiver'
import { localISODate, todayISO } from '../storage'
import type { GameId } from '../types'

/**
 * One resident's week on one page, for the family and the care home. "Download PDF"
 * uses the browser's own Save as PDF, which needs no extra code on the phone and
 * prints Kannada names correctly. Only this page is printed (see `.report-sheet`
 * in styles.css).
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
const MOOD = { 3: '🙂 Good', 2: '😐 Okay', 1: '🙁 Not good' } as const
const MIN_ALERT_DAYS = ALERT_CALIBRATION_DAYS + ALERT_BASELINE_DAYS + ALERT_RECENT_DAYS

/** Monday of the week that contains `d`. */
function mondayOf(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7))
  return x
}
function addDays(d: Date, n: number): Date {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}
const dayLabel = (d: Date) => d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
const longDate = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
const pct = (x: number) => `${Math.round(x * 100)}%`
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

export default function WeeklyReport({
  family,
  homeName,
  live,
  onClose,
}: {
  family: Family
  homeName: string
  live: LiveFamily
  onClose: () => void
}) {
  const thisMonday = mondayOf(new Date())
  const [start, setStart] = useState<Date>(thisMonday)
  const name = family.elderName

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [start])

  const r = useMemo(() => {
    const today = todayISO()
    const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
    const iso = days.map((d) => localISODate(d))
    const from = iso[0]
    const to = iso[6]
    // Days that count for reminders: from the resident's first day in the app (added by
    // the home, or earlier if the device was used before it was linked), never the future.
    const firstDay = [
      family.createdAt ? localISODate(family.createdAt) : today,
      ...live.sessions.map((s) => s.date),
      ...live.log.map((l) => l.date),
    ].reduce((a, b) => (b < a ? b : a))
    const counted = iso.filter((d) => d >= firstDay && d <= today)

    const sessions = live.sessions.filter((s) => s.date >= from && s.date <= to)
    const daily = live.reminders.filter((x) => x.type !== 'appointment')
    const medicines = daily.filter((x) => x.type === 'medicine')
    const doneOn = (day: string, ids: Set<string>) =>
      live.log.filter((l) => l.date === day && l.status === 'taken' && ids.has(l.rid)).length
    const dailyIds = new Set(daily.map((x) => x.id))
    const medIds = new Set(medicines.map((x) => x.id))

    const rows = days.map((d, i) => {
      const day = iso[i]
      const ss = sessions.filter((s) => s.date === day)
      const mood = live.moods.find((m) => m.date === day)
      const counts = counted.includes(day)
      return {
        label: dayLabel(d),
        future: day > today,
        played: ss.length,
        score: ss.length ? mean(ss.map((s) => s.accuracy)) : null,
        reminders: counts ? `${doneOn(day, dailyIds)} of ${daily.length}` : '—',
        mood: mood ? MOOD[mood.mood] : '—',
      }
    })

    const daysPlayed = new Set(sessions.map((s) => s.date)).size
    const weekScore = sessions.length ? mean(sessions.map((s) => s.accuracy)) : null

    // Usual level: the 28 days before this week.
    const before = localISODate(addDays(start, -28))
    const usualSessions = live.sessions.filter((s) => s.date >= before && s.date < from)
    const usual = usualSessions.length >= 5 ? mean(usualSessions.map((s) => s.accuracy)) : null

    const medDone = counted.reduce((n, d) => n + doneOn(d, medIds), 0)
    const medDue = counted.length * medicines.length
    const allDone = counted.reduce((n, d) => n + doneOn(d, dailyIds), 0)
    const allDue = counted.length * daily.length

    const moods = live.moods.filter((m) => m.date >= from && m.date <= to)
    const moodCount = (k: 1 | 2 | 3) => moods.filter((m) => m.mood === k).length

    // The check-in alert, as it stood at the end of this week.
    const byDate = new Map<string, number[]>()
    for (const s of live.sessions)
      if (s.date <= to) byDate.set(s.date, [...(byDate.get(s.date) ?? []), s.accuracy])
    const series = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, xs]) => ({ accuracy: mean(xs) }))
    const alert = series.length >= MIN_ALERT_DAYS ? checkDecline(series) : null

    const games = (Object.keys(GAME_NAMES) as GameId[])
      .map((g) => {
        const gs = sessions.filter((s) => s.game === g)
        return gs.length
          ? { name: GAME_NAMES[g], times: gs.length, score: mean(gs.map((s) => s.accuracy)), level: gs[gs.length - 1].level }
          : null
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)

    const appointments = live.reminders.filter((x) => x.type === 'appointment')

    return {
      days, rows, sessions, daysPlayed, weekScore, usual, medDone, medDue, allDone, allDue,
      moods, moodCount, alert, seriesDays: series.length, games, appointments, counted,
    }
  }, [start, live, family.createdAt])

  const end = r.days[6]
  const weekText = `${dayLabel(start)} – ${dayLabel(end)} ${end.getFullYear()}`
  const isCurrent = start.getTime() === thisMonday.getTime()

  function download() {
    // The saved file takes the page title as its name.
    const old = document.title
    document.title = `Smriti Saathi weekly report - ${name} - ${localISODate(start)}`
    const restore = () => {
      document.title = old
      window.removeEventListener('afterprint', restore)
    }
    window.addEventListener('afterprint', restore)
    window.print()
  }

  const scoreLine =
    r.weekScore === null
      ? `${name} did not play any activity this week.`
      : r.usual === null
        ? `Average score this week: ${pct(r.weekScore)}. There is not yet enough from earlier weeks to compare.`
        : `Average score this week: ${pct(r.weekScore)}, against ${name}'s usual ${pct(r.usual)} over the four weeks before (${
            r.weekScore - r.usual >= 0.05 ? 'higher' : r.usual - r.weekScore >= 0.05 ? 'lower' : 'about the same'
          }).`

  return (
    <div className="report-wrap">
      <div className="report-toolbar no-print">
        <button className="cg-btn" onClick={onClose}>
          ← Back
        </button>
        <div className="report-weeknav">
          <button className="cg-btn" onClick={() => setStart(addDays(start, -7))} aria-label="Previous week">
            ‹
          </button>
          <span>{weekText}</span>
          <button
            className="cg-btn"
            onClick={() => setStart(addDays(start, 7))}
            disabled={isCurrent}
            aria-label="Next week"
          >
            ›
          </button>
        </div>
        <button className="cg-btn primary" onClick={download}>
          ⬇ Download PDF
        </button>
      </div>
      <p className="cg-caption no-print">
        &ldquo;Download PDF&rdquo; opens the print window: choose <b>Save as PDF</b> as the printer.
      </p>

      <article className="report-sheet">
        <header className="report-head">
          <div>
            <div className="report-brand">ಸ್ಮೃತಿ ಸಾಥಿ · Smriti Saathi</div>
            <h1>Weekly report: {name}</h1>
            <p>
              {homeName} · Week of {weekText}
              {isCurrent && ' (this week, so far)'}
            </p>
          </div>
          <div className="report-made">Made on {longDate(new Date())}</div>
        </header>

        <section>
          <h2>The week in short</h2>
          <ul className="report-points">
            <li>
              Played on <b>{r.daysPlayed} of 7 days</b>, {r.sessions.length} activit{r.sessions.length === 1 ? 'y' : 'ies'} in all.
            </li>
            <li>{scoreLine}</li>
            <li>
              {r.medDue > 0 ? (
                <>
                  Medicines: <b>{r.medDone} of {r.medDue}</b> marked as taken on the shared device.{' '}
                </>
              ) : null}
              {r.allDue > 0
                ? `All daily reminders: ${r.allDone} of ${r.allDue} done.`
                : 'No daily reminders were due this week.'}
            </li>
            <li>
              {r.moods.length === 0
                ? 'Mood was not asked this week.'
                : `Mood answered on ${r.moods.length} day${r.moods.length === 1 ? '' : 's'}: good ${r.moodCount(3)}, okay ${r.moodCount(2)}, not good ${r.moodCount(1)}.`}
            </li>
            <li>
              {r.alert
                ? r.alert.triggered
                  ? `Check-in alert: scores fell from about ${pct(r.alert.baselineMean)} to ${pct(r.alert.recentMean)} over the last ${ALERT_RECENT_DAYS} days played. This is worth talking about with the care home staff; tiredness, illness or a change in medicine are common reasons.`
                  : `Check-in alert: none. Scores stayed close to ${name}'s usual level.`
                : `Check-in alert: starts once ${name} has played on ${MIN_ALERT_DAYS} days (${r.seriesDays} so far).`}
            </li>
          </ul>
        </section>

        <section>
          <h2>Day by day</h2>
          <table className="report-table">
            <thead>
              <tr>
                <th>Day</th>
                <th className="num">Activities</th>
                <th className="num">Average score</th>
                <th className="num">Reminders done</th>
                <th>Mood</th>
              </tr>
            </thead>
            <tbody>
              {r.rows.map((row) => (
                <tr key={row.label} className={row.future ? 'future' : ''}>
                  <td>{row.label}</td>
                  <td className="num">{row.future ? '' : row.played}</td>
                  <td className="num">{row.score === null ? '—' : pct(row.score)}</td>
                  <td className="num">{row.future ? '' : row.reminders}</td>
                  <td>{row.future ? '' : row.mood}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {r.games.length > 0 && (
          <section>
            <h2>Activities played</h2>
            <table className="report-table">
              <thead>
                <tr>
                  <th>Activity</th>
                  <th className="num">Times</th>
                  <th className="num">Average score</th>
                  <th className="num">Level now (1–5)</th>
                </tr>
              </thead>
              <tbody>
                {r.games.map((g) => (
                  <tr key={g.name}>
                    <td>{g.name}</td>
                    <td className="num">{g.times}</td>
                    <td className="num">{pct(g.score)}</td>
                    <td className="num">{g.level}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {r.appointments.length > 0 && (
          <section>
            <h2>Planned</h2>
            <ul className="report-points">
              {r.appointments.map((a) => (
                <li key={a.id}>{a.en}</li>
              ))}
            </ul>
          </section>
        )}

        <footer className="report-foot">
          <p>
            How to read this: the score is the share of right answers in the app&rsquo;s activities. The
            level of each activity changes with how the resident plays, so scores near 70% are expected and
            a single low day means little. Reminders count only what was marked on the shared device; a medicine
            given by staff but not marked will show as not done.
          </p>
          <p>
            Smriti Saathi supports daily activity and routines. It does not diagnose, treat or measure
            dementia. Please talk to the care home staff or a doctor about any concern. This report is
            shared with the resident&rsquo;s family with the agreement of {homeName}.
          </p>
        </footer>
      </article>
    </div>
  )
}
