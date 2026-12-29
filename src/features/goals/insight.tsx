import { total, within, type Insight } from '../analytics/rules.ts'
import { Rows } from '../analytics/shared.tsx'
import { pace, paceText, reachedIn } from './rules.ts'

/** Where each goal stands. When milestones were added is not recorded, so that is only known for today, and earlier periods show what was reached. */
export const goalsInsight: Insight = {
  path: '/goals',
  finished: {
    count: (n) => `${n} ${n === 1 ? 'milestone' : 'milestones'}`,
    list: ({ goals }, period) => goals.flatMap((g) => g.milestones.filter((m) => m.done && within(period, m.done)).map((m) => ({ day: m.done!, title: m.title }))),
  },
  read: ({ goals }, period, before, today) => {
    if (!goals.length) return null
    const all = goals.map((g) => ({ id: g.id, name: g.title, reached: reachedIn(g, period), pace: pace(g, today) }))
    const top = { label: 'Milestones reached', now: total(all.map((g) => g.reached)), before: total(goals.map((g) => reachedIn(g, before))) }
    if (period.until === today) {
      const going = all.filter((g) => g.pace.state !== 'unplanned')
      const signed = (g: (typeof going)[number]) => (g.pace.state === 'behind' ? -g.pace.gap : g.pace.gap)
      const most = Math.max(1, ...going.map((g) => g.pace.gap))
      const rows = going.sort((a, b) => signed(a) - signed(b)).map((g) => ({ id: g.id, name: g.name, text: paceText(g.pace), part: signed(g) / most }))
      if (rows.length) return { top, charts: [<Rows key="goals" name="Behind or ahead, today" rows={rows} both />] }
    }
    const rows = all.filter((g) => g.reached).sort((a, b) => b.reached - a.reached)
    return { top, charts: rows.length ? [<Rows key="goals" name="Milestones reached" rows={rows.map((g) => ({ id: g.id, name: g.name, text: String(g.reached), part: g.reached / rows[0].reached }))} />] : [] }
  },
}
