import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from 'react'
import { addDays, dateOf } from '../../core/dates.ts'
import type { State } from '../../core/state.ts'
import { format, longDate } from '../../ui/format.ts'
import { Icon } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { PageLink } from '../../ui/nav.tsx'
import {
  addHabit, amountOf, changeHabit, linksOf, marksNow, moveHabit, press, runOf, setAmount, shareOf, slip, streakMarks, targetOf, targetOn,
  type Habit, type Mark,
} from './rules.ts'
import { HabitPage } from './HabitPage.tsx'
import { AllAway, Away, BIN, pauseText } from './Pauses.tsx'
import { Streak } from './Streak.tsx'
import { Amount, Target, type Edit } from './Target.tsx'
import { amountText, pressText, slipText, timesText } from './words.ts'
import './habits.css'

/** Makes a change and offers to undo it. */
type Change = (what: string, change: (habits: Habit[]) => Habit[]) => void

export const CHECK = 'M5 12.500l4.500 4.500L19 7.500'
export const FLAME = 'M12 3c.8 3.600 5.500 5.600 5.500 11a5.500 5.500 0 01-11 0c0-2 .9-3.700 2.200-4.800.2 1.500.8 2.400 1.800 2.700C10.200 8.500 10.500 5.400 12 3z'
/** Days ago, as they are on screen. */
const SEVEN = [6, 5, 4, 3, 2, 1, 0]
const WEEKS = 26
/** Weeks too many for a phone. */
const EARLY = 10

type Props = { habits: Habit[]; today: string; change: (what: string, change: (state: State) => State) => void }
const here = () => location.hash.slice(1)

/** All habits, or one of them. The part of the address after the # says which, so Back and reloading work. */
export function Habits({ habits, today, change: changeState }: Props) {
  const [id, setId] = useState(here)
  const main = useRef<HTMLElement>(null)
  const shown = useRef(id)
  useEffect(() => {
    const onMove = () => setId(here())
    addEventListener('popstate', onMove)
    return () => removeEventListener('popstate', onMove)
  }, [])
  // The link that was followed is gone, so carry on from the heading of what replaced it.
  useEffect(() => {
    if (shown.current !== id) main.current!.querySelector<HTMLElement>('h1:not([inert])')?.focus({ preventScroll: true })
    shown.current = id
  }, [id])
  const change: Change = (what, edit) => changeState(what, (s) => ({ ...s, habits: edit(s.habits) }))
  const habit = habits.find((h) => h.id === id)
  return (
    <main ref={main} key={id} className="habits" data-order={id ? 1 : 0}>
      <Moves />
      {!id ? <All habits={habits} today={today} change={change} />
        : habit ? <HabitPage habit={habit} today={today} edit={(what, how) => change(what, (s) => changeHabit(s, id, how))} />
        : (
          <>
            <PageLink className="habit-back" href="/habits"><Icon path="M14.500 6l-6 6 6 6" />Habits</PageLink>
            <h1 tabIndex={-1}>This habit is not here</h1>
          </>
        )}
    </main>
  )
}

function All({ habits, today, change }: { habits: Habit[]; today: string; change: Change }) {
  /** The habit being edited. */
  const [open, setOpen] = useState<string | null>(null)
  /** What gets the focus once the page has changed: a habit, or '' for the field at the top. */
  const focusNext = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (focusNext.current === null) return
    document.getElementById(focusNext.current ? `habit-${focusNext.current}` : 'new-habit')?.focus()
    focusNext.current = null
  })
  const all = habits.map((h) => marksNow(h, today))
  const active = habits.filter((h) => !h.archived)
  const share = shareOf(all, 0)

  return (
    <>
      <header>
        <h1 tabIndex={-1}>Habits</h1>
        {habits.length > 0 && (
          <div className="habit-ring" data-glide role="img" aria-label={share === null ? 'Nothing for today' : `${Math.round(share * 100)}% of today kept`} style={{ '--part': share ?? 0 } as CSSProperties}>
            <Icon path={CHECK} shown={share === 1} />
          </div>
        )}
      </header>
      {habits.length > 0 && <Streak all={habits.map((h) => streakMarks(h, today))} today={today} />}
      <AddHabit add={(name) => change(`Added “${name}”`, (s) => addHabit(s, { id: crypto.randomUUID(), name }, today))} />

      {habits.length ? (
        <>
          <section className="plate" aria-label="Last seven days">
            {active.length > 0 && <div className="habit-days" aria-hidden="true">
              {SEVEN.map((ago) => <span key={ago} data-today={!ago}>{format(addDays(today, -ago), { weekday: 'narrow' })}</span>)}
            </div>}
            <ul>
              {active.map((h, i) => (
                <Row
                  key={h.id}
                  habit={h}
                  marks={marksNow(h, today)}
                  today={today}
                  open={open === h.id}
                  toggle={() => setOpen(open === h.id ? null : h.id)}
                  close={() => {
                    focusNext.current = h.id
                    setOpen(null)
                  }}
                  first={i === 0}
                  last={i === active.length - 1}
                  change={change}
                  remove={() => {
                    focusNext.current = (active[i + 1] ?? active[i - 1])?.id ?? ''
                    change(`Deleted “${h.name}”`, (s) => s.filter((x) => x.id !== h.id))
                  }}
                />
              ))}
            </ul>
            <AllAway habits={habits} today={today} change={change} />
          </section>
          <Weeks all={all} today={today} />
        </>
      ) : (
        <label className="start" htmlFor="new-habit">
          Start small
        </label>
      )}
    </>
  )
}

