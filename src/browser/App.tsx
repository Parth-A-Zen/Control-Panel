import { useEffect, useInsertionEffect, useRef, useState, type FormEvent } from 'react'
import { BLANK, DATA, itemsOf, stateText } from '../core/folder.ts'
import { goBack } from '../core/files.ts'
import { byNeed, pace } from '../core/goals.ts'
import {
  PANELS, originAt,
  addDays, addTask, dateOf, dayKey, deleteTask, knownPanels, monthGrid, parseState, tasksFor, toggleTask,
  type State,
} from '../core/panel.ts'
import { CalendarPage } from './CalendarPage.tsx'
import { Dock } from './Dock.tsx'
import { Files } from './Files.tsx'
import { useEmptyTrash } from './fileStore.ts'
import { clock, clockAt, deleted, format, longDate, toggled } from './format.ts'
import { Goals } from './Goals.tsx'
import { Habits } from './Habits.tsx'
import { Home } from './Home.tsx'
import { Lms } from './Lms.tsx'
import { Moves } from './moves.ts'
import { PAGES, go, usePage } from './pages.tsx'
import { Scene } from './Scene.tsx'
import { Settings } from './Settings.tsx'
import { Side } from './Side.tsx'
import { Ask, StorageNotice } from './StorageParts.tsx'
import { changed, hostFiles, keepInFolder, lookAgain, storage } from './sync.ts'
import { AllTasks } from './Tasks.tsx'
import { Tools } from './Tools.tsx'
import { Tree } from './Tree.tsx'
import { KEY, follow, latest, loadSaved, make, saved, start } from './storage.ts'

type Update = (change: (state: State) => State) => void
/** Makes a change and offers to undo it. */
type Change = (what: string, change: (state: State) => State) => void
type View = { state: State; update: Update; day: string; today: string; pick: (day: string) => void }

type Undo = { what: string; before: State }
/** Deleted files are still in the trash of the folder after a reload, so bringing them back is still on offer. */
const UNDO = 'control-panel-undo'
function lastUndo(): Undo | null {
  try {
    const { what, before, after } = JSON.parse(sessionStorage.getItem(UNDO)!)
    return after === localStorage.getItem(KEY) ? { what: String(what), before: parseState(JSON.stringify(before)) } : null
  } catch {
    return null // there is none
  }
}
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

const percent = (hours: number, minutes: number) => `${((hours * 60 + minutes) / 1440) * 100}%`

function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => {
      const next = new Date()
      setNow((last) => (Math.floor(+last / 60000) === Math.floor(+next / 60000) ? last : next))
    }, 1000)
    return () => clearInterval(timer)
  }, [])
  return now
}

