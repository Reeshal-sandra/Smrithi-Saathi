import { useEffect, useMemo, useRef, useState } from 'react'
import { CONTENT } from '../content'
import { t } from '../i18n'
import type { ContentItem, Lang } from '../types'

/** Pairs per level. No timers at any level, by design. */
const PAIRS_BY_LEVEL: Record<number, number> = { 1: 2, 2: 3, 3: 4, 4: 6, 5: 8 }

interface Card {
  key: string
  item: ContentItem
  faceUp: boolean
  matched: boolean
}

function shuffle<T>(xs: T[]): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export default function MemoryMatch({
  lang,
  level,
  onFinish,
}: {
  lang: Lang
  level: number
  onFinish: (accuracy: number, avgMs: number) => void
}) {
  const pairs = PAIRS_BY_LEVEL[level] ?? 3
  const [cards, setCards] = useState<Card[]>([])
  const [picked, setPicked] = useState<string[]>([])
  const [message, setMessage] = useState<{ text: string; good: boolean } | null>(null)
  /** Every card that has been turned face up at least once. */
  const seenRef = useRef<Set<string>>(new Set())
  /** Misses the elder could have avoided by remembering a card already seen. */
  const memoryErrorsRef = useRef(0)
  const startRef = useRef<number>(Date.now())
  const timesRef = useRef<number[]>([])
  const lastPickRef = useRef<number>(Date.now())
  const busyRef = useRef(false)

  const chosenItems = useMemo(() => shuffle(CONTENT).slice(0, pairs), [pairs])

  useEffect(() => {
    const deck = shuffle(
      chosenItems.flatMap((item, i) => [
        { key: `${item.id}-a-${i}`, item, faceUp: false, matched: false },
        { key: `${item.id}-b-${i}`, item, faceUp: false, matched: false },
      ]),
    )
    setCards(deck)
    setPicked([])
    setMessage(null)
    seenRef.current = new Set()
    memoryErrorsRef.current = 0
    startRef.current = Date.now()
    lastPickRef.current = Date.now()
    timesRef.current = []
    // Only a new set of pictures resets the board: switching language mid-game
    // just relabels the cards, it does not throw away the elder's progress.
  }, [chosenItems])

  const columns = pairs <= 2 ? 2 : pairs <= 4 ? 4 : 4

  /**
   * Accuracy counts only memory errors. Matches divided by attempts would punish
   * the unavoidable guesses on cards nobody has seen yet: even a perfect memory
   * scores only 65-78% that way, below the 80% needed to move up a level. Here a
   * perfect memory scores 100%, and each avoidable miss lowers the score.
   */
  function finish() {
    const accuracy = pairs / (pairs + memoryErrorsRef.current)
    const avg =
      timesRef.current.length > 0
        ? timesRef.current.reduce((a, b) => a + b, 0) / timesRef.current.length
        : Date.now() - startRef.current
    onFinish(Math.min(1, accuracy), avg)
  }

  function onPick(key: string) {
    if (busyRef.current) return
    const card = cards.find((c) => c.key === key)
    if (!card || card.matched || card.faceUp) return

    timesRef.current.push(Date.now() - lastPickRef.current)
    lastPickRef.current = Date.now()

    const wasSeen = seenRef.current.has(key)
    seenRef.current.add(key)

    const nextPicked = [...picked, key]
    setCards((cs) => cs.map((c) => (c.key === key ? { ...c, faceUp: true } : c)))
    setPicked(nextPicked)

    if (nextPicked.length < 2) return

    busyRef.current = true
    const [k1, k2] = nextPicked
    const c1 = cards.find((c) => c.key === k1)
    const c2 = card
    const isMatch = c1 && c2 && c1.item.id === c2.item.id

    if (!isMatch && c1) {
      // Avoidable if the first card's partner had already been seen (so it could
      // have been picked), or if the second card itself had been seen before.
      const partnerSeen = cards.some(
        (c) => c.key !== k1 && c.item.id === c1.item.id && seenRef.current.has(c.key),
      )
      if (partnerSeen || wasSeen) memoryErrorsRef.current += 1
    }

    if (isMatch) {
      setMessage({ text: t('correct', lang), good: true })
      window.setTimeout(() => {
        setCards((cs) =>
          cs.map((c) => (c.key === k1 || c.key === k2 ? { ...c, matched: true } : c)),
        )
        setPicked([])
        busyRef.current = false
        setMessage(null)
      }, 900)
    } else {
      // Gentle, never "Wrong!". The cards simply turn back over.
      setMessage({ text: t('tryAgain', lang), good: false })
      window.setTimeout(() => {
        setCards((cs) =>
          cs.map((c) => (c.key === k1 || c.key === k2 ? { ...c, faceUp: false } : c)),
        )
        setPicked([])
        busyRef.current = false
        setMessage(null)
      }, 1200)
    }
  }

  const allMatched = cards.length > 0 && cards.every((c) => c.matched)

  useEffect(() => {
    if (allMatched) {
      const id = window.setTimeout(finish, 1200)
      return () => window.clearTimeout(id)
    }
    // finish() is stable enough for this prototype's purposes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allMatched])

  return (
    <div className="game">
      <div className="game-head">
        <h2>{t('memoryMatch', lang)}</h2>
        <span className="level-chip">
          {t('level', lang)} {level}
        </span>
      </div>
      <p className="game-instruction">{t('tapThePairs', lang)}</p>

      <div
        className="grid"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, maxWidth: 520 }}
      >
        {cards.map((c) => (
          <button
            key={c.key}
            className={
              'card-btn ' + (c.matched ? 'matched' : c.faceUp ? '' : 'face-down')
            }
            onClick={() => onPick(c.key)}
            disabled={c.matched}
            aria-label={c.faceUp || c.matched ? (lang === 'kn' ? c.item.kn : c.item.en) : 'card'}
          >
            {c.faceUp || c.matched ? c.item.glyph : '🌼'}
          </button>
        ))}
      </div>

      {message && (
        <div className={'feedback ' + (message.good ? 'good' : 'soft')}>{message.text}</div>
      )}
      {allMatched && <div className="feedback good">{t('wellDone', lang)}</div>}
    </div>
  )
}
