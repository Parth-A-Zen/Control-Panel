import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { State } from '../../core/state.ts'
import { clockAt } from '../../ui/format.ts'
import { CLOSE, Icon } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { askForNotices, noNotices } from '../tasks/notify.ts'
import { FLAME } from './Habits.tsx'
import { lead, readDealt, saveDealt, tell } from './notify.ts'
import type { Edit } from './Target.tsx'
import { changeHabit, habitsDue, press, targetOf, type Habit } from './rules.ts'
import { amountText, pressText } from './words.ts'

/** The times of day at which one habit speaks up. */
export function Times({ habit, edit }: { habit: Habit; edit: Edit }) {
  const [, look] = useState(0)
  const { reminders = [] } = habit
  const save = (all: string[]) => edit(`Changed the reminders of “${habit.name}”`, ({ reminders: _, ...h }) => ({ ...h, ...(all.length && { reminders: all }) }))
  const add = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const time = String(new FormData(e.currentTarget).get('time'))
    if (!reminders.includes(time)) save([...reminders, time].sort())
    e.currentTarget.reset()
    askForNotices(() => look((n) => n + 1))
  }
  return (
    <>
      {reminders.length > 0 && (
        <ul className="habit-times" data-glide>
          {reminders.map((time) => (
            <li key={time} data-glide>{clockAt(time)}<button className="quiet" aria-label={`Remove ${clockAt(time)}`} title="Remove" onClick={() => {
              save(reminders.filter((t) => t !== time))
              document.getElementById('habit-time')!.focus()
            }}><Icon path={CLOSE} /></button></li>
          ))}
        </ul>
      )}
      <form className="habit-pause" onSubmit={add}>
        <input id="habit-time" name="time" type="time" required aria-label="Time of day" />
        <button>Add</button>
        <p>Only while the app is open, and not once it is kept.{reminders.length > 0 && noNotices() && ' Notifications are off.'}</p>
      </form>
    </>
  )
}

/** More would cover the page. The rest comes up as these are dealt with. */
const FEW = 1

type Props = {
  habits: Habit[]
  /** Of the clock in App, so there is no timer here. */
  now: Date
  today: string
  change: (what: string, change: (state: State) => State) => void
}

/** The habits that are due, over any page. In another corner than the reminders of tasks, and with nothing shared. */
export function HabitReminders({ habits, now, today, change }: Props) {
  const [dealt, setDealt] = useState(readDealt)
  useEffect(() => {
    const onStorage = () => setDealt(readDealt()) // another tab dealt with one
    addEventListener('storage', onStorage)
    return () => removeEventListener('storage', onStorage)
  }, [])
  const due = habitsDue(habits, today, now.toTimeString().slice(0, 5), dealt)
  const all = due.map(({ habit, at }) => ({ key: `${habit.id} ${at}`, name: habit.name }))
  const keys = all.map((d) => d.key).join()

  const any = habits.some((h) => h.reminders)
  const [leads, setLeads] = useState(false)
  useEffect(() => {
    if (!any) return
    const stop = lead(() => setLeads(true))
    return () => {
      stop()
      setLeads(false)
    }
  }, [any])
  useEffect(() => {
    if (leads) tell(all)
  }, [leads, keys])

  /** Said once the page is there, as what it starts with is not read out. */
  const [said, setSaid] = useState('')
  const before = useRef<string[]>([])
  useEffect(() => {
    const fresh = all.filter((d) => !before.current.includes(d.key))
    before.current = all.map((d) => d.key)
    setSaid(fresh.length ? `Habit: ${fresh.map((d) => d.name).join(', ')}` : '')
  }, [keys])

  const box = useRef<HTMLElement>(null)
  /** What had the focus before. */
  const back = useRef<Element | null>(null)
  const deal = ({ habit, at }: (typeof due)[number], also?: () => void) => {
    const byKey = !!box.current!.querySelector(':focus-visible')
    also?.()
    const next = { ...Object.fromEntries(Object.entries(readDealt()).filter(([, at]) => at >= today)), [habit.id]: at }
    saveDealt(next)
    setDealt(next)
    if (byKey) requestAnimationFrame(() => (box.current?.querySelector<HTMLElement>('article:not([inert]) button') ?? (back.current as HTMLElement | null))?.focus())
  }
  return (
    <>
      <Moves when={keys} />
      <section ref={box} className="habit-reminders" aria-label="Habit reminders" onFocus={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && (back.current = e.relatedTarget)}>
        <p className="sr-only" role="status">{said}</p>
        {due.slice(0, FEW).map((one) => {
          const { habit, at } = one
          const { amount } = targetOf(habit)
          return (
            <article key={habit.id} data-glide aria-label={habit.name}>
              <i><Icon path={FLAME} /></i>
              <p><b>{habit.name}</b><span>{amountText(habit, today) || clockAt(at.slice(11))}</span></p>
              <div>
                <button onClick={() => deal(one, () => change(pressText(habit, today, today), (s) => ({ ...s, habits: changeHabit(s.habits, habit.id, (h) => press(h, today, today)) })))}>{amount ? `Add ${amount.step} ${amount.unit}` : 'Kept'}</button>
                <button onClick={() => deal(one)}>Dismiss</button>
              </div>
            </article>
          )
        })}
        {due.length > FEW && <p key="more" className="habit-reminders-more" data-glide>{due.length - FEW} more</p>}
      </section>
    </>
  )
}
