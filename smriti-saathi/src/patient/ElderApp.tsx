import { useEffect, useRef, useState } from 'react'
import { decideNextLevel, domainOf } from '../adaptive'
import { cloudEnabled } from '../cloud/config'
import MemoryMatch from '../games/MemoryMatch'
import ObjectNaming from '../games/ObjectNaming'
import OddOneOut from '../games/OddOneOut'
import RoutineRecall from '../games/RoutineRecall'
import PictureRecall from '../games/PictureRecall'
import SortGroups from '../games/SortGroups'
import CountItems from '../games/CountItems'
import { t } from '../i18n'
import { SNOOZE_MS, statusToday, todayISO, type AppState } from '../storage'
import type { GameId, Lang, MoodRecord, Reminder, SessionRecord } from '../types'

interface Result {
  game: GameId
  accuracy: number
  changed: 'up' | 'down' | 'same'
  level: number
  reason: string
}

type Screen =
  | { kind: 'home' }
  | { kind: 'game'; game: GameId; run: number }
  | { kind: 'result'; result: Result }

const GAME_GLYPH: Record<GameId, string> = {
  memoryMatch: '🌼',
  oddOneOut: '🔍',
  routineRecall: '🕰️',
  objectNaming: '🐄',
  pictureRecall: '👀',
  sortGroups: '🧺',
  countItems: '🥭',
}

function starsFor(accuracy: number): number {
  if (accuracy >= 0.8) return 3
  if (accuracy >= 0.5) return 2
  return 1
}

function greetingKey(): string {
  const h = new Date().getHours()
  if (h < 12) return 'greetingMorning'
  if (h < 17) return 'greetingAfternoon'
  return 'greetingEvening'
}

