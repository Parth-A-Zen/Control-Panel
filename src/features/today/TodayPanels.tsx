import { useLayoutEffect, useRef, useState, type FormEvent, type RefObject } from 'react'
import { addDays, dateOf, dayKey, monthGrid } from '../../core/dates.ts'
import type { State } from '../../core/state.ts'
import { clockAt, format, longDate } from '../../ui/format.ts'
import { Moves } from '../../ui/moves.ts'
import { DayPanel, LeftActs, rescheduled } from '../tasks/TaskParts.tsx'
import { addTask, cancelTask, cancelled, deleteTask, deleted, editTask, leftOver, tasksFor, toggleTask, toggled } from '../tasks/rules.ts'

export type Update = (change: (state: State) => State) => void
/** Makes a change and offers to undo it. */
export type Change = (what: string, change: (state: State) => State) => void
export type View = { state: State; update: Update; day: string; today: string; pick: (day: string) => void }

export function TasksPanel({ state, update, day, today, pick, time, setTime, titleInput, change }: View & {
  time: string
  setTime: (time: string) => void
  titleInput: RefObject<HTMLInputElement | null>
  change: Change
}) {
  const [title, setTitle] = useState('')
  const tasks = tasksFor(state.tasks, day, today)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    update((s) => addTask(s, { id: crypto.randomUUID(), title, day, time }))
    setTitle('')
    setTime('')
    titleInput.current?.focus()
  }

  return (
    <>
      <h2><span key={day} data-order={day}>{day === today ? 'Today' : format(day, { weekday: 'long' })}</span></h2>
      <form className="add" onSubmit={submit}>
        <input ref={titleInput} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="What needs doing?" aria-label="New task" />
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time, optional" />
        <button>Add task</button>
      </form>
      {tasks.length ? (
        <ul key={day} className="tasks" data-order={day}>
          {tasks.map((t) => (
            <li key={t.id} data-name={t.id}>
              <label>
                <input type="checkbox" checked={!!t.done} onChange={() => change(toggled(t, state.tasks), (s) => toggleTask(s, t.id, today))} />
                <span className="title">{t.title}</span>
              </label>
              <span className="when">
                {t.day !== day && `from ${format(t.day, { day: 'numeric', month: 'short' })} `}
                {t.time && clockAt(t.time)}
              </span>
              <button
                className="quiet"
                aria-label={`Delete ${t.title}`}
                onClick={() => change(deleted(t, state.tasks), (s) => deleteTask(s, t.id))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p key={`${day} empty`} className="empty" data-order={day}>Nothing here yet. Add a task above, or pick an hour on the day band to give it a time.</p>
      )}
      {day === today && <LeftOver state={state} today={today} pick={pick} change={change} />}
    </>
  )
}

/** What was not finished on its day, until someone decides what becomes of it. */
function LeftOver({ state, today, pick, change }: Pick<View, 'state' | 'today' | 'pick'> & { change: Change }) {
  const tasks = leftOver(state.tasks, today)
  /** The one whose day is being chosen. */
  const [open, setOpen] = useState('')
  const list = useRef<HTMLUListElement>(null)
  /** Which row gets the focus once the page has changed. */
  const focusNext = useRef(-1)
  useLayoutEffect(() => {
    if (focusNext.current < 0) return
    const ticks = document.querySelectorAll<HTMLElement>('.left [type=checkbox]:not([inert] *)')
    const next = ticks[focusNext.current] ?? [...ticks].at(-1) ?? document.querySelector<HTMLElement>('.tasks [type=checkbox]:not([inert] *)') ?? document.querySelector<HTMLElement>('.add input')
    focusNext.current = -1
    next?.focus()
  })
  const act = (at: number, what: string, how: (state: State) => State) => {
    if (list.current!.querySelector(':focus-visible')) focusNext.current = at
    change(what, how)
  }

  return (
    <>
      <Moves when={open} />
      {tasks.length > 0 && <h2 key="left" className="left-title">Left over</h2>}
      {tasks.length > 0 && (
        <ul key="left list" ref={list} className="tasks left">
          {tasks.map((t, i) => (
            <li key={t.id} data-name={t.id}>
              <label>
                <input type="checkbox" checked={false} onChange={() => act(i, toggled(t, state.tasks), (s) => toggleTask(s, t.id, today))} />
                <span className="title">{t.title}</span>
              </label>
              <span className="when">{format(t.day, { day: 'numeric', month: 'short' })}{t.time && `, ${clockAt(t.time)}`}</span>
              <LeftActs task={t} open={open === t.id} reschedule={() => setOpen(open === t.id ? '' : t.id)} cancel={() => act(i, cancelled(t, state.tasks), (s) => cancelTask(s, t.id, today))} />
              {open === t.id && <DayPanel task={t} today={today} close={() => setOpen('')} pick={pick} save={(when) => act(i, rescheduled(t, when, today), (s) => editTask(s, t.id, when))} />}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

/** `oneWeek` is only the week it is now. */
export function CalendarPanel({ state, day, today, pick, oneWeek }: View & { oneWeek?: boolean }) {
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
  const busy = new Set(state.tasks.filter((t) => !t.done).map((t) => t.day))

  return (
    <>
      <Moves />
      {!oneWeek && <div className="plate-head">
        <h2 aria-live="polite"><span key={month.slice(0, 7)} data-order={month.slice(0, 7)}>{format(month, { month: 'long', year: 'numeric' })}</span></h2>
        <button className="quiet" aria-label="Previous month" onClick={() => turn(-1)}>‹</button>
        <button className="quiet" aria-label="Next month" onClick={() => turn(1)}>›</button>
      </div>}
      <div key={month.slice(0, 7)} className="month" data-order={month.slice(0, 7)}>
        {grid.slice(0, 7).map((d) => (
          <span key={d} aria-hidden="true">{format(d, { weekday: 'narrow' })}</span>
        ))}
        {grid.map((d) => (
          <button
            key={d}
            aria-label={longDate(d) + (busy.has(d) ? ', has open tasks' : '')}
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

export function NotePanel({ state, update }: View) {
  return (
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
  )
}

export function WeekPanel({ state, day, today, pick, days = 7 }: View & { days?: 3 | 7 }) {
  return (
    <>
      <h2>{`Next ${days === 7 ? 'seven' : 'three'} days`}</h2>
      <div className="week" data-days={days}>
        {Array.from({ length: days }, (_, i) => addDays(today, i)).map((d) => {
          const open = tasksFor(state.tasks, d, today).filter((t) => !t.done)
          return (
            <button key={d} aria-pressed={d === day} onClick={() => pick(d)}>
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
}
