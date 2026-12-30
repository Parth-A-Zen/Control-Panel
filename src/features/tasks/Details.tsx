import { startTransition, useLayoutEffect, useRef, useState } from 'react'
import type { State } from '../../core/state.ts'
import { Icon, PLUS } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { BOOK, Choice, PlanFields, Switches, rescheduled, toggleText, type Plan } from './TaskParts.tsx'
import { addTask, editTask, isLeftOver, moveTask, setArea, stepTask, toggleTask, toldOf, type Task } from './rules.ts'

type Edit = (state: State) => State
type Save = (change: Edit) => void
export type Step = 'up' | 'down' | 'in' | 'out'
export const STEPS: [Step, string, string][] = [
  ['up', 'Move up', 'M12 19V5M6 11l6-6 6 6'],
  ['down', 'Move down', 'M12 5v14M6 13l6 6 6-6'],
  ['in', 'Put inside the one above', 'M4 5v14M9 12h11M15 7l5 5-5 5'],
  ['out', 'Take out', 'M20 5v14M15 12H4M9 7l-5 5 5 5'],
]

/** Every save draws the whole list again, so typing is only saved once it pauses. */
const PAUSE = 800
/** Saves what is being typed. Listened for from the start, so that this comes before stateStore.ts writes what waits: the browser goes by who asked first. */
const typing = new Set<() => void>()
const saveAll = () => typing.forEach((flush) => flush())
addEventListener('pagehide', saveAll)
document.addEventListener('visibilitychange', saveAll)
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * What is typed, kept here so that the list is not drawn again for each letter. It is saved after a pause, and at once when it is
 * flushed, taken off the page, or the tab is hidden or closed. What is saved elsewhere meanwhile, such as in another tab, shows unless something is typed here.
 * `save` gives back false if it cannot be saved yet.
 */
function useDraft<T>(saved: T, save: (value: T) => boolean | void) {
  const [draft, setDraft] = useState(saved)
  const live = useRef({ draft, sent: saved, save, timer: 0 }).current
  const write = (value: T) => {
    live.draft = value
    setDraft(value)
    clearTimeout(live.timer)
    live.timer = window.setTimeout(() => startTransition(flush), PAUSE)
  }
  const flush = () => {
    clearTimeout(live.timer)
    if (!same(live.draft, live.sent) && live.save(live.draft) !== false) live.sent = live.draft
  }
  useLayoutEffect(() => void (live.save = save))
  useLayoutEffect(() => {
    if (same(live.draft, live.sent)) setDraft((live.draft = saved))
    live.sent = saved
  }, [JSON.stringify(saved)])
  useLayoutEffect(() => {
    typing.add(flush)
    return () => {
      typing.delete(flush)
      flush()
    }
  }, [])
  return [draft, write, flush] as const
}

/** Everything about one task. Changes are saved as they are made. Give it the id as its key. */
export function Details({ task: t, state, today, listed, update, change, back, open, cancel, remove }: {
  task: Task
  state: State
  today: string
  /** Whether it is shown in its book, where it can move among the others. */
  listed: boolean
  update: Save
  change: (what: string, change: Edit) => void
  back: () => void
  /** Shows the details of a task inside this one. */
  open: (id: string) => void
  cancel: () => void
  remove: () => void
}) {
  const first = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => first.current!.focus({ preventScroll: true }), [])
  const inside = state.tasks.filter((x) => x.parent === t.id)
  return (
    <section className="details" data-glide aria-label={`Details of ${t.title}`} onKeyDown={(e) => e.key === 'Escape' && !e.nativeEvent.isComposing && back()}>
      <button ref={first} className="quiet details-back" onClick={back}><Icon path="M19 12H5M11 6l-6 6 6 6" />Back</button>
      <div className="new-fields">
        <Text label="Title" value={t.title} save={(title) => update((s) => editTask(s, t.id, { title }))} />
        <Text label="Notes" long value={t.notes ?? ''} save={(notes) => update((s) => editTask(s, t.id, { notes }))} />
        <div className="inside" data-glide role="group" aria-label="Steps inside">
          {inside.length > 0 && (
            <ul className="tasks">
              {[...inside.filter((x) => !x.done), ...inside.filter((x) => x.done)].map((x) => (
                <li key={x.id}>
                  <input type="checkbox" checked={!!x.done} aria-label={x.title} onChange={() => change(toggleText(x, state.tasks, today), (s) => toggleTask(s, x.id, today))} />
                  <button className="quiet title" aria-description="Details" onClick={() => open(x.id)}>{x.title}</button>
                </li>
              ))}
            </ul>
          )}
          <NewStep add={(title) => {
            const id = crypto.randomUUID()
            update((s) => (s.tasks.some((x) => x.id === t.id) ? addTask(s, { id, title, day: '', time: '', parent: t.id, book: s.tasks.find((x) => x.id === t.id)!.book }) : s))
          }} />
        </div>
        <PlanPart task={t} today={today} save={(plan) => (isLeftOver(t, today) && plan.day !== t.day ? change(rescheduled(t, plan, today), (s) => editTask(s, t.id, plan)) : update((s) => editTask(s, t.id, plan)))} />
        <Choice icon={BOOK} label="Book" value={t.book} options={state.books.map((b) => [b.id, b.name] as const)} set={(book) => {
          const { name } = state.books.find((b) => b.id === book)!
          change(`Moved “${t.title}” to ${name}`, (s) => moveTask(s, t.id, { book, parent: null, before: null }))
        }} />
        <Switches area={t.area} set={(area) => update((s) => setArea(s, t.id, area))} />
        {listed && (
          <div className="steps" data-glide>
            {STEPS.map(([step, name, icon]) => {
              const stuck = stepTask(state, t.id, step) === state
              return <button key={step} aria-label={name} title={name} aria-disabled={stuck} onClick={() => stuck || update((s) => stepTask(s, t.id, step))}><Icon path={icon} /></button>
            })}
          </div>
        )}
        <div className="steps" data-glide>
          {!t.done && <button onClick={cancel}>Cancel task</button>}
          <button onClick={remove}>Delete</button>
        </div>
      </div>
    </section>
  )
}

