import { useState } from 'react'
import { dateOf, dayKey, monthGrid } from '../core/dates.ts'
import { format, longDate } from './format.ts'
import { Moves } from './moves.ts'

type Props = {
  /** The chosen one. Its month comes into view when it changes. */
  day: string
  today: string
  pick: (day: string) => void
  /** Days that get a dot. */
  busy: ReadonlySet<string>
  /** What a dot stands for, in words. */
  what: string
  /** Only the week it is now. */
  oneWeek?: boolean
  /** Marks the week of the chosen day. */
  week?: boolean
}

/** A small calendar to pick a day from. */
export function SmallMonth({ day, today, pick, busy, what, oneWeek, week }: Props) {
  const [month, setMonth] = useState(day)
  const [last, setLast] = useState(day)
  if (last !== day) {
    setLast(day)
    setMonth(day)
  }
  const turn = (step: number) => {
    const d = dateOf(month)
    setMonth(dayKey(new Date(d.getFullYear(), d.getMonth() + step, 1)))
  }
  const all = monthGrid(oneWeek ? today : month)
  const monday = Math.floor(all.indexOf(today) / 7) * 7
  const grid = oneWeek ? all.slice(monday, monday + 7) : all

  return (
    <>
      <Moves />
      {!oneWeek && <div className="plate-head">
        <h2 aria-live="polite"><span key={month.slice(0, 7)} data-order={month.slice(0, 7)}>{format(month, { month: 'long', year: 'numeric' })}</span></h2>
        <button className="quiet" aria-label="Previous month" onClick={() => turn(-1)}>‹</button>
        <button className="quiet" aria-label="Next month" onClick={() => turn(1)}>›</button>
      </div>}
      <div key={month.slice(0, 7)} className="month" data-order={month.slice(0, 7)} data-week={week}>
        {week && all.includes(day) && <i className="month-week" data-glide style={{ gridRow: `${Math.floor(all.indexOf(day) / 7) + 2} / span 1` }} aria-hidden="true" />}
        {grid.slice(0, 7).map((d) => (
          <span key={d} aria-hidden="true">{format(d, { weekday: 'narrow' })}</span>
        ))}
        {grid.map((d) => (
          <button
            key={d}
            aria-label={longDate(d) + (busy.has(d) ? `, has ${what}` : '')}
            aria-pressed={d === day}
            aria-current={d === today ? 'date' : undefined}
            data-outside={!oneWeek && d.slice(0, 7) !== month.slice(0, 7)}
            data-busy={busy.has(d)}
            onClick={() => pick(d)}
          >
            {Number(d.slice(8))}
          </button>
        ))}
      </div>
    </>
  )
}
