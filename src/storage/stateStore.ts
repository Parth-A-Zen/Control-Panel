import { initialState, parseState, type State } from '../core/state.ts'

// shortcut: one localStorage entry (about 5 MB), move to IndexedDB when a list of some ten thousand files has to fit.
export const KEY = 'control-panel'
/** Says that there is a folder, and which. It goes together with the data above: without it, what was last seen in that folder counts for nothing. */
export const FOLDER_KEY = 'control-panel-folder'

export function load(): { state: State; problem: string } {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
    return { state: raw === null ? initialState : parseState(raw), problem: '' }
  } catch {
    if (raw === null) return { state: initialState, problem: 'This browser is blocking storage, so changes will be lost when you close the page.' }
    try {
      localStorage.removeItem(FOLDER_KEY) // or everything in the folder would seem to have been deleted here
      localStorage.setItem(`${KEY}-damaged`, raw)
      localStorage.removeItem(KEY)
      return { state: initialState, problem: `Your saved data could not be read, so the dashboard was reset. The original is kept in browser storage as "${KEY}-damaged".` }
    } catch {
      return { state: initialState, problem: 'Your saved data could not be read or copied. Any change you make now will replace it.' }
    }
  }
}

/** What is saved right now, which is the same for all tabs. Throws if there is nothing, so that this is never taken for everything having been deleted. */
export function loadSaved(): State {
  const { state, problem } = load()
  if (problem || localStorage.getItem(KEY) === null) throw new Error('The data in this browser is gone')
  return state
}

/**
 * Changes of this tab, which are on screen at once and saved a moment later, each on top of what the other tabs have saved.
 * A tab hears of what another one saved only some time later, and reading storage again does not help: until then it gives the old data.
 * So saving goes in turns, and whoever has the turn first waits until it has heard of the last save.
 * Any tab can stand still at any moment, for as long as it likes. So that a time is over never means that saving is safe, only that it is time to ask again.
 */
export type Change = (state: State) => State
type On = {
  /** Another tab saved something. `state` has that, and also what is still to be saved here. */
  heard: (state: State) => void
  saved: (ok: boolean) => void
}
const TURN = 'control-panel-turn'
/** The number of the last save. It is saved right after the data, so whoever sees it has the data too. */
const COUNT = 'control-panel-count'
/** Each tab holds a lock named after its last save, as all tabs see the same locks at the same time. It is there before the save is made. */
const SAVE = 'control-panel-save '
/** A save has to be made this soon after the browser said that this tab has the turn. */
const FRESH = 3000
/** After this long the turn is taken from a tab that hangs. */
const LONG = 10000
/** After this long the browser is asked again what the last save is. */
const WAIT = 500

let on: On = { heard: () => {}, saved: () => {} }
let state = initialState
/** The saved text that `state` was made from. */
let text: string | null = null
/** What is in `state` and not saved yet. */
let waiting: Change[] = []
let turn: Promise<void> | null = null
let letGo = () => {}
/** The highest number this tab has seen. It stays when storage is cleared. */
let seen = 0
let mine = 0

const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
function look(e?: StorageEvent) {
  const now = Number(localStorage.getItem(COUNT)) || 0
  seen = Math.max(seen, now, (e?.key === COUNT && Number(e.newValue)) || 0)
  if (now < mine) letGo() // cleared, so nobody should wait for it
}

/** Call this once, before the rest. `aside` is how many damaged pieces were set aside before this visit. */
export function start() {
  const first = load()
  state = first.state
  try {
    text = localStorage.getItem(KEY)
  } catch {} // storage is blocked
  return { ...first, aside: (state.damaged && text && JSON.parse(text).damaged?.length) || 0 }
}

export function follow(events: On) {
  on = events
  const onStorage = (e: StorageEvent) => {
    look(e)
    if (e.key === KEY) hear()
  }
  const onLeave = () => void (waiting.length && write()) // there is no time to wait for a turn
  addEventListener('storage', onStorage)
  addEventListener('pagehide', onLeave)
  hear()
  return () => {
    removeEventListener('storage', onStorage)
    removeEventListener('pagehide', onLeave)
  }
}

