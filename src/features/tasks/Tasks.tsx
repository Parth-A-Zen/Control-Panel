import { useLayoutEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react'
import type { State } from '../../core/state.ts'
import { Panel } from '../../ui/Panel.tsx'
import { follow } from '../../ui/followPointer.ts'
import { clockAt } from '../../ui/format.ts'
import { Icon, DOWN, MORE, PLUS } from '../../ui/icons.tsx'
import { Moves, calm } from '../../ui/moves.ts'
import { Details, STEPS } from './Details.tsx'
import { Find } from './Find.tsx'
import { NewTask, type Kept } from './NewTask.tsx'
import { Box, SeveralBar, newChoice, startWith } from './Several.tsx'
import { BELL, BOLT, DAY, DayPanel, GRIP, LeftActs, NOTES, REPEAT, STAR, TitleField, bookName, cancelText, dayText, remindersText, repeatText, rescheduled, toggleText, type TitleProps } from './TaskParts.tsx'
import { NO_FILTER, addBook, addTask, after, ahead, branchOf, cancelTask, deleteBook, deleteTask, editTask, findTasks, groupTasks, hasReminder, isFilter, isFinished, isImportant, isInInbox, isLeftOver, isUrgent, lengthText, moveBook, moveTask, outline, placeTask, remindsOf, renameBook, stepTask, toggleTask, deleted, type Place, type Row, type Task } from './rules.ts'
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
}
type Shown = Extract<Row, { task: Task }>
/** How far a drag goes sideways to reach the next level. */
const LEVEL = 24
/** How many of the found tasks are shown at first, and with each Show more. */
const SOME = 50
/** How many of the Inbox are, so that what is coming up stays near. */
const FEW = 10
/** Too narrow for the books beside the list. Not in the styles, or moves.ts could not see the change coming. */
const NARROW = matchMedia('(max-width: 68rem)')
const watchNarrow = (tell: () => void) => {
  NARROW.addEventListener('change', tell)
  return () => NARROW.removeEventListener('change', tell)
}

