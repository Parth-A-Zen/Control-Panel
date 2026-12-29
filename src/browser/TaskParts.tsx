import { useEffect, useRef, useState, type FormEvent, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { addDays, type State, type Task } from '../core/panel.ts'
import { format } from './format.ts'
import { Icon, calm } from './pages.tsx'

/** What the lists and the matrix are both made of. */
export const PLUS = 'M12 5v14M5 12h14'
export const DOWN = 'M7 10l5 5 5-5'
export const DAY = 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4'
export const MORE = 'M5 12h.01M12 12h.01M19 12h.01'
export const GRIP = 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01'

/**
 * Follows a held task until it is let go, and scrolls near the edges of the screen. `look` finds what is under it, `stop` ends the
 * drag, and `drop` comes last, unless it was cancelled or never moved. `ghost` goes along with the pointer, and `held` keeps where that is.
 */
export function follow(e: PointerEvent<HTMLElement>, ghost: RefObject<HTMLElement | null>, held: RefObject<string>, look: (at: Point) => void, stop: () => void, drop: () => void) {
  if (e.button) return
  const start = { x: e.clientX, y: e.clientY }
  let at = start
  let frame = 0
  e.currentTarget.setPointerCapture(e.pointerId)

  const tick = () => {
    frame = 0
    held.current = `${at.x}px ${at.y}px`
    ghost.current?.style.setProperty('translate', held.current)
    const edge = at.y < 72 ? at.y - 72 : Math.max(0, at.y - innerHeight + 72)
    const before = scrollY
    if (edge) scrollBy(0, edge / 5)
    look(at)
    if (scrollY !== before) frame = requestAnimationFrame(tick)
  }
  const move = (e: globalThis.PointerEvent) => {
    if (at === start && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5) return
    at = { x: e.clientX, y: e.clientY }
    frame ||= requestAnimationFrame(tick)
  }
  const end = (e: Event) => {
    cancelAnimationFrame(frame)
    quit.abort()
    const dropped = e.type === 'pointerup' && at !== start
    if (dropped) look(at)
    stop()
    if (dropped) drop()
  }
  const quit = new AbortController()
  const { signal } = quit
  addEventListener('pointermove', move, { signal })
  addEventListener('pointerup', end, { signal })
  addEventListener('pointercancel', end, { signal })
  addEventListener('keydown', (e) => e.key === 'Escape' && end(e), { signal })
}
type Point = { x: number; y: number }

export const bookName = (state: State, task: Task) => state.books.find((b) => b.id === task.book)!.name

export function dayText(day: string, today: string) {
  if (day === today) return 'Today'
  if (day === addDays(today, 1)) return 'Tomorrow'
  const far = day > addDays(today, 300) || day < addDays(today, -300)
  return format(day, { weekday: 'short', day: 'numeric', month: 'short', ...(far && { year: 'numeric' }) })
}

/** The field at the top. In All, `today` is given and a task has to have a day, or it would not be seen there. */
export function AddTask({ today, titleInput, add, leave }: {
  today: string | null
  titleInput: RefObject<HTMLInputElement | null>
  add: (task: Pick<Task, 'title' | 'day' | 'time'>) => void
  leave: () => void
}) {
  const [title, setTitle] = useState('')
  const [chosen, setChosen] = useState<string | null>(null) // null follows today, also past midnight
  const [time, setTime] = useState('')
  const day = chosen ?? today ?? ''

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    add({ title, day, time })
    setTitle('')
    setChosen(null)
    setTime('')
    titleInput.current?.focus()
  }

  return (
    <form className="add" data-name={`add ${!!today}`} onSubmit={submit} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && leave()}>
      <input ref={titleInput} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required placeholder="What needs doing?" aria-label="New task" />
      {today && (
        <>
          {/* min also refuses a half-typed year, which could not be read back once saved. */}
          <input type="date" value={day} onChange={(e) => setChosen(e.target.value)} min={today} max="9999-12-31" required aria-label="Day" />
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time, optional" />
        </>
      )}
      <button>Add task</button>
    </form>
  )
}

