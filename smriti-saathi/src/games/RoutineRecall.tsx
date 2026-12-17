import { useEffect, useMemo, useRef, useState } from 'react'
import { ROUTINE } from '../content'
import { t } from '../i18n'
import type { Lang, RoutineStep } from '../types'

/**
 * Routine recall uses the elder's OWN day, taken from the routine set up by the
 * caregiver. That is the point: play reinforces the real-life habit, instead of
 * being an abstract puzzle.
 */
/** Steps to put in order per level. Each level adds one, so every level-up is felt. */
const STEPS_BY_LEVEL: Record<number, number> = { 1: 3, 2: 4, 3: 5, 4: 6, 5: 7 }

function shuffle<T>(xs: T[]): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export default function RoutineRecall({
  lang,
  level,
  onFinish,
}: {
  lang: Lang
  level: number
  onFinish: (accuracy: number, avgMs: number) => void
}) {
  const count = STEPS_BY_LEVEL[level] ?? 3
  const target = useMemo<RoutineStep[]>(() => {
    // Take a contiguous slice of the real day so the order is natural.
    // Any start from 0 to length - count, so the evening steps can come up too.
    const start = Math.floor(Math.random() * (ROUTINE.length - count + 1))
    return ROUTINE.slice(start, start + count)
  }, [count])

  const [pool, setPool] = useState<RoutineStep[]>([])
  const [placed, setPlaced] = useState<RoutineStep[]>([])
  const [wrongPicks, setWrongPicks] = useState(0)
  const [message, setMessage] = useState<{ text: string; good: boolean } | null>(null)
  const timesRef = useRef<number[]>([])
  const lastRef = useRef(Date.now())

  useEffect(() => {
    setPool(shuffle(target))
    setPlaced([])
    setWrongPicks(0)
    setMessage(null)
    timesRef.current = []
    lastRef.current = Date.now()
    // Not on a language switch: that only relabels the cards mid-game.
  }, [target])

  function pick(step: RoutineStep) {
    timesRef.current.push(Date.now() - lastRef.current)
    lastRef.current = Date.now()

    const expected = target[placed.length]
    if (expected && step.id === expected.id) {
      const nextPlaced = [...placed, step]
      setPlaced(nextPlaced)
      setPool((p) => p.filter((s) => s.id !== step.id))

      if (nextPlaced.length === target.length) {
        const accuracy = target.length / (target.length + wrongPicks)
        setMessage({ text: t('wellDone', lang), good: true })
        const avg =
          timesRef.current.reduce((a, b) => a + b, 0) / Math.max(1, timesRef.current.length)
        window.setTimeout(() => onFinish(accuracy, avg), 1300)
      }
    } else {
      // No penalty beyond a gentle nudge; the card stays available.
      setWrongPicks((w) => w + 1)
      setMessage({ text: t('tryAgain', lang), good: false })
      window.setTimeout(() => setMessage(null), 1200)
    }
  }

  return (
    <div className="game">
      <div className="game-head">
        <h2>{t('routineRecall', lang)}</h2>
        <span className="level-chip">
          {t('level', lang)} {level}
        </span>
      </div>
      <p className="game-instruction">{t('tapInOrder', lang)}</p>

      <div className="ordered-strip">
        {target.map((_, i) => (
          <div className="slot" key={i}>
            {placed[i] ? placed[i].glyph : i + 1}
          </div>
        ))}
      </div>

      <div className="option-row">
        {pool.map((s) => (
          <button key={s.id} className="option-btn" onClick={() => pick(s)}>
            <div style={{ fontSize: 50, lineHeight: 1 }}>{s.glyph}</div>
            <div style={{ marginTop: 8 }}>{lang === 'kn' ? s.kn : s.en}</div>
          </button>
        ))}
      </div>

      {message && (
        <div className={'feedback ' + (message.good ? 'good' : 'soft')}>{message.text}</div>
      )}
    </div>
  )
}
