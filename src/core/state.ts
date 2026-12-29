import { isEvent, type Event } from '../features/calendar/rules.ts'
import { isFile, isListed, settleItems, type Folder, type StoredFile } from '../features/files/rules.ts'
import type { Goal } from '../features/goals/rules.ts'
import { isHabit, type Habit } from '../features/habits/rules.ts'
import { settle, type Book, type Task } from '../features/tasks/rules.ts'
import { isTool, settlePins, swap, type Tool } from '../features/tools/rules.ts'
import { dateOf, dayKey } from './dates.ts'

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
/** The id can be one that only another version knows. Those are kept, and shown nowhere. */
export type Panel = { id: string; on: boolean; wide: boolean }
/** The panels that can be shown. */
export const knownPanels = (panels: Panel[]) => panels.filter((p): p is Panel & { id: PanelId } => Object.hasOwn(PANELS, p.id))

export type State = {
  goals: Goal[]
  tasks: Task[]
  /** Never empty. The first takes tasks added on other pages. */
  books: Book[]
  /** The book last looked at, or '' for all of them. */
  openBook: string
  events: Event[]
  habits: Habit[]
  files: StoredFile[]
  folders: Folder[]
  /** Files and folders that were deleted while they may still be there. */
  trash: string[]
  tools: Tool[]
  /** The ids of the tools kept on top, in order. As with panels, some can be unknown here. */
  pinned: string[]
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
  books: [{ id: 'first', name: 'My tasks' }],
  openBook: '',
  events: [],
  habits: [],
  files: [],
  folders: [],
  trash: [],
  tools: [],
  pinned: [],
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

/** One step among the panels that can be shown. */
export function movePanel(state: State, id: PanelId, step: -1 | 1): State {
  const known = knownPanels(state.panels)
  const from = known.findIndex((p) => p.id === id)
  const other = known[from + step]
  return from < 0 || !other ? state : { ...state, panels: swap(state.panels, known[from], other) }
}

/** Reads saved data. Throws if it is damaged, so the caller can keep the original. */
export function parseState(raw: string): State {
  const saved = JSON.parse(raw)
  const s = saved && { leaves: initialState.leaves, growth: initialState.growth, origin: initialState.origin, books: initialState.books, openBook: '', events: initialState.events, habits: initialState.habits, files: initialState.files, folders: initialState.folders, trash: initialState.trash, tools: initialState.tools, pinned: initialState.pinned, ...saved } // added later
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
        (t.day === '' || isDay(t.day)) &&
        /^(([01]\d|2[0-3]):[0-5]\d)?$/.test(t.time) &&
        isDone(t.done),
    ) &&
    Array.isArray(s.books) &&
    s.books.length > 0 &&
    s.books.every((b: Book | null) => b && typeof b.id === 'string' && b.id !== '' && typeof b.name === 'string') &&
    new Set(s.books.map((b: Book) => b.id)).size === s.books.length &&
    Array.isArray(s.events) &&
    s.events.every(isEvent) &&
    Array.isArray(s.habits) &&
    s.habits.every(isHabit) &&
    Array.isArray(s.files) &&
    s.files.every(isFile) &&
    Array.isArray(s.folders) &&
    s.folders.every(isListed) &&
    Array.isArray(s.trash) &&
    s.trash.every((id: unknown) => typeof id === 'string') &&
    Array.isArray(s.tools) &&
    s.tools.every(isTool) &&
    Array.isArray(s.pinned) &&
    typeof s.note === 'string' &&
    Array.isArray(s.panels) &&
    THEMES.includes(s.theme) &&
    LAMPS.includes(s.lamp) &&
    SPACINGS.includes(s.spacing) &&
    LEAVES.includes(s.leaves) &&
    GROWTHS.includes(s.growth) &&
    ORIGINS.includes(s.origin)
  if (!valid) throw new Error('Saved data is damaged')

  // Panels come and go between versions: keep unknown ones for the version that knows them, append new ones.
  const kept = (s.panels as Panel[]).filter((p, i, all) => typeof p?.id === 'string' && all.findIndex((q) => q?.id === p.id) === i)
  const added = initialState.panels.filter((p) => !kept.some((k) => k.id === p.id))
  const openBook = s.books.some((b: Book) => b.id === s.openBook) ? s.openBook : ''
  const listed = new Set([...s.files, ...s.folders].map((f: { id: string }) => f.id))
  const trash = s.trash.filter((id: string) => !listed.has(id)) // what is listed is never removed
  return { ...s, goals, tasks: settle(s.tasks, s.books), openBook, trash, pinned: settlePins(s.pinned), ...settleItems(s.files, s.folders), panels: [...kept, ...added] }
}

/** What goes in the file. Always the same for the same data, so that it can be compared. The files are left out, as the folder itself is the list of those. */
export function stateText(state: State): string {
  const { files, folders, trash, ...rest } = state
  return JSON.stringify(Object.fromEntries(Object.entries(rest).sort(([a], [b]) => (a < b ? -1 : 1))), null, 2)
}
export const BLANK = stateText(initialState)