function AddHabit({ add }: { add: (name: string) => void }) {
  const [name, setName] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    add(name.trim())
    setName('')
  }
  return (
    <form className="add" onSubmit={submit}>
      <input id="new-habit" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required placeholder="A new habit" aria-label="New habit" />
      <button>Add habit</button>
    </form>
  )
}

type RowProps = {
  habit: Habit
  marks: Mark[]
  today: string
  open: boolean
  toggle: () => void
  close: () => void
  first: boolean
  last: boolean
  change: Change
  remove: () => void
}

function Row({ habit, marks, today, open, toggle, close, first, last, change, remove }: RowProps) {
  const days = useRef<HTMLDivElement>(null)
  const run = runOf(marks)
  const links = linksOf(marks)
  const edit: Edit = (what, how) => change(what, (s) => changeHabit(s, habit.id, how))
  const { amount, avoid } = targetOf(habit)
  const slipped = !!avoid && !!habit.slips?.includes(today)
  const canSlip = slipped || (!!avoid && marks[0] !== 'rest')
  const times = timesText(habit, marks, today)
  const paused = pauseText(habit, today)
  // Tab stops only at today, and the arrow keys go to the days before it.
  const walk = (e: KeyboardEvent) => {
    const next = { ArrowLeft: 'previousElementSibling', ArrowRight: 'nextElementSibling' }[e.key] as 'nextElementSibling' | undefined
    if (!next) return
    e.preventDefault()
    ;(document.activeElement?.[next] as HTMLElement | null)?.focus()
  }

  return (
    <li className="habit" data-glide>
      <div className="habit-head">
        <button id={`habit-${habit.id}`} className="habit-name" aria-expanded={open} aria-description="Edit" onClick={toggle}>
          <span key={habit.name} data-glide>{habit.name}</span><Icon path="M7 10l5 5 5-5" />
        </button>
        {(amount || times || paused || canSlip) && (
          <p className="habit-note" data-glide>
            {amount && (
              <span key="amount" data-glide>
                <Amount
                  value={amountOf(habit, today)}
                  label={`${habit.name} today`}
                  zero
                  save={(n) => edit(`“${habit.name}”: ${amountText(setAmount(habit, today, n, today), today)}`, (h) => setAmount(h, today, n, today))}
                  after={() => days.current!.querySelector<HTMLElement>('[data-today="true"]')!.focus()}
                />
                <span key={amountText(habit, today).replace(/^\S+ /, '')} data-glide>of {amount.goal} {amount.unit}</span>
              </span>
            )}
            {canSlip && (
              <button key="slip" className="quiet" data-glide aria-pressed={slipped} aria-label={`${habit.name}, I slipped today`} onClick={() => (slipped ? edit(pressText(habit, today, today), (h) => press(h, today, today)) : edit(slipText(habit), (h) => slip(h, today)))}>I slipped</button>
            )}
            {times && <span key={times} data-glide>{times}</span>}
            {paused && <span key={paused} data-glide>{paused}</span>}
          </p>
        )}
      </div>
      {open && <Editor habit={habit} today={today} edit={edit} close={close} first={first} last={last} change={change} remove={remove} />}
      <div ref={days} className="habit-week" role="toolbar" aria-label={`${habit.name}, last seven days`} onKeyDown={walk}>
        {SEVEN.map((ago) => {
          const mark = marks[ago] ?? 'rest'
          const day = addDays(today, -ago)
          const target = targetOn(habit, day)
          const goal = target.amount?.goal
          const text = target.avoid && mark === 'missed' ? ', slipped' : goal ? `, ${amountText(habit, day)}` : mark === 'rest' ? ', day of rest' : ''
          return (
            <button key={ago} tabIndex={ago ? -1 : 0} data-mark={mark} data-link={links[ago] ?? false} data-today={!ago} aria-pressed={mark === 'kept'} aria-label={`${ago ? longDate(day) : 'Today'}${text}`} onClick={() => edit(pressText(habit, day, today), (h) => press(h, day, today))}>
              <i style={goal && mark !== 'kept' ? { '--part': Math.min(1, amountOf(habit, day) / goal) } as CSSProperties : undefined} />
            </button>
          )
        })}
      </div>
      <span className="habit-run" data-shown={run > 0} role="img" aria-label={`${run} in a row`} title={`${run} in a row`}>
        <Icon path={FLAME} /><span key={run} data-glide>{run}</span>
      </span>
    </li>
  )
}

