import { useEffect, useMemo, useRef, useState } from 'react'
import { CONTENT } from '../content'
import { t } from '../i18n'
import type { ContentItem, Lang } from '../types'
import { FEEDBACK_MS } from './shared'

/** Tap options per level. Each level adds one, so every level-up is felt. */
const OPTIONS_BY_LEVEL: Record<number, number> = { 1: 2, 2: 3, 3: 4, 4: 5, 5: 6 }
const ROUNDS = 5

function shuffle<T>(xs: T[]): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export default function ObjectNaming({
  lang,
  level,
  onFinish,
}: {
  lang: Lang
  level: number
  onFinish: (accuracy: number, avgMs: number) => void
}) {
  const optionCount = OPTIONS_BY_LEVEL[level] ?? 2
  const rounds = useMemo(() => {
    const picks = shuffle(CONTENT).slice(0, ROUNDS)
    return picks.map((answer) => {
      const distractors = shuffle(CONTENT.filter((c) => c.id !== answer.id)).slice(
        0,
        optionCount - 1,
      )
      return { answer, options: shuffle([answer, ...distractors]) as ContentItem[] }
    })
  }, [optionCount])

  const [idx, setIdx] = useState(0)
  const [hits, setHits] = useState(0)
  /** The option tapped this round; null until the elder answers. */
  const [chosen, setChosen] = useState<string | null>(null)
  const locked = chosen !== null
  const timesRef = useRef<number[]>([])
  const shownAtRef = useRef(Date.now())

  const round = rounds[idx]

  useEffect(() => {
    shownAtRef.current = Date.now()
  }, [idx])

  function settle(id: string) {
    if (locked || !round) return
    const right = id === round.answer.id
    setChosen(id)
    timesRef.current.push(Date.now() - shownAtRef.current)
    if (right) setHits((h) => h + 1)
    // The round moves on either way, so a miss shows the right name, not "try again".
    window.setTimeout(() => {
      setChosen(null)
      if (idx + 1 >= rounds.length) {
        const accuracy = (right ? hits + 1 : hits) / rounds.length
        const avg = timesRef.current.reduce((a, b) => a + b, 0) / timesRef.current.length
        onFinish(accuracy, avg)
      } else {
        setIdx((i) => i + 1)
      }
    }, right ? FEEDBACK_MS : FEEDBACK_MS + 800)
  }

  if (!round) return null
  const right = chosen === round.answer.id
  const answerName = lang === 'kn' ? round.answer.kn : round.answer.en

  return (
    <div className="game">
      <div className="game-head">
        <h2>{t('objectNaming', lang)}</h2>
        <span className="level-chip">
          {t('level', lang)} {level}
        </span>
      </div>
      <p className="game-instruction">
        {t('whatIsThis', lang)} ({idx + 1}/{rounds.length})
      </p>

      <div className="big-glyph" aria-hidden="true">
        {round.answer.glyph}
      </div>

      <div className="option-row">
        {round.options.map((o) => (
          <button
            key={o.id}
            className={
              'option-btn' +
              (locked && o.id === round.answer.id ? ' is-right' : chosen === o.id ? ' is-chosen' : '')
            }
            disabled={locked}
            onClick={() => settle(o.id)}
          >
            {lang === 'kn' ? o.kn : o.en}
          </button>
        ))}
      </div>

      {locked && (
        <div className={'feedback ' + (right ? 'good' : 'soft')}>
          {right ? t('correct', lang) : `${t('answerWas', lang)} ${answerName}`}
        </div>
      )}

    </div>
  )
}
