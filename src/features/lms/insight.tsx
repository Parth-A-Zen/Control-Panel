import { total, spread, within, type Insight, type Period } from '../analytics/rules.ts'
import { Columns } from '../analytics/shared.tsx'
import { finishedIn, guessText } from './rules.ts'

/** Lectures finished and the time they took. Archived courses count here, as what was learned stays learned. */
export const lmsInsight: Insight = {
  path: '/lms',
  finished: {
    count: (n) => `${n} ${n === 1 ? 'lecture' : 'lectures'}`,
    list: ({ courses }, period) => finishedIn(courses ?? []).filter((l) => within(period, l.day)),
  },
  read: ({ courses }, period, before) => {
    const finished = finishedIn(courses ?? [])
    if (!finished.length) return null
    const inside = (period: Period) => finished.filter((l) => within(period, l.day))
    const [now, last] = [inside(period), inside(before)]
    const known = finished[0].minutes !== null
    const time = (all: typeof now) => (known ? total(all.map((l) => l.minutes!)) : null)
    const guessed = [...now, ...last].some((l) => l.guessed)
    return {
      top: { label: 'Lectures finished', now: now.length, before: last.length },
      figures: [{ label: 'Time learned', now: time(now), before: time(last), text: (n) => guessText(n, guessed) }],
      charts: now.length ? [<Columns key="finished" name="Lectures finished" period={period} series={[{ name: 'Finished', values: spread(period, now.map((l) => [l.day, 1])) }]} />] : [],
    }
  },
}