export type TitleProps = {
  save: (id: string, text: string) => void
  cancel: (id: string) => void
  /** Saves, and starts the next task. */
  next: (id: string, text: string) => void
  nest?: (id: string, step: 'in' | 'out') => void
}

export function TitleField({ id, title, save, cancel, next, nest }: TitleProps & { id: string; title: string }) {
  return (
    <textarea
      className="task"
      id={`task-${id}`}
      rows={1}
      autoFocus
      defaultValue={title}
      maxLength={200}
      placeholder="New task"
      aria-label={title ? `Title of ${title}` : 'New task'}
      onFocus={(e) => e.target.setSelectionRange(e.target.value.length, e.target.value.length)}
      onBlur={(e) => save(id, oneLine(e.target.value))}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        const text = oneLine(e.currentTarget.value)
        if (e.key === 'Escape') cancel(id)
        else if (e.key === 'Enter') {
          e.preventDefault()
          if (!e.repeat) next(id, text)
        } else if (e.key === 'Tab' && nest) {
          e.preventDefault()
          nest(id, e.shiftKey ? 'out' : 'in')
        }
      }}
    />
  )
}
const oneLine = (text: string) => text.replace(/\s+/g, ' ')

/** A few controls under what opened them. Leaving saves and closes it, Escape only closes it. */
export function Panel({ label, close, leave = close, children }: { label: string; close: () => void; leave?: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const leaving = useRef(leave)
  leaving.current = leave
  const opener = () => box.current?.parentElement?.querySelector<HTMLElement>('.row-end [aria-expanded=true], .book-more, .tile-more')
  useEffect(() => {
    box.current!.querySelector<HTMLElement>('button, input')!.focus({ preventScroll: true })
    box.current!.scrollIntoView({ block: 'nearest', behavior: calm() ? 'instant' : 'smooth' })
    const onDown = (e: Event) => {
      const target = e.target as Node
      if (!box.current?.contains(target) && !opener()?.contains(target)) leaving.current()
    }
    addEventListener('pointerdown', onDown)
    return () => removeEventListener('pointerdown', onDown)
  }, [])
  return (
    <div
      ref={box}
      className="panel"
      role="group"
      aria-label={label}
      onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && !opener()?.contains(e.relatedTarget) && leave()}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        opener()?.focus()
        close()
      }}
    >
      {children}
    </div>
  )
}

export function DayPanel({ task, today, close, save, pick }: { task: Task; today: string; close: () => void; save: (day: string, time: string) => void; pick: (day: string) => void }) {
  const day = useRef<HTMLInputElement>(null)
  const time = useRef<HTMLInputElement>(null)
  const done = (to?: string) => {
    if (to === undefined && !(day.current!.validity.valid && time.current!.validity.valid)) return close()
    // A time on its own means today.
    save(to ?? (day.current!.value || (time.current!.value && today)), time.current!.value)
    close()
  }
  const tomorrow = addDays(today, 1)
  return (
    <Panel label={`Day for ${task.title}`} close={close} leave={done}>
      <button aria-pressed={task.day === today} onClick={() => done(today)}>Today</button>
      <button aria-pressed={task.day === tomorrow} onClick={() => done(tomorrow)}>Tomorrow</button>
      <button aria-pressed={!task.day} onClick={() => done('')}>No date</button>
      <div className="panel-fields" onKeyDown={(e) => e.key === 'Enter' && done()}>
        {/* min refuses a half-typed year, which could not be read back once saved. */}
        <input ref={day} type="date" defaultValue={task.day} min="2000-01-01" max="9999-12-31" aria-label="Day" />
        <input ref={time} type="time" defaultValue={task.time} aria-label="Time, optional" />
      </div>
      {task.day && <button onClick={() => pick(task.day)}><Icon path={DAY} />See this day</button>}
    </Panel>
  )
}
