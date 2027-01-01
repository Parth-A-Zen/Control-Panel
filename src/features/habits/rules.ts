import { addDays, dayNumber } from '../../core/dates.ts'
import type { Period } from '../analytics/rules.ts'

/** Days are local (YYYY-MM-DD). Weekdays are numbers as in Date.getDay(), with 0 for Sunday. */
export type Habit = {
  id: string
  name: string
  /** What it asks for, from a day on. Never empty and oldest first, so that a new target leaves the past as it was. */
  plans: ({ from: string } & Target)[]
  /** The days it was kept, oldest first. */
  done: string[]
  /** How much it was on a day, where that was counted. Whether it was enough is in `done`. */
  amounts?: Record<string, number>
  /** The days on which it was not avoided, oldest first. None of them is in `done`. */
  slips?: string[]
  /** Days on which it asks for nothing. `until` is the last one, and is absent until it is taken up again. They can overlap. */
  pauses?: Pause[]
  /** The day it was put away. It asks for nothing from then on. */
  archived?: string
  note?: string
  /** Times of day (HH:MM), earliest first. */
  reminders?: string[]
}
export type Pause = { from: string; until?: string }
/** Yes or no, unless there is an `amount` to reach in a day. */
export type Target = {
  /** The weekdays it is for. Never empty. With `times` they only wait for it to go back to weekdays. */
  days: number[]
  /** So many times a week, on any days. */
  times?: number
  amount?: Amount
  /** Something not to do, so without `times` or `amount`. A day that is over was kept, unless it is in `slips`. */
  avoid?: true
}
/** `step` is what one press adds. */
export type Amount = { goal: number; unit: string; step: number }
export type HabitsData = { habits: Habit[] }
/** What a day was for a habit. `open` is today while it still waits, and `free` is today when another day of the week would do too. */
export type Mark = 'kept' | 'missed' | 'rest' | 'open' | 'free'

export function addHabit(habits: Habit[], { id, name }: Pick<Habit, 'id' | 'name'>, today: string): Habit[] {
  return name.trim() ? [...habits, { id, name: name.trim(), plans: [{ from: today, days: [0, 1, 2, 3, 4, 5, 6] }], done: [] }] : habits
}

export function changeHabit(habits: Habit[], id: string, change: (habit: Habit) => Habit): Habit[] {
  return habits.map((h) => (h.id === id ? change(h) : h))
}

/** Up or down past its neighbour. Those put away are not seen, so it goes past them too. */
export function moveHabit(habits: Habit[], id: string, step: -1 | 1): Habit[] {
  const from = habits.findIndex((h) => h.id === id)
  let to = from + step
  while (habits[to]?.archived) to += step
  return from < 0 || !habits[to] ? habits : habits.toSpliced(from, 1).toSpliced(to, 0, habits[from])
}

export function pause(habit: Habit, from: string, until?: string): Habit {
  return until && until < from ? habit : { ...habit, pauses: [...(habit.pauses ?? []), { from, ...(until && { until }) }] }
}
const goesOn = (today: string) => (p: Pause) => !p.until || p.until >= today
/** The pause it is in or that is still to come, or undefined. */
export function pauseNow(habit: Habit, today: string): Pause | undefined {
  const all = (habit.pauses ?? []).filter(goesOn(today))
  if (!all.length) return undefined
  const until = all.every((p) => p.until) ? all.map((p) => p.until!).sort().at(-1) : undefined
  return { from: all.map((p) => p.from).sort()[0], ...(until && { until }) }
}
/** Ends the pause it is in, and those to come. */
export function takeUp(habit: Habit, today: string): Habit {
  const { pauses = [], ...rest } = habit
  const left = pauses.flatMap((p) => (!goesOn(today)(p) ? p : p.from < today ? { from: p.from, until: addDays(today, -1) } : []))
  return { ...rest, ...(left.length && { pauses: left }) }
}

export const archive = (habit: Habit, today: string): Habit => ({ ...habit, archived: today })
/** The time it was away stays a pause. */
export function bringBack({ archived, ...habit }: Habit, today: string): Habit {
  return archived && archived < today ? pause(habit, archived, addDays(today, -1)) : habit
}

/** What it asks for on a day. Before the first plan, that is what it began with. */
export const targetOn = (habit: Habit, day: string): Target => habit.plans.findLast((p) => p.from <= day) ?? habit.plans[0]
export const targetOf = (habit: Habit): Target => habit.plans.at(-1)!
export const daysOf = (habit: Habit) => targetOf(habit).days

/** Changes what it asks for from today on. An amount already counted today is held against the new goal. */
export function replan(habit: Habit, edit: (target: Target) => Partial<Target>, today: string): Habit {
  const { from: _, ...now } = habit.plans.at(-1)!
  const { days = now.days, times, amount, avoid } = edit(now)
  const target: Target = { days, ...(times && { times }), ...(amount && { amount }), ...(avoid && { avoid }) }
  const past = habit.plans.filter((p) => p.from < today)
  const { from: __, ...last } = past.at(-1) ?? { from: '' }
  const next = { ...habit, plans: JSON.stringify(last) === JSON.stringify(target) ? past : [...past, { from: today, ...target }] }
  if (!avoid && habit.slips?.includes(today)) return withDay(next, today, false)
  const counted = habit.amounts?.[today]
  return amount && counted ? setAmount(next, today, counted, today) : next
}