function Text({ label, value, long, save }: { label: string; value: string; long?: boolean; save: (text: string) => void }) {
  /** A title is one line and never empty. */
  const clean = (text: string) => (long ? text : text.replace(/\s+/g, ' ').trim() || value)
  const [text, write, flush] = useDraft(value, (text) => {
    if (clean(text) !== value) save(clean(text))
  })
  // Not left to React, which also writes it in the page as the text to start with. The styles of the whole list would be worked out again for each letter.
  const box = useRef<HTMLTextAreaElement>(null)
  const [start] = useState(text)
  useLayoutEffect(() => {
    if (box.current!.value !== text) box.current!.value = text
  }, [text])
  const leave = () => {
    if (clean(text) !== text) write(clean(text))
    flush()
  }
  return (
    <textarea
      data-glide
      className={long ? 'details-notes' : 'details-title'}
      rows={1}
      ref={box}
      defaultValue={start}
      maxLength={long ? undefined : 200}
      placeholder={label}
      aria-label={label}
      onChange={(e) => write(e.target.value)}
      onBlur={leave}
      onKeyDown={(e) => {
        if (long || e.key !== 'Enter' || e.nativeEvent.isComposing) return
        e.preventDefault()
        leave()
      }}
    />
  )
}

function PlanPart({ task, today, save }: { task: Task; today: string; save: (plan: Pick<Plan, 'day' | 'time' | 'remind' | 'length' | 'repeat'>) => void }) {
  const box = useRef<HTMLDivElement>(null)
  /** Half typed. */
  const wrong = () => !!box.current?.querySelector('input:invalid')
  const [fields, setFields] = useState({ other: false, own: false })
  const saved = { day: task.day, time: task.time, remind: task.remind, length: task.length, repeat: task.repeat }
  const [plan, write, flush] = useDraft(saved, (plan) => !wrong() && save(plan))
  return (
    // Stays known on its way out, as that is when the last is saved.
    <div ref={(el) => void (el && (box.current = el))} className="plan" onBlur={() => (wrong() ? write(saved) : flush())}>
      <Moves when={[fields.other, fields.own, plan.day, plan.time, plan.remind, JSON.stringify(plan.repeat)].join()} />
      <PlanFields
        plan={{ ...plan, ...fields }}
        told={plan.day === task.day && plan.time === task.time ? toldOf(task) : undefined}
        today={today}
        min="2000-01-01"
        set={(edit) => {
          const { other, own, day, time, remind, length, repeat } = { ...plan, ...fields, ...edit }
          setFields({ other, own })
          write({ day, time, remind, length, repeat })
          if (!document.activeElement?.matches('input')) flush() // chosen, not typed
        }}
      />
    </div>
  )
}

function NewStep({ add }: { add: (title: string) => void }) {
  const [text, setText] = useState('')
  const live = useRef({ text, add })
  live.current = { text, add }
  const save = () => {
    const { text, add } = live.current
    if (text.trim()) add(text)
    live.current.text = ''
    setText('')
  }
  useLayoutEffect(() => () => save(), [])
  return (
    <label className="new-step" data-glide>
      <Icon path={PLUS} />
      <input
        value={text}
        maxLength={200}
        placeholder="Add a step"
        aria-label="Add a step"
        autoComplete="off"
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Enter') save()
          if (e.key !== 'Escape' || !text) return
          e.stopPropagation()
          setText('')
        }}
      />
    </label>
  )
}
