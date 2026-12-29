import { total, within, type Insight } from '../analytics/rules.ts'
import { Columns } from '../analytics/shared.tsx'
import { finishedIn, isFinished } from './rules.ts'

/** How much got done, and how much of it after its day. */
export const tasksInsight: Insight = {
  path: '/tasks',
  finished: {
    count: (n) => `${n} ${n === 1 ? 'task' : 'tasks'}`,
    list: ({ tasks }, period) => tasks.filter((t) => isFinished(t) && within(period, t.done!)).map((t) => ({ day: t.done!, title: t.title })),
  },
  read: ({ tasks }, period, before) => {
    if (!tasks.some(isFinished)) return null
    const [now, last] = [finishedIn(tasks, period), finishedIn(tasks, before)]
    const all = total(now.all)
    return {
      top: { label: 'Tasks finished', now: all, before: total(last.all) },
      figures: [{ label: 'Finished late', now: total(now.late), before: total(last.late) }],
      charts: all ? [<Columns key="finished" name="Tasks finished" period={period} series={[{ name: 'On time or without a date', values: now.all.map((n, i) => n - now.late[i]) }, { name: 'Late', values: now.late, low: true }]} />] : [],
    }
  },
}
