import { addDays, dateOf, dayNumber, isDay, isDone } from '../../core/dates.ts'
import type { State } from '../../core/state.ts'
import { spread, type Period } from '../analytics/rules.ts'
import type { Captured } from './capture.ts'

/** The areas of the matrix: urgent and important, only important, only urgent, neither. */
export const AREAS = ['now', 'plan', 'hand', 'let'] as const

/** Always chosen, never worked out. '' is not placed yet. */
export type Area = (typeof AREAS)[number] | ''
export const isImportant = (area: Area) => area === 'now' || area === 'plan'
export const isUrgent = (area: Area) => area === 'now' || area === 'hand'
export const areaOf = (important: boolean, urgent: boolean): Area => (important ? (urgent ? 'now' : 'plan') : urgent ? 'hand' : '')

/** The usual ones of how many minutes before a task a reminder comes. */
export const REMINDERS = [0, 10, 60, 1440]
/** When the next one comes. `days` are weekdays, 1 for Monday to 7 for Sunday. `on` is the wanted day of the month, so 31 is always the last one. `after` counts days from when this one is closed. */
export type Repeat = { kind: 'day' } | { kind: 'week'; days: number[] } | { kind: 'month'; on: number } | { kind: 'after'; after: number }
/** The most days `after` can be, and a reminder can come before its task. */
export const LONGEST = 365
/**
 * `day` and `done` are local dates (YYYY-MM-DD); `day` is '' for no date. `time` is HH:MM, or '' for any time.
 * `parent` is the task this one is inside, always in the same book. Tasks side by side keep the order of the array.
 * `cancelled` is there only for one that was cancelled, on the day in `done`. So it is closed like a finished one, but does not count as finished.
 * `length` is how many whole minutes it takes, at most a day, and `notes` is plain text. Both are absent until used.
 * `remind` is in minutes before, and needs a day: absent without a reminder, a number for one, and a list for several, the first to come first.
 * `told` are those of them that were dismissed or put off, and `again` is the moment, in ms, what was put off comes back. Before there could be several, `again` alone said that the one was put off.
 * `repeat` is absent without repeating, and needs a day. It goes over to the next one when that comes, so in a row of them only the last has it.
 */
export type Task = { id: string; title: string; day: string; time: string; done: string | null; cancelled?: true; book: string; parent: string | null; folded: boolean; area: Area; remind?: number | number[]; told?: number[]; again?: number; length?: number; notes?: string; repeat?: Repeat }
export type Book = { id: string; name: string }
export type TasksData = {
  tasks: Task[]
  /** Never empty. The first takes tasks added on other pages. */
  books: Book[]
  /** The book last looked at, or '' for all of them. */
  openBook: string
}

export function isTask(t: Task | null): boolean {
  return (
    !!t && typeof t.id === 'string' && typeof t.title === 'string' &&
    (t.day === '' || isDay(t.day)) && /^(([01]\d|2[0-3]):[0-5]\d)?$/.test(t.time) && isDone(t.done)
  )
}
export const isBook = (b: Book | null) => !!b && typeof b.id === 'string' && b.id !== '' && typeof b.name === 'string'

export const isFinished = (t: Task) => !!t.done && !t.cancelled
/** Not finished on its day. It stays on that day until someone decides what becomes of it. */
export const isLeftOver = (t: Task, today: string) => !t.done && t.day !== '' && t.day < today
/** Without a day it would be in no list but that of its book. A step belongs to the task it is inside, which is where to find it. */
export const isInInbox = (t: Task) => !t.done && !t.day && !t.parent
const byDay = (a: Task, b: Task) => a.day.localeCompare(b.day) || (a.time || '99').localeCompare(b.time || '99')
export const leftOver = (tasks: Task[], today: string) => tasks.filter((t) => isLeftOver(t, today)).sort(byDay)

