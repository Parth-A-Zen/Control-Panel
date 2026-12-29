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
/** Each tab holds a lock named after its last save, as all tabs see the same locks at the same time. */
const SAVE = 'control-panel-save '

let on: On = { heard: () => {}, saved: () => {} }
let state = initialState
/** The saved text that `state` was made from. */
let text: string | null = null
/** What is in `state` and not saved yet. */
let waiting: Change[] = []
let turn: Promise<void> | null = null
let letGo = () => {}
/** A save that never came, as storage was cleared since. */
let missed = 0

const count = () => Number(localStorage.getItem(COUNT)) || 0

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
  const onStorage = (e: StorageEvent) => void (e.key === KEY && hear())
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

/** Without a pause, so that nothing comes in between. Gives back the number of this save, or 0. */
function write(last = 0): number {
  turn = null // what changes from here on needs another one
  hear()
  if (!waiting.length) return 0
  let number = 0
  try {
    const next = JSON.stringify(state)
    localStorage.setItem(KEY, next)
    text = next
    waiting = []
    number = Math.max(last, count()) + 1
    localStorage.setItem(COUNT, String(number))
  } catch {
    number = 0 // full or blocked. What waits is tried again with the next change
  }
  on.saved(!waiting.length)
  return number
}

/** Until this tab has heard of that save. */
const heardOf = (number: number) => new Promise<void>((ok) => {
  const look = () => {
    if (count() < number && missed < number) return
    removeEventListener('storage', look)
    clearTimeout(timer)
    ok()
  }
  const timer = setTimeout(() => {
    missed = number
    look()
  }, 1000)
  addEventListener('storage', look)
  look()
})

async function takeTurn() {
  try {
    await navigator.locks.request(TURN, { signal: AbortSignal.timeout(2000) }, async () => {
      const { held } = await navigator.locks.query()
      const last = Math.max(0, ...held!.map((l) => (l.name!.startsWith(SAVE) ? Number(l.name!.slice(SAVE.length)) : 0)))
      await heardOf(last)
      const number = write(last)
      if (number) await new Promise<void>((ok) => void navigator.locks.request(SAVE + number, () => new Promise<void>((done) => {
        letGo()
        letGo = done
        ok()
      })))
    })
  } catch {
    write() // another tab hangs, or storage is blocked. Better than not saving at all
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
