import type { CSSProperties } from 'react'
import { format, longDate } from '../../../ui/format.ts'
import type { Cal } from '../CalendarPage.tsx'
import { DayPanel } from './DayPanel.tsx'
import { Timeline } from './Timeline.tsx'

/** For working through one day: its hours at a larger size, its list to tick off, and the rest of its week one step away. */
export function Day({ cal }: { cal: Cal }) {
  const { day, today, pick, week } = cal
  const items = cal.itemsOn(day)
  const tasks = items.filter((i) => i.kind === 'task')
  const done = tasks.filter((i) => i.done).length

  return (
    <>
      <nav key={week[0]} className="week-strip" data-order={`2 ${week[0]}`} aria-label="Days of this week">
        {week.map((d) => (
          <button key={d} data-pick={d} tabIndex={d === day ? 0 : -1} aria-pressed={d === day} aria-current={d === today ? 'date' : undefined} aria-label={longDate(d)} onClick={() => pick(d)}>
            {format(d, { weekday: 'short' })} <b>{Number(d.slice(8))}</b>
          </button>
        ))}
      </nav>
      <Timeline cal={cal} days={[day]} />
      <DayPanel cal={cal} items={items.filter((i) => i.kind !== 'event' || !i.start)} drop="strip" titleInput={cal.titleInput}>
        <h2>To do</h2>
        {tasks.length > 0 && <span className="tally" data-glide><i className="ring" style={{ '--part': done / tasks.length } as CSSProperties} aria-hidden="true" />{done} of {tasks.length}</span>}
      </DayPanel>
    </>
  )
}
