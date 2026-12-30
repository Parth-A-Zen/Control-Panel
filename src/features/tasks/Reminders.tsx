import { useEffect, useRef, useState } from 'react'
import type { State } from '../../core/state.ts'
import { clockAt } from '../../ui/format.ts'
import { Icon } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { BELL, dayText, toggleText } from './TaskParts.tsx'
import { lead, tell } from './notify.ts'
import { LATER, cameAt, dueTasks, editTask, hasReminder, toggleTask, type Task } from './rules.ts'
import './reminders.css'

/** More would cover the page. The rest comes up as these are dealt with. */
const FEW = 2

type Props = {
  state: State
  /** Of the clock in App, which looks at the time itself each minute. So there is no timer here, and sleep or a changed clock cannot put it off. */
  now: Date
  today: string
  update: (change: (state: State) => State) => void
  change: (what: string, change: (state: State) => State) => void
}

/** The reminders that are due, over any page. */
export function Reminders({ state, now, today, update, change }: Props) {
  const due = dueTasks(state.tasks, +now)
  const keyOf = (t: Task) => `${t.id} ${cameAt(t)}`
  const keys = due.map(keyOf).join()
  const when = (t: Task) => dayText(t.day, today) + (t.time && `, ${clockAt(t.time)}`)

  const any = state.tasks.some(hasReminder)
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
    if (leads) tell(due.map((t) => ({ key: keyOf(t), title: t.title, text: when(t) })))
  }, [leads, keys])

  /** Said once the page is there, as what it starts with is not read out. */
  const [said, setSaid] = useState('')
  const before = useRef('')
  useEffect(() => {
    const fresh = due.filter((t) => !before.current.split(',').includes(keyOf(t)))
    before.current = keys
    setSaid(fresh.length ? `Reminder: ${fresh.map((t) => `${t.title}, ${when(t)}`).join('. ')}` : '')
  }, [keys])

  const box = useRef<HTMLElement>(null)
  /** What had the focus before the reminders. */
  const back = useRef<Element | null>(null)
  const act = (does: () => void) => {
    const byKey = !!box.current!.querySelector(':focus-visible')
    does()
    if (byKey) requestAnimationFrame(() => (box.current?.querySelector<HTMLElement>('.reminder:not([inert]) button') ?? (back.current as HTMLElement | null))?.focus())
  }

  return (
    <>
      <Moves when={keys} />
      <section ref={box} className="reminders" aria-label="Reminders" onFocus={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && (back.current = e.relatedTarget)}>
        {/* In here, as below the page it would make that longer. */}
        <p className="sr-only" role="status">{said}</p>
        {due.slice(0, FEW).map((t) => (
          <article key={t.id} className="reminder" data-glide aria-label={t.title}>
            <i><Icon path={BELL} /></i>
            <p><b>{t.title}</b><span>{when(t)}</span></p>
            <div>
              <button onClick={() => act(() => change(toggleText(t, state.tasks, today), (s) => toggleTask(s, t.id, today)))}>Done</button>
              <button onClick={() => {
                const again = Math.round((Date.now() + LATER) / 60000) * 60000 // the clock is looked at on the minute
                act(() => update((s) => editTask(s, t.id, { again })))
              }}>In 10 minutes</button>
              <button onClick={() => act(() => update((s) => editTask(s, t.id, { remind: undefined })))}>Dismiss</button>
            </div>
          </article>
        ))}
        {due.length > FEW && <p key="more" className="reminders-more" data-glide><span key={due.length} data-glide>{due.length - FEW} more</span></p>}
      </section>
    </>
  )
}
