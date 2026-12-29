import { isDay, isDone } from '../../core/dates.ts'
import type { State } from '../../core/state.ts'
import { spread, type Period } from '../analytics/rules.ts'

/** The areas of the matrix: urgent and important, only important, only urgent, neither. */
export const AREAS = ['now', 'plan', 'hand', 'let'] as const

/** Always chosen, never worked out. '' is not placed yet. */
export type Area = (typeof AREAS)[number] | ''
/**
 * `day` and `done` are local dates (YYYY-MM-DD); `day` is '' for no date. `time` is HH:MM, or '' for any time.
 * `parent` is the task this one is inside, always in the same book. Tasks side by side keep the order of the array.
 */
export type Task = { id: string; title: string; day: string; time: string; done: string | null; book: string; parent: string | null; folded: boolean; area: Area }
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

/** Tasks for a day. Today also carries over unfinished tasks from earlier days. */
export function tasksFor(tasks: Task[], day: string, today: string): Task[] {
  return tasks
    .filter((t) => t.day && (t.day === day || (day === today && t.day < today && (!t.done || t.done === today))))
    .sort((a, b) => (a.time || '99').localeCompare(b.time || '99'))
}

/** Every task that has a date, in one group. As in `tasksFor`, one finished today stays with today's. */
export function groupTasks(tasks: Task[], today: string) {
  const byTime = tasks.filter((t) => t.day).sort((a, b) => a.day.localeCompare(b.day) || (a.time || '99').localeCompare(b.time || '99'))
  const now = tasksFor(tasks, today, today).filter((t) => t.day === today || t.done)
  return {
    late: byTime.filter((t) => !t.done && t.day < today),
    now,
    coming: byTime.filter((t) => !t.done && t.day > today),
    finished: byTime.filter((t) => t.done && !now.includes(t)).sort((a, b) => b.done!.localeCompare(a.done!)),
  }
}

type NewTask = Pick<Task, 'id' | 'title' | 'day' | 'time'> & Partial<Task>
/** Where a task goes: before another one, or last when `before` is null. */
export type Place = { book: string; parent: string | null; before: string | null }

/** A task and everything inside it. */
export function branchOf(tasks: Task[], id: string): Set<string> {
  const inside = Map.groupBy(tasks, (t) => t.parent)
  const branch = new Set([id])
  for (const parent of branch) for (const t of inside.get(parent) ?? []) branch.add(t.id) // also visits those added on the way
  return branch
}

/** Reopens a task and the finished ones it is inside, as nothing finished may hold open tasks. */
function reopen(tasks: Task[], id: string | null): Task[] {
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const above = new Set<string>()
  for (let t = byId.get(id!); t; t = byId.get(t.parent!)) above.add(t.id)
  return tasks.map((t) => (t.done && above.has(t.id) ? { ...t, done: null } : t))
}

function insert(tasks: Task[], task: Task, before: string | null): Task[] {
  const at = tasks.findIndex((t) => t.id === before)
  return at < 0 ? [...tasks, task] : tasks.toSpliced(at, 0, task)
}

/** Adds a task as it is, even without a title. */
export function placeTask(state: State, task: NewTask, before: string | null = null): State {
  const whole = { book: state.books[0].id, parent: null, folded: false, done: null, area: '' as const, ...task }
  return { ...state, tasks: insert(reopen(state.tasks, whole.parent), whole, before) }
}

export function addTask(state: State, task: NewTask, before: string | null = null): State {
  const title = task.title.trim()
  return title ? placeTask(state, { ...task, title }, before) : state
}

/** Finishing a task finishes everything open inside it. Reopening one reopens the finished ones it is inside. */
export function toggleTask(state: State, id: string, today: string): State {
  if (state.tasks.find((t) => t.id === id)?.done) return { ...state, tasks: reopen(state.tasks, id) }
  const branch = branchOf(state.tasks, id)
  return { ...state, tasks: state.tasks.map((t) => (branch.has(t.id) && !t.done ? { ...t, done: today } : t)) }
}

/** Deletes a task and everything inside it. */
export function deleteTask(state: State, id: string): State {
  const branch = branchOf(state.tasks, id)
  return { ...state, tasks: state.tasks.filter((t) => !branch.has(t.id)) }
}

export function editTask(state: State, id: string, edit: Partial<Pick<Task, 'title' | 'day' | 'time' | 'folded'>>): State {
  return {
    ...state,
    tasks: state.tasks.map((t) => {
      if (t.id !== id) return t
      const next = { ...t, ...edit }
      return { ...next, title: next.title.trim() || t.title, time: next.day && next.time } // a time needs a day
    }),
  }
}

export function setArea(state: State, id: string, area: Area): State {
  if (!state.tasks.some((t) => t.id === id && t.area !== area)) return state
  return { ...state, tasks: state.tasks.map((t) => (t.id === id ? { ...t, area } : t)) }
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
  | { task: Task; depth: number; inside: number; finished: number }
  /** Where the finished tasks of a level are folded away. */
  | { fold: string; depth: number; count: number; open: boolean }

/** What a book shows, from top to bottom. `opened` holds the levels whose finished tasks are unfolded: a task, or '' for the top. */
export function outline(tasks: Task[], book: string, opened: Set<string>): Row[] {
  const within = Map.groupBy(tasks.filter((t) => t.book === book), (t) => t.parent)
  const count = (id: string): [number, number] =>
    (within.get(id) ?? []).reduce(([all, done], t) => {
      const [a, d] = count(t.id)
      return [all + a + 1, done + d + (t.done ? 1 : 0)]
    }, [0, 0])
  const level = (parent: string | null, depth: number): Row[] => {
    const all = within.get(parent) ?? []
    const show = (t: Task): Row[] => {
      const [inside, finished] = count(t.id)
      return [{ task: t, depth, inside, finished }, ...(t.folded ? [] : level(t.id, depth + 1))]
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
    return { ...t, id, book: books.some((b) => b.id === t.book) ? t.book : books[0].id, parent: t.parent ?? null, folded: t.folded === true, area: AREAS.includes(t.area as never) ? t.area : '' }
  })
  const byId = new Map(all.map((t) => [t.id, t]))
  for (const t of all) if (byId.get(t.parent!)?.book !== t.book) t.parent = null
  const sound = new Set<string>()
  for (const t of all) {
    const path = new Set<string>()
    for (let up: Task | undefined = t; up && !sound.has(up.id); up = byId.get(up.parent!)) {
      path.add(up.id)
      if (path.has(up.parent!)) up.parent = null
    }
    for (const id of path) sound.add(id)
  }
  return all
}

const withInside = (verb: string, title: string, inside: number) => `${verb} “${title}”${inside ? ` and ${inside} inside` : ''}`
/** What ticking a task is about to do, for the undo message. */
export function toggled(task: Task, tasks: Task[]): string {
  if (task.done) return withInside('Reopened', task.title, 0)
  const branch = branchOf(tasks, task.id)
  return withInside('Finished', task.title, tasks.filter((t) => branch.has(t.id) && !t.done).length - 1)
}
export const deleted = (task: Task, tasks: Task[]) => withInside('Deleted', task.title, branchOf(tasks, task.id).size - 1)

/** Tasks finished in each column of a period, and how many of those were finished after their day. One without a date is never late. */
export function finishedIn(tasks: Task[], period: Period): { all: number[]; late: number[] } {
  const done = tasks.filter((t) => t.done)
  return { all: spread(period, done.map((t) => [t.done!, 1])), late: spread(period, done.filter((t) => t.day && t.done! > t.day).map((t) => [t.done!, 1])) }
}