export function App() {
  const page = usePage()
  const [first] = useState(start)
  const [state, setState] = useState(first.state)
  const [problem, setProblem] = useState(first.problem)
  const [picked, setPicked] = useState<string | null>(null)
  const [undo, setUndo] = useState(lastUndo)
  const [time, setTime] = useState('')
  const [dockOpen, setDockOpen] = useState(false)
  const adding = useRef(false)
  const titleInput = useRef<HTMLInputElement>(null)
  const arrived = useRef(false)
  const fading = useRef(0)
  const now = useNow()
  const today = dayKey(now)
  const day = picked ?? today

  /** On screen at once. Gives back when it is saved. */
  const store = (change: (state: State) => State) => {
    setState(make(change))
    return saved()
  }
  // Any later change drops the undo, so undoing can never throw that change away.
  const update: Update = (change) => {
    setProblem('')
    store(change)
    setUndo(null)
  }
  const change: Change = (what, change) => {
    const before = latest()
    setProblem('')
    store(change)
    setUndo({ what, before })
  }
  /** For what comes by itself, such as a file that is now stored. The undo on offer stays, and keeps it too. */
  const arrive = (change: (state: State) => State) => {
    const done = store(change)
    setUndo((undo) => undo && { ...undo, before: change(undo.before) })
    return done
  }
  useEmptyTrash(state.trash, undo?.before.files, arrive)
  useEffect(() => {
    try {
      if (undo && storage().name && itemsOf(undo.before).length > itemsOf(state).length) sessionStorage.setItem(UNDO, JSON.stringify({ ...undo, after: JSON.stringify(state) }))
      else sessionStorage.removeItem(UNDO)
    } catch {} // storage is full or blocked
  }, [undo, state])

  useEffect(() => follow({
    // An undo would take back what the other tab did too.
    heard: (state) => {
      setState(state)
      setUndo(null)
    },
    saved: (ok) => {
      if (!ok) setProblem('Your last change could not be saved. Browser storage may be full or blocked.')
      changed(ok)
    },
  }), [])

  // Everything goes to a folder on the computer too, once one is chosen.
  useEffect(() => {
    /** Leaves a problem on screen, as nobody here did this. */
    const adopt = (change: (state: State) => State) => {
      const done = store(change)
      setUndo(null)
      return done
    }
    hostFiles({ update: adopt, arrive, tell: setProblem })
    return keepInFolder({
      path: [DATA],
      blank: BLANK,
      read: async () => {
        await saved()
        return stateText(loadSaved())
      },
      check: (text) => stateText(parseState(text)),
      take: async (text, was) => {
        let taken = false
        await adopt((s) => {
          taken = stateText(parseState(JSON.stringify(s))) === was // `was` has been read from storage too
          return taken ? { ...parseState(text), files: s.files, folders: s.folders, trash: s.trash } : s
        })
        return taken
      },
      about: (text) => {
        const { goals, tasks, habits } = parseState(text)
        return [plural(goals.length, 'goal'), plural(tasks.length, 'task'), plural(habits.length, 'habit')].join(', ')
      },
    })
  }, [])
  useEffect(() => {
    const onFocus = () => lookAgain(location.pathname === '/files')
    if (page.path === '/files') onFocus()
    addEventListener('focus', onFocus)
    return () => removeEventListener('focus', onFocus)
  }, [page.path])

  const quickAdd = () => {
    setPicked(null)
    if (['/today', '/tasks'].includes(location.pathname)) return titleInput.current?.focus()
    adding.current = true
    go('/today')
  }
  useEffect(() => {
    if (adding.current) titleInput.current?.focus()
    adding.current = false
  }, [page])

  // Hotkeys: a number for each page, N for a new task.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).matches('input:not([type=checkbox], [type=radio]), textarea')) return
      const target = PAGES['1234567890'.indexOf(e.key)]
      if (target) {
        ;(document.activeElement as HTMLElement | null)?.blur() // or a link clicked earlier would hold the side panel open
        go(target.path)
      }
      if (e.key.toLowerCase() !== 'n') return
      e.preventDefault()
      quickAdd()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  // Set before anything on the page is measured, or the backdrop would be seen sliding into place on arrival.
  useInsertionEffect(() => {
    const root = document.documentElement
    root.style.transition = arrived.current ? '' : 'none' // the saved theme is there from the start
    arrived.current = true
    // While the colours of the whole page fade, everything on it just follows. Fades of their own would trail behind, and take most of the work.
    const scheme = state.theme === 'day' ? 'light' : 'dark'
    if (root.style.colorScheme !== scheme || root.dataset.lamp !== state.lamp) {
      root.dataset.fading = ''
      clearTimeout(fading.current)
      fading.current = window.setTimeout(() => delete root.dataset.fading, 400)
    }
    root.style.colorScheme = scheme
    root.dataset.lamp = state.lamp
    try {
      localStorage.setItem('control-panel-look', JSON.stringify([state.theme, state.lamp])) // for the tools that open in a tab of their own
    } catch {} // storage is blocked
    root.dataset.spacing = state.spacing
    // The page is pushed away from wherever the tree starts.
    const from = originAt(state.origin)
    root.style.setProperty('--push-x', `${from.x === 0.5 ? 0 : 1 - from.x * 2}`)
    root.style.setProperty('--push-y', `${from.x === 0.5 ? 1 - from.y * 2 : 0}`)
    root.style.setProperty('--origin', `${from.x * 100}% ${from.y * 100}%`)
  }, [state.theme, state.lamp, state.spacing, state.origin])

  const view: View = { state, update, day, today, pick: (d) => setPicked(d === today ? null : d) }
  const timed = tasksFor(state.tasks, day, today).filter((t) => t.time)
  const nowTime = now.toTimeString().slice(0, 5)
  const next = tasksFor(state.tasks, today, today).find((t) => !t.done && t.day === today && t.time >= nowTime)
  const todays = tasksFor(state.tasks, today, today)
  const around = {
    behind: byNeed(state.goals, today).filter((g) => pace(g, today).state === 'behind').length,
    page: page.path,
    time: clock(now),
    next: next ? `${clockAt(next.time)} ${next.title}` : '',
  }
  const shown = knownPanels(state.panels).filter((p) => p.on)

  const content = {
    tasks: <Tasks {...view} time={time} setTime={setTime} titleInput={titleInput} change={change} />,
    calendar: <Calendar {...view} />,
    note: <Note {...view} />,
    week: <Week {...view} />,
  }

  return (
    <>
      <Moves />
      <Scene />
      {problem && <p className="problem" role="alert">{problem}</p>}
      <StorageNotice />

      <div className="page">
       {/* The tree moves by itself, and would not stay fixed to the screen inside something that glides. */}
       <div key={page.path} data-order={page.name === 'Tree' ? undefined : PAGES.findIndex((p) => p.path === page.path)}>
        {page.name === 'Home' && <Home state={state} today={today} change={change} onAddTask={quickAdd} week={<Week {...view} pick={(d) => { view.pick(d); go('/today') }} />} />}
        {page.name === 'Goals' && <Goals goals={state.goals} today={today} change={change} update={(edit) => update((s) => ({ ...s, goals: edit(s.goals) }))} />}

        {page.name === 'Tasks' && <AllTasks state={state} today={today} update={update} change={change} look={store} pick={(d) => { view.pick(d); go('/today') }} titleInput={titleInput} />}
        {page.name === 'Habits' && <Habits habits={state.habits} today={today} change={change} />}
        {page.view && <CalendarPage view={page.view} state={state} now={now} change={change} openDay={(d) => { view.pick(d); go('/today') }} />}
        {page.name === 'Files' && <Files state={state} today={today} change={change} update={update} arrive={arrive} tell={setProblem} />}
        {page.name === 'Tools' && <Tools state={state} change={change} />}
        {page.name === 'LMS' && <Lms />}
        {page.name === 'Tree' && <Tree leaves={state.leaves} growth={state.growth} origin={state.origin} />}
        {page.name === 'Settings' && <Settings state={state} update={update} />}

        {page.name === 'Today' && (
          <>
            <header className="band">
              <h1><span key={day} data-order={day}>{longDate(day)}</span></h1>
              {day !== today && <button onClick={() => setPicked(null)}>Back to today</button>}
              {/* A mouse and touch shortcut. The time field in Tasks does the same job for keyboards and screen readers. */}
              <div className="hours" aria-hidden="true">
                {Array.from({ length: 24 }, (_, h) => {
                  const hour = `${String(h).padStart(2, '0')}:00`
                  return (
                    <button
                      key={h}
                      tabIndex={-1}
                      title={`Add a task at ${clockAt(hour)}`}
                      data-past={day < today || (day === today && h < now.getHours())}
                      disabled={!state.panels.some((p) => p.id === 'tasks' && p.on)}
                      onClick={() => {
                        setTime(hour)
                        titleInput.current?.focus()
                      }}
                    >
                      {h % 6 === 0 && <span>{new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' })}</span>}
                    </button>
                  )
                })}
                {timed.map((t) => {
                  const [h, m] = t.time.split(':').map(Number)
                  return <i key={t.id} className="lamp" data-done={!!t.done} style={{ left: percent(h, m) }} />
                })}
                {day === today && <i className="needle" style={{ left: percent(now.getHours(), now.getMinutes()) }} />}
              </div>
            </header>

            <main className="board">
              {shown.map((p) => (
                <section key={p.id} className="plate" data-wide={p.wide} aria-label={PANELS[p.id]}>
                  {content[p.id]}
                </section>
              ))}
              {!shown.length && <p className="empty">Every panel is switched off. Open Settings to bring some back.</p>}
            </main>
          </>
        )}
       </div>
      </div>

      <div role="status">
        {undo && (
          <div key={undo.what} className="toast">
            <span>{undo.what}</span>
            <button
              onClick={() => {
                setProblem('')
                setUndo(null)
                store((s) => {
                  if (s === state) return goBack(s, undo.before) // or this button was drawn before the other tab was heard of
                  setProblem('Another tab saved something at the same moment, so nothing was undone.')
                  return s
                })
              }}
            >
              Undo
            </button>
            <button onClick={() => setUndo(null)}>Dismiss</button>
          </div>
        )}
      </div>

      <Ask />
      <Side page={around.page} behind={around.behind} />
      <Dock
        {...around}
        finished={todays.length ? todays.filter((t) => t.done).length / todays.length : null}
        open={dockOpen}
        setOpen={setDockOpen}
      />
    </>
  )
}

function Tasks({ state, update, day, today, time, setTime, titleInput, change }: View & {
  time: string
  setTime: (time: string) => void
  titleInput: React.RefObject<HTMLInputElement | null>
  change: Change
}) {
  const [title, setTitle] = useState('')
  const tasks = tasksFor(state.tasks, day, today)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    update((s) => addTask(s, { id: crypto.randomUUID(), title, day, time }))
    setTitle('')
    setTime('')
    titleInput.current?.focus()
  }

  return (
    <>
      <h2><span key={day} data-order={day}>{day === today ? 'Today' : format(day, { weekday: 'long' })}</span></h2>
      <form className="add" onSubmit={submit}>
        <input ref={titleInput} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="What needs doing?" aria-label="New task" />
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time, optional" />
        <button>Add task</button>
      </form>
      {tasks.length ? (
        <ul key={day} className="tasks" data-order={day}>
          {tasks.map((t) => (
            <li key={t.id}>
              <label>
                <input type="checkbox" checked={!!t.done} onChange={() => change(toggled(t, state.tasks), (s) => toggleTask(s, t.id, today))} />
                <span className="title">{t.title}</span>
              </label>
              <span className="when">
                {t.day !== day && `from ${format(t.day, { day: 'numeric', month: 'short' })} `}
                {t.time && clockAt(t.time)}
              </span>
              <button
                className="quiet"
                aria-label={`Delete ${t.title}`}
                onClick={() => change(deleted(t, state.tasks), (s) => deleteTask(s, t.id))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p key={`${day} empty`} className="empty" data-order={day}>Nothing here yet. Add a task above, or pick an hour on the day band to give it a time.</p>
      )}
    </>
  )
}

function Calendar({ state, day, today, pick }: View) {
  const [month, setMonth] = useState(day)
  const [last, setLast] = useState(day)
  if (last !== day) {
    setLast(day)
    setMonth(day)
  }
  const turn = (step: number) => {
    const d = dateOf(month)
    setMonth(dayKey(new Date(d.getFullYear(), d.getMonth() + step, 1)))
  }
  const grid = monthGrid(month)
  const busy = new Set(state.tasks.filter((t) => !t.done).map((t) => t.day))

  return (
    <>
      <Moves />
      <div className="plate-head">
        <h2 aria-live="polite"><span key={month.slice(0, 7)} data-order={month.slice(0, 7)}>{format(month, { month: 'long', year: 'numeric' })}</span></h2>
        <button className="quiet" aria-label="Previous month" onClick={() => turn(-1)}>‹</button>
        <button className="quiet" aria-label="Next month" onClick={() => turn(1)}>›</button>
      </div>
      <div key={month.slice(0, 7)} className="month" data-order={month.slice(0, 7)}>
        {grid.slice(0, 7).map((d) => (
          <span key={d} aria-hidden="true">{format(d, { weekday: 'narrow' })}</span>
        ))}
        {grid.map((d) => (
          <button
            key={d}
            aria-label={longDate(d) + (busy.has(d) ? ', has open tasks' : '')}
            aria-pressed={d === day}
            aria-current={d === today ? 'date' : undefined}
            data-outside={d.slice(0, 7) !== month.slice(0, 7)}
            data-busy={busy.has(d)}
            onClick={() => pick(d)}
          >
            {Number(d.slice(8))}
          </button>
        ))}
      </div>
    </>
  )
}

function Note({ state, update }: View) {
  return (
    <>
      <h2 id="note-title">Scratch note</h2>
      <div className="note">
        <textarea
          aria-labelledby="note-title"
          value={state.note}
          onChange={(e) => update((s) => ({ ...s, note: e.target.value }))}
          placeholder="Write anything down. It saves as you type."
        />
      </div>
    </>
  )
}

function Week({ state, day, today, pick }: View) {
  return (
    <>
      <h2>Next seven days</h2>
      <div className="week">
        {Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d) => {
          const open = tasksFor(state.tasks, d, today).filter((t) => !t.done)
          return (
            <button key={d} aria-pressed={d === day} onClick={() => pick(d)}>
              <span className="week-day">
                {format(d, { weekday: 'short' })} <b>{Number(d.slice(8))}</b>
              </span>
              {open.slice(0, 3).map((t) => <span key={t.id} className="week-task">{t.title}</span>)}
              {open.length > 3 && <span>{open.length - 3} more</span>}
              {!open.length && <span className="empty">Free</span>}
            </button>
          )
        })}
      </div>
    </>
  )
}