function nowHM(): string {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/**
 * The reminder that is due now: the latest one whose time has passed today and
 * that is still pending today, or was put off with "Later" more than SNOOZE_MS ago.
 */
function dueReminder(reminders: Reminder[]): Reminder | undefined {
  const hm = nowHM()
  const today = todayISO()
  const now = Date.now()
  const due = [...reminders]
    .sort((a, b) => a.time.localeCompare(b.time))
    .filter((r) => {
      if (r.type === 'appointment' || r.time > hm) return false
      const status = statusToday(r, today)
      if (status === 'pending') return true
      return status === 'snoozed' && now - (r.snoozedAt ?? 0) >= SNOOZE_MS
    })
  return due[due.length - 1]
}

export default function ElderApp({
  state,
  setState,
  onExit,
  onFinish,
  onConnect,
}: {
  state: AppState
  setState: (updater: (s: AppState) => AppState) => void
  /** Back to the start screen (only offered when there is no cloud). */
  onExit: () => void
  /** Shared device: this resident is done; back to "who is playing?". */
  onFinish?: () => void
  /** Device not linked yet: link it to the care home now. */
  onConnect?: () => void
}) {
  const lang: Lang = state.profile.lang
  const [screen, setScreen] = useState<Screen>({ kind: 'home' })
  const [justFinished, setJustFinished] = useState<GameId | null>(null)
  const [moodSaved, setMoodSaved] = useState(false)
  const [forceReminder, setForceReminder] = useState(false)
  // Re-render once a minute so a reminder appears when its time comes, a snoozed
  // one comes back, and "today" rolls over at midnight, without a tap.
  const [, setTick] = useState(0)
  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 60_000)
    return () => window.clearInterval(id)
  }, [])
  // The game run that may still report a result. A game's last answer finishes
  // after a short delay; if the elder has pressed Back (or started another game)
  // in the meantime, that late result is ignored.
  const activeRunRef = useRef<number | null>(null)

  // Every new screen (a game, the finished page, home) starts at the top,
  // so the elder always sees its heading first, never the middle of a page.
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [screen])

  const due = forceReminder
    ? (state.reminders.find((r) => r.type === 'medicine') ?? undefined)
    : dueReminder(state.reminders)

  function answerReminder(id: string, status: 'taken' | 'snoozed') {
    setForceReminder(false)
    setState((s) => ({
      ...s,
      reminders: s.reminders.map((r) =>
        r.id === id
          ? {
              ...r,
              status,
              statusDate: todayISO(),
              snoozedAt: status === 'snoozed' ? Date.now() : undefined,
            }
          : r,
      ),
      reminderLog: [
        ...s.reminderLog.filter((l) => !(l.date === todayISO() && l.rid === id)),
        { date: todayISO(), rid: id, status },
      ],
      pendingSync: [...s.pendingSync, `reminder:${id}:${status}`],
    }))
  }

  function finishGame(game: GameId, accuracy: number, avgMs: number) {
    const domain = domainOf(game)
    const level = state.levels[game] ?? 1
    const decision = decideNextLevel(state.ratings[domain], level, accuracy)

    const record: SessionRecord = {
      id: `${game}-${Date.now()}`,
      date: todayISO(),
      game,
      domain,
      level,
      accuracy,
      avgResponseMs: Math.round(avgMs),
      hintsUsed: 0,
      completed: true,
    }

    setState((s) => ({
      ...s,
      sessions: [...s.sessions, record],
      ratings: { ...s.ratings, [domain]: decision.rating },
      levels: { ...s.levels, [game]: decision.level },
      pendingSync: [...s.pendingSync, `session:${record.id}`],
    }))

    if ('vibrate' in navigator) navigator.vibrate?.(120)
    setMoodSaved(false)
    setScreen({
      kind: 'result',
      result: { game, accuracy, changed: decision.changed, level: decision.level, reason: decision.reason },
    })
  }

  function startGame(game: GameId) {
    const run = Date.now()
    activeRunRef.current = run
    setJustFinished(null)
    setScreen({ kind: 'game', game, run })
  }

  function goHome(fromGame?: GameId) {
    activeRunRef.current = null
    setJustFinished(fromGame ?? null)
    setScreen({ kind: 'home' })
    window.scrollTo({ top: 0 })
  }

  function saveMood(mood: MoodRecord['mood']) {
    setState((s) => ({
      ...s,
      moods: [...s.moods.filter((m) => m.date !== todayISO()), { date: todayISO(), mood }],
      pendingSync: [...s.pendingSync, `mood:${todayISO()}`],
    }))
    setMoodSaved(true)
  }

  const today = todayISO()
  const playedToday = new Set(state.sessions.filter((x) => x.date === today).map((x) => x.game))
  const moodToday = state.moods.some((m) => m.date === today)

  /* ---------------- home ---------------- */

  if (screen.kind === 'home') {
    const greeting = `${t(greetingKey(), lang)}, ${state.profile.name}`
    return (
      <div className="elder">
        {justFinished && (
          <div className="toast" role="status">
            <span className="toast-ico">✓</span>
            <span>
              {t('justFinished', lang)}: <b>{t(justFinished, lang)}</b>. {t('savedForFamily', lang)}.
            </span>
          </div>
        )}

        {due && (
          <div className="reminder-now">
            <div className="r-type">{t(due.type, lang)}</div>
            <h2>{lang === 'kn' ? due.kn : due.en}</h2>
            <div className="r-time">{due.time}</div>
            <div className="r-actions">
              <button
                className="btn-big btn-primary"
                onClick={() => answerReminder(due.id, 'taken')}
              >
                ✓ {t('done', lang)}
              </button>
              <button
                className="btn-big btn-secondary"
                onClick={() => answerReminder(due.id, 'snoozed')}
              >
                {t('later', lang)}
              </button>
            </div>
          </div>
        )}

        <div className="greet">
          <h1>{greeting}</h1>
          <p>{t('tagline', lang)}</p>
        </div>

        <div className="today-card">
          <div className="today-head">
            <span>{t('todayDone', lang)}</span>
            <b>
              {playedToday.size} / {Object.keys(GAME_GLYPH).length}
            </b>
          </div>
          <div className="today-dots" aria-hidden="true">
            {(Object.keys(GAME_GLYPH) as GameId[]).map((g) => (
              <span key={g} className={playedToday.has(g) ? 'dot on' : 'dot'}>
                {playedToday.has(g) ? '✓' : GAME_GLYPH[g]}
              </span>
            ))}
          </div>
          {playedToday.size === 0 && <p className="today-hint">{t('noneYet', lang)}</p>}
        </div>

        <h2 className="section-title">{t('playToday', lang)}</h2>
        <div className="tiles">
          {(Object.keys(GAME_GLYPH) as GameId[]).map((g) => (
            <button
              key={g}
              className={'tile' + (playedToday.has(g) ? ' played' : '')}
              onClick={() => startGame(g)}
            >
              <span className="tile-glyph">{GAME_GLYPH[g]}</span>
              <span>
                {t(g, lang)}
                <span className="tile-sub">
                  {t('level', lang)} {state.levels[g] ?? 1}
                  {playedToday.has(g) && <span className="played-chip">✓ {t('doneToday', lang)}</span>}
                </span>
              </span>
            </button>
          ))}
        </div>

        <h2 className="section-title">{t('reminders', lang)}</h2>
        <ul className="reminder-list">
          {[...state.reminders]
            .sort((a, b) => a.time.localeCompare(b.time))
            .map((r) => {
            const status = statusToday(r, today)
            return (
            <li key={r.id}>
              <span className="r-at">{r.time}</span>
              <span>{lang === 'kn' ? r.kn : r.en}</span>
              <span className={'status-pill ' + status}>
                {status === 'taken'
                  ? lang === 'kn'
                    ? 'ಆಯ್ತು'
                    : 'Taken'
                  : status === 'snoozed'
                    ? lang === 'kn'
                      ? 'ನಂತರ'
                      : 'Later'
                    : lang === 'kn'
                      ? 'ಬಾಕಿ'
                      : 'Pending'}
              </span>
            </li>
            )
          })}
        </ul>

        {state.link && (
          <p className="link-status">
            🔗 {t('connectedTo', lang)}
            {state.link.caregiverName ? ` (${state.link.caregiverName})` : ''}
          </p>
        )}

        {onFinish && (
          <button className="btn-big btn-secondary finish-btn" onClick={onFinish}>
            👋 {t('finish', lang)}
          </button>
        )}

        <div className="footer-actions">
          <button className="btn-back" onClick={() => setForceReminder(true)}>
            ▶ Demo: show a reminder now
          </button>
          {onConnect && (
            <button className="btn-back" onClick={onConnect}>
              🔗 {t('connectFamily', lang)}
            </button>
          )}
          {!cloudEnabled && (
            <button className="btn-back" onClick={onExit}>
              ← {t('back', lang)}
            </button>
          )}
        </div>
      </div>
    )
  }

  /* ---------------- result: what just happened ---------------- */

  if (screen.kind === 'result') {
    const r = screen.result
    const stars = starsFor(r.accuracy)
    const headline =
      stars === 3 ? t('resultGreat', lang) : stars === 2 ? t('resultGood', lang) : t('resultThanks', lang)
    const nextLine =
      r.changed === 'up' ? t('nextHarder', lang) : r.changed === 'down' ? t('nextEasier', lang) : t('nextSame', lang)
    return (
      <div className="elder">
        <div className="result-card" role="status" aria-live="polite">
          <div className="result-badge" aria-hidden="true">
            {GAME_GLYPH[r.game]}
          </div>
          <p className="result-game">
            {t(r.game, lang)} · {t('youFinished', lang)} ✓
          </p>
          <h1 className="result-title">{headline}</h1>
          <div className="stars" aria-label={`${stars} / 3`}>
            {[1, 2, 3].map((n) => (
              <span key={n} className={n <= stars ? 'star on' : 'star'}>
                ★
              </span>
            ))}
          </div>
          <p className="result-next">
            {nextLine} ({t('level', lang)} {r.level})
          </p>
          <p className="result-saved">💾 {t('savedForFamily', lang)}</p>
        </div>

        {!moodToday || moodSaved ? (
          <div className="game mood-panel">
            {moodSaved ? (
              <p className="mood-thanks">🙏 {t('thanksMood', lang)}</p>
            ) : (
              <>
                <h2 style={{ fontSize: 28, margin: '0 0 12px' }}>{t('moodQuestion', lang)}</h2>
                <div className="mood-row">
                  <button className="mood-btn" onClick={() => saveMood(3)}>
                    <span className="m-glyph">🙂</span>
                    {t('moodHappy', lang)}
                  </button>
                  <button className="mood-btn" onClick={() => saveMood(2)}>
                    <span className="m-glyph">😐</span>
                    {t('moodOkay', lang)}
                  </button>
                  <button className="mood-btn" onClick={() => saveMood(1)}>
                    <span className="m-glyph">🙁</span>
                    {t('moodSad', lang)}
                  </button>
                </div>
              </>
            )}
          </div>
        ) : null}

        <div className="r-actions result-actions">
          <button className="btn-big btn-primary" onClick={() => goHome(r.game)}>
            🏠 {t('otherGames', lang)}
          </button>
          <button className="btn-big btn-secondary" onClick={() => startGame(r.game)}>
            ↻ {t('playAgain', lang)}
          </button>
        </div>

        <details className="why-details">
          <summary>{t('whyLevel', lang)}</summary>
          <div className="why">{r.reason}</div>
        </details>
      </div>
    )
  }

  /* ---------------- a game ---------------- */

  const game = screen.game
  const run = screen.run
  const level = state.levels[game] ?? 1
  const common = {
    lang,
    level,
    onFinish: (accuracy: number, avgMs: number) => {
      if (activeRunRef.current !== run) return
      activeRunRef.current = null
      finishGame(game, accuracy, avgMs)
    },
  }

  return (
    <div className="elder" key={screen.run}>
      {game === 'memoryMatch' && <MemoryMatch {...common} />}
      {game === 'oddOneOut' && <OddOneOut {...common} />}
      {game === 'routineRecall' && <RoutineRecall {...common} />}
      {game === 'objectNaming' && <ObjectNaming {...common} />}
      {game === 'pictureRecall' && <PictureRecall {...common} />}
      {game === 'sortGroups' && <SortGroups {...common} />}
      {game === 'countItems' && <CountItems {...common} />}
      <div className="footer-actions">
        <button className="btn-back" onClick={() => goHome()}>
          ← {t('back', lang)}
        </button>
      </div>
    </div>
  )
}
