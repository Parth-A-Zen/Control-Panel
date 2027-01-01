import { within, type Insight, type Period } from '../analytics/rules.ts'
import { Rows } from '../analytics/shared.tsx'
import { keptIn, marksNow } from './rules.ts'

const percent = (share: number) => `${Math.round(share * 100)}%`

/** Which habits hold. */
export const habitsInsight: Insight = {
  path: '/habits',
  finished: {
    count: (n) => `${n} ${n === 1 ? 'habit' : 'habits'}`,
    list: ({ habits }, period) => habits.flatMap((h) => h.done.filter((day) => within(period, day)).map((day) => ({ day, title: h.name }))),
  },
  read: ({ habits }, period, before, today) => {
    if (!habits.length) return null
    const count = (period: Period) => {
      const all = habits.map((h) => ({ ...keptIn(marksNow(h, today), period, today), id: h.id, name: h.name })).filter((h) => h.kept + h.missed)
      const [kept, missed] = [all.reduce((sum, h) => sum + h.kept, 0), all.reduce((sum, h) => sum + h.missed, 0)]
      return { all, share: all.length ? kept / (kept + missed) : null, longest: all.length ? Math.max(...all.map((h) => h.longest)) : null }
    }
    const [now, last] = [count(period), count(before)]
    const rows = now.all.map((h) => ({ ...h, share: h.kept / (h.kept + h.missed) })).sort((a, b) => b.share - a.share || b.longest - a.longest)
    return {
      top: { label: 'Habits kept', now: now.share, before: last.share, text: percent },
      figures: [{ label: 'Longest run', now: now.longest, before: last.longest }],
      charts: rows.length ? [<Rows key="kept" name="Days kept" rows={rows.map((h) => ({ id: h.id, name: h.name, note: h.longest > 1 ? `${h.longest} in a row` : '', text: percent(h.share), part: h.share }))} />] : [],
    }
  },
}