/** Tasks for a day, without cancelled ones. Today also has those from earlier days that were finished today. */
export function tasksFor(tasks: Task[], day: string, today: string): Task[] {
  return tasks
    .filter((t) => t.day && !t.cancelled && (t.day === day || (day === today && t.day < today && t.done === today)))
    .sort((a, b) => (a.time || '99').localeCompare(b.time || '99'))
}

/** Every task that has a date, in one group, and the Inbox with those that have none. As in `tasksFor`, one finished today stays with today's. */
export function groupTasks(tasks: Task[], today: string) {
  const byTime = tasks.filter((t) => t.day).sort(byDay)
  const now = tasksFor(tasks, today, today)
  return {
    left: leftOver(tasks, today),
    now,
    inbox: tasks.filter(isInInbox),
    coming: byTime.filter((t) => !t.done && t.day > today),
    finished: byTime.filter((t) => t.done && !now.includes(t)).sort((a, b) => b.done!.localeCompare(a.done!)),
  }
}

/** What is looked for. Everything '' looks for nothing. `length` is the most minutes a task may take. */
export type Filter = { words: string; book: string; day: '' | 'left' | 'today' | 'week' | 'none'; length: '' | 15 | 30 | 60 | 'more' | 'none' }
export const NO_FILTER: Filter = { words: '', book: '', day: '', length: '' }
export const isFilter = (filter: Filter) => Object.values(filter).some((v) => String(v).trim())

/** Without capitals and accents. Only the marks of Latin, Greek and Cyrillic letters, as in other scripts they are letters of their own. */
const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** The tasks that fit all of a filter: by day, then those without one, and last the closed ones, the latest first. */
export function findTasks(tasks: Task[], { words, book, day, length }: Filter, today: string): Task[] {
  const all = plain(words).split(/\s+/).filter(Boolean)
  const end = addDays(today, 6)
  const onDay = (t: Task) => (day === 'left' ? isLeftOver(t, today) : day === 'none' ? !t.day : t.day >= today && t.day <= (day === 'today' ? today : end))
  const isLong = ({ length: own }: Task) => (length === 'none' ? !own : length === 'more' ? !!own && own > 60 : !!own && own <= +length)
  const hasWords = (t: Task) => {
    const text = plain(`${t.title}\n${t.notes ?? ''}`)
    return all.every((w) => text.includes(w))
  }
  return tasks
    .filter((t) => (!book || t.book === book) && (!day || onDay(t)) && (!length || isLong(t)) && (!all.length || hasWords(t)))
    .sort((a, b) => +!!a.done - +!!b.done || (b.done ?? '').localeCompare(a.done ?? '') || +!a.day - +!b.day || byDay(a, b))
}

type NewTask = Pick<Task, 'id' | 'title' | 'day' | 'time'> & Partial<Task>
/** Where a task goes: before another one, or last when `before` is null. */
export type Place = { book: string; parent: string | null; before: string | null }

/** One task or several. */
type Ids = string | Set<string>
const setOf = (ids: Ids) => (typeof ids === 'string' ? new Set([ids]) : ids)

/** A task and everything inside it. */
export function branchOf(tasks: Task[], ids: Ids): Set<string> {
  const inside = Map.groupBy(tasks, (t) => t.parent)
  const branch = new Set(setOf(ids))
  for (const parent of branch) for (const t of inside.get(parent) ?? []) branch.add(t.id) // also visits those added on the way
  return branch
}

/** Reopens a task and the closed ones it is inside, as nothing finished or cancelled may hold open tasks. */
function reopen(tasks: Task[], id: string | null): Task[] {
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const above = new Set<string>()
  for (let t = byId.get(id!); t; t = byId.get(t.parent!)) above.add(t.id)
  return tasks.map((t) => (t.done && above.has(t.id) ? sound({ ...t, done: null }) : t))
}

function insert(tasks: Task[], task: Task, before: string | null): Task[] {
  const at = tasks.findIndex((t) => t.id === before)
  return at < 0 ? [...tasks, task] : tasks.toSpliced(at, 0, task)
}

