import { dayNumber } from '../../core/dates.ts'
import type { Period } from '../analytics/rules.ts'

/** Days are local (YYYY-MM-DD). Weekdays are numbers as in Date.getDay(), with 0 for Sunday. */
export type Habit = {
  id: string
  name: string
  /** The weekdays it is for, from a day on. Never empty and oldest first, so that new weekdays leave the past as it was. */
  plans: { from: string; days: number[] }[]
  /** The days it was kept, oldest first. */
  done: string[]
}
export type HabitsData = { habits: Habit[] }
/** What a day was for a habit. `open` is today while it still waits. */
export type Mark = 'kept' | 'missed' | 'rest' | 'open'

export function addHabit(habits: Habit[], { id, name }: Pick<Habit, 'id' | 'name'>, today: string): Habit[] {
  return name.trim() ? [...habits, { id, name: name.trim(), plans: [{ from: today, days: [0, 1, 2, 3, 4, 5, 6] }], done: [] }] : habits
}

export function changeHabit(habits: Habit[], id: string, change: (habit: Habit) => Habit): Habit[] {
  return habits.map((h) => (h.id === id ? change(h) : h))
}

export function moveHabit(habits: Habit[], id: string, step: -1 | 1): Habit[] {
  const from = habits.findIndex((h) => h.id === id)
  const to = from + step
  return from < 0 || to < 0 || to >= habits.length ? habits : habits.toSpliced(from, 1).toSpliced(to, 0, habits[from])
}

export const daysOf = (habit: Habit) => habit.plans.at(-1)!.days

/** Switches a weekday on or off from today on. The last one stays. */
export function toggleWeekday(habit: Habit, weekday: number, today: string): Habit {
  const now = daysOf(habit)
  const days = now.includes(weekday) ? now.filter((d) => d !== weekday) : [...now, weekday].sort()
  if (!days.length) return habit
  const past = habit.plans.filter((p) => p.from < today)
  return { ...habit, plans: past.at(-1)?.days.join() === days.join() ? past : [...past, { from: today, days }] }
}

/** Ticks or unticks a day. Days to come cannot be ticked. */
export function toggleDay(habit: Habit, day: string, today: string): Habit {
  if (day > today) return habit
  return { ...habit, done: habit.done.includes(day) ? habit.done.filter((d) => d !== day) : [...habit.done, day].sort() }
}

/** Every day from today back to the first one, so that a place in the list is how many days ago it was. */
export function marksOf(habit: Habit, today: string): Mark[] {
  const now = dayNumber(today)
  const plans = habit.plans.map((p) => ({ from: dayNumber(p.from), days: p.days }))
  const done = new Set(habit.done.map(dayNumber))
  const first = Math.min(now, plans[0].from, ...(habit.done.length ? [dayNumber(habit.done[0])] : []))
  const marks: Mark[] = []
  for (let day = now, plan = plans.length - 1; day >= first; day--) {
    while (plan > 0 && plans[plan].from > day) plan--
    const planned = plans[plan].days.includes((day + 4) % 7) // day 0 was a Thursday
    marks.push(done.has(day) ? 'kept' : !planned ? 'rest' : day === now ? 'open' : 'missed')
  }
  return marks
}

/** Working out two years of 30 habits takes 14 ms, and most changes touch only one of them. */
const known = new WeakMap<Habit, { today: string; marks: Mark[] }>()
export function marksNow(habit: Habit, today: string) {
  const last = known.get(habit)
  if (last?.today === today) return last.marks
  const marks = marksOf(habit, today)
  known.set(habit, { today, marks })
  return marks
}

/** Kept days in a row. Days of rest do not break it, and neither does today before it is over. */
export function runOf(marks: Mark[]): number {
  const end = marks.indexOf('missed')
  return marks.slice(0, end < 0 ? undefined : end).filter((m) => m === 'kept').length
}

/** For each day, whether a run came into it from the day before. */
export function linksOf(marks: Mark[]): boolean[] {
  let running = false
  return marks.toReversed().map((mark) => {
    const before = running
    running = mark === 'kept' || (running && mark === 'rest')
    return before && running
  }).reverse()
}

/** Share of the habits for a day that were kept, from 0 to 1, or null when all of them were at rest. */
export function shareOf(all: Mark[][], ago: number): number | null {
  const marks = all.map((m) => m[ago] ?? 'rest').filter((m) => m !== 'rest')
  return marks.length ? marks.filter((m) => m === 'kept').length / marks.length : null
}

/** A missed day that a freeze covered is `frozen`. */
export type StreakMark = Mark | 'frozen'
/** Every so many days in a row earn a freeze. */
const EARNS = 7
const MOST_HELD = 2
export const MILESTONES = [7, 30, 100, 365]

/**
 * The streak of all habits together, worked out from the days alone. A day counts when at least one habit was kept, and one on which
 * none was planned changes nothing. `last` is how long the one before was, and `marks` go back from today, as in `marksOf`.
 */
export function streakOf(all: Mark[][]): { days: number; held: number; best: number; last: number; marks: StreakMark[] } {
  const marks = Array<StreakMark>(all.reduce((most, m) => Math.max(most, m.length), 0)).fill('rest')
  for (const own of all) own.forEach((mark, ago) => {
    if (mark !== 'rest' && marks[ago] !== 'kept') marks[ago] = mark
  })
  let [days, held, best, last] = [0, 0, 0, 0]
  for (let ago = marks.length - 1; ago >= 0; ago--) {
    if (marks[ago] === 'kept') {
      days++
      if (days % EARNS === 0) held = Math.min(MOST_HELD, held + 1)
      best = Math.max(best, days)
    } else if (marks[ago] === 'missed') {
      if (held) [held, marks[ago]] = [held - 1, 'frozen']
      else if (days) [last, days] = [days, 0]
    }
  }
  return { days, held, best, last, marks }
}

/** In UTC, since checking years of days as local dates would hold up the first paint. */
const isDay = (v: unknown) => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && new Date(v).getUTCDate() === Number(v.slice(8))
const rising = (days: string[]) => days.every((d, i) => isDay(d) && (!i || days[i - 1] < d))

export function isHabit(h: Habit | null): boolean {
  return (
    !!h && typeof h.id === 'string' && typeof h.name === 'string' &&
    Array.isArray(h.done) && rising(h.done) &&
    Array.isArray(h.plans) && h.plans.length > 0 &&
    h.plans.every((p) => p && Array.isArray(p.days) && p.days.length > 0 && p.days.every((d, i) => Number.isInteger(d) && d >= 0 && d < 7 && p.days.indexOf(d) === i)) &&
    rising(h.plans.map((p) => p.from))
  )
}

/**
 * How often a habit was kept in a period, and the longest run it reached on a day in there, which can have begun before.
 * As in `runOf`, days of rest do not count unless they were kept, and neither does today while it is open.
 */
export function keptIn(marks: Mark[], period: Period, today: string): { kept: number; missed: number; longest: number } {
  const [first, last] = [dayNumber(today) - dayNumber(period.from), dayNumber(today) - dayNumber(period.until)]
  let [kept, missed, longest, run] = [0, 0, 0, 0]
  for (let ago = marks.length - 1; ago >= last; ago--) {
    const mark = marks[ago]
    if (mark === 'kept') run++
    else if (mark === 'missed') run = 0
    if (ago > first) continue
    if (mark === 'kept') [kept, longest] = [kept + 1, Math.max(longest, run)]
    else if (mark === 'missed') missed++
  }
  return { kept, missed, longest }
}
