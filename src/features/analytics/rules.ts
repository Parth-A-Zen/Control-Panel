import type { ReactNode } from 'react'
import { addDays, dateOf, dayKey, dayNumber } from '../../core/dates.ts'
import type { State } from '../../core/state.ts'

export const LENGTHS = ['week', 'month', 'year'] as const
export type Length = (typeof LENGTHS)[number]
/**
 * Days are local (YYYY-MM-DD), and weeks begin on Monday. `until` is the last day that counts, which comes before `to` while the
 * period is still going. `parts` is how many columns it has: its days, or the months of a year.
 */
export type Period = { by: Length; from: string; to: string; until: string; parts: number }

/** Something counted in a period and in the one before it. null is when there was nothing to count from. */
export type Figure = { label: string; now: number | null; before: number | null; text?: (n: number) => string }

/** What a feature adds to the page. It is in features/<id>/insight.tsx, and on the list in insights.ts. */
export type Insight = {
  /** Of the feature's page, which also gives the section its name. */
  path: string
  /** What was finished in the period, for the picture at the top. `count` says how many in words. */
  finished?: { count: (n: number) => string; list: (state: State, period: Period) => { day: string; title: string }[] }
  /** Works out and draws the section. null leaves it out, when there is nothing at all. Without charts it says that the period is empty. */
  read: (state: State, period: Period, before: Period, today: string) => { top?: Figure; figures?: Figure[]; charts: ReactNode[] } | null
}

/** The same place in a period further on. The 31st becomes the last day of a shorter month. */
export function stepped(day: string, by: Length, count: number): string {
  if (by === 'week') return addDays(day, count * 7)
  const date = dateOf(`${day.slice(0, 8)}01`)
  date.setMonth(date.getMonth() + count * (by === 'year' ? 12 : 1))
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  date.setDate(Math.min(Number(day.slice(8)), last))
  return dayKey(date)
}

/** The period a day is in. */
export function periodOf(day: string, by: Length, today: string): Period {
  const from = by === 'week' ? addDays(day, -((dateOf(day).getDay() + 6) % 7)) : by === 'month' ? `${day.slice(0, 8)}01` : `${day.slice(0, 5)}01-01`
  const to = addDays(stepped(from, by, 1), -1)
  return { by, from, to, until: today < to ? today : to, parts: by === 'year' ? 12 : dayNumber(to) - dayNumber(from) + 1 }
}

/** The one before. While a period is still going, the one before counts up to the same day, or it would always seem to have more. */
export function periodBefore({ by, from, to, until }: Period): Period {
  const last = periodOf(stepped(from, by, -1), by, addDays(from, -1))
  const same = stepped(until, by, -1)
  return until < to && same < last.to ? { ...last, until: same } : last
}

export const within = ({ from, until }: Period, day: string) => day >= from && day <= until

/** Adds up amounts for each column of a period. What is outside it is left out. */
export function spread(period: Period, all: Iterable<readonly [day: string, amount: number]>): number[] {
  const sums = Array<number>(period.parts).fill(0)
  const first = dayNumber(period.from)
  for (const [day, amount] of all) if (within(period, day)) sums[period.by === 'year' ? Number(day.slice(5, 7)) - 1 : dayNumber(day) - first] += amount
  return sums
}
export const total = (all: number[]) => all.reduce((sum, n) => sum + n, 0)

/** A round number to end the scale of a chart with. */
export function ceiling(most: number): number {
  if (most <= 1) return 1
  const ten = 10 ** Math.floor(Math.log10(most))
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((n) => n * ten).find((n) => n >= most && Number.isInteger(n))!
}

/** How bright a day is, from 0 to 4. Anything can be seen, and with only a few things finished none of them is the brightest. */
export const levelOf = (count: number, most: number) => Math.ceil((4 * count) / Math.max(most, 4))
