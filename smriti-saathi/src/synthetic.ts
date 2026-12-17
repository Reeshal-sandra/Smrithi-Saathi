import {
  ALERT_BASELINE_DAYS,
  ALERT_CALIBRATION_DAYS,
  ALERT_RECENT_DAYS,
  checkDecline,
} from './adaptive'
import { KARNATAKA_DISTRICTS } from './content'
import type { Stage, SyntheticPatient } from './types'

/**
 * Simulated cohort for the caregiver dashboard.
 *
 * NOTHING HERE IS REAL PATIENT DATA. There is no public dataset of Kannada-speaking
 * people with dementia playing cognitive games, and collecting real data needs
 * ethics approval. So the dashboard is populated with a simulated cohort, and every
 * chart drawn from it is labelled "Simulated data".
 *
 * The starting accuracies by stage below are DESIGN ASSUMPTIONS for the simulation,
 * not clinical figures. Say so if a judge asks.
 */

const SEED = 42
const DAYS = 75
const PATIENTS = 100
const DECLINE_SHARE = 0.12
/** Fewest days of data the alert rule can judge. */
const ALERT_MIN_SERIES = ALERT_CALIBRATION_DAYS + ALERT_BASELINE_DAYS + ALERT_RECENT_DAYS

/** Deterministic generator so every team member sees identical data. */
function mulberry32(a: number) {
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const STAGE_BASE: Record<Stage, number> = { mci: 0.8, mild: 0.65, moderate: 0.5 }
const STAGES: Stage[] = ['mci', 'mild', 'moderate']
const RELATIONS = ['Daughter-in-law', 'Son', 'Spouse', 'Daughter', 'Grandchild']

/** Common names of an older Karnataka generation. All patients are made up. */
const NAMES = [
  'Lakshmamma', 'Gowramma', 'Saraswathi', 'Nagamma', 'Kamalamma', 'Puttamma',
  'Jayamma', 'Shivamma', 'Sharadamma', 'Rukmini', 'Ningamma', 'Parvathamma',
  'Venkatesh', 'Ramaiah', 'Basavaraj', 'Siddappa', 'Manjunath', 'Krishnappa',
  'Chandrashekar', 'Hanumanthappa', 'Mallappa', 'Narayana', 'Shankarappa', 'Thimmaiah',
]

/**
 * The simulated series ends on this fixed date, not on today. Weekends dip the
 * scores, so a window that moved with today's date gave different data (and a
 * different alert score) on each day of the week. Fixed, every machine on every
 * day sees the same cohort and the same numbers as the README.
 */
const SERIES_END_UTC = Date.UTC(2026, 11, 8) // 8 Dec 2026
const DAY_MS = 24 * 60 * 60 * 1000

function dateForDay(day: number): Date {
  return new Date(SERIES_END_UTC - (DAYS - 1 - day) * DAY_MS)
}

export function generateCohort(): SyntheticPatient[] {
  const rnd = mulberry32(SEED)
  const patients: SyntheticPatient[] = []

  for (let i = 0; i < PATIENTS; i++) {
    const stage = STAGES[Math.floor(rnd() * STAGES.length)]
    const base = STAGE_BASE[stage]
    const willDecline = rnd() < DECLINE_SHARE
    const declineType: SyntheticPatient['plantedDecline'] = willDecline
      ? rnd() < 0.5
        ? 'gradual'
        : 'sudden'
      : 'none'
    // A planted decline starts late enough that a 14-day baseline exists before it.
    const plantedStartDay = willDecline ? 20 + Math.floor(rnd() * (DAYS - 40)) : undefined
    const sickWeekStart = rnd() < 0.2 ? 10 + Math.floor(rnd() * (DAYS - 20)) : -1

    const series: SyntheticPatient['series'] = []
    const adherence: SyntheticPatient['adherence'] = []

    for (let day = 0; day < DAYS; day++) {
      let acc = base
      // Slow practice effect early on, then flat.
      acc += Math.min(day, 20) * 0.0015
      // Planted decline.
      if (plantedStartDay !== undefined && day >= plantedStartDay) {
        acc += declineType === 'gradual' ? -(day - plantedStartDay) * 0.003 : -0.15
      }
      // A week of illness: a dip that recovers, so the alert rule has to cope.
      if (sickWeekStart >= 0 && day >= sickWeekStart && day < sickWeekStart + 7) acc -= 0.05
      // Weekends are busier at home.
      const date = dateForDay(day)
      const dow = date.getUTCDay()
      if (dow === 0 || dow === 6) acc -= 0.02
      // Day-to-day noise.
      acc += (rnd() - 0.5) * 0.1
      acc = Math.min(0.99, Math.max(0.05, acc))
      series.push({ day, date: date.toISOString().slice(0, 10), accuracy: Number(acc.toFixed(4)) })

      // Reminder adherence: 5 doses a day, evening ones missed more often.
      const total = 5
      let taken = 0
      for (let slot = 0; slot < total; slot++) {
        const evening = slot >= 3
        let missChance = evening ? 0.25 : 0.1
        if (stage === 'moderate') missChance += 0.08
        if (plantedStartDay !== undefined && day >= plantedStartDay) missChance += 0.1
        if (rnd() > missChance) taken++
      }
      adherence.push({ day, taken, total })
    }

    patients.push({
      id: `P${String(i + 1).padStart(3, '0')}`,
      name: NAMES[i % NAMES.length],
      age: 60 + Math.floor(rnd() * 31),
      district: KARNATAKA_DISTRICTS[Math.floor(rnd() * KARNATAKA_DISTRICTS.length)],
      stage,
      lang: rnd() < 0.85 ? 'kn' : 'en',
      caregiverRelation: RELATIONS[Math.floor(rnd() * RELATIONS.length)],
      plantedDecline: declineType,
      plantedStartDay,
      series,
      adherence,
    })
  }
  return patients
}

export interface AlertScore {
  planted: number
  caught: number
  falseAlarms: number
  quiet: number
  recall: number
  precision: number
}

/**
 * Score the alert rule against the planted declines. This number is the honest
 * answer to "how do you know your alert works", and it belongs on a slide.
 */
export function scoreAlertRule(cohort: SyntheticPatient[]): AlertScore {
  let planted = 0
  let caught = 0
  let falseAlarms = 0
  let quiet = 0

  for (const p of cohort) {
    const hasDecline = p.plantedDecline !== 'none'
    if (hasDecline) planted++

    // Walk the series day by day. For a planted decline, only an alert on or after
    // the day it starts counts as catching it; an earlier one was a lucky false alarm.
    const countFrom = hasDecline ? (p.plantedStartDay ?? 0) : 0
    let fired = false
    for (let end = ALERT_MIN_SERIES; end <= p.series.length; end++) {
      const lastDay = end - 1
      if (lastDay < countFrom) continue
      if (checkDecline(p.series.slice(0, end)).triggered) {
        fired = true
        break
      }
    }
    if (hasDecline && fired) caught++
    if (!hasDecline && fired) falseAlarms++
    if (!hasDecline && !fired) quiet++
  }

  const flagged = caught + falseAlarms
  return {
    planted,
    caught,
    falseAlarms,
    quiet,
    recall: planted ? caught / planted : 0,
    precision: flagged ? caught / flagged : 0,
  }
}