/** Adds a task as it is, even without a title. */
export function placeTask(state: State, task: NewTask, before: string | null = null): State {
  const whole = sound({ book: state.books[0].id, parent: null, folded: false, done: null, area: '', ...task })
  return { ...state, tasks: insert(reopen(state.tasks, whole.parent), whole, before) }
}

export function addTask(state: State, task: NewTask, before: string | null = null): State {
  const title = task.title.trim()
  return title ? placeTask(state, { ...task, title }, before) : state
}

/** Adds what was understood from plain words. On top, so that the last one is the first to be seen in the Inbox. */
export const addCaptured = (state: State, { book, ...task }: Omit<Captured, 'pieces'>, id: string): State =>
  addTask(state, { ...task, id, book: (state.books.find((b) => b.id === book) ?? state.books[0]).id }, state.tasks[0]?.id)

/** Finishing a task finishes everything open inside it. Reopening one reopens the finished ones it is inside. */
export function toggleTask(state: State, id: string, today: string): State {
  if (state.tasks.find((t) => t.id === id)?.done) return { ...state, tasks: reopen(state.tasks, id) }
  return close(state, id, { done: today })
}

/** Cancels a task and everything open inside it. It is kept, and can be reopened. */
export const cancelTask = (state: State, ids: Ids, today: string) => close(state, ids, { done: today, cancelled: true })

/** Finishes several, with everything open inside them. Unlike ticking, this never reopens one. */
export const finishTasks = (state: State, ids: Ids, today: string) => close(state, ids, { done: today })

/** Every way to finish or cancel comes through here. One that repeats brings the next, unless what it is inside is closed along with it. */
function close(state: State, ids: Ids, how: Pick<Task, 'cancelled'> & { done: string }): State {
  const { tasks } = state
  const branch = branchOf(tasks, ids)
  const taken = new Set(tasks.map((t) => t.id))
  const next = new Map(repeating(tasks, ids, how.done).map(([t, day]) => [t.id, nextOf(tasks, t, day, how.done, taken)]))
  const over = branchOf(tasks, new Set(next.keys()))
  // A step ticked in one that repeats keeps its reminder, for the next one.
  const kept = branchOf(tasks, new Set(tasks.filter((t) => t.repeat && !t.done && !branch.has(t.id)).map((t) => t.id)))
  return {
    ...state,
    tasks: tasks.flatMap((t) => {
      const closed = branch.has(t.id) && !t.done ? sound({ ...t, ...how, remind: kept.has(t.id) ? t.remind : undefined }) : t
      return [over.has(t.id) ? sound({ ...closed, remind: undefined, repeat: undefined }) : closed, ...(next.get(t.id) ?? [])]
    }),
  }
}

const weekday = (day: string) => dateOf(day).getDay() || 7
const inMonth = (day: string) => Number(day.slice(8))
/** What repeating starts as for a task on this day. */
export const repeatFrom = (kind: Repeat['kind'], day: string): Repeat =>
  kind === 'week' ? { kind, days: [weekday(day)] } : kind === 'month' ? { kind, on: inMonth(day) } : kind === 'after' ? { kind, after: 3 } : { kind }

/** For a task that is still being made: where it repeats on the day it had, it goes along to another day. */
export function repeatAlong(repeat: Repeat, from: string, to: string): Repeat {
  return from && JSON.stringify(repeat) === JSON.stringify(repeatFrom(repeat.kind, from)) ? repeatFrom(repeat.kind, to) : repeat
}

