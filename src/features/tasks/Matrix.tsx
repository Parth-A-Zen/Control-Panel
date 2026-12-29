// Put away for now: nothing shows this or loads its styles. It was at /tasks#matrix.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type RefObject } from 'react'
import type { State } from '../../core/state.ts'
import { Panel } from '../../ui/Panel.tsx'
import { follow } from '../../ui/followPointer.ts'
import { clockAt } from '../../ui/format.ts'
import { Icon, DOWN, MORE, PLUS } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { DAY, DayPanel, GRIP, TitleField, bookName, dayText } from './TaskParts.tsx'
import { AREAS, addTask, branchOf, deleteTask, editTask, matrixOf, moveTask, setArea, toggleTask, deleted, toggled, type Area, type Task } from './rules.ts'
import './tasks.css'
import './matrix.css'

type Edit = (state: State) => State
type Props = {
  state: State
  today: string
  update: (change: Edit) => void
  /** Like update, but offers an undo. */
  change: (what: string, change: Edit) => void
  pick: (day: string) => void
  open: (book: string) => void
  titleInput: RefObject<HTMLInputElement | null>
}

/** `key` is the letter that sends a task there. */
const NAMES: Record<Area, { name: string; means: string; key: string }> = {
  now: { name: 'Do now', means: 'Urgent, important', key: 'd' },
  plan: { name: 'Plan', means: 'Not urgent, important', key: 'p' },
  hand: { name: 'Hand off', means: 'Urgent, not important', key: 'h' },
  let: { name: 'Let go', means: 'Not urgent, not important', key: 'l' },
  '': { name: 'Unsorted', means: '', key: '' },
}
/** How many tasks an area shows at first, and how many more each time. */
const FEW = 5
const MANY = 30

/** The matrix in small, with one area filled in. */
const Cell = ({ area, label }: { area: Area; label?: string }) => (
  <svg className="cell" viewBox="0 0 20 20" role={label ? 'img' : undefined} aria-label={label} aria-hidden={!label}>
    {AREAS.map((a, i) => <rect key={a} x={i % 2 ? 11 : 1} y={i > 1 ? 11 : 1} width="8" height="8" rx="2.500" data-on={a === area} />)}
  </svg>
)

/** One button for each area, laid out as the areas are. */
const Sort = ({ area, place }: { area: Area; place: (area: Area) => void }) => (
  <div className="sort">
    {AREAS.map((a) => (
      <button key={a} aria-pressed={a === area} aria-keyshortcuts={NAMES[a].key.toUpperCase()} title={`${NAMES[a].means} (${NAMES[a].key.toUpperCase()})`} onClick={() => place(a)}><Cell area={a} />{NAMES[a].name}</button>
    ))}
  </div>
)

