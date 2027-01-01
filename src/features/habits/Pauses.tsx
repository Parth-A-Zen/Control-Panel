import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { format } from '../../ui/format.ts'
import { DOWN, Icon } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { PageLink } from '../../ui/nav.tsx'
import type { Edit } from './Target.tsx'
import { archive, bringBack, pause, pauseNow, takeUp, type Habit } from './rules.ts'
import { plural } from './words.ts'

const day = (d: string) => format(d, { weekday: 'short', day: 'numeric', month: 'short' })

/** “Paused to Tue 5 Jan” */
export function pauseText(habit: Habit, today: string): string {
  const now = pauseNow(habit, today)
  if (!now) return ''
  return (now.from > today ? `Pause from ${day(now.from)}` : 'Paused') + (now.until ? ` to ${day(now.until)}` : '')
}

/** A button that opens the days of a pause, and more buttons beside it. */
function PauseButton({ name, today, save, children }: { name: string; today: string; save: (from: string, until: string) => void; children?: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [from, setFrom] = useState(today)
  const id = useId()
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    save(from, String(new FormData(e.currentTarget).get('until')))
    setOpen(false)
  }
  return (
    <>
      <Moves when={open} />
      <div className="habit-acts" data-glide>
        <button className="quiet" aria-expanded={open} aria-controls={id} onClick={() => { setFrom(today); setOpen(!open) }}>{name}</button>
        {children}
      </div>
      {open && (
        <form id={id} className="habit-pause" data-glide aria-label={name} onSubmit={submit}>
          <label>From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} required min="2000-01-01" max="9999-12-31" /></label>
          <label>To <input name="until" type="date" min={from} max="9999-12-31" aria-description="Can stay empty" /></label>
          <button>Pause</button>
          <p>Paused days break nothing. Without a last day, it lasts until you take it up again.</p>
        </form>
      )}
    </>
  )
}

/** Pausing one habit, and putting it away. */
export function Away({ habit, today, edit }: { habit: Habit; today: string; edit: Edit }) {
  const name = `“${habit.name}”`
  const put = <button className="quiet" title="Out of the way, with all its days" onClick={() => edit(`Archived ${name}`, (h) => archive(h, today))}>Archive</button>
  const more = <PageLink className="habit-more" href={`/habits#${habit.id}`}>Calendar and note<Icon path="M10 7l5 5-5 5" /></PageLink>
  return pauseNow(habit, today) ? (
    <div className="habit-acts" data-glide>
      <button className="quiet" onClick={() => edit(`Took up ${name}`, (h) => takeUp(h, today))}>Take up again</button>
      {put}{more}
    </div>
  ) : (
    <PauseButton name="Pause" today={today} save={(from, until) => edit(`Paused ${name}`, (h) => pause(h, from, until))}>{put}{more}</PauseButton>
  )
}

/** For all habits together: pausing them, and those that were put away. */
export function AllAway({ habits, today, change }: { habits: Habit[]; today: string; change: (what: string, change: (habits: Habit[]) => Habit[]) => void }) {
  const [open, setOpen] = useState(false)
  const active = habits.filter((h) => !h.archived)
  const away = habits.filter((h) => h.archived)
  const each = (what: string, how: (habit: Habit) => Habit) => change(what, (all) => all.map((h) => (h.archived ? h : how(h))))
  const one = (id: string, what: string, how: (habit: Habit) => Habit) => change(what, (all) => all.map((h) => (h.id === id ? how(h) : h)))
  const old = away.length > 0 && <button className="quiet habit-fold" aria-expanded={open} onClick={() => setOpen(!open)}><Icon path={DOWN} />Archived {away.length}</button>
  return (
    <div className="habit-away" data-glide>
      <Moves when={open} />
      {active.length > 1 ? (
        active.every((h) => pauseNow(h, today))
          ? <div className="habit-acts" data-glide><button className="quiet" onClick={() => each('Took up all habits', (h) => takeUp(h, today))}>Take all up again</button>{old}</div>
          : <PauseButton name="Pause all" today={today} save={(from, until) => each('Paused all habits', (h) => pause(h, from, until))}>{old}</PauseButton>
      ) : old && <div className="habit-acts" data-glide>{old}</div>}
      {open && away.length > 0 && (
        <ul data-glide aria-label="Archived">
          {away.map((h) => (
            <li key={h.id} data-glide>
              <span><PageLink href={`/habits#${h.id}`}>{h.name}</PageLink> <small>{plural(h.done.length, 'day')} kept</small></span>
              <button className="quiet" onClick={() => one(h.id, `Brought back “${h.name}”`, (x) => bringBack(x, today))}>Bring back</button>
              <button className="quiet" aria-label={`Delete ${h.name}`} title="Delete, with all its days" onClick={() => change(`Deleted “${h.name}”`, (all) => all.filter((x) => x.id !== h.id))}><Icon path={BIN} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
export const BIN = 'M5 7h14M10 4h4M7 7l1 13h8l1-13'
