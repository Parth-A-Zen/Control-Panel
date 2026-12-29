import { initialState, parseState, type State } from '../core/panel.ts'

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

export function save(state: State): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}
