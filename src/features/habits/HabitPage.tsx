import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { addDays, dateOf, dayKey, dayNumber, monthGrid } from '../../core/dates.ts'
import { format, longDate } from '../../ui/format.ts'
import { Icon } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { PageLink } from '../../ui/nav.tsx'
import { walk } from '../analytics/shared.tsx'
import { pauseText } from './Pauses.tsx'
import { Times } from './Reminders.tsx'
import { Amount, type Edit } from './Target.tsx'
import { amountOf, bringBack, keptIn, marksNow, press, runOf, setAmount, targetOn, type Habit, type Mark } from './rules.ts'
import { amountText, plural, pressText } from './words.ts'

const SAY = { kept: 'kept', missed: 'not kept', rest: 'day of rest', open: 'still open', free: 'still open' }

/** One habit: every day of it, how it goes, and a note. */
export function HabitPage({ habit, today, edit }: { habit: Habit; today: string; edit: Edit }) {
  const marks = marksNow(habit, today)
  const { kept, missed, longest } = keptIn(marks, { from: addDays(today, 1 - marks.length), until: today }, today)
  const share = kept + missed ? `${Math.round((kept / (kept + missed)) * 100)}%` : '–'
  const figures = [['In a row', plural(runOf(marks), 'day')], ['Best', plural(longest, 'day')], ['Kept', share], ['In all', plural(kept, 'day')]]
  const paused = pauseText(habit, today)
  return (
    <>
      <PageLink className="habit-back" href="/habits"><Icon path="M14.500 6l-6 6 6 6" />Habits</PageLink>
      <header>
        <h1 tabIndex={-1}><span key={habit.name} data-glide>{habit.name}</span></h1>
        {habit.archived && <button data-glide onClick={() => edit(`Brought back “${habit.name}”`, (h) => bringBack(h, today))}>Bring back</button>}
      </header>
      <section className="plate" aria-label="Days">
        <dl className="streak-more">
          {figures.map(([name, text]) => <div key={name}><dt>{name}</dt><dd key={text} data-glide>{text}</dd></div>)}
        </dl>
        {(habit.archived || paused) && <p key={paused} className="empty" data-glide>{habit.archived ? 'Archived' : paused}</p>}
        <Month habit={habit} marks={marks} today={today} edit={edit} />
      </section>
      <section className="plate" aria-label="Note">
        <h2>Note</h2>
        <Note habit={habit} edit={edit} />
      </section>
      <section className="plate" aria-label="Reminders">
        <h2>Reminders</h2>
        <Times habit={habit} edit={edit} />
      </section>
    </>
  )
}

function Month({ habit, marks, today, edit }: { habit: Habit; marks: Mark[]; today: string; edit: Edit }) {
  const [first, setFirst] = useState(`${today.slice(0, 8)}01`)
  /** The day whose amount can be typed. */
  const [picked, setPicked] = useState('')
  const turn = (by: number) => {
    const d = dateOf(first)
    setFirst(dayKey(new Date(d.getFullYear(), d.getMonth() + by, 1)))
    setPicked('')
  }
  const month = first.slice(0, 7)
  const current = month === today.slice(0, 7)
  const stop = picked || (current ? today : addDays(dayKey(new Date(dateOf(first).getFullYear(), dateOf(first).getMonth() + 1, 1)), -1))
  const agoOf = (day: string) => dayNumber(today) - dayNumber(day)
  return (
    <>
      <Moves when={first + picked} />
      <div className="plate-head">
        <h2 aria-live="polite"><span key={month} data-order={month}>{format(first, { month: 'long', year: 'numeric' })}</span></h2>
        <button className="quiet" aria-label="Previous month" onClick={() => turn(-1)}>‹</button>
        <button className="quiet" aria-label="Next month" aria-disabled={current} onClick={() => current || turn(1)}>›</button>
      </div>
      {/* Always six weeks, so that nothing below moves as the month turns. */}
      <div key={month} className="habit-month" data-order={month} data-whole role="group" aria-label={format(first, { month: 'long', year: 'numeric' })} onKeyDown={(e) => walk(e, 7)}>
        {monthGrid(first).map((day, i) => {
          const name = i < 7 && <span aria-hidden="true">{format(day, { weekday: 'narrow' })}</span>
          if (day.slice(0, 7) !== month) return <div key={day}>{name}</div>
          const mark = marks[agoOf(day)] ?? 'rest'
          const goal = targetOn(habit, day).amount?.goal
          return (
            <div key={day}>
              {name}
              <button
                data-mark={mark}
                data-today={day === today}
                disabled={day > today}
                tabIndex={day === stop ? 0 : -1}
                aria-pressed={goal ? day === picked : mark === 'kept'}
                aria-label={`${longDate(day)}, ${goal ? `${amountText(habit, day)}, ` : ''}${day > today ? 'to come' : targetOn(habit, day).avoid && mark === 'missed' ? 'slipped' : SAY[mark]}`}
                style={goal && mark !== 'kept' ? { '--part': Math.min(1, amountOf(habit, day) / goal) } as CSSProperties : undefined}
                onClick={() => (goal ? setPicked(day === picked ? '' : day) : edit(pressText(habit, day, today), (h) => press(h, day, today)))}
              >
                {Number(day.slice(8))}
              </button>
            </div>
          )
        })}
      </div>
      {picked && (
        <p key={picked} className="habit-note" data-glide>
          {longDate(picked)}
          <Amount value={amountOf(habit, picked)} label={`Amount on ${longDate(picked)}`} zero save={(n) => edit(`“${habit.name}” on ${format(picked, { day: 'numeric', month: 'long' })}: ${amountText(setAmount(habit, picked, n, today), picked)}`, (h) => setAmount(h, picked, n, today))} />
          <span>{amountText(habit, picked).replace(/^\S+ /, '')}</span>
        </p>
      )}
    </>
  )
}

/** Saved when it is left, and when the page is hidden or closed. */
function Note({ habit, edit }: { habit: Habit; edit: Edit }) {
  /** What was typed since it was last saved. */
  const [draft, setDraft] = useState<string | null>(null)
  const save = () => {
    if (draft === null || draft.trim() === (habit.note ?? '')) return
    const note = draft.trim()
    edit(`Changed the note of “${habit.name}”`, ({ note: _, ...h }) => ({ ...h, ...(note && { note }) }))
  }
  const latest = useRef(save)
  latest.current = save
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') latest.current()
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      latest.current() // the browser's own back button does not take the focus first
    }
  }, [])
  return (
    <div className="note">
      <textarea
        aria-label="Note"
        placeholder="Why, or how"
        maxLength={5000}
        value={draft ?? habit.note ?? ''}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          save()
          setDraft(null)
        }}
      />
    </div>
  )
}