/** The day of the next one, when one on `day` is closed today: never before today, and always after `day`. '' at the end of the calendar, past the year 9999. */
export function nextDay(day: string, repeat: Repeat, today: string): string {
  const least = day < today ? today : addDays(day, 1)
  if (!isDay(least)) return ''
  let next = least
  if (repeat.kind === 'week') while (!repeat.days.includes(weekday(next))) next = addDays(next, 1)
  if (repeat.kind === 'after' && dayNumber(today) + repeat.after > dayNumber(least)) next = addDays(today, repeat.after)
  if (repeat.kind === 'month') {
    const { on } = repeat
    const inThat = (first: string) => {
      const last = addDays(`${addDays(first, 31).slice(0, 8)}01`, -1)
      return `${first.slice(0, 8)}${String(Math.min(on, inMonth(last))).padStart(2, '0')}`
    }
    const first = `${least.slice(0, 8)}01`
    next = inThat(first)
    if (next < least) next = inThat(`${addDays(first, 31).slice(0, 8)}01`)
  }
  return isDay(next) ? next : ''
}

/** Which of these bring a next one when they are closed, and on what day. */
export function repeating(tasks: Task[], ids: Ids, today: string): [Task, string][] {
  return topOf(tasks, setOf(ids)).flatMap((t) => {
    const day = !t.done && t.repeat ? nextDay(t.day, t.repeat, today) : ''
    return day ? [[t, day] as [Task, string]] : []
  })
}

/** The id without the day that `nextOf` puts behind it, which is the same for all in a row. */
export const rootOf = (id: string) => id.replace(/@[\d.-]+$/, '')

/** The next one, on `day`, with everything inside it open again. Its ids follow from the data, as a change can run twice. They are added to `taken`. */
function nextOf(tasks: Task[], task: Task, day: string, today: string, taken: Set<string>): Task[] {
  const inside = branchOf(tasks, task.id)
  const all = tasks.filter((t) => inside.has(t.id))
  // Of a step that itself repeats only the one that still does goes along, or else the last one open, wherever it was moved to.
  const row = (t: Task) => `${t.parent} ${rootOf(t.id)}`
  const last = new Map(all.toSorted((a, b) => +!!a.repeat - +!!b.repeat || +!a.done - +!b.done).map((t) => [row(t), t]))
  const old = branchOf(tasks, new Set(all.filter((t) => last.get(row(t)) !== t).map((t) => t.id)))
  const later = dayNumber(day) - dayNumber(task.day)
  const dayOf = (t: Task) => {
    if (t === task) return day
    if (!t.day || (t.repeat && !t.done && t.day > task.day && t.day > today)) return t.day
    const next = t.repeat ? nextDay(t.day, t.repeat, today) : addDays(t.day, later)
    return !isDay(next) ? t.day : next < today ? today : next
  }
  const ids = new Map(all.filter((t) => !old.has(t.id)).map((t) => {
    let id = `${rootOf(t.id)}@${day}`
    for (let n = 2; taken.has(id); n++) id = `${rootOf(t.id)}@${day}.${n}`
    taken.add(id)
    return [t.id, id]
  }))
  return all.flatMap((t) => (ids.has(t.id) ? sound({ ...t, id: ids.get(t.id)!, parent: ids.get(t.parent!) ?? t.parent, day: dayOf(t), done: null, told: undefined, again: undefined }) : []))
}

/** What is left of a repeat that may be damaged. */
function soundRepeat(repeat: Repeat | undefined): Repeat | undefined {
  const whole = (n: unknown, most: number) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= most
  if (repeat?.kind === 'day') return repeat
  if (repeat?.kind === 'month') return whole(repeat.on, 31) ? repeat : undefined
  if (repeat?.kind === 'after') return whole(repeat.after, LONGEST) ? repeat : undefined
  if (repeat?.kind !== 'week' || !Array.isArray(repeat.days)) return
  const days = [...new Set(repeat.days)].filter((d) => whole(d, 7)).sort()
  return days.length ? { ...repeat, days } : undefined
}

