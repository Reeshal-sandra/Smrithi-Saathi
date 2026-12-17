import { useEffect, useMemo, useRef, useState } from 'react'
import { CONTENT } from '../content'
import { t } from '../i18n'
import type { ContentItem, Lang } from '../types'
import { FEEDBACK_MS, mean, shuffle } from './shared'

/** Put each picture in the right group: food, animals, things at home... */
type Group = 'food' | 'animal' | 'household' | 'nature' | 'place'
const GROUP_ORDER: Group[] = ['food', 'animal', 'household', 'nature', 'place']
const GROUP_GLYPH: Record<Group, string> = {
  food: '🍽️',
  animal: '🐾',
  household: '🏠',
  nature: '🌿',
  place: '📍',
}
/** Groups to choose from per level. There are only five groups, so level 5 keeps
 *  all five and drops the picture's name: the elder must recognise it from the
 *  picture alone. Every level-up therefore changes something. */
const GROUPS_BY_LEVEL: Record<number, number> = { 1: 2, 2: 3, 3: 4, 4: 5, 5: 5 }
const PICTURE_ONLY_FROM_LEVEL = 5
const ROUNDS = 6

export default function SortGroups({
  lang,
  level,
  onFinish,
}: {
  lang: Lang
  level: number
  onFinish: (accuracy: number, avgMs: number) => void
}) {
  const nGroups = GROUPS_BY_LEVEL[level] ?? 2
  const { groups, items } = useMemo(() => {
    const gs = shuffle(GROUP_ORDER).slice(0, nGroups)
    const pool = CONTENT.filter((c) => (gs as string[]).includes(c.category))
    return { groups: GROUP_ORDER.filter((g) => gs.includes(g)), items: shuffle(pool).slice(0, ROUNDS) }
  }, [nGroups])

  const [idx, setIdx] = useState(0)
  const [answered, setAnswered] = useState<Group | null>(null)
  const hitsRef = useRef(0)
  const timesRef = useRef<number[]>([])
  const shownAtRef = useRef(Date.now())

  useEffect(() => {
    shownAtRef.current = Date.now()
  }, [idx])

  const item: ContentItem | undefined = items[idx]
  if (!item) return null

  function choose(g: Group) {
    if (answered || !item) return
    timesRef.current.push(Date.now() - shownAtRef.current)
    if (g === item.category) hitsRef.current += 1
    setAnswered(g)
    window.setTimeout(() => {
      setAnswered(null)
      if (idx + 1 >= items.length) {
        onFinish(hitsRef.current / items.length, mean(timesRef.current))
      } else {
        setIdx((i) => i + 1)
      }
    }, FEEDBACK_MS)
  }

  const right = answered === item.category

  return (
    <div className="game">
      <div className="game-head">
        <h2>{t('sortGroups', lang)}</h2>
        <span className="level-chip">
          {t('level', lang)} {level}
        </span>
      </div>
      <p className="game-instruction">
        {t('whichGroup', lang)} ({idx + 1}/{items.length})
      </p>

      <div className="big-glyph" aria-hidden="true">
        {item.glyph}
      </div>
      {(level < PICTURE_ONLY_FROM_LEVEL || answered) && (
        <p className="item-name">{lang === 'kn' ? item.kn : item.en}</p>
      )}

      <div className="option-row">
        {groups.map((g) => (
          <button
            key={g}
            className={
              'option-btn group-btn' +
              (answered && g === item.category ? ' is-right' : answered === g ? ' is-chosen' : '')
            }
            onClick={() => choose(g)}
            disabled={answered !== null}
          >
            <span style={{ fontSize: 40 }}>{GROUP_GLYPH[g]}</span>
            <span>{t('group_' + g, lang)}</span>
          </button>
        ))}
      </div>

      {answered && (
        <div className={'feedback ' + (right ? 'good' : 'soft')}>
          {right
            ? t('correct', lang)
            : `${t('itBelongsTo', lang)} ${t('group_' + item.category, lang)}`}
        </div>
      )}
    </div>
  )
}
