import type { Widget } from './features/home/widget.ts'
import { goals, next } from './features/goals/widget.tsx'
import { habits } from './features/habits/widget.tsx'
import { tasks } from './features/tasks/widget.tsx'
import { month, note, week } from './features/today/widget.tsx'
import { tools } from './features/tools/widget.tsx'

/** Every widget Home can show. The ones that are there from the start keep this order. */
export const WIDGETS: readonly Widget[] = [goals, tasks, week, next, habits, month, note, tools]
