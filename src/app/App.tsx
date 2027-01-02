import { useEffect, useInsertionEffect, useRef, useState } from 'react'
import { dayKey } from '../core/dates.ts'
import { BLANK, aboutState, parseState, stateText, takeOver, type State } from '../core/state.ts'
import { Analytics } from '../features/analytics/Analytics.tsx'
import { CalendarPage } from '../features/calendar/CalendarPage.tsx'
import { Files } from '../features/files/Files.tsx'
import { goBack } from '../features/files/rules.ts'
import { Finance } from '../features/finance/Finance.tsx'
import { Habits } from '../features/habits/Habits.tsx'
import { HabitReminders } from '../features/habits/Reminders.tsx'
import { Home } from '../features/home/Home.tsx'
import { Settings } from '../features/settings/Settings.tsx'
import { Capture } from '../features/tasks/Capture.tsx'
import { Reminders } from '../features/tasks/Reminders.tsx'
import { AllTasks } from '../features/tasks/Tasks.tsx'
import { tasksFor } from '../features/tasks/rules.ts'
import { Today } from '../features/today/Today.tsx'
import type { Change, Update, View } from '../features/today/TodayPanels.tsx'
import { Tools } from '../features/tools/Tools.tsx'
import { Tree } from '../features/tree/Tree.tsx'
import { originAt } from '../features/tree/rules.ts'
import { Ask, StorageNotice } from '../storage/StorageParts.tsx'
import { useEmptyTrash } from '../storage/fileStore.ts'
import { DATA, itemsOf } from '../storage/folder.ts'
import { KEY, follow, latest, loadSaved, make, saved, start } from '../storage/stateStore.ts'
import { changed, hostFiles, keepInFolder, lookAgain, storage } from '../storage/sync.ts'
import { clock, clockAt } from '../ui/format.ts'
import { Moves } from '../ui/moves.ts'
import { PAGES, go, usePage } from '../ui/nav.tsx'
import { WIDGETS } from '../widgets.ts'
import { Dock } from './Dock.tsx'
import { Scene } from './Scene.tsx'
import { Side } from './Side.tsx'

/** Loaded beside the rest, so that it does not hold up the start. */
let Lms: typeof import('../features/lms/Lms.tsx').Lms | undefined
const lms = import('../features/lms/Lms.tsx').then((m) => void (Lms = m.Lms))
let Wall: typeof import('../features/wall/Wall.tsx').Wall | undefined
const wall = import('../features/wall/Wall.tsx').then((m) => void (Wall = m.Wall))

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
/** How many pieces are set aside in the text of the data. */
const asideIn = (text: string): number => (text.includes('"damaged"') && JSON.parse(text).damaged?.length) || 0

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
  /** In the calendar. */
  const [chosen, setChosen] = useState<string | null>(null)
  const openCapture = useRef<() => void>(null)
  /** The field on Today, if that is on screen. */
  const titleInput = useRef<HTMLInputElement>(null)
  const arrived = useRef(false)
  const fading = useRef(0)
  const now = useNow()
  const [, setLoaded] = useState(0)
  useEffect(() => [lms, wall].forEach((page) => void page.then(() => setLoaded((n) => n + 1))), [])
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

  // Said when it is found. Opening alone saves nothing, so until the next change it is found again.
  const aside = useRef(first.aside)
  useEffect(() => {
    const damaged = state.damaged ?? []
    const found = damaged.slice(aside.current).flatMap((d) => Object.keys(d ?? {}))
    aside.current = damaged.length
    if (found.length) setProblem(`Part of your saved data could not be read: ${found.join(', ')}. It is kept as it was, in the data under “damaged”. The rest is fine.`)
  }, [state.damaged])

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
          return taken ? { ...takeOver(parseState(text), s), files: s.files, folders: s.folders, trash: s.trash } : s
        })
        return taken
      },
      about: (text) => aboutState(parseState(text)),
      loses: (mine, theirs) => asideIn(mine) > asideIn(theirs),
    })
  }, [])
  useEffect(() => {
    const onFocus = () => lookAgain(location.pathname === '/files')
    if (page.path === '/files') onFocus()
    addEventListener('focus', onFocus)
    return () => removeEventListener('focus', onFocus)
  }, [page.path])

  const capture = () => {
    setDockOpen(false)
    openCapture.current!()
  }
  // The calendar opens on today, unless the dock asks for another day.
  useEffect(() => {
    if (!page.view) setChosen(null)
  }, [page])

  // Hotkeys: a number for each page, N for a new task, from any page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).matches('input:not([type=checkbox], [type=radio]), textarea')) return
      const target = PAGES.filter((p) => !p.keyless)['1234567890'.indexOf(e.key)]
      if (target) {
        ;(document.activeElement as HTMLElement | null)?.blur() // or a link clicked earlier would hold the side panel open
        go(target.path)
      }
      if (e.key.toLowerCase() !== 'n') return
      e.preventDefault()
      capture()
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
  const nowTime = now.toTimeString().slice(0, 5)
  const todays = tasksFor(state.tasks, today, today)
  const next = todays.find((t) => !t.done && t.time >= nowTime)
  const around = {
    page: page.path,
    time: clock(now),
    next: next ? `${clockAt(next.time)} ${next.title}` : '',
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
        {page.name === 'Home' && <Home widgets={WIDGETS} app={{ state, day, today, change, update, openDay: (d) => { view.pick(d); go('/today') }, addTask: capture }} />}
        {page.name === 'Tasks' && <AllTasks state={state} today={today} update={update} change={change} look={store} pick={(d) => { view.pick(d); go('/today') }} />}
        {page.name === 'Habits' && <Habits habits={state.habits} today={today} change={change} />}
        {page.name === 'Finance' && <Finance finance={state.finance} today={today} change={change} />}
        {page.view && <CalendarPage view={page.view} state={state} now={now} chosen={chosen} setChosen={setChosen} change={change} update={update} openDay={(d) => { view.pick(d); go('/today') }} />}
        {page.name === 'Files' && <Files state={state} today={today} change={change} update={update} arrive={arrive} tell={setProblem} />}
        {page.name === 'Tools' && <Tools state={state} change={change} />}
        {page.name === 'Analytics' && <Analytics state={state} today={today} />}
        {page.name === 'Achievements' && Wall && <Wall state={state} today={today} change={change} arrive={arrive} tell={setProblem} />}
        {page.name === 'LMS' && Lms && <Lms courses={state.courses} today={today} files={state.files} folders={state.folders} tell={setProblem} change={change} update={update} look={arrive} />}
        {page.name === 'Tree' && <Tree leaves={state.leaves} growth={state.growth} origin={state.origin} skills={state.skills} courses={state.courses} tasks={state.tasks} files={state.files} books={state.books} today={today} change={change} update={update} arrive={arrive} tell={setProblem} />}
        {page.name === 'Today' && <Today {...view} now={now} time={time} setTime={setTime} titleInput={titleInput} change={change} />}
        {page.name === 'Settings' && <Settings state={state} update={update} change={change} />}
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

      <Reminders state={state} now={now} today={today} update={update} change={change} />
      <HabitReminders habits={state.habits} now={now} today={today} change={change} />
      <Capture ref={openCapture} books={state.books} now={now} update={update} />
      <Ask />
      <Side page={around.page} />
      <Dock
        {...around}
        finished={todays.length ? todays.filter((t) => t.done).length / todays.length : null}
        state={state}
        today={today}
        day={chosen ?? today}
        pick={(d) => { setChosen(d === today ? null : d); go('/calendar/day') }}
        capture={capture}
        open={dockOpen}
        setOpen={setDockOpen}
      />
    </>
  )
}
