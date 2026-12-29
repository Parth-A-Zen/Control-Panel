import type { State } from '../../core/state.ts'
import { swap } from '../tools/rules.ts'

export const PANELS = {
  tasks: 'Tasks',
  calendar: 'Calendar',
  note: 'Scratch note',
  week: 'Next seven days',
} as const
export type PanelId = keyof typeof PANELS
/** The id can be one that only another version knows. Those are kept, and shown nowhere. */
export type Panel = { id: string; on: boolean; wide: boolean }
export type TodayData = { note: string; panels: Panel[] }

/** The panels that can be shown. */
export const knownPanels = (panels: Panel[]) => panels.filter((p): p is Panel & { id: PanelId } => Object.hasOwn(PANELS, p.id))

/** One step among the panels that can be shown. */
export function movePanel(state: State, id: PanelId, step: -1 | 1): State {
  const known = knownPanels(state.panels)
  const from = known.findIndex((p) => p.id === id)
  const other = known[from + step]
  return from < 0 || !other ? state : { ...state, panels: swap(state.panels, known[from], other) }
}