/** Switches a weekday on or off from today on. The last one stays. */
export function toggleWeekday(habit: Habit, weekday: number, today: string): Habit {
  const now = daysOf(habit)
  const days = now.includes(weekday) ? now.filter((d) => d !== weekday) : [...now, weekday].sort()
  return days.length ? replan(habit, (t) => ({ ...t, days }), today) : habit
}

function withDay(habit: Habit, day: string, kept: boolean, amount = 0): Habit {
  const { amounts, slips = [], ...rest } = habit
  const slipped = slips.filter((d) => d !== day)
  const { [day]: _, ...others } = amounts ?? {}
  if (amount) others[day] = amount
  const done = habit.done.filter((d) => d !== day)
  return { ...rest, done: kept ? [...done, day].sort() : done, ...(Object.keys(others).length && { amounts: others }), ...(slipped.length && { slips: slipped }) }
}

/** Ticks or unticks a day. Days to come cannot be ticked. */
export function toggleDay(habit: Habit, day: string, today: string): Habit {
  return day > today ? habit : withDay(habit, day, !habit.done.includes(day))
}

/** How much it was on a day. One that was ticked without counting was enough. */
export const amountOf = (habit: Habit, day: string): number => habit.amounts?.[day] ?? (habit.done.includes(day) ? targetOn(habit, day).amount?.goal ?? 0 : 0)

export function setAmount(habit: Habit, day: string, amount: number, today: string): Habit {
  const goal = targetOn(habit, day).amount?.goal
  if (day > today || !goal) return habit
  const exact = Math.round(amount * 100) / 100 // or ten times 0.1 would not be 1
  return withDay(habit, day, exact >= goal, exact)
}

/** Marks a day on which something to avoid was done after all. */
export function slip(habit: Habit, day: string): Habit {
  const rest = withDay(habit, day, false)
  return { ...rest, slips: [...(rest.slips ?? []), day].sort() }
}

/**
 * What a press on a day does: it ticks, or adds a step to the amount. For something to avoid, a press on a past day that was kept
 * marks a slip, and today it is ticked. A press on a slip takes it back.
 */
export function press(habit: Habit, day: string, today: string): Habit {
  const { amount, avoid } = targetOn(habit, day)
  if (avoid && habit.slips?.includes(day)) return withDay(habit, day, false)
  if (avoid && day < today && marksNow(habit, today)[dayNumber(today) - dayNumber(day)] === 'kept') return slip(habit, day)
  return amount ? setAmount(habit, day, amountOf(habit, day) + amount.step, today) : toggleDay(habit, day, today)
}

/**
 * Every day from today back to the first one, so that a place in the list is how many days ago it was.
 * With so many times a week, a week that is over has as many missed days as it was short of, at its end, and the others were rest.
 * One that is still going, or that was not all without a pause and with this kind of target, has none.
 */
export function marksOf(habit: Habit, today: string): Mark[] {
  const now = dayNumber(today)
  const plans = habit.plans.map((p) => ({ ...p, from: dayNumber(p.from) }))
  const done = new Set(habit.done.map(dayNumber))
  const slips = new Set(habit.slips?.map(dayNumber))
  const first = Math.min(now, plans[0].from, ...[habit.done[0], habit.slips?.[0]].flatMap((d) => (d ? dayNumber(d) : [])))
  const pauses = [...(habit.pauses ?? []), ...(habit.archived ? [{ from: habit.archived, until: undefined }] : [])].map((p) => [dayNumber(p.from), p.until ? dayNumber(p.until) : Infinity])
  const marks: Mark[] = []
  let week = { asks: 7, days: 0, kept: 0 }
  for (let day = now, plan = plans.length - 1; day >= first; day--) {
    while (plan > 0 && plans[plan].from > day) plan--
    const { days, times, avoid } = plans[plan]
    const weekday = weekdayOf(day)
    if (weekday === 0) week = { asks: 7, days: 0, kept: 0 }
    if (done.has(day)) week.kept++
    const paused = pauses.some(([from, until]) => day >= from && day <= until)
    if (times && !paused) week = { ...week, asks: Math.min(week.asks, times), days: week.days + 1 }
    if (avoid && !done.has(day) && !paused && (slips.has(day) || (days.includes(weekday) && day < now))) {
      marks.push(slips.has(day) ? 'missed' : day < plans[0].from ? 'rest' : 'kept')
      continue
    }
    marks.push(done.has(day) ? 'kept' : paused ? 'rest' : times ? (day === now ? 'free' : 'rest') : !days.includes(weekday) ? 'rest' : day === now ? 'open' : 'missed')
    if (weekday !== 1 || week.days < 7 || now - day < 7) continue
    for (let ago = now - day - 6, short = week.asks - week.kept; short > 0; ago++) {
      if (marks[ago] === 'rest') [marks[ago], short] = ['missed', short - 1]
    }
  }
  if (marks[0] === 'free' && keptThisWeek(marks, today) >= plans.at(-1)!.times!) marks[0] = 'rest'
  return marks
}
/** Day 0 was a Thursday. */
const weekdayOf = (day: number) => (day + 4) % 7
/** Weeks begin on Monday. */
export const keptThisWeek = (marks: Mark[], today: string) => marks.slice(0, ((weekdayOf(dayNumber(today)) + 6) % 7) + 1).filter((m) => m === 'kept').length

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
    running = mark === 'kept' || (running && (mark === 'rest' || mark === 'free'))
    return before && running
  }).reverse()
}

