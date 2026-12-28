import { useState } from 'react'
import { dateOf, dayKey, monthGrid, tasksFor, type Task } from '../core/panel.ts'
import { format, longDate } from './format.ts'

/** A whole month at a glance: a diamond for every task. Choosing a day opens it on Today. */
export function Month({ tasks, today, pick }: { tasks: Task[]; today: string; pick: (day: string) => void }) {
  const [month, setMonth] = useState(today)
  const turn = (step: number) => {
    const d = dateOf(month)
    setMonth(dayKey(new Date(d.getFullYear(), d.getMonth() + step, 1)))
  }
  const grid = monthGrid(month)

  return (
    <main className="calendar">
      <header>
        <h1 aria-live="polite">{format(month, { month: 'long', year: 'numeric' })}</h1>
        <button className="quiet" aria-label="Previous month" onClick={() => turn(-1)}>‹</button>
        <button className="quiet" aria-label="Next month" onClick={() => turn(1)}>›</button>
        {month.slice(0, 7) !== today.slice(0, 7) && <button onClick={() => setMonth(today)}>This month</button>}
      </header>
      <div className="days">
        {grid.slice(0, 7).map((d) => <span key={d} aria-hidden="true">{format(d, { weekday: 'short' })}</span>)}
        {grid.map((d) => {
          const all = tasksFor(tasks, d, today)
          const open = all.filter((t) => !t.done).length
          return (
            <button key={d} data-outside={d.slice(0, 7) !== month.slice(0, 7)} aria-current={d === today ? 'date' : undefined} aria-label={longDate(d) + (open ? `, ${open} to do` : '')} onClick={() => pick(d)}>
              <b>{Number(d.slice(8))}{all.length > 2 && <small>+{all.length - 2}</small>}</b>
              <span className="day-tasks">
                {all.slice(0, 2).map((t) => <span key={t.id} data-done={!!t.done}><i /><em>{t.title}</em></span>)}
              </span>
            </button>
          )
        })}
      </div>
    </main>
  )
}