/** Without anything optional that makes no sense or is empty, or what is left of it. */
function sound(task: Task): Task {
  const { length } = task
  if (!Number.isInteger(length) || length! < 1 || length! > 1440) delete task.length
  if (typeof task.notes !== 'string' || !task.notes) delete task.notes
  if (!task.done || task.cancelled !== true) delete task.cancelled
  const repeat = task.day ? soundRepeat(task.repeat) : undefined
  if (repeat) task.repeat = repeat
  else delete task.repeat
  const all = task.day ? remindsOf(task).filter((r) => Number.isInteger(r) && r >= 0 && r <= LONGEST * 1440) : []
  if (all.length) task.remind = remindFrom(all)
  else delete task.remind
  const told = Array.isArray(task.told) ? all.filter((r) => task.told!.includes(r)) : []
  if (told.length) task.told = [...new Set(told)].sort((a, b) => b - a)
  else delete task.told
  if (typeof task.again !== 'number' || !toldOf(task).length) delete task.again
  return task
}

/** Deletes a task and everything inside it. */
export function deleteTask(state: State, ids: Ids): State {
  const branch = branchOf(state.tasks, ids)
  return { ...state, tasks: state.tasks.filter((t) => !branch.has(t.id)) }
}

/** The reminders go along to another day or time, and start over there. */
export function editTask(state: State, ids: Ids, edit: Partial<Pick<Task, 'title' | 'day' | 'time' | 'folded' | 'remind' | 'length' | 'notes' | 'repeat'>>): State {
  const all = setOf(ids)
  return {
    ...state,
    tasks: state.tasks.map((t) => {
      if (!all.has(t.id)) return t
      const next = { ...t, ...edit }
      if (next.day !== t.day || next.time !== t.time) next.told = next.again = undefined
      else if (String(next.remind) !== String(t.remind)) {
        next.told = toldOf(t).filter((r) => remindsOf(next).includes(r))
        if (!next.told.length) next.again = undefined
      }
      return sound({ ...next, title: next.title.trim() || t.title, time: next.day && next.time }) // a time needs a day
    }),
  }
}

export function setArea(state: State, id: string, area: Area): State {
  if (!state.tasks.some((t) => t.id === id && t.area !== area)) return state
  return { ...state, tasks: state.tasks.map((t) => (t.id === id ? { ...t, area } : t)) }
}

const MINUTE = 60000
export const LATER = 10 * MINUTE

export const remindsOf = ({ remind = [] }: Pick<Task, 'remind'>): number[] => (Array.isArray(remind) ? remind : [remind])
/** How several are saved: each once, the first to come first. */
export function remindFrom(minutes: number[]): Task['remind'] {
  const all = [...new Set(minutes)].sort((a, b) => b - a)
  return all.length > 1 ? all : all[0]
}
export const toldOf = (t: Task): number[] => t.told ?? (t.again !== undefined && typeof t.remind === 'number' ? [t.remind] : [])
/** The reminders that were not dealt with yet. */
export const ahead = (t: Task) => remindsOf(t).filter((r) => !toldOf(t).includes(r))

/** The moment a reminder is for. Without a time the task counts from 9:00. Whole days before are at the same time on the clock, also when that changes for summer. */
export function remindAt({ day, time }: Pick<Task, 'day' | 'time'>, minutes: number): number {
  const days = minutes % 1440 ? 0 : minutes / 1440
  const at = dateOf(addDays(day, -days))
  const [hours, mins] = (time || '09:00').split(':').map(Number)
  at.setHours(hours, mins)
  return +at - (days ? 0 : minutes * MINUTE)
}

/** Whether one is still to come, now or later. */
export const hasReminder = (t: Task) => t.remind !== undefined && !t.done && (t.again !== undefined || ahead(t).length > 0)
/** One put off for longer than that was so by a clock that has been set back since. */
const waits = ({ again = 0 }: Task, now: number) => again > now && again < now + LATER + 2 * MINUTE