/** Takes over what another tab saved. If it is gone or damaged, what is here is the best there is. */
function hear() {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {} // storage is blocked
  if (raw === null || raw === text) return
  const found = load()
  if (found.problem) return
  text = raw
  state = waiting.reduce((s, change) => change(s), found.state)
  on.heard(state)
}

/** Without a pause, so that nothing comes in between. False if it is too late for it. */
function write(number = seen + 1, before = Infinity): boolean {
  hear()
  const next = waiting.length ? JSON.stringify(state) : ''
  if (performance.now() > before) return false
  turn = null // what changes from here on needs another one
  if (!next) return true
  try {
    localStorage.setItem(KEY, next)
    text = next
    waiting = []
    localStorage.setItem(COUNT, String(number))
    seen = number
  } catch {} // full or blocked. What waits is tried again with the next change
  on.saved(!waiting.length)
  return true
}

/** Whether this tab has heard of that save, after waiting a moment for it. */
const heardOf = (number: number) => new Promise<boolean>((ok) => {
  const check = (e?: StorageEvent) => {
    look(e)
    if (seen >= number) end()
  }
  const end = () => {
    removeEventListener('storage', check)
    clearTimeout(timer)
    ok(seen >= number)
  }
  const timer = setTimeout(end, WAIT)
  addEventListener('storage', check)
  check()
})

/** Holds a lock until the function it gives back is called. Shared, as a tab that lost its turn and got it again can ask for the same one twice. */
const hold = (name: string) => new Promise<() => void>((ok, fail) => void navigator.locks.request(name, { mode: 'shared' }, () => new Promise<void>((done) => ok(done))).catch(fail))

/** What the browser calls this tab. */
let me: Promise<string> | null = null
const findMe = () => {
  const name = crypto.randomUUID()
  return navigator.locks.request(name, async () => (await navigator.locks.query()).held!.find((l) => l.name === name)!.clientId!)
}

/** Saves what waits. False if another tab has taken the turn. */
async function saveInTurn(): Promise<boolean> {
  const id = await (me ??= findMe())
  for (let missed = 0; ; ) {
    const from = performance.now()
    const held = (await navigator.locks.query()).held!
    if (!held.some((l) => l.name === TURN && l.clientId === id)) return false
    const last = Math.max(0, ...held.map((l) => (l.name!.startsWith(SAVE) && l.clientId !== id ? parseInt(l.name!.slice(SAVE.length)) : 0)))
    if (!(await heardOf(last))) {
      // It was never made, or storage was cleared before this tab was opened. Each time asked, this tab was awake to hear of it.
      if (++missed * WAIT >= LONG) seen = Math.max(seen, last)
      continue
    }
    if (!waiting.length) {
      if (write(0, from + FRESH)) return true
      continue
    }
    const number = Math.max(last, seen) + 1
    const drop = await hold(`${SAVE}${number} ${id}`) // first, so that nobody can miss it if this tab stands still right after the save
    if (write(number, from + FRESH)) {
      if (seen === number) {
        letGo()
        letGo = drop
        mine = number
      } else drop()
      return true
    }
    drop()
  }
}

async function takeTurn() {
  for (let done = false; !done; ) {
    const save = async () => void (done = await saveInTurn())
    try {
      await navigator.locks.request(TURN, { signal: AbortSignal.timeout(LONG) }, save).catch((e) => {
        if (e.name !== 'TimeoutError') throw e
        // The tab that has it may still be about to save, but not for longer than this.
        return navigator.locks.request(TURN, { steal: true }, () => pause(FRESH).then(save))
      })
    } catch (e) {
      if ((e as Error).name === 'AbortError') continue // the turn was taken from this tab
      write() // there are no locks, or no storage
      return
    }
  }
}

/** Once all changes made here are saved, or could not be, and this tab knows all that others have saved. */
export const saved = () => (turn ??= takeTurn())
/** False if something here could not be saved. */
export const allSaved = () => !waiting.length

/** Makes a change. What it gives back is to be shown at once. It is made again if another tab saves first, so it may depend only on the state it gets. */
export function make(change: Change): State {
  state = change(state)
  waiting.push(change)
  void saved()
  return state
}
export const latest = () => state
