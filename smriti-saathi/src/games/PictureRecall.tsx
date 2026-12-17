import { useEffect, useMemo, useRef, useState } from 'react'
import { CONTENT } from '../content'
import { t } from '../i18n'
import type { ContentItem, Lang } from '../types'
import { FEEDBACK_MS, mean, shuffle } from './shared'

/**
 * Look, then find. The elder studies a few pictures for as long as they like
 * (no timer), taps "I have seen them", then picks those pictures out of a grid.
 */
const TARGETS_BY_LEVEL: Record<number, number> = { 1: 1, 2: 2, 3: 2, 4: 3, 5: 3 }
const GRID_BY_LEVEL: Record<number, number> = { 1: 3, 2: 4, 3: 6, 4: 6, 5: 8 }
const ROUNDS = 3

interface Round {
  targets: ContentItem[]
  grid: ContentItem[]
}

export default function PictureRecall({
  lang,
  level,
  onFinish,
}: {
  lang: Lang
  level: number
  onFinish: (accuracy: number, avgMs: number) => void
}) {
  const nTargets = TARGETS_BY_LEVEL[level] ?? 2
  const nGrid = GRID_BY_LEVEL[level] ?? 4
  const rounds: Round[] = useMemo(
    () =>
      Array.from({ length: ROUNDS }, () => {
        const pool = shuffle(CONTENT).slice(0, nGrid)
        return { targets: pool.slice(0, nTargets), grid: shuffle(pool) }
      }),
    [nTargets, nGrid],
  )

  const [idx, setIdx] = useState(0)
  const [phase, setPhase] = useState<'look' | 'find'>('look')
  const [picked, setPicked] = useState<string[]>([])
  const [message, setMessage] = useState<{ text: string; good: boolean } | null>(null)
  const scoresRef = useRef<number[]>([])
  const timesRef = useRef<number[]>([])
  const shownAtRef = useRef(Date.now())

  useEffect(() => {
    shownAtRef.current = Date.now()
  }, [phase, idx])

  const round = rounds[idx]
  if (!round) return null
  const targetIds = new Set(round.targets.map((x) => x.id))
  const done = picked.length >= nTargets

  function pick(id: string) {
    if (done || picked.includes(id)) return
    timesRef.current.push(Date.now() - shownAtRef.current)
    shownAtRef.current = Date.now()
    const next = [...picked, id]
    setPicked(next)
    if (next.length < nTargets) return

    const right = next.filter((p) => targetIds.has(p)).length
    scoresRef.current.push(right / nTargets)
    setMessage(
      right === nTargets
        ? { text: t('correct', lang), good: true }
        : { text: t('recallShowAnswer', lang), good: false },
    )
    window.setTimeout(() => {
      setMessage(null)
      setPicked([])
      if (idx + 1 >= rounds.length) {
        onFinish(mean(scoresRef.current), mean(timesRef.current))
      } else {
        setIdx((i) => i + 1)
        setPhase('look')
      }
    }, FEEDBACK_MS + 600)
  }

  return (
    <div className="game">
      <div className="game-head">
        <h2>{t('pictureRecall', lang)}</h2>
        <span className="level-chip">
          {t('level', lang)} {level}
        </span>
      </div>

      {phase === 'look' ? (
        <>
          <p className="game-instruction">
            {t('lookAndRemember', lang)} ({idx + 1}/{rounds.length})
          </p>
          <div className="study-row">
            {round.targets.map((x) => (
              <div key={x.id} className="study-card">
                <div className="study-glyph">{x.glyph}</div>
                <div>{lang === 'kn' ? x.kn : x.en}</div>
              </div>
            ))}
          </div>
          <button className="btn-big btn-primary wide" onClick={() => setPhase('find')}>
            ✓ {t('iHaveSeen', lang)}
          </button>
        </>
      ) : (
        <>
          <p className="game-instruction">
            {t('findThem', lang)} ({picked.length}/{nTargets})
          </p>
          <div className="option-row">
            {round.grid.map((x) => {
              const chosen = picked.includes(x.id)
              const reveal = done && targetIds.has(x.id)
              return (
                <button
                  key={x.id}
                  className={
                    'option-btn' + (reveal ? ' is-right' : chosen ? ' is-chosen' : '')
                  }
                  onClick={() => pick(x.id)}
                  disabled={done}
                  aria-pressed={chosen}
                >
                  <div style={{ fontSize: 52, lineHeight: 1 }}>{x.glyph}</div>
                  <div style={{ marginTop: 6 }}>{lang === 'kn' ? x.kn : x.en}</div>
                </button>
              )
            })}
          </div>
        </>
      )}

      {message && (
        <div className={'feedback ' + (message.good ? 'good' : 'soft')}>{message.text}</div>
      )}
    </div>
  )
}
