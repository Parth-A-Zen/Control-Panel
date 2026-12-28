import type { Goal } from './goals.ts'

export const PANELS = {
  tasks: 'Tasks',
  calendar: 'Calendar',
  note: 'Scratch note',
  week: 'Next seven days',
} as const
export const THEMES = ['night', 'day'] as const
export const LAMPS = ['amber', 'coral', 'sky', 'violet'] as const
export const SPACINGS = ['roomy', 'compact'] as const
export const LEAVES = ['none', 'few', 'many'] as const
export const GROWTHS = ['still', 'quick', 'slow'] as const
export const ORIGINS = ['top-left', 'top', 'top-right', 'left', 'right', 'bottom-left', 'bottom', 'bottom-right'] as const

export type PanelId = keyof typeof PANELS
export type Panel = { id: PanelId; on: boolean; wide: boolean }
/** `day` and `done` are local dates (YYYY-MM-DD). `time` is HH:MM, or '' for any time. */
export type Task = { id: string; title: string; day: string; time: string; done: string | null }
export type State = {
  goals: Goal[]
  tasks: Task[]
  note: string
  panels: Panel[]
  theme: (typeof THEMES)[number]
  lamp: (typeof LAMPS)[number]
  spacing: (typeof SPACINGS)[number]
  /** How the tree looks, and how it grows when opened. */
  leaves: (typeof LEAVES)[number]
  growth: (typeof GROWTHS)[number]
  origin: (typeof ORIGINS)[number]
}

/** Where on the screen the tree starts, from 0 to 1 across and down. */
export const originAt = (origin: State['origin']) => ({
  x: origin.endsWith('left') ? 0 : origin.endsWith('right') ? 1 : 0.5,
  y: origin.startsWith('top') ? 0 : origin.startsWith('bottom') ? 1 : 0.5,
})

export const initialState: State = {
  goals: [],
  tasks: [],
  note: '',
  panels: [
    { id: 'tasks', on: true, wide: true },
    { id: 'calendar', on: true, wide: false },
    { id: 'note', on: false, wide: false },
    { id: 'week', on: false, wide: true },
  ],
  theme: 'night',
  lamp: 'amber',
  spacing: 'roomy',
  leaves: 'few',
  growth: 'quick',
  origin: 'bottom-left',
}

export function dayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function dateOf(day: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(day: string, count: number): string {
  const date = dateOf(day)
  date.setDate(date.getDate() + count)
  return dayKey(date)
}

/** Six Monday-first weeks covering the month that contains `day`. */
export function monthGrid(day: string): string[] {
  const first = `${day.slice(0, 8)}01`
  const start = addDays(first, -((dateOf(first).getDay() + 6) % 7))
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
}

/** Tasks for a day. Today also carries over unfinished tasks from earlier days. */
export function tasksFor(tasks: Task[], day: string, today: string): Task[] {
  return tasks
    .filter((t) => t.day === day || (day === today && t.day < today && (!t.done || t.done === today)))
    .sort((a, b) => (a.time || '99').localeCompare(b.time || '99'))
}

export function addTask(state: State, task: Omit<Task, 'done'>): State {
  const title = task.title.trim()
  return title ? { ...state, tasks: [...state.tasks, { ...task, title, done: null }] } : state
}

export function toggleTask(state: State, id: string, today: string): State {
  return { ...state, tasks: state.tasks.map((t) => (t.id === id ? { ...t, done: t.done ? null : today } : t)) }
}

export function movePanel(state: State, id: PanelId, step: -1 | 1): State {
  const from = state.panels.findIndex((p) => p.id === id)
  const to = from + step
  if (to < 0 || to >= state.panels.length) return state
  const panels = [...state.panels]
  ;[panels[from], panels[to]] = [panels[to], panels[from]]
  return { ...state, panels }
}

/** Reads saved data. Throws if it is damaged, so the caller can keep the original. */
export function parseState(raw: string): State {
  const saved = JSON.parse(raw)
  const s = saved && { leaves: initialState.leaves, growth: initialState.growth, origin: initialState.origin, ...saved } // added later
  const goals = s?.goals ?? [] // added after the first version
  if (s?.theme === 'auto') s.theme = 'night' // an option in the first version
  const isDay = (v: unknown) => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && dayKey(dateOf(v)) === v
  const isDone = (v: unknown) => v === null || isDay(v)
  const valid =
    Array.isArray(goals) &&
    goals.every(
      (g: Goal | null) =>
        g &&
        typeof g.id === 'string' &&
        typeof g.title === 'string' &&
        isDay(g.start) &&
        isDay(g.target) &&
        g.target > g.start &&
        Array.isArray(g.milestones) &&
        g.milestones.every((m) => m && typeof m.id === 'string' && typeof m.title === 'string' && isDone(m.done)),
    ) &&
    Array.isArray(s?.tasks) &&
    s.tasks.every(
      (t: Task | null) =>
        t &&
        typeof t.id === 'string' &&
        typeof t.title === 'string' &&
        isDay(t.day) &&
        /^(([01]\d|2[0-3]):[0-5]\d)?$/.test(t.time) &&
        isDone(t.done),
    ) &&
    typeof s.note === 'string' &&
    Array.isArray(s.panels) &&
    THEMES.includes(s.theme) &&
    LAMPS.includes(s.lamp) &&
    SPACINGS.includes(s.spacing) &&
    LEAVES.includes(s.leaves) &&
    GROWTHS.includes(s.growth) &&
    ORIGINS.includes(s.origin)
  if (!valid) throw new Error('Saved data is damaged')

  // Panels come and go between versions: drop unknown ones, append new ones.
  const known = (s.panels as Panel[]).filter((p, i, all) => p && Object.hasOwn(PANELS, p.id) && all.findIndex((q) => q?.id === p.id) === i)
  const added = initialState.panels.filter((p) => !known.some((k) => k.id === p.id))
  return { ...s, goals, panels: [...known, ...added] }
}