/** When the last reminder of a task came that is due now, or 0 if none is. Several at once are one, and the next one to come is told apart from it by this. */
export function cameAt(t: Task, now: number): number {
  if (!hasReminder(t)) return 0
  const back = t.again !== undefined && !waits(t, now) && toldOf(t).some((r) => remindAt(t, r) <= now) ? t.again : 0
  return Math.max(back, ...ahead(t).map((r) => remindAt(t, r)).filter((at) => at <= now))
}

/** The tasks to remind of now, the longest due first. */
export const dueTasks = (tasks: Task[], now: number): Task[] =>
  tasks.map((t) => [t, cameAt(t, now)] as const).filter(([, at]) => at).sort(([, a], [, b]) => a - b).map(([t]) => t)

/** Dismisses what is due of a task, or puts it off until `again`. What comes later still comes, also what was put off before. */
export function dealWith(state: State, id: string, now: number, again?: number): State {
  return {
    ...state,
    tasks: state.tasks.map((t) => {
      if (t.id !== id || !cameAt(t, now)) return t
      const told = [...toldOf(t), ...ahead(t).filter((r) => remindAt(t, r) <= now)]
      return sound({ ...t, told, again: again ?? (waits(t, now) ? t.again : undefined) })
    }),
  }
}

/** The open tasks of every book by area. One inside another comes along with that one, and is also there by itself once it has an area. */
export function matrixOf(tasks: Task[]): Record<Area, Task[]> {
  const open = new Set(tasks.filter((t) => !t.done).map((t) => t.id))
  const areas: Record<Area, Task[]> = { '': [], now: [], plan: [], hand: [], let: [] }
  for (const t of tasks) if (!t.done && (t.area || !open.has(t.parent!))) areas[t.area].push(t)
  return areas
}

/** Moves a task with everything inside it. Gives back the same state if it cannot go there, such as into itself. */
export function moveTask(state: State, id: string, { book, parent, before }: Place): State {
  const task = state.tasks.find((t) => t.id === id)
  const branch = branchOf(state.tasks, id)
  const fits = parent === null ? state.books.some((b) => b.id === book) : !branch.has(parent) && state.tasks.some((t) => t.id === parent && t.book === book)
  if (!task || !fits || before === id) return state
  const rest = state.tasks.filter((t) => t.id !== id).map((t) => (branch.has(t.id) && t.book !== book ? { ...t, book } : t))
  return { ...state, tasks: insert(task.done ? rest : reopen(rest, parent), { ...task, book, parent }, before) }
}

/** Those of these tasks that are not inside another of them. */
export function topOf(tasks: Task[], ids: Set<string>): Task[] {
  const byId = new Map(tasks.map((t) => [t.id, t]))
  return tasks.filter((t) => {
    if (!ids.has(t.id)) return false
    for (let up = byId.get(t.parent!); up; up = byId.get(up.parent!)) if (ids.has(up.id)) return false
    return true
  })
}

/** Which of several tasks would move to a book. Those already in it stay where they are. */
const movable = (tasks: Task[], ids: Set<string>, book: string) => topOf(tasks, ids).filter((t) => t.book !== book)
/** Moves several to the end of another book, each with everything inside it. */
export function moveTasks(state: State, ids: Set<string>, book: string): State {
  const going = new Set(movable(state.tasks, ids, book))
  if (!going.size || !state.books.some((b) => b.id === book)) return state
  const branch = branchOf(state.tasks, new Set([...going].map((t) => t.id)))
  const rest = state.tasks.filter((t) => !going.has(t)).map((t) => (branch.has(t.id) ? { ...t, book } : t))
  return { ...state, tasks: [...rest, ...[...going].map((t) => ({ ...t, book, parent: null }))] }
}

