import type { RefObject } from 'react'
import { PANELS, knownPanels } from '../../core/state.ts'
import { clockAt, longDate } from '../../ui/format.ts'
import { tasksFor } from '../tasks/rules.ts'
import { CalendarPanel, NotePanel, TasksPanel, WeekPanel, type Change, type View } from './TodayPanels.tsx'

const percent = (hours: number, minutes: number) => `${((hours * 60 + minutes) / 1440) * 100}%`

type Props = View & {
  now: Date
  /** The time in the field for a new task, which the hours above it fill in. */
  time: string
  setTime: (time: string) => void
  titleInput: RefObject<HTMLInputElement | null>
  change: Change
}

/** One day: its hours along the top, and the panels chosen in Settings below. */
export function Today({ now, time, setTime, titleInput, change, ...view }: Props) {
  const { state, day, today, pick } = view
  const timed = tasksFor(state.tasks, day, today).filter((t) => t.time)
  const shown = knownPanels(state.panels).filter((p) => p.on)

  const content = {
    tasks: <TasksPanel {...view} time={time} setTime={setTime} titleInput={titleInput} change={change} />,
    calendar: <CalendarPanel {...view} />,
    note: <NotePanel {...view} />,
    week: <WeekPanel {...view} />,
  }

  return (
    <>
      <header className="band">
        <h1><span key={day} data-order={day}>{longDate(day)}</span></h1>
        {day !== today && <button onClick={() => pick(today)}>Back to today</button>}
        {/* A mouse and touch shortcut. The time field in Tasks does the same job for keyboards and screen readers. */}
        <div className="hours" aria-hidden="true">
          {Array.from({ length: 24 }, (_, h) => {
            const hour = `${String(h).padStart(2, '0')}:00`
            return (
              <button
                key={h}
                tabIndex={-1}
                title={`Add a task at ${clockAt(hour)}`}
                data-past={day < today || (day === today && h < now.getHours())}
                disabled={!state.panels.some((p) => p.id === 'tasks' && p.on)}
                onClick={() => {
                  setTime(hour)
                  titleInput.current?.focus()
                }}
              >
                {h % 6 === 0 && <span>{new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' })}</span>}
              </button>
            )
          })}
          {timed.map((t) => {
            const [h, m] = t.time.split(':').map(Number)
            return <i key={t.id} className="lamp" data-done={!!t.done} style={{ left: percent(h, m) }} />
          })}
          {day === today && <i className="needle" style={{ left: percent(now.getHours(), now.getMinutes()) }} />}
        </div>
      </header>

      <main className="board">
        {shown.map((p) => (
          <section key={p.id} className="plate" data-wide={p.wide} aria-label={PANELS[p.id]}>
            {content[p.id]}
          </section>
        ))}
        {!shown.length && <p className="empty">Every panel is switched off. Open Settings to bring some back.</p>}
      </main>
    </>
  )
}
