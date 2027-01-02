import { dayKey } from '../../core/dates.ts'
import type { State } from '../../core/state.ts'
import { clockAt, formatter, longDate } from '../../ui/format.ts'
import { itemsOn, show, toMinutes } from '../calendar/rules.ts'

const percent = (minutes: number) => `${(minutes / 1440) * 100}%`

/** The date, and the hours of today with what has a time. Picking an hour starts a task at that time. */
export function DayHead({ state, now, add }: { state: State; now: Date; add: (at: string) => void }) {
  const today = dayKey(now)
  // Tasks also when the calendar hides them, or one added here would not turn up.
  const timed = itemsOn(show(state, 'task', true), today, today).filter((i) => i.start)
  const nameOf = (i: (typeof timed)[number]) => `${clockAt(i.start)} ${i.title}`

  return (
    <header className="day-head">
      <h1><span key={today} data-order={today}>{longDate(today)}</span></h1>
      {timed.length > 0 && <p className="sr-only">{timed.map(nameOf).join(', ')}</p>}
      {/* A mouse and touch shortcut. N does the same job for keyboards and screen readers. */}
      <div className="hours" aria-hidden="true">
        {Array.from({ length: 24 }, (_, h) => {
          const hour = `${String(h).padStart(2, '0')}:00`
          return (
            <button key={h} tabIndex={-1} data-past={h < now.getHours()} title={[...timed.filter((i) => i.start.slice(0, 2) === hour.slice(0, 2)).map(nameOf), `Add a task at ${clockAt(hour)}`].join('\n')} onClick={() => add(hour)}>
              {h % 6 === 0 && <span>{formatter({ hour: 'numeric' }).format(new Date(2000, 0, 1, h))}</span>}
            </button>
          )
        })}
        {timed.map((i) => {
          const from = toMinutes(i.start)
          return i.kind === 'task'
            ? <i key={i.id} className="lamp" data-done={i.done} style={{ left: percent(from) }} />
            : <i key={i.id} className="hours-event" data-colour={i.type?.colour} style={{ left: percent(from), width: percent(toMinutes(i.end) - from) }} />
        })}
        <i className="needle" style={{ left: percent(now.getHours() * 60 + now.getMinutes()) }} />
      </div>
    </header>
  )
}
