import { memo, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { dateOf, dayKey, monthGrid } from '../../../core/dates.ts'
import { format, longDate } from '../../../ui/format.ts'
import type { Acts, Cal } from '../CalendarPage.tsx'
import { Mark, keyOf } from '../items/ItemMark.tsx'
import type { Item } from '../rules.ts'
import { DayPanel } from './DayPanel.tsx'
import { Chip } from './Timeline.tsx'

export const inMonth = (day: string, step: number) => {
  const d = dateOf(day)
  const last = new Date(d.getFullYear(), d.getMonth() + step + 1, 0)
  return dayKey(new Date(last.getFullYear(), last.getMonth(), Math.min(d.getDate(), last.getDate())))
}

/** The overview: a whole month, with everything on the chosen day beside it. */
export function Month({ cal }: { cal: Cal }) {
  const { day, today, itemsOn, drag, titleInput } = cal
  const month = day.slice(0, 7)
  const grid = useRef<HTMLDivElement>(null)
  /** How many things fit in a day. On a narrow screen only their shapes do. */
  const [fits, setFits] = useState({ rows: 2, tight: false })
  const days = monthGrid(day)

  useLayoutEffect(() => {
    const measure = () => {
      const { clientWidth, clientHeight } = grid.current!.querySelector('.day')!
      const tight = clientWidth < 90
      const rows = tight ? 3 : Math.max(1, Math.floor((clientHeight - 40) / 24))
      setFits((last) => (last.rows === rows && last.tight === tight ? last : { rows, tight }))
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(grid.current!.parentElement!) // stays when the month changes
    return () => watch.disconnect()
  }, [])

  return (
    <>
      <div key={month} className="days" data-order={`0 ${month}`} ref={grid} data-tight={fits.tight}>
        {days.slice(0, 7).map((d) => <span key={d} aria-hidden="true">{format(d, { weekday: 'short' })}</span>)}
        {days.map((d) => (
          <Cell
            key={d} d={d} all={itemsOn(d)} rows={fits.rows} tight={fits.tight} acts={cal.acts} titleInput={titleInput}
            outside={d.slice(0, 7) !== month} isToday={d === today} chosen={d === day} over={drag?.over?.day === d}
            lifted={drag?.item && drag.from === d ? keyOf(drag.item) : ''}
          />
        ))}
      </div>
      <DayPanel cal={cal} items={itemsOn(day)} titleInput={titleInput}>
        <h2><span key={day} data-order={day}><small>{day === today ? 'Today' : format(day, { weekday: 'long' })}</small>{format(day, { day: 'numeric', month: 'long' })}</span></h2>
        <button className="open-day" onClick={() => cal.openDay(day)}>Open in Today</button>
      </DayPanel>
    </>
  )
}

type CellProps = {
  d: string
  all: Item[]
  rows: number
  tight: boolean
  outside: boolean
  isToday: boolean
  chosen: boolean
  over: boolean
  /** The key of what is being dragged out of here, if anything. */
  lifted: string
  acts: Acts
  titleInput: RefObject<HTMLInputElement | null>
}

const Cell = memo(function Cell({ d, all, rows, tight, outside, isToday, chosen, over, lifted, acts, titleInput }: CellProps) {
  const shown = all.length > rows ? all.slice(0, tight ? 1 : rows - 1) : all
  const count = (kind: Item['kind'], one: string, many: string) => {
    const n = all.filter((i) => i.kind === kind && !i.done).length
    return n ? `, ${n} ${n === 1 ? one : many}` : ''
  }
  return (
    <div className="day" data-drop="month" data-day={d} data-outside={outside} data-today={isToday} data-chosen={chosen} data-over={over}>
      <button
        className="day-pick"
        data-pick={d}
        tabIndex={chosen ? 0 : -1}
        aria-pressed={chosen}
        aria-current={isToday ? 'date' : undefined}
        aria-label={longDate(d) + count('goal', 'goal to reach', 'goals to reach') + count('event', 'event', 'events') + count('task', 'to do', 'to do')}
        onClick={(e) => {
          acts.pick(d)
          // Ready to type, except by touch, where the keyboard would cover the day.
          const { pointerType } = e.nativeEvent as PointerEvent
          if (!pointerType || (pointerType === 'mouse' && !all.length)) titleInput.current?.focus({ preventScroll: true })
        }}
      />
      <b>{Number(d.slice(8))}</b>
      {shown.map((i) => tight ? <Mark key={keyOf(i)} kind={i.kind} colour={i.type?.colour} done={i.done} /> : <Chip key={keyOf(i)} data-name={`chip ${d} ${keyOf(i)}`} item={i} lifted={lifted === keyOf(i)} tabIndex={-1} onOpen={acts.open} />)}
      {all.length > shown.length && <small key={`+${all.length - shown.length}`}>{tight ? `+${all.length - shown.length}` : `${all.length - shown.length} more`}</small>}
    </div>
  )
})