/** Every task, in books. All gathers the ones with a date, and those without one in the Inbox; a book shows its tasks inside one another. */
export function AllTasks({ state, today, update, change, look, pick }: Props) {
  const narrow = useSyncExternalStore(watchNarrow, () => NARROW.matches)
  const [asked, setFilter] = useState(NO_FILTER)
  const filter = state.books.some((b) => b.id === asked.book) ? asked : { ...asked, book: '' } // the book may be deleted
  const [most, setMost] = useState(SOME)
  const [mostInbox, setMostInbox] = useState(FEW)
  /** While something is looked for, what is found takes the place of the list, and works as All does. */
  const found = isFilter(filter) ? findTasks(state.tasks, filter, today) : null
  const book = found ? undefined : state.books.find((b) => b.id === state.openBook)
  const [editing, setEditing] = useState<string | null>(null)
  /** The one last edited, whose field fades back into plain text. */
  const edited = useRef(editing)
  edited.current = editing ?? edited.current
  /** A new task being typed in the list. It is not saved until it has a title. */
  const [draft, setDraft] = useState<(Place & { id: string }) | null>(null)
  /** The task whose day is being chosen. */
  const [panel, setPanel] = useState<string | null>(null)
  /** The task whose details are shown, last. Before it, the ones it was opened from. */
  const [trail, setTrail] = useState(() => [location.hash.slice(1)].filter(Boolean)) // /tasks#id opens one
  const way = trail.flatMap((id) => state.tasks.find((t) => t.id === id) ?? []) // another tab can delete one
  const detailed = way.at(-1)
  const kept = useRef<Kept>(null)
  /** Levels whose finished tasks are unfolded. */
  const [opened, setOpened] = useState(new Set<string>())
  const [drag, setDrag] = useState<{ task: Task; branch: Set<string>; drop: { book: string } | { top: number; depth: number } | null } | null>(null)
  const [choice] = useState(newChoice)
  const selecting = useSyncExternalStore(choice.watch, () => choice.on)
  /** The tasks on the page, from top to bottom. The rows fill this in as they are made. */
  const listed: string[] = []
  const list = useRef<HTMLUListElement>(null)
  const ghost = useRef<HTMLDivElement>(null)
  /** Where the held task is on screen. */
  const held = useRef('')
  /** Tasks typed one after another at the top stay in that order. */
  const lastAdded = useRef<string | null>(null)
  /** What gets the focus once the page has changed: a task, or '' for a new one above the books. */
  const focusNext = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (focusNext.current === null) return
    const target = focusNext.current ? document.getElementById(`task-${focusNext.current}`) : document.getElementById('new-title') ?? document.getElementById('new-task')
    focusNext.current = null
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'instant' : 'smooth' })
  })
  /** The row the details were opened from. It gets the focus back, without the list going there. */
  const from = useRef<string>(undefined)
  useLayoutEffect(() => {
    if (!detailed && from.current && document.activeElement === document.body) document.getElementById(`task-${from.current}`)?.focus({ preventScroll: true })
    from.current = detailed && way[0].id
  }, [detailed?.id])
  // A drag outlives the render it began in, so it has to reach the newest of these.
  const live = useRef({ state, change })
  live.current = { state, change }

  /** Leaves everything alone, the undo too, when nothing would change. */
  const apply = (edit: Edit) => {
    if (edit(state) !== state) update(edit)
  }
  /** What is found may not be any more after a change, so there it offers an undo. */
  const rename = (id: string, text: string) => {
    const edit = (s: State) => typed(s, id, text)
    if (found && edit(state) !== state) change(`Renamed “${text.trim()}”`, edit)
    else apply(edit)
  }
  const shown = draft ? placeTask(state, { ...draft, title: '', day: '', time: '' }, draft.before) : state
  const rows = book ? outline(shown.tasks, book.id, opened) : []

  const open = (id: string) => {
    look((s) => ({ ...s, openBook: id }))
    setFilter(NO_FILTER)
    setOpened(new Set())
    setTrail([])
    stop()
    lastAdded.current = null
    scrollTo({ top: 0, behavior: calm() ? 'instant' : 'smooth' }) // the books stay in view far down a list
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
      rename(id, text)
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
      rename(id, text)
      if (!book) {
        focusOn(saved.tasks.find((t) => t.id === id)!, true)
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

  /** For when tasks and what is inside them leave the list. */
  const focusBeside = (...gone: string[]) => {
    if (way.length > 1 && gone[0] === detailed!.id) return // it goes back to the details of what this was inside
    const all = [...document.querySelectorAll('.task:not([inert] *)')].map((e) => e.id.slice(5))
    const ids = new Set(gone)
    const branch = branchOf(state.tasks, ids)
    const at = all.findIndex((id) => ids.has(id))
    if (at < 0) return
    focusNext.current = all.slice(at).find((id) => !branch.has(id)) ?? all[at - 1] ?? ''
  }
  /** For when a task has changed. In All it is up to `stays` whether it is still there. */
  const focusOn = (task: Task, stays: boolean) => {
    if (found ? findTasks([task], filter, today).length : stays) focusNext.current = task.id
    else focusBeside(task.id)
  }
  const remove = (task: Task) => {
    focusBeside(task.id)
    change(deleted(task, state.tasks), (s) => deleteTask(s, task.id))
    setTrail(way.slice(0, -1).map((t) => t.id))
  }
  const cancel = (task: Task) => {
    focusBeside(task.id)
    change(cancelText(task, state.tasks, today), (s) => cancelTask(s, task.id, today))
    setPanel(null)
  }
  const details = detailed && (
    <Details
      key={detailed.id}
      task={detailed}
      state={state}
      today={today}
      listed={detailed.book === book?.id}
      update={update}
      change={change}
      back={() => setTrail(way.slice(0, -1).map((t) => t.id))}
      open={(id) => setTrail([...way.map((t) => t.id), id])}
      cancel={() => {
        cancel(detailed)
        setTrail(way.slice(0, -1).map((t) => t.id))
      }}
      remove={() => remove(detailed)}
    />
  )

  /** Does something with all that are chosen, which ends the choosing. */
  const act = (what: string, edit: Edit) => {
    if (edit(state) !== state) {
      focusBeside(...choice.ids)
      change(what, edit)
    }
    choice.stop()
  }

  const startDrag = (e: PointerEvent<HTMLElement>, { task, depth }: Shown) => {
    const from = e.clientX
    const branch = branchOf(state.tasks, task.id)
    let place: Place | null = null

    const look = (at: { x: number; y: number }) => {
      const hit = document.elementFromPoint(at.x, at.y)
      if (hit?.closest('.books')) {
        const over = hit.closest<HTMLElement>('[data-book]')?.dataset.book
        place = !over || over === task.book ? null : { book: over, parent: null, before: null }
        setDrag({ task, branch, drop: place && { book: place.book } })
        // Near its ends the list of books scrolls along.
        const books = hit.closest('.book-list')
        if (!books) return
        const box = books.getBoundingClientRect()
        const { scrollLeft, scrollTop } = books
        const past = (at: number, from: number, to: number) => (Math.min(0, at - from - 32) + Math.max(0, at - to + 32)) / 4
        books.scrollBy(past(at.x, box.left, box.right), past(at.y, box.top, box.bottom))
        return books.scrollLeft !== scrollLeft || books.scrollTop !== scrollTop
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

  const row = ({ task: t, depth, inside, kept, finished }: Shown) => {
    const isDraft = draft?.id === t.id
    if (!isDraft) listed.push(t.id)
    const late = isLeftOver(t, today)
    const left = late && !book
    const loose = !book && !found && isInInbox(t)
    const day = t.day && (book || found || t.day !== today) && dayText(t.day, today)
    const marks = [isImportant(t.area) && ['Important', STAR], isUrgent(t.area) && ['Urgent', BOLT], hasReminder(t) && [`Reminder, ${remindersText(ahead(t).length ? ahead(t) : remindsOf(t)).toLowerCase()}`, BELL], t.repeat && !t.done && [repeatText(t.repeat), REPEAT], t.notes && ['Notes', NOTES]].filter((m) => !!m)
    const forDay = { 'aria-expanded': panel === t.id, onClick: () => setPanel(panel === t.id ? null : t.id) }
    const more = <button className="quiet row-more" disabled={selecting} aria-label={`Details of ${t.title}`} aria-expanded={detailed?.id === t.id} onClick={() => { setPanel(null); setTrail(detailed?.id === t.id ? [] : [t.id]) }}><Icon path={MORE} /></button>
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
        data-left={left || undefined}
        data-cancelled={t.cancelled}
        data-moving={drag?.branch.has(t.id)}
        style={{ '--depth': depth } as React.CSSProperties}
      >
        {book && (
          <>
            {!t.done && !isDraft && <span className="grip" aria-hidden="true" onPointerDown={(e) => startDrag(e, { task: t, depth, inside, kept, finished })}><Icon path={GRIP} /></span>}
            {inside ? (
              <button className="quiet fold" aria-expanded={!t.folded} aria-label={`Inside ${t.title}`} onClick={() => look((s) => editTask(s, t.id, { folded: !t.folded }))}><Icon path={DOWN} /></button>
            ) : <span className="fold" />}
          </>
        )}
        <Box choice={choice} selecting={selecting} id={t.id} title={t.title} checked={!!t.done} disabled={isDraft} aria-label={t.title || 'New task'} onChange={(e) => {
          if ((left || loose || found) && e.target.matches(':focus-visible')) focusBeside(t.id)
          change(toggleText(t, state.tasks, today), (s) => toggleTask(s, t.id, today))
        }} />
        {editing === t.id ? <TitleField id={t.id} title={t.title} {...title} /> : (
          <button className="task" id={`task-${t.id}`} inert={selecting} data-edited={edited.current === t.id} aria-description="Edit" onClick={() => { stop(); setEditing(t.id) }}>{t.title}</button>
        )}
        {!isDraft && (
          <span className="row-end">
            {(marks.length > 0 || t.cancelled || t.length) && <span className="row-marks">{t.cancelled && <span data-glide>Cancelled</span>}{marks.map(([name, icon]) => <i key={name} data-glide role="img" aria-label={name} title={name}><Icon path={icon} /></i>)}{t.length && <span key={t.length} className="row-length" data-glide>{lengthText(t.length)}</span>}</span>}
            {kept > 0 && <i className="ring" data-glide role="img" aria-label={`${finished} of ${kept} inside done`} style={{ '--part': finished / kept } as React.CSSProperties} />}
            {!book && state.books.length > 1 && <button className="quiet in-book" disabled={selecting} aria-label={`Open ${bookName(state, t)}`} onClick={() => open(t.book)}><span key={t.book} data-glide>{bookName(state, t)}</span></button>}
            {t.time && <span key={t.time} className="when" data-glide>{clockAt(t.time)}</span>}
            {left ? <span className="when row-day"><span data-glide>{day}</span></span> : <button className="quiet row-day" disabled={selecting} data-set={!!day} data-late={late} aria-label={day ? `${day}, change day` : `Day for ${t.title}`} {...forDay}><span key={day || ''} data-glide>{day || <Icon path={DAY} />}</span></button>}
            {!left && more}
          </span>
        )}
        {left && <LeftActs task={t} inert={selecting} open={panel === t.id} reschedule={forDay.onClick} cancel={() => cancel(t)}>{more}</LeftActs>}
        {panel === t.id && (
          <DayPanel
            key="day"
            task={t}
            today={today}
            close={() => setPanel(null)}
            save={(when) => {
              if (!left && !loose && !found) return update((s) => editTask(s, t.id, when))
              const next = { ...t, ...when }
              focusOn(next, loose ? isInInbox(next) : isLeftOver(next, today))
              change(rescheduled(t, when, today), (s) => editTask(s, t.id, when))
            }}
            pick={pick}
          />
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

  const groups = groupTasks(found ? [] : state.tasks, today)
  const within = Map.groupBy(state.tasks, (t) => t.parent) // once for the whole list, as branchOf for every row is slow
  const inside = (id: string): Task[] => (within.get(id) ?? []).flatMap((t) => [t, ...inside(t.id)])
  const flat = (tasks: Task[]) => tasks.map((task) => {
    const branch = inside(task.id)
    return row({ task, depth: 0, inside: branch.length, kept: branch.filter((t) => !t.cancelled).length, finished: branch.filter(isFinished).length })
  })
  const due = ([['Left over', groups.left], ['Today', groups.now], ['Inbox', groups.inbox.slice(0, mostInbox)], ['Coming up', groups.coming]] as const).filter(([, tasks]) => tasks.length)
  /** `next` is the first of those, which gets the focus when this was pressed with the keyboard. */
  const showMore = (count: number, next: string, show: () => void) => (
    <li key="more" className="row">
      <button className="quiet finished" onClick={(e) => {
        if (!e.detail) focusNext.current = next
        show()
      }}><Icon path={DOWN} />Show more <span key={count} className="when" data-glide>{count}</span></button>
    </li>
  )

  const some = found ? found.length : book ? rows.length : due.flatMap(([, tasks]) => tasks).length + groups.finished.length

  return (
    <main className="all-tasks" data-narrow={narrow} data-selecting={selecting} data-covered={narrow && !!details} data-many={some > 200}>
      {/* While a task is held, all that moves follows the pointer. */}
      <Moves when={drag ? 'held' : {}} />
      <h1>Tasks</h1>
      {(some > 0 || selecting) && <button className="quiet select" aria-pressed={selecting} onClick={selecting ? choice.stop : () => { stop(); choice.start() }}>Select</button>}
      <div className="task-side plate" data-narrow={narrow}>
        <div className="side-body">
          {!narrow && details || <>
          <NewTask
            kept={kept}
            books={state.books}
            openBook={state.openBook}
            today={today}
            narrow={narrow}
            add={(task) => {
              const id = crypto.randomUUID()
              const above = lastAdded.current
              update((s) => {
                const beside = s.tasks.filter((t) => t.book === task.book && !t.parent)
                const last = beside.find((t) => t.id === above)
                return addTask(s, { ...task, id }, (last ? after(s.tasks, last) : beside[0]?.id) ?? null)
              })
              lastAdded.current = id
              return id
            }}
            leave={() => (lastAdded.current = null)}
          />
          <Books state={state} narrow={narrow} open={open} update={update} change={change} focusTop={() => (focusNext.current = '')} over={drag?.drop && 'book' in drag.drop ? drag.drop.book : null} dragging={!!drag} />
          </>}
        </div>
      </div>
      <div className="task-list" {...startWith(choice, stop)}>
        <Find filter={filter} found={found?.length} books={state.books} set={(next) => { setFilter(next); setMost(SOME) }} />
        {found ? found.length > 0 && (
          <section className="plate" data-open={found.some((t) => t.id === panel)} aria-label="Found">
            <ul key="found" className="rows" data-all>
              {flat(found.slice(0, most))}
              {found.length > most && showMore(found.length - most, found[most].id, () => setMost(most + SOME))}
            </ul>
          </section>
        ) : book ? rows.length > 0 && (
          <section className="plate" aria-label={book.name}>
            <ul key={book.id} ref={list} className="rows" data-order={state.books.indexOf(book)}>
              {rows.map((r) => ('task' in r ? row(r) : fold(r.fold, r.depth, r.count, r.open)))}
              {drag?.drop && 'top' in drag.drop && <li key="landing" className="landing" data-glide aria-hidden="true" style={{ translate: `0 ${drag.drop.top}px`, '--depth': drag.drop.depth } as React.CSSProperties} />}
            </ul>
          </section>
        ) : due.map(([name, tasks]) => (
          <section key={name} className="plate" data-group={name} data-open={tasks.some((t) => t.id === panel)} aria-label={name}>
            <h2>{name}{name === 'Inbox' && <span key={groups.inbox.length} className="when" data-glide>{groups.inbox.length}</span>}</h2>
            <ul className="rows" data-all>
              {flat(tasks)}
              {name === 'Inbox' && groups.inbox.length > mostInbox && showMore(groups.inbox.length - mostInbox, groups.inbox[mostInbox].id, () => setMostInbox(mostInbox + SOME))}
            </ul>
          </section>
        ))}
        {found?.length === 0 && <p key="none" className="all-clear" data-glide>Nothing found</p>}
        {!found && !(book ? rows.some((r) => 'task' in r && !r.task.done) : due.length) && (
          <div key={`clear ${!!book}`} className="all-clear" data-glide>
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
      </div>
      {narrow && details && <div className="details-cover plate">{details}</div>}
      {selecting && <SeveralBar choice={choice} shown={listed} state={state} today={today} act={act} />}
      {drag && <div ref={ghost} className="ghost" data-name={drag.task.id} aria-hidden="true" style={{ translate: held.current }}>{drag.task.title}</div>}
    </main>
  )
}

function Books({ state, narrow, open, update, change, focusTop, over, dragging }: Pick<Props, 'state' | 'update' | 'change'> & {
  narrow: boolean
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
      if (text.trim() && text.trim() !== name) {
        if (!id) added.current = crypto.randomUUID()
        const book = { id: id || added.current, name: text }
        update((s) => (id ? renameBook(s, id, text) : addBook(s, book)))
      }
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
          if (e.key === 'Enter') {
            e.preventDefault() // or it would also press New task, which gets the focus
            save(e.currentTarget.value, true)
          }
          if (e.key === 'Escape') save('', true)
        }}
      />
    )
  }

  const at = state.books.findIndex((b) => b.id === state.openBook)
  const book = state.books[at]
  const count = state.tasks.filter((t) => t.book === state.openBook).length
  const steps = narrow
    ? [[-1, 'Move earlier', 'M19 12H5M11 6l-6 6 6 6'], [1, 'Move later', 'M5 12h14M13 6l6 6-6 6']] as const
    : [[-1, 'Move up', STEPS[0][2]], [1, 'Move down', STEPS[1][2]]] as const
  const menu = book && more && (
    <Panel label={`More for ${book.name}`} close={() => setMore(false)}>
      <button onClick={() => { setNaming(book.id); setMore(false) }}><Icon path="M4 20h4L19 9l-4-4L4 16z" />Rename</button>
      {state.books.length > 1 && (
        <>
          <div className="steps">
            {steps.map(([step, name, icon]) => {
              const end = !state.books[at + step]
              return <button key={step} aria-label={name} title={name} aria-disabled={end} onClick={() => end || update((s) => moveBook(s, book.id, step))}><Icon path={icon} /></button>
            })}
          </div>
          <button onClick={() => { change(`Deleted “${book.name}” and ${count} ${count === 1 ? 'task' : 'tasks'}`, (s) => deleteBook(s, book.id)); setMore(false) }}><Icon path="M5 7h14M10 4h4M7 7l1 13h8l1-13" />Delete</button>
        </>
      )}
    </Panel>
  )

  // The open book stays in sight in the list, and so does one just added.
  const list = useRef<HTMLUListElement>(null)
  const added = useRef('')
  const last = useRef<HTMLUListElement>(null)
  useLayoutEffect(() => {
    const box = list.current!
    const el = box.querySelector<HTMLElement>(added.current ? `[data-id="${added.current}"]` : 'li:not([inert]):has([data-on=true])')
    added.current = ''
    if (el) {
      box.scrollTo({
        left: Math.max(el.offsetLeft + el.offsetWidth - box.clientWidth, Math.min(box.scrollLeft, el.offsetLeft)),
        top: Math.max(el.offsetTop + el.offsetHeight - box.clientHeight, Math.min(box.scrollTop, el.offsetTop)),
        behavior: last.current === box && !calm() ? 'smooth' : 'instant',
      })
    }
    last.current = box
  }, [state.openBook, at, state.books.length, narrow])

  const left = new Map<string, number>()
  for (const t of state.tasks) if (!t.done) left.set(t.book, (left.get(t.book) ?? 0) + 1)
  return (
    <nav key={`${narrow}`} className="books" data-glide data-narrow={narrow} aria-label="Books" data-dragging={dragging}>
      <Moves when={dragging ? 'held' : {}} />
      <ul ref={list} className="book-list">
        <li><span className="book" data-on={!state.openBook}><button aria-pressed={!state.openBook} onClick={() => open('')}>All</button></span></li>
        {state.books.map((b) => {
          const on = b === book
          const todo = left.get(b.id) ?? 0
          return (
            <li key={b.id} data-id={b.id}>
              {naming === b.id ? field(b.id, b.name) : (
                <span className="book" data-on={on} data-book={b.id} data-over={over === b.id || undefined}>
                  <button aria-pressed={on} aria-label={`${b.name}, ${todo} open`} onClick={() => open(b.id)} onDoubleClick={() => setNaming(b.id)}>
                    <span className="book-name">{b.name}</span><span key={todo} className="when" data-glide>{todo}</span>
                  </button>
                  {on && <button className="book-more" data-glide aria-label={`More for ${b.name}`} aria-expanded={more} onClick={() => setMore(!more)}><Icon path={MORE} /></button>}
                </span>
              )}
              {on && !narrow && menu}
            </li>
          )
        })}
      </ul>
      {naming === '' ? field('', '') : <button data-glide className="quiet book-add" aria-label="New book" onClick={() => setNaming('')}><Icon path={PLUS} />{!narrow && 'New book'}</button>}
      {/* The row cuts off what is in it, so there it goes below. */}
      {narrow && menu}
    </nav>
  )
}