/** Each task has a day of its own, so what is inside one stays on its day unless it is among these too. */
const movableTo = (tasks: Task[], ids: Set<string>, day: string) => tasks.filter((t) => ids.has(t.id) && !t.done && t.day !== day)
/** Puts the open ones of several on another day, or on none, each at its own time. */
export function rescheduleTasks(state: State, ids: Set<string>, day: string): State {
  const going = movableTo(state.tasks, ids, day)
  return going.length ? editTask(state, new Set(going.map((t) => t.id)), { day }) : state
}

/** The task right after this one, inside the same one. */
export function after(tasks: Task[], task: Task): string | null {
  return tasks.slice(tasks.indexOf(task) + 1).find((t) => t.book === task.book && t.parent === task.parent)?.id ?? null
}

/** One step up or down among its neighbours, into the one above, or out of the one it is inside. */
export function stepTask(state: State, id: string, step: 'up' | 'down' | 'in' | 'out'): State {
  const task = state.tasks.find((t) => t.id === id)
  if (!task) return state
  const { book, parent } = task
  if (step === 'out') {
    const above = state.tasks.find((t) => t.id === parent)
    return above ? moveTask(state, id, { book, parent: above.parent, before: after(state.tasks, above) }) : state
  }
  const beside = state.tasks.filter((t) => t.book === book && t.parent === parent && !t.done === !task.done)
  const at = beside.indexOf(task)
  const other = beside[step === 'down' ? at + 1 : at - 1]
  if (!other) return state
  if (step === 'in') return moveTask(editTask(state, other.id, { folded: false }), id, { book, parent: other.id, before: null })
  return moveTask(state, id, { book, parent, before: step === 'up' ? other.id : after(state.tasks, other) })
}

export type Row =
  /** `inside` is everything in it, `kept` what of that is not cancelled. */
  | { task: Task; depth: number; inside: number; kept: number; finished: number }
  /** Where the finished tasks of a level are folded away. */
  | { fold: string; depth: number; count: number; open: boolean }

/** What a book shows, from top to bottom. `opened` holds the levels whose finished tasks are unfolded: a task, or '' for the top. */
export function outline(tasks: Task[], book: string, opened: Set<string>): Row[] {
  const within = Map.groupBy(tasks.filter((t) => t.book === book), (t) => t.parent)
  const count = (id: string): [number, number, number] =>
    (within.get(id) ?? []).reduce(([all, kept, done], t) => {
      const [a, k, d] = count(t.id)
      return [all + a + 1, kept + k + (t.cancelled ? 0 : 1), done + d + (isFinished(t) ? 1 : 0)]
    }, [0, 0, 0])
  const level = (parent: string | null, depth: number): Row[] => {
    const all = within.get(parent) ?? []
    const show = (t: Task): Row[] => {
      const [inside, kept, finished] = count(t.id)
      return [{ task: t, depth, inside, kept, finished }, ...(t.folded ? [] : level(t.id, depth + 1))]
    }
    const done = all.filter((t) => t.done)
    const open = opened.has(parent ?? '')
    return [
      ...all.filter((t) => !t.done).flatMap(show),
      ...(done.length ? [{ fold: parent ?? '', depth, count: done.length, open }] : []),
      ...(open ? done.flatMap(show) : []),
    ]
  }
  return level(null, 0)
}

export function addBook(state: State, book: Book): State {
  const name = book.name.trim()
  return name ? { ...state, books: [...state.books, { ...book, name }], openBook: book.id } : state
}

export function renameBook(state: State, id: string, name: string): State {
  return { ...state, books: state.books.map((b) => (b.id === id ? { ...b, name: name.trim() || b.name } : b)) }
}

/** Deletes a book and its tasks. The last book stays. */
export function deleteBook(state: State, id: string): State {
  if (state.books.length < 2) return state
  return { ...state, books: state.books.filter((b) => b.id !== id), tasks: state.tasks.filter((t) => t.book !== id), openBook: state.openBook === id ? '' : state.openBook }
}

