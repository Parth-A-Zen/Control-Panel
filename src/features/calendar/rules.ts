import { dateOf, dayKey } from '../../core/dates.ts'
import type { State } from '../../core/state.ts'
import { spread, within, type Period } from '../analytics/rules.ts'
import { tasksFor } from '../tasks/rules.ts'

/** Within one local day (YYYY-MM-DD). Times are HH:MM, and `end` can be 24:00 for midnight. Both are '' when it lasts all day. */
export type Event = { id: string; title: string; day: string; start: string; end: string }
export type CalendarData = { events: Event[] }

/** Anything the calendar shows. A goal has no `end`, and a task only with a time and a length. `length` is that of a task, which can go on past midnight. */
export type Item = { kind: 'event' | 'task' | 'goal'; id: string; title: string; day: string; start: string; end: string; done: boolean; length?: number }

export const DAY = 24 * 60
/** Times land on quarters of an hour while dragging. */
export const STEP = 15
const HOUR = 60

export const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
export const toTime = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

/** `minutes` on a quarter of an hour, early enough to leave room for `length` before midnight. */
export const snap = (minutes: number, length = 0) => Math.max(0, Math.min(Math.round(minutes / STEP) * STEP, DAY - length))

export function isEvent(e: Event | null): boolean {
  if (!e || typeof e.id !== 'string' || typeof e.title !== 'string' || typeof e.day !== 'string') return false
  if (!/^\d{4}-\d\d-\d\d$/.test(e.day) || dayKey(dateOf(e.day)) !== e.day) return false
  if (e.start === '' && e.end === '') return true
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(e.start) && /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/.test(e.end) && e.end > e.start
}

export function addEvent(events: Event[], event: Event): Event[] {
  const next = { ...event, title: event.title.trim() }
  return next.title && isEvent(next) ? [...events, next] : events
}

/** An emptied title keeps the old one. A day or time that makes no sense changes nothing. */
export function changeEvent(events: Event[], id: string, edit: Partial<Omit<Event, 'id'>>): Event[] {
  return events.map((e) => {
    if (e.id !== id) return e
    const next = { ...e, ...edit }
    next.title = next.title.trim() || e.title
    return isEvent(next) ? next : e
  })
}

/** The times of an event that now starts at `start`, as long as before. It stops at midnight, so a late start pulls it earlier. */
export function startAt({ start, end }: Pick<Event, 'start' | 'end'>, at: string): Pick<Event, 'start' | 'end'> {
  if (!at) return { start: '', end: '' }
  const length = start ? toMinutes(end) - toMinutes(start) : HOUR
  const from = Math.min(toMinutes(at), DAY - length)
  return { start: toTime(from), end: toTime(from + length) }
}

/** What a day holds: goals to reach, then what lasts all day, then by time, then tasks for any time. */
export function itemsOn({ events, tasks, goals }: Pick<State, 'events' | 'tasks' | 'goals'>, day: string, today: string): Item[] {
  const items: Item[] = [
    ...goals.filter((g) => g.target === day).map((g) => ({ kind: 'goal' as const, id: g.id, title: g.title, day, start: '', end: '', done: false })),
    ...events.filter((e) => e.day === day).map((e) => ({ kind: 'event' as const, done: false, ...e })),
    ...tasksFor(tasks, day, today).map((t) => ({ kind: 'task' as const, id: t.id, title: t.title, day: t.day, start: t.time, end: t.time && t.length ? toTime(Math.min(toMinutes(t.time) + t.length, DAY)) : '', done: !!t.done, length: t.length })),
  ]
  const order = (i: Item) => i.start || (i.kind === 'task' ? '99' : '')
  return items.sort((a, b) => order(a).localeCompare(order(b)))
}

/**
 * Side by side places for things that overlap: `at` is the column and `of` how many share the width.
 * Nothing is drawn shorter than `least` minutes, so short things that would touch on screen also count as overlapping.
 */
export function layOut<T extends { start: string; end: string }>(items: T[], least = 30): (T & { from: number; to: number; at: number; of: number })[] {
  const placed = items
    .map((item) => {
      const from = Math.min(toMinutes(item.start), DAY - least)
      return { ...item, from, to: Math.max(from + least, item.end ? toMinutes(item.end) : 0), at: 0, of: 1 }
    })
    .sort((a, b) => a.from - b.from || b.to - a.to)
  let group: typeof placed = []
  let ends: number[] = [] // of each column
  for (const item of placed) {
    if (item.from >= Math.max(0, ...ends)) [group, ends] = [[], []]
    const free = ends.findIndex((end) => end <= item.from)
    item.at = free < 0 ? ends.length : free
    ends[item.at] = item.to
    group.push(item)
    for (const other of group) other.of = ends.length
  }
  return placed
}

/** Hours in the calendar for each column of a period, and for each title, most first. What lasts all day has no hours, and is only counted. */
export function timeIn(events: Event[], period: Period): { hours: number[]; titles: { title: string; hours: number }[]; allDay: number } {
  const inside = events.filter((e) => within(period, e.day))
  const timed = inside.filter((e) => e.start).map((e) => ({ ...e, hours: (toMinutes(e.end) - toMinutes(e.start)) / 60 }))
  const titles = [...Map.groupBy(timed, (e) => e.title.trim().toLowerCase()).values()].map((same) => ({ title: same[0].title.trim(), hours: same.reduce((sum, e) => sum + e.hours, 0) }))
  return { hours: spread(period, timed.map((e) => [e.day, e.hours])), titles: titles.sort((a, b) => b.hours - a.hours), allDay: inside.length - timed.length }
}
