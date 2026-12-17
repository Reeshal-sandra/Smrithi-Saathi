import { useEffect, useMemo, useRef, useState } from 'react'
import { CONTENT } from '../content'
import { t } from '../i18n'
import type { Lang } from '../types'
import { FEEDBACK_MS, mean } from './shared'

/** Count the pictures, like counting coins or mangoes at the market. */
const MAX_BY_LEVEL: Record<number, number> = { 1: 3, 2: 4, 3: 6, 4: 8, 5: 10 }
const ROUNDS = 5
const COUNTABLE = ['mango', 'banana', 'coconut', 'flower', 'hen', 'deepa', 'idli', 'tree']

export default function CountItems({
  lang,
  level,
  onFinish,
}: {
  lang: Lang
  level: number
  onFinish: (accuracy: number, avgMs: number) => void
}) {
  const max = MAX_BY_LEVEL[level] ?? 4
  const rounds = useMemo(() => {
    const items = CONTENT.filter((c) => COUNTABLE.includes(c.id))
    return Array.from({ length: ROUNDS }, () => {
      const item = items[Math.floor(Math.random() * items.length)]
      const n = 1 + Math.floor(Math.random() * max)
      const opts = new Set<number>([n])
      while (opts.size < 3) {
        const d = n + (Math.random() < 0.5 ? -1 : 1) * (1 + Math.floor(Math.random() * 2))
        if (d >= 1) opts.add(d)
      }
      return { item, n, options: [...opts].sort((a, b) => a - b) }
    })
  }, [max])

  const [idx, setIdx] = useState(0)
  const [answered, setAnswered] = useState<number | null>(null)
  const hitsRef = useRef(0)
  const timesRef = useRef<number[]>([])
  const shownAtRef = useRef(Date.now())

  useEffect(() => {
    shownAtRef.current = Date.now()
  }, [idx])

  const round = rounds[idx]
  if (!round) return null

  function choose(v: number) {
    if (answered !== null || !round) return
    timesRef.current.push(Date.now() - shownAtRef.current)
    if (v === round.n) hitsRef.current += 1
    setAnswered(v)
    window.setTimeout(() => {
      setAnswered(null)
      if (idx + 1 >= rounds.length) {
        onFinish(hitsRef.current / rounds.length, mean(timesRef.current))
      } else {
        setIdx((i) => i + 1)
      }
    }, FEEDBACK_MS)
  }

  const name = lang === 'kn' ? round.item.kn : round.item.en
  const right = answered === round.n

  return (
    <div className="game">
      <div className="game-head">
        <h2>{t('countItems', lang)}</h2>
        <span className="level-chip">
          {t('level', lang)} {level}
        </span>
      </div>
      <p className="game-instruction">
        {lang === 'kn' ? `ಎಷ್ಟು ${name} ಇವೆ?` : `Count the pictures: ${name}`} ({idx + 1}/{rounds.length})
      </p>

      <div className="count-tray" aria-hidden="true">
        {Array.from({ length: round.n }, (_, i) => (
          <span key={i}>{round.item.glyph}</span>
        ))}
      </div>

      <div className="option-row numbers">
        {round.options.map((v) => (
          <button
            key={v}
            className={
              'option-btn num-btn' +
              (answered !== null && v === round.n ? ' is-right' : answered === v ? ' is-chosen' : '')
            }
            onClick={() => choose(v)}
            disabled={answered !== null}
          >
            {v}
          </button>
        ))}
      </div>

      {answered !== null && (
        <div className={'feedback ' + (right ? 'good' : 'soft')}>
          {right ? t('correct', lang) : `${t('countWas', lang)} ${round.n}`}
        </div>
      )}
    </div>
  )
}
