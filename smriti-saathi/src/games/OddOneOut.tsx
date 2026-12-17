import { useEffect, useMemo, useRef, useState } from 'react'
import { CONTENT } from '../content'
import { t } from '../i18n'
import type { ContentItem, Lang } from '../types'
import { FEEDBACK_MS } from './shared'

/**
 * Choices on screen per level. More choices = more attention demanded. Each level
 * adds one. Level 5 needs 6 pictures from one group: food and household have them.
 */
const CHOICES_BY_LEVEL: Record<number, number> = { 1: 3, 2: 4, 3: 5, 4: 6, 5: 7 }
const ROUNDS = 5

interface Round {
  options: ContentItem[]
  oddId: string
}

function shuffle<T>(xs: T[]): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function buildRounds(choices: number): Round[] {
  const byCategory = new Map<string, ContentItem[]>()
  for (const item of CONTENT) {
    const list = byCategory.get(item.category) ?? []
    list.push(item)
    byCategory.set(item.category, list)
  }
  const usable = [...byCategory.entries()].filter(([, v]) => v.length >= choices - 1)
  const rounds: Round[] = []

  for (let r = 0; r < ROUNDS; r++) {
    const [mainCat, mainItems] = usable[Math.floor(Math.random() * usable.length)]
    const others = CONTENT.filter((i) => i.category !== mainCat)
    const odd = others[Math.floor(Math.random() * others.length)]
    const same = shuffle(mainItems).slice(0, choices - 1)
    rounds.push({ options: shuffle([...same, odd]), oddId: odd.id })
  }
  return rounds
}

export default function OddOneOut({
  lang,
  level,
  onFinish,
}: {
  lang: Lang
  level: number
  onFinish: (accuracy: number, avgMs: number) => void
}) {
  const choices = CHOICES_BY_LEVEL[level] ?? 4
  const rounds = useMemo(() => buildRounds(choices), [choices])
  const [idx, setIdx] = useState(0)
  const [hits, setHits] = useState(0)
  /** The option tapped this round; null until the elder answers. */
  const [chosen, setChosen] = useState<string | null>(null)
  const locked = chosen !== null
  const timesRef = useRef<number[]>([])
  const shownAtRef = useRef(Date.now())

  useEffect(() => {
    shownAtRef.current = Date.now()
  }, [idx])

  const round = rounds[idx]

  function pick(id: string) {
    if (locked || !round) return
    setChosen(id)
    timesRef.current.push(Date.now() - shownAtRef.current)
    const right = id === round.oddId
    if (right) setHits((h) => h + 1)
    // The round moves on either way, so a miss shows which one it was, not "try again".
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
  const right = chosen === round.oddId
  const odd = round.options.find((o) => o.id === round.oddId)
  const oddName = odd ? (lang === 'kn' ? odd.kn : odd.en) : ''

  return (
    <div className="game">
      <div className="game-head">
        <h2>{t('oddOneOut', lang)}</h2>
        <span className="level-chip">
          {t('level', lang)} {level}
        </span>
      </div>
      <p className="game-instruction">
        {t('tapDifferent', lang)} ({idx + 1}/{rounds.length})
      </p>

      <div className="option-row">
        {round.options.map((o) => (
          <button
            key={o.id}
            className={
              'option-btn' +
              (locked && o.id === round.oddId ? ' is-right' : chosen === o.id ? ' is-chosen' : '')
            }
            onClick={() => pick(o.id)}
            disabled={locked}
          >
            <div style={{ fontSize: 56, lineHeight: 1 }}>{o.glyph}</div>
            <div style={{ marginTop: 8 }}>{lang === 'kn' ? o.kn : o.en}</div>
          </button>
        ))}
      </div>

      {locked && (
        <div className={'feedback ' + (right ? 'good' : 'soft')}>
          {right ? t('correct', lang) : `${t('oddWas', lang)} ${oddName}`}
        </div>
      )}
    </div>
  )
}