function Editor({ habit, today, edit, close, first, last, change, remove }: Omit<RowProps, 'marks' | 'open' | 'toggle'> & { edit: Edit }) {
  const step = (by: -1 | 1, name: string, icon: string, end: boolean) => (
    <button className="quiet" aria-label={name} title={name} aria-disabled={end} onClick={() => end || change(`Moved “${habit.name}”`, (s) => moveHabit(s, habit.id, by))}><Icon path={icon} /></button>
  )
  return (
    <div
      className="habit-editor"
      data-glide
      role="group"
      aria-label={`Edit ${habit.name}`}
      onKeyDown={(e) => {
        if (e.key === 'Escape') close()
      }}
    >
      <input
        key={habit.name} // also follows an undo
        defaultValue={habit.name}
        maxLength={80}
        aria-label="Name"
        onBlur={(e) => {
          const name = e.target.value.trim()
          if (!name) e.target.value = habit.name
          else if (name !== habit.name) edit(`Renamed “${habit.name}”`, (h) => ({ ...h, name }))
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || !['Enter', 'Escape'].includes(e.key)) return
          e.preventDefault() // or Enter would also press the button that gets the focus
          if (e.key === 'Escape') e.currentTarget.value = habit.name
          e.currentTarget.blur() // saves
          close()
        }}
      />
      <div className="habit-steps">
        {step(-1, 'Move up', 'M12 19V5M6 11l6-6 6 6', first)}
        {step(1, 'Move down', 'M12 5v14M6 13l6 6 6-6', last)}
        <button className="quiet" aria-label="Delete" title="Delete, with all its days" onClick={remove}><Icon path={BIN} /></button>
      </div>
      <Target habit={habit} today={today} edit={edit} />
      <Away habit={habit} today={today} edit={edit} />
    </div>
  )
}

/** Half a year at a glance, a column for each week. The more habits were kept on a day, the brighter it is. */
function Weeks({ all, today }: { all: Mark[][]; today: string }) {
  const last = (WEEKS - 1) * 7 + ((dateOf(today).getDay() + 6) % 7)
  const shares = Array.from({ length: last + 1 }, (_, i) => shareOf(all, last - i))
  const planned = shares.filter((s) => s !== null)
  const kept = planned.reduce((sum, s) => sum + s, 0) / (planned.length || 1)
  const monday = (week: number) => addDays(today, week * 7 - last)
  return (
    <section className="plate" role="img" aria-label={`Last ${WEEKS} weeks, ${Math.round(kept * 100)}% kept`}>
      <div className="habit-months">
        {Array.from({ length: WEEKS }, (_, week) => week).filter((week) => week && monday(week).slice(0, 7) !== monday(week - 1).slice(0, 7)).map((week) => (
          <span key={week} data-early={week < EARLY} style={{ '--week': week + 1 } as CSSProperties}>{format(monday(week), { month: 'short' })}</span>
        ))}
      </div>
      <div className="habit-weeks">
        {shares.map((share, i) => <i key={i} data-early={i < EARLY * 7} data-rest={share === null} style={{ '--share': share ?? 0 } as CSSProperties} />)}
      </div>
    </section>
  )
}
