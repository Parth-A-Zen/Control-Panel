import { addDays } from '../../core/dates.ts'
import { SmallMonth } from '../../ui/SmallMonth.tsx'
import { format } from '../../ui/format.ts'
import type { Widget } from '../home/widget.ts'
import { tasksFor } from '../tasks/rules.ts'

export const week: Widget = {
  id: 'week',
  name: 'Coming days',
  icon: 'M4 5h4v14H4zM10 5h4v14h-4zM16 5h4v14h-4z',
  sizes: [[4, 2], [2, 2]],
  first: true,
  draw: ({ state, today, openDay }, { w }) => {
    const days = w === 4 ? 7 : 3
    return (
      <>
        <h2>{`Next ${days === 7 ? 'seven' : 'three'} days`}</h2>
        <div className="week" data-days={days}>
          {Array.from({ length: days }, (_, i) => addDays(today, i)).map((d) => {
            const open = tasksFor(state.tasks, d, today).filter((t) => !t.done)
            return (
              <button key={d} aria-current={d === today ? 'date' : undefined} onClick={() => openDay(d)}>
                <span className="week-day">
                  {format(d, { weekday: 'short' })} <b>{Number(d.slice(8))}</b>
                </span>
                {open.slice(0, 3).map((t) => <span key={t.id} className="week-task">{t.title}</span>)}
                {open.length > 3 && <span>{open.length - 3} more</span>}
                {!open.length && <span className="empty">Free</span>}
              </button>
            )
          })}
        </div>
      </>
    )
  },
}

export const month: Widget = {
  id: 'month',
  name: 'Month',
  icon: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  sizes: [[2, 3], [2, 1]],
  draw: ({ state, today, openDay }, { h }) => (
    <SmallMonth day={today} today={today} pick={openDay} busy={new Set(state.tasks.filter((t) => !t.done).map((t) => t.day))} what="open tasks" oneWeek={h === 1} />
  ),
}

export const note: Widget = {
  id: 'note',
  name: 'Scratch note',
  icon: 'M5 4h14v11l-5 5H5zM14 20v-5h5',
  sizes: [[2, 2], [2, 3], [4, 2]],
  draw: ({ state, update }) => (
    <>
      <h2 id="note-title">Scratch note</h2>
      <div className="note">
        <textarea
          aria-labelledby="note-title"
          value={state.note}
          onChange={(e) => update((s) => ({ ...s, note: e.target.value }))}
          placeholder="Write anything down. It saves as you type."
        />
      </div>
    </>
  ),
}
