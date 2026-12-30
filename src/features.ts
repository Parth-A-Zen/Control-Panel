import { calendar } from './features/calendar/feature.ts'
import { files } from './features/files/feature.ts'
import { finance } from './features/finance/feature.ts'
import { habits } from './features/habits/feature.ts'
import { lms } from './features/lms/feature.ts'
import { tasks } from './features/tasks/feature.ts'
import { today } from './features/today/feature.ts'
import { tools } from './features/tools/feature.ts'
import { skills, tree } from './features/tree/feature.ts'
import { wall } from './features/wall/feature.ts'

/** Every feature that saves something with the rest. What one saved stays in the data when it is taken off this list. */
export const FEATURES = [today, tasks, habits, finance, calendar, files, tools, lms, tree, skills, wall] as const
