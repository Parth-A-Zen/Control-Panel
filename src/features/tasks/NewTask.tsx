import { useImperativeHandle, useLayoutEffect, useRef, useState, type FormEvent, type Ref, type RefObject } from 'react'
import type { State } from '../../core/state.ts'
import { Icon, PLUS } from '../../ui/icons.tsx'
import { Moves, calm } from '../../ui/moves.ts'
import { BOOK, Choice, PlanFields, Switches } from './TaskParts.tsx'
import { repeatAlong, type Area, type Task } from './rules.ts'

/** `day` is null until one is chosen: today in All, or the task would not be seen there, and none in a book. */
const EMPTY = { title: '', area: '' as Area, day: null as string | null, time: '', remind: undefined as Task['remind'], length: undefined as Task['length'], repeat: undefined as Task['repeat'], other: false, own: false }
/** What was filled in, kept while a task's details are in place of the form. */
export type Kept = { task: typeof EMPTY; chosen: string }

/** The button above the books, and the form it unfolds. It keeps what is typed to itself, so that a long list is not drawn again for each letter. */
export function NewTask({ books, openBook, today, narrow, add, leave, kept, ref }: Pick<State, 'books' | 'openBook'> & {
  today: string
  narrow: boolean
  /** Gives back the id. */
  add: (task: Pick<Task, 'title' | 'area' | 'day' | 'time' | 'remind' | 'length' | 'repeat' | 'book'>) => string
  leave: () => void
  kept: RefObject<Kept | null>
  /** Opens the form, and puts the focus in it. */
  ref: Ref<() => void>
}) {
  const [open, setOpen] = useState(false)
  const [task, setTask] = useState(kept.current?.task ?? EMPTY)
  const [chosen, setChosen] = useState(kept.current?.chosen ?? '')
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
  useLayoutEffect(() => void (kept.current = { task, chosen }), [task, chosen])
  const { area, time, remind, length, repeat } = task
  const day = task.day ?? (openBook ? '' : today)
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
    added.current = { id: add({ title: task.title, area, day, time, remind, length, repeat, book }), text: `Added to ${name}${openBook || day ? '' : ', as it has no day'}` }
    setTask(EMPTY)
    focus()
  }

  return (
    <>
      <Moves when={[open, task.other, task.own, day, task.time, remind, JSON.stringify(repeat), said].join()} />
      <button ref={button} id="new-task" data-glide className="quiet new-task" aria-expanded={open} onClick={() => setOpen(!open)}><Icon path={PLUS} />New task</button>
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
            <PlanFields plan={{ ...task, day }} today={today} min={today} set={(edit) => set(edit.day && repeat && !('repeat' in edit) ? { ...edit, repeat: repeatAlong(repeat, day, edit.day) } : edit)} />
          </div>
          <button data-glide>Add task</button>
          <p role="status">{said && <span key={said} data-glide>{said}</span>}</p>
        </form>
      )}
    </>
  )
}
