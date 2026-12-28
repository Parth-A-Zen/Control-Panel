import { initialState, parseState, type State } from '../core/panel.ts'

// shortcut: one localStorage entry (about 5 MB, clearable by the browser), move to SQLite before keeping real data.
export const KEY = 'control-panel'

export function load(): { state: State; problem: string } {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
    return { state: raw === null ? initialState : parseState(raw), problem: '' }
  } catch {
    if (raw === null) return { state: initialState, problem: 'This browser is blocking storage, so changes will be lost when you close the page.' }
    try {
      localStorage.setItem(`${KEY}-damaged`, raw)
      return { state: initialState, problem: `Your saved data could not be read, so the dashboard was reset. The original is kept in browser storage as "${KEY}-damaged".` }
    } catch {
      return { state: initialState, problem: 'Your saved data could not be read or copied. Any change you make now will replace it.' }
    }
  }
}

export function save(state: State): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}