export function moveBook(state: State, id: string, step: -1 | 1): State {
  const from = state.books.findIndex((b) => b.id === id)
  const to = from + step
  if (from < 0 || to < 0 || to >= state.books.length) return state
  const books = state.books.toSpliced(from, 1)
  books.splice(to, 0, state.books[from])
  return { ...state, books }
}

/** Tasks from before there were books go into the first one. Any that are inside something missing, in another book, or in a circle come to the top level. */
export function settle(tasks: Task[], books: Book[]): Task[] {
  const seen = new Set<string>()
  const all = tasks.map((t, i) => {
    const id = seen.has(t.id) ? `${t.id}-${i}` : t.id // two tasks with one id could hold each other
    seen.add(id)
    return sound({ ...t, id, book: books.some((b) => b.id === t.book) ? t.book : books[0].id, parent: t.parent ?? null, folded: t.folded === true, area: AREAS.includes(t.area as never) ? t.area : '' })
  })
  const byId = new Map(all.map((t) => [t.id, t]))
  for (const t of all) if (byId.get(t.parent!)?.book !== t.book) t.parent = null
  const whole = new Set<string>()
  for (const t of all) {
    const path = new Set<string>()
    for (let up: Task | undefined = t; up && !whole.has(up.id); up = byId.get(up.parent!)) {
      path.add(up.id)
      if (path.has(up.parent!)) up.parent = null
    }
    for (const id of path) whole.add(id)
  }
  return all
}

/** How long a task takes, short: 30 min, 1 h, 1 h 30. */
export function lengthText(minutes: number): string {
  const rest = minutes % 60
  return minutes < 60 ? `${minutes} min` : `${(minutes - rest) / 60} h${rest ? ` ${rest}` : ''}`
}

export const withInside = (verb: string, title: string, inside: number) => `${verb} “${title}”${inside ? ` and ${inside} inside` : ''}`
/** What ticking a task is about to do, for the undo message. */
export function toggled(task: Task, tasks: Task[]): string {
  if (task.done) return withInside('Reopened', task.title, 0)
  return withInside('Finished', task.title, openInside(task, tasks))
}
function openInside(task: Task, tasks: Task[]) {
  const branch = branchOf(tasks, task.id)
  return tasks.filter((t) => branch.has(t.id) && !t.done).length - 1
}
export const cancelled = (task: Task, tasks: Task[]) => withInside('Cancelled', task.title, openInside(task, tasks))
export const deleted = (task: Task, tasks: Task[]) => withInside('Deleted', task.title, branchOf(tasks, task.id).size - 1)

const named = (tasks: Task[]) => (tasks.length === 1 ? `“${tasks[0].title}”` : `${tasks.length} tasks`)
/** What finishing, cancelling or deleting several is about to do. A task and one inside it, both among them, count once. */
export function severalDone(verb: 'Finished' | 'Cancelled' | 'Deleted', tasks: Task[], ids: Set<string>): string {
  const counts = (t: Task) => verb === 'Deleted' || !t.done
  const top = topOf(tasks, ids).filter(counts)
  const branch = branchOf(tasks, ids)
  const inside = tasks.filter((t) => branch.has(t.id) && counts(t)).length - top.length
  return `${verb} ${named(top)}${inside ? ` and ${inside} inside` : ''}`
}
export const severalMoved = (tasks: Task[], ids: Set<string>, book: Book) => `Moved ${named(movable(tasks, ids, book.id))} to ${book.name}`
export const severalRescheduled = (tasks: Task[], ids: Set<string>, day: string, name: string) => `Rescheduled ${named(movableTo(tasks, ids, day))}: ${name}`

/** Tasks finished in each column of a period, and how many of those were finished after their day. One without a date is never late. */
export function finishedIn(tasks: Task[], period: Period): { all: number[]; late: number[] } {
  const done = tasks.filter(isFinished)
  return { all: spread(period, done.map((t) => [t.done!, 1])), late: spread(period, done.filter((t) => t.day && t.done! > t.day).map((t) => [t.done!, 1])) }
}
