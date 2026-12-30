import { calendarInsight } from '../calendar/insight.tsx'
import { filesInsight } from '../files/insight.tsx'
import { financeInsight } from '../finance/insight.tsx'
import { habitsInsight } from '../habits/insight.tsx'
import { lmsInsight } from '../lms/insight.tsx'
import { tasksInsight } from '../tasks/insight.tsx'
import type { Insight } from './rules.ts'

/** The sections of the page, in this order. */
export const INSIGHTS: Insight[] = [tasksInsight, habitsInsight, lmsInsight, financeInsight, calendarInsight, filesInsight]
