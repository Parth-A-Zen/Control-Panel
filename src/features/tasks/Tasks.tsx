import { useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import type { State } from '../../core/state.ts'
import { Panel } from '../../ui/Panel.tsx'
import { follow } from '../../ui/followPointer.ts'
import { clockAt } from '../../ui/format.ts'
import { Icon, DOWN, MORE, PLUS } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { go } from '../../ui/nav.tsx'
import { Matrix } from './Matrix.tsx'
import { AddTask, DAY, DayPanel, GRIP, TitleField, bookName, dayText, type TitleProps } from './TaskParts.tsx'
import { addBook, addTask, after, branchOf, deleteBook, deleteTask, editTask, groupTasks, moveBook, moveTask, outline, placeTask, renameBook, stepTask, toggleTask, deleted, toggled, type Place, type Row, type Task } from './rules.ts'
import './tasks.css'

type Edit = (state: State) => State
type Props = {
  state: State
  today: string
  update: (change: Edit) => void
  /** Like update, but offers an undo. */
  change: (what: string, change: Edit) => void
  /** Like update, for what is only a way of looking, such as folding. Keeps the undo that is on offer. */
  look: (change: Edit) => void
  pick: (day: string) => void
  titleInput: RefObject<HTMLInputElement | null>
}
type Shown = Extract<Row, { task: Task }>
type Step = 'up' | 'down' | 'in' | 'out'

const STEPS: [Step, string, string][] = [
  ['up', 'Move up', 'M12 19V5M6 11l6-6 6 6'],
  ['down', 'Move down', 'M12 5v14M6 13l6 6 6-6'],
  ['in', 'Put inside the one above', 'M4 5v14M9 12h11M15 7l5 5-5 5'],
  ['out', 'Take out', 'M20 5v14M15 12H4M9 7l-5 5 5 5'],
]
/** How far a drag goes sideways to reach the next level. */
const LEVEL = 24

/** Every task, in books. All gathers the ones with a date; a book shows its tasks inside one another. The matrix is at /tasks#matrix. */
export function AllTasks({ state, today, update, change, look, pick, titleInput }: Props) {
  const matrix = location.hash === '#matrix'
  const book = matrix ? undefined : state.books.find((b) => b.id === state.openBook)
  const [editing, setEditing] = useState<string | null>(null)
  /** The one last edited, whose field fades back into plain text. */
  const edited = useRef(editing)
  edited.current = editing ?? edited.current
  /** A new task being typed in the list. It is not saved until it has a title. */
  const [draft, setDraft] = useState<(Place & { id: string }) | null>(null)
  const [panel, setPanel] = useState<{ id: string; kind: 'day' | 'more' } | null>(null)
  /** Levels whose finished tasks are unfolded. */
  const [opened, setOpened] = useState(new Set<string>())
  const [drag, setDrag] = useState<{ task: Task; branch: Set<string>; drop: { book: string } | { top: number; depth: number } | null } | null>(null)
  const list = useRef<HTMLUListElement>(null)
  const ghost = useRef<HTMLDivElement>(null)
  /** Where the held task is on screen. */
  const held = useRef('')
  /** Tasks typed one after another at the top stay in that order. */
  const lastAdded = useRef<string | null>(null)
  /** What gets the focus once the page has changed: a task, or '' for the field at the top. */
  const focusNext = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (focusNext.current === null) return
    const target = focusNext.current ? document.getElementById(`task-${focusNext.current}`) : titleInput.current
    focusNext.current = null
    target?.focus()
  })
  // A drag outlives the render it began in, so it has to reach the newest of these.
  const live = useRef({ state, change })
  live.current = { state, change }

  /** Leaves everything alone, the undo too, when nothing would change. */
  const apply = (edit: Edit) => {
    if (edit(state) !== state) update(edit)
  }
  const shown = draft ? placeTask(state, { ...draft, title: '', day: '', time: '' }, draft.before) : state
  const rows = book ? outline(shown.tasks, book.id, opened) : []

  const open = (id: string) => {
    if (matrix) go('/tasks')
    look((s) => ({ ...s, openBook: id }))
    setOpened(new Set())
    stop()
    lastAdded.current = null
  }
  const stop = () => {
    setEditing(null)
    setDraft(null)
    setPanel(null)
  }
  const write = (place: Place) => {
    const id = crypto.randomUUID()
    setDraft({ ...place, id })
    setEditing(id)
    setPanel(null)
  }

  /** The state with what was typed in it, if that says anything new. */
  const typed = (s: State, id: string, text: string) => {
    if (draft?.id === id) return addTask(s, { ...draft, title: text, day: '', time: '' }, draft.before)
    const title = text.trim()
    return title && title !== s.tasks.find((t) => t.id === id)?.title ? editTask(s, id, { title }) : s
  }
  const title: TitleProps = {
    save: (id, text) => {
      apply((s) => typed(s, id, text))
      stop()
    },
    cancel: (id) => {
      const at = rows.findIndex((r) => 'task' in r && r.task.id === id)
      const above = rows.slice(0, at).findLast((r) => 'task' in r)
      focusNext.current = draft ? (above && 'task' in above ? above.task.id : '') : id
      stop()
    },
    next: (id, text) => {
      if (draft && !text.trim()) return title.cancel(id)
      const saved = typed(state, id, text)
      apply((s) => typed(s, id, text))
      if (!book) {
        focusNext.current = id
        return stop()
      }
      const task = saved.tasks.find((t) => t.id === id)!
      const first = !task.folded && saved.tasks.find((t) => t.parent === id)
      write({ book: book.id, ...(first ? { parent: id, before: first.id } : { parent: task.parent, before: after(saved.tasks, task) }) })
    },
    nest: book && ((id, step) => {
      if (!draft) return apply((s) => stepTask(s, id, step))
      const moved = stepTask(shown, id, step)
      if (moved === shown) return
      const task = moved.tasks.find((t) => t.id === id)!
      setDraft({ ...draft, parent: task.parent, before: after(moved.tasks, task) })
      if (step === 'in') look((s) => editTask(s, task.parent!, { folded: false }))
    }),
  }

  const remove = (task: Task) => {
    const all = [...document.querySelectorAll('.task:not([inert] *)')].map((e) => e.id.slice(5))
    const branch = branchOf(state.tasks, task.id)
    const at = all.indexOf(task.id)
    focusNext.current = all.slice(at).find((id) => !branch.has(id)) ?? all[at - 1] ?? null
    change(deleted(task, state.tasks), (s) => deleteTask(s, task.id))
    setPanel(null)
  }

  const startDrag = (e: PointerEvent<HTMLElement>, { task, depth }: Shown) => {
    const from = e.clientX
    const branch = branchOf(state.tasks, task.id)
    let place: Place | null = null

    const look = (at: { x: number; y: number }) => {
      const over = document.elementFromPoint(at.x, at.y)?.closest<HTMLElement>('[data-book]')?.dataset.book
      if (over !== undefined) {
        place = over === task.book ? null : { book: over, parent: null, before: null }
        return setDrag({ task, branch, drop: place && { book: over } })
      }
      const { tasks } = live.current.state
      const items = [...list.current!.querySelectorAll<HTMLElement>('[data-depth]:not([inert])')].filter((el) => !branch.has(el.dataset.id!))
      const boxes = items.map((el) => el.getBoundingClientRect())
      const under = boxes.findIndex((b) => b.top + b.height / 2 > at.y)
      const i = under < 0 ? items.length : under
      const [above, below] = [items[i - 1], items[i]]
      const levelOf = (el?: HTMLElement) => Number(el?.dataset.depth ?? 0)
      const most = above ? levelOf(above) + 1 : 0
      const level = Math.max(levelOf(below), Math.min(most, depth + Math.round((at.x - from) / LEVEL)))
      let beside = tasks.find((t) => t.id === above?.dataset.id)
      if (!beside) place = { book: task.book, parent: null, before: below?.dataset.id ?? null }
      else if (level === most) place = { book: task.book, parent: beside.id, before: levelOf(below) === level ? below!.dataset.id! : null }
      else {
        for (let up = levelOf(above); up > level; up--) beside = tasks.find((t) => t.id === beside!.parent)!
        place = { book: task.book, parent: beside.parent, before: after(tasks.filter((t) => t.id !== task.id), beside) }
      }
      const top = (above ? boxes[i - 1].bottom : boxes[i]?.top ?? 0) - list.current!.getBoundingClientRect().top
      setDrag({ task, branch, drop: { top, depth: level } })
    }
    const drop = () => {
      const { state: now, change } = live.current
      const same = place && place.book === task.book && place.parent === task.parent && place.before === after(now.tasks, task)
      if (!place || same) return
      const to = place
      change(`Moved “${task.title}”`, (s) => {
        const moved = moveTask(s, task.id, to)
        return to.parent && moved !== s ? editTask(moved, to.parent, { folded: false }) : moved
      })
    }
    follow(e, ghost, held, look, () => setDrag(null), drop)
  }

  const row = ({ task: t, depth, inside, finished }: Shown) => {
    const isDraft = draft?.id === t.id
    const day = t.day && (book || t.day !== today) && dayText(t.day, today)
    const panelOf = (kind: 'day' | 'more') => ({
      'aria-expanded': panel?.id === t.id && panel.kind === kind,
      onClick: () => setPanel(panel?.id === t.id && panel.kind === kind ? null : { id: t.id, kind }),
    })
    return (
      <li
        key={t.id}
        className="row"
        // Lets a tap anywhere on the row show its controls, also where buttons do not take the focus.
        tabIndex={-1}
        aria-level={book && depth + 1}
        data-id={t.id}
        data-name={t.id}
        data-depth={t.done || isDraft ? undefined : depth}
        data-moving={drag?.branch.has(t.id)}
        style={{ '--depth': depth } as React.CSSProperties}
      >
        {book && (
          <>
            {!t.done && !isDraft && <span className="grip" aria-hidden="true" onPointerDown={(e) => startDrag(e, { task: t, depth, inside, finished })}><Icon path={GRIP} /></span>}
            {inside ? (
              <button className="quiet fold" aria-expanded={!t.folded} aria-label={`Inside ${t.title}`} onClick={() => look((s) => editTask(s, t.id, { folded: !t.folded }))}><Icon path={DOWN} /></button>
            ) : <span className="fold" />}
          </>
        )}
        <input type="checkbox" checked={!!t.done} disabled={isDraft} aria-label={t.title || 'New task'} onChange={() => change(toggled(t, state.tasks), (s) => toggleTask(s, t.id, today))} />
        {editing === t.id ? <TitleField id={t.id} title={t.title} {...title} /> : (
          <button className="task" id={`task-${t.id}`} data-edited={edited.current === t.id} aria-description="Edit" onClick={() => { stop(); setEditing(t.id) }}>{t.title}</button>
        )}
        {!isDraft && (
          <span className="row-end">
            {inside > 0 && <i className="ring" data-glide role="img" aria-label={`${finished} of ${inside} inside done`} style={{ '--part': finished / inside } as React.CSSProperties} />}
            {!book && state.books.length > 1 && <button className="quiet in-book" aria-label={`Open ${bookName(state, t)}`} onClick={() => open(t.book)}>{bookName(state, t)}</button>}
            {t.time && <span key={t.time} className="when" data-glide>{clockAt(t.time)}</span>}
            <button className="quiet row-day" data-set={!!day} data-late={!t.done && !!t.day && t.day < today} aria-label={day ? `${day}, change day` : `Day for ${t.title}`} {...panelOf('day')}><span key={day || ''} data-glide>{day || <Icon path={DAY} />}</span></button>
            <button className="quiet row-more" aria-label={`More for ${t.title}`} {...panelOf('more')}><Icon path={MORE} /></button>
          </span>
        )}
        {panel?.id === t.id && panel.kind === 'day' && (
          <DayPanel
            key="day"
            task={t}
            today={today}
            close={() => setPanel(null)}
            save={(day, time) => (day !== t.day || time !== t.time) && apply((s) => editTask(s, t.id, { day, time }))}
            pick={pick}
          />
        )}
        {panel?.id === t.id && panel.kind === 'more' && (
          <Panel key="more" label={`More for ${t.title}`} close={() => setPanel(null)}>
            {book && (
              <>
                <button onClick={() => {
                  look((s) => editTask(s, t.id, { folded: false }))
                  write({ book: t.book, parent: t.id, before: null })
                }}><Icon path={PLUS} />Add inside</button>
                <div className="steps">
                  {STEPS.map(([step, name, icon]) => (
                    <button key={step} aria-label={name} title={name} aria-disabled={stepTask(state, t.id, step) === state} onClick={() => apply((s) => stepTask(s, t.id, step))}><Icon path={icon} /></button>
                  ))}
                </div>
              </>
            )}
            {state.books.filter((b) => b.id !== t.book).map((b) => (
              <button key={b.id} aria-label={`Move to ${b.name}`} onClick={() => {
                change(`Moved “${t.title}” to ${b.name}`, (s) => moveTask(s, t.id, { book: b.id, parent: null, before: null }))
                setPanel(null)
              }}><Icon path="M5 12h14M13 6l6 6-6 6" />{b.name}</button>
            ))}
            <button onClick={() => remove(t)}><Icon path="M5 7h14M10 4h4M7 7l1 13h8l1-13" />Delete</button>
          </Panel>
        )}
      </li>
    )
  }

  const fold = (key: string, depth: number, count: number, isOpen: boolean) => (
    <li key={`finished-${key}`} className="row" aria-level={book && depth + 1} style={{ '--depth': depth } as React.CSSProperties}>
      <button className="quiet finished" aria-expanded={isOpen} onClick={() => setOpened((all) => new Set(isOpen ? [...all].filter((k) => k !== key) : [...all, key]))}>
        <Icon path={DOWN} />Finished <span key={count} className="when" data-glide>{count}</span>
      </button>
    </li>
  )

  if (matrix) {
    return (
      <main className="all-tasks" data-view="matrix">
        <Moves />
        <h1>Tasks</h1>
        <Books state={state} matrix open={open} update={update} change={change} focusTop={() => (focusNext.current = '')} over={null} dragging={false} />
        <Matrix state={state} today={today} update={update} change={change} pick={pick} open={open} titleInput={titleInput} />
      </main>
    )
  }

  const groups = groupTasks(state.tasks, today)
  const within = Map.groupBy(state.tasks, (t) => t.parent) // once for the whole list, as branchOf for every row is slow
  const inside = (id: string): Task[] => (within.get(id) ?? []).flatMap((t) => [t, ...inside(t.id)])
  const flat = (tasks: Task[]) => tasks.map((task) => {
    const branch = inside(task.id)
    return row({ task, depth: 0, inside: branch.length, finished: branch.filter((t) => t.done).length })
  })
  const due = ([['Late', groups.late], ['Today', groups.now], ['Coming up', groups.coming]] as const).filter(([, tasks]) => tasks.length)

  return (
    <main className="all-tasks">
      {/* While a task is held, all that moves follows the pointer. */}
      <Moves when={drag ? 'held' : {}} />
      <h1>Tasks</h1>
      <Books state={state} open={open} update={update} change={change} focusTop={() => (focusNext.current = '')} over={drag?.drop && 'book' in drag.drop ? drag.drop.book : null} dragging={!!drag} />
      <AddTask
        key={book?.id ?? ''}
        today={book ? null : today}
        titleInput={titleInput}
        add={(task) => {
          const id = crypto.randomUUID()
          update((s) => {
            const last = s.tasks.find((t) => t.id === lastAdded.current && t.book === book?.id && !t.parent)
            const first = s.tasks.find((t) => t.book === book?.id && !t.parent)
            return addTask(s, { ...task, id, book: book?.id ?? s.books[0].id }, (last ? after(s.tasks, last) : first?.id) ?? null)
          })
          lastAdded.current = id
        }}
        leave={() => (lastAdded.current = null)}
      />

      {book ? rows.length > 0 && (
        <section className="plate" aria-label={book.name}>
          <ul key={book.id} ref={list} className="rows" data-order={state.books.indexOf(book)}>
            {rows.map((r) => ('task' in r ? row(r) : fold(r.fold, r.depth, r.count, r.open)))}
            {drag?.drop && 'top' in drag.drop && <li key="landing" className="landing" data-glide aria-hidden="true" style={{ translate: `0 ${drag.drop.top}px`, '--depth': drag.drop.depth } as React.CSSProperties} />}
          </ul>
        </section>
      ) : due.map(([name, tasks]) => (
        <section key={name} className="plate" data-group={name} aria-label={name}>
          <h2>{name}</h2>
          <ul className="rows" data-all>{flat(tasks)}</ul>
        </section>
      ))}
      {!(book ? rows.some((r) => 'task' in r && !r.task.done) : due.length) && (
        <div key={`clear ${!!book}`} className="all-clear">
          <i><Icon path="M5 12.500l4.500 4.500L19 7.500" /></i>
          <p>{book ? 'All clear' : 'Nothing due'}</p>
        </div>
      )}
      {!book && groups.finished.length > 0 && (
        <section className="plate" aria-label="Finished">
          <ul className="rows" data-all>
            {fold('', 0, groups.finished.length, opened.has(''))}
            {opened.has('') && flat(groups.finished)}
          </ul>
        </section>
      )}
      {drag && <div ref={ghost} className="ghost" data-name={drag.task.id} aria-hidden="true" style={{ translate: held.current }}>{drag.task.title}</div>}
    </main>
  )
}

