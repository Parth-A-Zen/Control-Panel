import { total, type Insight } from '../analytics/rules.ts'
import { Columns, Rows } from '../analytics/shared.tsx'
import { timeIn } from './rules.ts'

const NAMED = 5
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })
const hours = (n: number) => `${number.format(n)} h`

/** Where the time in the calendar goes, by the names of the events, as they have nothing else to sort them by. */
export const calendarInsight: Insight = {
  path: '/calendar',
  read: ({ events }, period, before) => {
    if (!events.length) return null
    const [now, last] = [timeIn(events, period), timeIn(events, before)]
    const rows = now.titles.slice(0, NAMED).map((t) => ({ ...t, id: `title ${t.title.toLowerCase()}` }))
    const rest = now.titles.slice(NAMED)
    if (rest.length) rows.push({ id: 'rest', title: `${rest.length} more`, hours: total(rest.map((t) => t.hours)) })
    const most = Math.max(...rows.map((r) => r.hours))
    return {
      top: { label: 'Time in the calendar', now: total(now.hours), before: total(last.hours), text: hours },
      figures: now.allDay || last.allDay ? [{ label: 'All day, not in the hours', now: now.allDay, before: last.allDay }] : [],
      charts: rows.length ? [
        <Columns key="hours" name="Hours" period={period} series={[{ name: 'Hours', values: now.hours }]} text={hours} />,
        <Rows key="titles" name="Where they go" rows={rows.map((r) => ({ id: r.id, name: r.title, text: hours(r.hours), part: r.hours / most }))} />,
      ] : [],
    }
  },
}