/** Share of the habits for a day that were kept, from 0 to 1, or null when none was asked for. */
export function shareOf(all: Mark[][], ago: number): number | null {
  const marks = all.map((m) => m[ago] ?? 'rest').filter((m) => m !== 'rest' && m !== 'free')
  return marks.length ? marks.filter((m) => m === 'kept').length / marks.length : null
}

/** The marks of a habit as the streak of all takes them. Something avoided counts only where it was ticked, or the flame would be lit by itself. A slip is rest. */
export function streakMarks(habit: Habit, today: string): Mark[] {
  const marks = marksNow(habit, today)
  if (!habit.plans.some((p) => p.avoid)) return marks
  const [now, done, slips] = [dayNumber(today), new Set(habit.done.map(dayNumber)), new Set(habit.slips?.map(dayNumber))]
  return marks.map((mark, ago) => ((mark === 'kept' && !done.has(now - ago)) || (mark === 'missed' && slips.has(now - ago)) ? 'rest' : mark))
}

/** A missed day that a freeze covered is `frozen`. */
export type StreakMark = Exclude<Mark, 'free'> | 'frozen'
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
    if (mark !== 'rest' && marks[ago] !== 'kept') marks[ago] = mark === 'free' ? 'open' : mark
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
const isAmount = (v: unknown) => Number.isFinite(v) && (v as number) > 0
const isTarget = (t: Target) =>
  Array.isArray(t.days) && t.days.length > 0 && t.days.every((d, i) => Number.isInteger(d) && d >= 0 && d < 7 && t.days.indexOf(d) === i) &&
  (t.times === undefined || (Number.isInteger(t.times) && t.times >= 1 && t.times <= 7)) &&
  (t.amount === undefined || (!!t.amount && isAmount(t.amount.goal) && isAmount(t.amount.step) && typeof t.amount.unit === 'string')) &&
  (t.avoid === undefined || t.avoid === true)
const rising = (days: string[]) => days.every((d, i) => isDay(d) && (!i || days[i - 1] < d))

export function isHabit(h: Habit | null): boolean {
  return (
    !!h && typeof h.id === 'string' && typeof h.name === 'string' &&
    Array.isArray(h.done) && rising(h.done) &&
    (h.slips === undefined || (Array.isArray(h.slips) && rising(h.slips))) &&
    Array.isArray(h.plans) && h.plans.length > 0 &&
    h.plans.every((p) => p && isTarget(p)) && rising(h.plans.map((p) => p.from)) &&
    (h.amounts === undefined || (!!h.amounts && !Array.isArray(h.amounts) && Object.entries(h.amounts).every(([day, amount]) => isDay(day) && isAmount(amount)))) &&
    (h.pauses === undefined || (Array.isArray(h.pauses) && h.pauses.every((p) => p && isDay(p.from) && (p.until === undefined || (isDay(p.until) && p.until >= p.from))))) &&
    (h.archived === undefined || isDay(h.archived)) &&
    (h.note === undefined || typeof h.note === 'string') &&
    (h.reminders === undefined || (Array.isArray(h.reminders) && h.reminders.every((t) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t))))
  )
}

/**
 * The habits to remind of now: those that still wait today, once for the last of their times that has come.
 * `dealt` says up to which one each was dealt with. `at` is a day and a time, which can be compared as text.
 */
export function habitsDue(habits: Habit[], today: string, time: string, dealt: Record<string, string>): { habit: Habit; at: string }[] {
  return habits.flatMap((habit) => {
    const last = habit.reminders?.findLast((t) => t <= time)
    const at = `${today} ${last}`
    if (!last || dealt[habit.id] >= at) return []
    const mark = marksNow(habit, today)[0]
    return mark === 'open' || mark === 'free' ? { habit, at } : []
  })
}

/**
 * How often a habit was kept in a period, and the longest run it reached on a day in there, which can have begun before.
 * As in `runOf`, days of rest do not count unless they were kept, and neither does today while it is open.
 */
export function keptIn(marks: Mark[], period: Pick<Period, 'from' | 'until'>, today: string): { kept: number; missed: number; longest: number } {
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
