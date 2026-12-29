import { dateOf, dayKey } from '../../core/dates.ts'
import type { State } from '../../core/state.ts'
import { spread, within, type Period } from '../analytics/rules.ts'
import { tasksFor } from '../tasks/rules.ts'

/** Within one local day (YYYY-MM-DD). Times are HH:MM, and `end` can be 24:00 for midnight. Both are '' when it lasts all day. */
export type Event = { id: string; title: string; day: string; start: string; end: string; /** The id of its type. Without one, or with one that is unknown, it is of the first type. */ type?: string }
export type EventType = { id: string; name: string; colour: string }
/** `hidden` has the ids of types, and 'task' or 'goal'. */
export type Types = { list: EventType[]; hidden: string[] }
/** `eventTypes` is not there until something about them is changed, and only `typesOf` may read it, as it can be damaged. */
export type CalendarData = { events: Event[]; eventTypes?: Types }

/** Anything the calendar shows. A goal has no `end`, and a task only with a time and a length. `length` is that of a task, which can go on past midnight. */
export type Item = { kind: 'event' | 'task' | 'goal'; id: string; title: string; day: string; start: string; end: string; done: boolean; length?: number; /** Only of an event. */ type?: EventType }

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

/** Their looks are in calendar.css. */
export const COLOURS = ['tomato', 'flamingo', 'tangerine', 'banana', 'sage', 'basil', 'peacock', 'blueberry', 'lavender', 'grape', 'graphite']
const FIRST: EventType[] = [['Personal', 'peacock'], ['Work', 'grape'], ['Health', 'sage'], ['Family', 'flamingo']].map(([name, colour]) => ({ id: name.toLowerCase(), name, colour }))

/** The types of events, repaired. There is always at least one. A colour that only another version knows stays. */
export function typesOf({ eventTypes }: Pick<CalendarData, 'eventTypes'>): Types {
  const { list, hidden } = (eventTypes ?? {}) as { list?: unknown; hidden?: unknown }
  const text = (v: unknown, or: string) => (typeof v === 'string' && v.trim() ? v : or)
  const sound = (Array.isArray(list) ? (list as (EventType | null)[]) : [])
    .filter((t, at, all) => typeof t?.id === 'string' && all.findIndex((other) => other?.id === t.id) === at)
    .map((t) => ({ ...t!, name: text(t!.name, 'No name'), colour: text(t!.colour, 'graphite') }))
  return { list: sound.length ? sound : FIRST, hidden: Array.isArray(hidden) ? hidden.filter((h) => typeof h === 'string') : [] }
}

/** The type with the first of these ids that there is, or else the first type. */
export const typeOf = (list: EventType[], ...ids: unknown[]) => ids.map((id) => list.find((t) => t.id === id)).find(Boolean) ?? list[0]

const withTypes = (state: State, edit: (types: Types) => Partial<Types>): State => {
  const types = typesOf(state)
  return { ...state, eventTypes: { ...types, ...edit(types) } }
}

/** It gets the first colour that no other type has. */
export function addType(state: State, { id, name }: Pick<EventType, 'id' | 'name'>): State {
  if (!name.trim()) return state
  return withTypes(state, ({ list }) => ({ list: [...list, { id, name: name.trim(), colour: COLOURS.find((c) => !list.some((t) => t.colour === c)) ?? COLOURS[list.length % COLOURS.length] }] }))
}

/** An emptied name keeps the old one. */
export const changeType = (state: State, id: string, edit: Partial<Omit<EventType, 'id'>>): State =>
  withTypes(state, ({ list }) => ({ list: list.map((t) => (t.id === id ? { ...t, ...edit, name: edit.name?.trim() || t.name } : t)) }))

export const eventsOf = (state: State, id: string) => {
  const { list } = typesOf(state)
  return state.events.filter((e) => typeOf(list, e.type).id === id)
}

/** Its events go to the first type that is left. The last type stays. */
export function deleteType(state: State, id: string): State {
  const rest = typesOf(state).list.filter((t) => t.id !== id)
  if (!rest.length) return state
  const moved = new Set(eventsOf(state, id))
  const events = state.events.map((e) => (moved.has(e) ? { ...e, type: rest[0].id } : e))
  return withTypes({ ...state, events }, ({ hidden }) => ({ list: rest, hidden: hidden.filter((h) => h !== id) }))
}

/** Shows or hides a type of events, or 'task' or 'goal'. */
export function show(state: State, key: string, shown: boolean): State {
  if (typesOf(state).hidden.includes(key) !== shown) return state
  return withTypes(state, ({ hidden }) => ({ hidden: shown ? hidden.filter((h) => h !== key) : [...hidden, key] }))
}

/** Every day that `itemsOn` has something for. */
export function busyDays({ events, tasks, goals, eventTypes }: Pick<State, 'events' | 'tasks' | 'goals' | 'eventTypes'>, today: string): Set<string> {
  const { list, hidden } = typesOf({ eventTypes })
  const days = new Set<string>()
  for (const e of events) if (!hidden.includes(typeOf(list, e.type).id)) days.add(e.day)
  if (!hidden.includes('goal')) for (const g of goals) days.add(g.target)
  if (!hidden.includes('task')) for (const t of tasks) if (t.day && !t.cancelled) days.add(t.day).add(t.done === today && t.day < today ? today : t.day)
  return days
}

/** What a day holds: goals to reach, then what lasts all day, then by time, then tasks for any time. What is hidden is left out. */
export function itemsOn({ events, tasks, goals, eventTypes }: Pick<State, 'events' | 'tasks' | 'goals' | 'eventTypes'>, day: string, today: string): Item[] {
  const { list, hidden } = typesOf({ eventTypes })
  const items: Item[] = [
    ...goals.filter((g) => g.target === day).map((g) => ({ kind: 'goal' as const, id: g.id, title: g.title, day, start: '', end: '', done: false })),
    ...events.filter((e) => e.day === day).map((e) => ({ kind: 'event' as const, done: false, ...e, type: typeOf(list, e.type) })),
    ...tasksFor(tasks, day, today).map((t) => ({ kind: 'task' as const, id: t.id, title: t.title, day: t.day, start: t.time, end: t.time && t.length ? toTime(Math.min(toMinutes(t.time) + t.length, DAY)) : '', done: !!t.done, length: t.length })),
  ]
  const order = (i: Item) => i.start || (i.kind === 'task' ? '99' : '')
  return items.filter((i) => !hidden.includes(i.type?.id ?? i.kind)).sort((a, b) => order(a).localeCompare(order(b)))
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