/** Every open task by how urgent and how important it is. Where a task goes is always the choice of the person. */
export function Matrix({ state, today, update, change, pick, open, titleInput }: Props) {
  const areas = matrixOf(state.tasks)
  const within = Map.groupBy(state.tasks, (t) => t.parent)
  const byId = new Map(state.tasks.map((t) => [t.id, t]))
  // What is below is known by its spot: the id of a card, with that of the task inside it after a slash.
  const [editing, setEditing] = useState<string | null>(null)
  const edited = useRef(editing)
  edited.current = editing ?? edited.current
  const [panel, setPanel] = useState<{ spot: string; kind: 'day' | 'more' } | null>(null)
  const [unfolded, setUnfolded] = useState(new Set<string>())
  /** The unsorted task whose choices are shown. */
  const [chosen, setChosen] = useState('')
  const current = areas[''].find((t) => t.id === chosen) ?? areas[''][0]
  /** An area that a task is being typed in, and how many were before it. */
  const [adding, setAdding] = useState<{ area: Area; nth: number } | null>(null)
  const [limits, setLimits] = useState<Partial<Record<Area, number>>>({})
  /** Added or placed just now, so they show even where the rest is folded away. */
  const [fresh, setFresh] = useState(new Set<string>())
  const [drag, setDrag] = useState<{ task: Task; over: Area | null } | null>(null)
  const ghost = useRef<HTMLDivElement>(null)
  const held = useRef('')
  const focusNext = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (focusNext.current) document.getElementById(`task-${focusNext.current}`)?.focus({ preventScroll: true })
    focusNext.current = null
  })

  const keep = (id: string) => setFresh((all) => new Set(all).add(id))
  const place = (task: Task, area: Area) => {
    if (task.area === area) return
    change(`Moved “${task.title}” to ${NAMES[area].name}`, (s) => setArea(s, task.id, area))
    keep(task.id)
    setPanel(null)
    const at = areas[''].indexOf(task)
    const next = areas[''][at + 1] ?? areas[''][at - 1]
    // Sorting goes on with the next one. Any other task keeps the focus.
    if (at >= 0) setChosen(at ? next.id : '') // the first one is up by itself, also after an undo
    if (document.activeElement?.closest('.matrix')) focusNext.current = at >= 0 && next ? next.id : task.id
  }
  // Tasks outlive the render that a key or a drag began in.
  const live = useRef({ place, current, byId })
  live.current = { place, current, byId }

  // D, P, H and L place the task that has the focus, or else the first unsorted one.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as Element
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || target.matches('input:not([type=checkbox], [type=radio]), textarea')) return
      const area = AREAS.find((a) => NAMES[a].key === e.key.toLowerCase())
      const { byId, current, place } = live.current
      const task = byId.get(target.closest<HTMLElement>('.matrix .row')?.dataset.id ?? '') ?? current
      if (area && task) place(task, area)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  const add = (title: string, area: Area) => {
    const id = crypto.randomUUID()
    update((s) => addTask(s, { id, title, day: '', time: '', area }))
    keep(id)
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const input = titleInput.current!
    if (!input.value.trim()) return
    add(input.value, '')
    input.value = ''
    input.focus()
  }
  /** Takes a task away, and gives the focus to the one that comes up in its place. */
  const away = (task: Task, what: string, edit: Edit) => {
    const branch = branchOf(state.tasks, task.id)
    const all = [...document.querySelectorAll<HTMLElement>('.matrix .row[data-spot]:not([inert], [inert] *)')]
    const at = all.findIndex((el) => el.contains(document.activeElement))
    const left = (el: HTMLElement) => !el.dataset.spot!.split('/').some((id) => branch.has(id))
    if (at >= 0) focusNext.current = (all.slice(at).find(left) ?? all.slice(0, at).findLast(left))?.dataset.spot ?? null
    change(what, edit)
    setPanel(null)
  }

  const row = (t: Task, card: Task, depth: number, inside: Task[]) => {
    const spot = t === card ? t.id : `${card.id}/${t.id}`
    const day = t.day && dayText(t.day, today)
    const left = inside.filter((i) => !i.done).length
    const above = t === card && t.parent && byId.get(t.parent)
    const panelOf = (kind: 'day' | 'more') => ({
      'aria-expanded': panel?.spot === spot && panel.kind === kind,
      onClick: () => setPanel(panel?.spot === spot && panel.kind === kind ? null : { spot, kind }),
    })
    const save = (_: string, text: string) => {
      const title = text.trim()
      if (title && title !== t.title) update((s) => editTask(s, t.id, { title }))
      setEditing(null)
    }
    const back = () => {
      focusNext.current = spot
      setEditing(null)
    }
    const ring = inside.length > 0 && <i className="ring" role="img" aria-label={`${inside.length - left} of ${inside.length} inside done`} style={{ '--part': 1 - left / inside.length } as CSSProperties} />
    return (
      <li
        key={spot}
        className="row"
        tabIndex={-1} // as in the lists, so that a tap shows its controls
        aria-level={depth + 1}
        data-id={t.id}
        data-spot={spot}
        data-name={spot}
        data-moving={drag?.task.id === t.id}
        data-current={!card.area && t === current}
        style={{ '--depth': depth } as CSSProperties}
        onClick={(e) => !card.area && t === card && !(e.target as Element).closest('.sort') && setChosen(t.id)}
      >
        <span className="grip" aria-hidden="true" onPointerDown={(e) => startDrag(e, t)}><Icon path={GRIP} /></span>
        <input type="checkbox" checked={false} aria-label={t.title} onChange={() => away(t, toggled(t, state.tasks), (s) => toggleTask(s, t.id, today))} />
        {editing === spot ? <TitleField id={spot} title={t.title} save={save} cancel={back} next={(id, text) => { save(id, text); back() }} /> : (
          <button className="task" id={`task-${spot}`} data-edited={edited.current === spot} aria-description="Edit" onClick={() => { setPanel(null); setEditing(spot) }}>{t.title}</button>
        )}
        <span className="row-end" data-bare={!inside.length && !t.day && !(t !== card && t.area)}>
          {t !== card && t.area && <Cell area={t.area} label={`In ${NAMES[t.area].name}`} />}
          {t === card && left > 0 ? (
            <button className="quiet fold" aria-expanded={unfolded.has(t.id)} aria-label={`Inside ${t.title}`} onClick={() => setUnfolded((all) => new Set(all.has(t.id) ? [...all].filter((id) => id !== t.id) : [...all, t.id]))}>{ring}<Icon path={DOWN} /></button>
          ) : ring}
          {t.time && <span key={t.time} className="when" data-glide>{clockAt(t.time)}</span>}
          <button className="quiet row-day" data-set={!!day} data-late={!!t.day && t.day < today} data-today={t.day === today} aria-label={day ? `${day}, change day` : `Day for ${t.title}`} {...panelOf('day')}><span key={day} data-glide>{day || <Icon path={DAY} />}</span></button>
          <button className="quiet row-more" aria-label={`More for ${t.title}`} {...panelOf('more')}><Icon path={MORE} /></button>
        </span>
        {above && <span className="in-task"><Icon path="M7 5v8h10M13 9l4 4-4 4" /><span><span className="sr-only">Inside </span>{above.title}</span></span>}
        {!card.area && t === current && <div className="sort-now" data-glide><Sort area="" place={(area) => place(t, area)} /></div>}
        {panel?.spot === spot && panel.kind === 'day' && (
          <DayPanel
            key="day"
            task={t}
            today={today}
            close={() => setPanel(null)}
            save={(when) => update((s) => editTask(s, t.id, when))}
            pick={pick}
          />
        )}
        {panel?.spot === spot && panel.kind === 'more' && (
          <Panel key="more" label={`More for ${t.title}`} close={() => setPanel(null)}>
            <Sort area={t.area} place={(area) => place(t, area)} />
            {t.area && <button onClick={() => place(t, '')}><Cell area="" />Unsorted</button>}
            <button onClick={() => open(t.book)}><Icon path="M5 4h12a2 2 0 012 2v14H7a2 2 0 01-2-2zM5 18a2 2 0 012-2h12" />See in {bookName(state, t)}</button>
            {state.books.filter((b) => b.id !== t.book).map((b) => (
              <button key={b.id} aria-label={`Move to ${b.name}`} onClick={() => {
                change(`Moved “${t.title}” to ${b.name}`, (s) => moveTask(s, t.id, { book: b.id, parent: null, before: null }))
                setPanel(null)
              }}><Icon path="M5 12h14M13 6l6 6-6 6" />{b.name}</button>
            ))}
            <button onClick={() => away(t, deleted(t, state.tasks), (s) => deleteTask(s, t.id))}><Icon path="M5 7h14M10 4h4M7 7l1 13h8l1-13" />Delete</button>
          </Panel>
        )}
      </li>
    )
  }
  const allInside = (t: Task): Task[] => (within.get(t.id) ?? []).flatMap((i) => [i, ...allInside(i)])
  const card = (card: Task) => {
    const show = (t: Task, depth: number): React.ReactNode[] => [
      row(t, card, depth, allInside(t)),
      ...(unfolded.has(card.id) ? (within.get(t.id) ?? []).filter((i) => !i.done).flatMap((i) => show(i, depth + 1)) : []),
    ]
    return show(card, 0)
  }

  const startDrag = (e: React.PointerEvent<HTMLElement>, task: Task) => {
    let over: Area | null = null
    follow(e, ghost, held, (at) => {
      over = (document.elementFromPoint(at.x, at.y)?.closest<HTMLElement>('[data-area]')?.dataset.area as Area) ?? null
      setDrag((last) => (last?.over === over ? last : { task, over }))
    }, () => setDrag(null), () => {
      const now = live.current.byId.get(task.id)
      if (over !== null && now) live.current.place(now, over)
    })
  }

  const area = (a: Area) => {
    const tasks = areas[a]
    const limit = limits[a] ?? FEW
    const shown = tasks.filter((t, i) => i < limit || fresh.has(t.id) || t === current)
    const { name, means } = NAMES[a]
    const typing = adding?.area === a
    return (
      <section key={a} className="plate area" data-area={a} data-over={drag?.over === a && drag.task.area !== a} aria-label={means ? `${name}: ${means}` : name}>
        <header>
          {a && <Cell area={a} />}
          <h2>{name}</h2>
          {tasks.length > 0 && <span key={tasks.length} className="when" data-glide>{tasks.length}</span>}
          {a && <button className="quiet" data-glide aria-label={`Add to ${name}`} onClick={() => setAdding({ area: a, nth: 0 })}><Icon path={PLUS} /></button>}
        </header>
        {(shown.length > 0 || typing) && (
          <ul className="rows" data-long={limit > FEW}>
            {shown.flatMap(card)}
            {typing && (
              <li key={`new ${adding.nth}`} className="row">
                <input type="checkbox" disabled aria-label="New task" />
                <TitleField
                  id="new"
                  title=""
                  save={(_, text) => { if (text.trim()) add(text, a); setAdding(null) }}
                  cancel={() => setAdding(null)}
                  next={(_, text) => { if (text.trim()) add(text, a); setAdding(text.trim() ? { area: a, nth: adding.nth + 1 } : null) }}
                />
              </li>
            )}
          </ul>
        )}
        {(shown.length < tasks.length || limit > FEW) && (
          <div className="area-more">
            {shown.length < tasks.length && <button className="quiet" data-glide onClick={() => setLimits({ ...limits, [a]: limit > FEW ? limit + MANY : MANY })}><span key={shown.length - tasks.length} data-glide>{tasks.length - shown.length} more</span></button>}
            {limit > FEW && <button className="quiet" data-glide onClick={() => setLimits({ ...limits, [a]: FEW })}>Fewer</button>}
          </div>
        )}
      </section>
    )
  }

  return (
    <>
      <Moves when={drag ? 'held' : {}} />
      <form className="add" onSubmit={submit}>
        <input ref={titleInput} maxLength={200} required placeholder="What needs doing?" aria-label="New task" />
        <button>Add task</button>
      </form>
      <div className="matrix" data-sorting={areas[''].length > 0}>
        {areas[''].length > 0 && area('')}
        <div className="areas">
          <span className="axis" data-glide aria-hidden="true">Urgent</span>
          <span className="axis" data-glide aria-hidden="true">Not urgent</span>
          <span className="axis" data-glide aria-hidden="true">Important</span>
          <span className="axis" data-glide aria-hidden="true">Not important</span>
          {AREAS.map(area)}
        </div>
      </div>
      {drag && <div ref={ghost} className="ghost" data-name={drag.task.id} aria-hidden="true" style={{ translate: held.current }}>{drag.task.title}</div>}
    </>
  )
}
