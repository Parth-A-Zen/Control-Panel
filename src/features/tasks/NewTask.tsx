import { useImperativeHandle, useLayoutEffect, useRef, useState, type FormEvent, type Ref } from 'react'
import { addDays } from '../../core/dates.ts'
import type { State } from '../../core/state.ts'
import { Icon, PLUS } from '../../ui/icons.tsx'
import { Moves, calm } from '../../ui/moves.ts'
import { Choice, DAY, ReminderField, Switches } from './TaskParts.tsx'
import type { Area, Task } from './rules.ts'

const BOOK = 'M5 4h12a2 2 0 012 2v14H7a2 2 0 01-2-2zM5 18a2 2 0 012-2h12'
/** `day` is null until one is chosen: today in All, or the task would not be seen there, and none in a book. */
const EMPTY = { title: '', area: '' as Area, day: null as string | null, time: '', remind: undefined as Task['remind'], other: false }

/** The button above the books, and the form it unfolds. It keeps what is typed to itself, so that a long list is not drawn again for each letter. */
export function NewTask({ books, openBook, today, narrow, add, leave, ref }: Pick<State, 'books' | 'openBook'> & {
  today: string
  narrow: boolean
  /** Gives back the id. */
  add: (task: Pick<Task, 'title' | 'area' | 'day' | 'time' | 'remind' | 'book'>) => string
  leave: () => void
  /** Opens the form, and puts the focus in it. */
  ref: Ref<() => void>
}) {
  const [open, setOpen] = useState(false)
  const [task, setTask] = useState(EMPTY)
  const [chosen, setChosen] = useState('')
  const [last, setLast] = useState(openBook)
  const [said, setSaid] = useState('')
  const button = useRef<HTMLButtonElement>(null)
  const title = useRef<HTMLInputElement>(null)
  const added = useRef<{ id: string; text: string } | null>(null)
  if (last !== openBook) {
    setLast(openBook)
    setChosen('')
    setSaid('')
  }
  const book = [chosen, openBook].find((id) => books.some((b) => b.id === id)) ?? books[0].id
  const { area, time, remind } = task
  const day = task.day ?? (openBook ? '' : today)
  const tomorrow = addDays(today, 1)
  const other = task.other || (!!day && day !== today && day !== tomorrow)
  const set = (edit: Partial<typeof EMPTY>) => setTask({ ...task, ...edit })

  const focus = () => {
    title.current?.focus({ preventScroll: true })
    title.current?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'instant' : 'smooth' })
  }
  useImperativeHandle(ref, () => () => {
    setOpen(true)
    focus()
  })
  useLayoutEffect(focus, [open])

  // The new task is on the page by now. If it is out of sight, the list goes there. Where that would take the form away, or it is not in the list, it says so.
  useLayoutEffect(() => {
    if (!added.current) return
    const { id, text } = added.current
    added.current = null
    const row = document.querySelector(`.row[data-id="${id}"]`)
    if (row && !narrow) row.scrollIntoView({ block: 'nearest', behavior: calm() ? 'instant' : 'smooth' })
    else if (!row || row.getBoundingClientRect().bottom > innerHeight || row.getBoundingClientRect().top < 0) setSaid(text)
  })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!task.title.trim()) return
    const name = books.find((b) => b.id === book)!.name
    setSaid('')
    added.current = { id: add({ title: task.title, area, day, time, remind, book }), text: `Added to ${name}${openBook || day ? '' : ', as it has no day'}` }
    setTask(EMPTY)
    focus()
  }

  return (
    <>
      <Moves when={[open, other, !!day, remind, said].join()} />
      <button ref={button} id="new-task" className="quiet new-task" aria-expanded={open} onClick={() => setOpen(!open)}><Icon path={PLUS} />New task</button>
      {open && (
        <form
          className="new-form"
          data-glide
          aria-label="New task"
          onSubmit={submit}
          onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && leave()}
          onKeyDown={(e) => {
            if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
            setOpen(false)
            button.current?.focus()
          }}
        >
          <div className="new-fields">
            <input ref={title} id="new-title" data-glide value={task.title} onChange={(e) => { set({ title: e.target.value }); setSaid('') }} maxLength={200} required autoComplete="off" placeholder="What needs doing?" aria-label="Title" />
            <Choice icon={BOOK} label="Book" value={book} options={books.map((b) => [b.id, b.name] as const)} set={setChosen} />
            <Switches area={area} set={(area) => set({ area })} />
            <div className="new-day" data-glide role="group" aria-label="Day">
              <button type="button" aria-pressed={day === today && !other} onClick={() => set({ day: today, other: false })}>Today</button>
              <button type="button" aria-pressed={day === tomorrow && !other} onClick={() => set({ day: tomorrow, other: false })}>Tomorrow</button>
              <button type="button" aria-pressed={!day && !other} onClick={() => set({ day: '', time: '', remind: undefined, other: false })}>None</button>
              <button type="button" aria-pressed={other} aria-label="Another day" title="Another day" onClick={() => set({ day: day || today, other: true })}><Icon path={DAY} /></button>
            </div>
            {(day || other) && (
              <div className="new-when" data-glide>
                {/* min also refuses a half-typed year, which could not be read back once saved. */}
                {other && <input type="date" data-glide autoFocus value={day} onChange={(e) => set({ day: e.target.value, other: true })} min={today} max="9999-12-31" required aria-label="Another day" />}
                <input type="time" data-glide value={time} onChange={(e) => set({ time: e.target.value })} aria-label="Time, optional" />
              </div>
            )}
            <ReminderField when={{ day, time, remind }} today={today} set={set} />
          </div>
          <button>Add task</button>
          <p role="status">{said && <span key={said} data-glide>{said}</span>}</p>
        </form>
      )}
    </>
  )
}