function Books({ state, matrix = false, open, update, change, focusTop, over, dragging }: Pick<Props, 'state' | 'update' | 'change'> & {
  matrix?: boolean
  open: (id: string) => void
  focusTop: () => void
  /** The book a task is held over. */
  over: string | null
  dragging: boolean
}) {
  /** The book being named, '' for a new one. */
  const [naming, setNaming] = useState<string | null>(null)
  const [more, setMore] = useState(false)

  const field = (id: string, name: string) => {
    const save = (text: string, typing: boolean) => {
      if (text.trim() && text.trim() !== name) update((s) => (id ? renameBook(s, id, text) : addBook(s, { id: crypto.randomUUID(), name: text })))
      if (typing) focusTop()
      setNaming(null)
    }
    return (
      <input
        key="name"
        autoFocus
        defaultValue={name}
        maxLength={40}
        placeholder="Book name"
        aria-label={id ? `Name of ${name}` : 'New book'}
        onFocus={(e) => e.target.select()}
        onBlur={(e) => save(e.target.value, false)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Enter') save(e.currentTarget.value, true)
          if (e.key === 'Escape') save('', true)
        }}
      />
    )
  }

  return (
    <nav className="books" aria-label="Books" data-dragging={dragging}>
      <Moves when={dragging ? 'held' : {}} />
      <button aria-pressed={!matrix && !state.openBook} onClick={() => open('')}>All</button>
      <button className="to-matrix" aria-pressed={matrix} onClick={() => matrix || go('/tasks#matrix')}><Icon path="M4 4h6.500v6.500H4zM13.500 4H20v6.500h-6.500zM4 13.500h6.500V20H4zM13.500 13.500H20V20h-6.500z" />Matrix</button>
      {state.books.map((b, i) => {
        if (naming === b.id) return field(b.id, b.name)
        const on = !matrix && b.id === state.openBook
        const count = state.tasks.filter((t) => t.book === b.id).length
        return (
          <span key={b.id} className="book" data-on={on} data-book={b.id} data-over={over === b.id}>
            <button aria-pressed={on} onClick={() => open(b.id)} onDoubleClick={() => setNaming(b.id)}>{b.name}</button>
            {on && <button className="book-more" data-glide aria-label={`More for ${b.name}`} aria-expanded={more} onClick={() => setMore(!more)}><Icon path={MORE} /></button>}
            {on && more && (
              <Panel label={`More for ${b.name}`} close={() => setMore(false)}>
                <button onClick={() => { setNaming(b.id); setMore(false) }}><Icon path="M4 20h4L19 9l-4-4L4 16z" />Rename</button>
                {state.books.length > 1 && (
                  <>
                    <div className="steps">
                      <button aria-label="Move earlier" title="Move earlier" aria-disabled={i === 0} onClick={() => i > 0 && update((s) => moveBook(s, b.id, -1))}><Icon path="M19 12H5M11 6l-6 6 6 6" /></button>
                      <button aria-label="Move later" title="Move later" aria-disabled={i === state.books.length - 1} onClick={() => i < state.books.length - 1 && update((s) => moveBook(s, b.id, 1))}><Icon path="M5 12h14M13 6l6 6-6 6" /></button>
                    </div>
                    <button onClick={() => { change(`Deleted “${b.name}” and ${count} ${count === 1 ? 'task' : 'tasks'}`, (s) => deleteBook(s, b.id)); setMore(false) }}><Icon path="M5 7h14M10 4h4M7 7l1 13h8l1-13" />Delete</button>
                  </>
                )}
              </Panel>
            )}
          </span>
        )
      })}
      {naming === '' ? field('', '') : <button className="book-add" aria-label="New book" onClick={() => setNaming('')}><Icon path={PLUS} /></button>}
    </nav>
  )
}
