import type { State } from './panel.ts'

/** A shortcut to a website. */
export type Tool = { id: string; name: string; url: string }

/** The full address of a website, or null for anything that is not one. The https:// may be left out. */
export function addressOf(text: string): string | null {
  const typed = text.trim()
  const whole = /^https?:\/\//i.test(typed)
  const url = URL.parse(whole ? typed : `https://${typed}`)
  // "javascript:alert(1)" has no valid port, and a single word is more likely a mistake than a website.
  if (!url || !(whole || url.hostname.includes('.') || url.hostname === 'localhost')) return null
  return isAddress(url.href) ? url.href : null
}
const isAddress = (url: unknown) => typeof url === 'string' && /^https?:\/\//i.test(url) && URL.canParse(url)

/** Adds a shortcut, or changes the one with this id. */
export function saveTool(state: State, { id, name, url }: Tool): State {
  const address = addressOf(url)
  if (!name.trim() || !address) return state
  const tool = { id, name: name.trim(), url: address }
  return { ...state, tools: state.tools.some((t) => t.id === id) ? state.tools.map((t) => (t.id === id ? tool : t)) : [...state.tools, tool] }
}

export function moveTool(state: State, id: string, step: -1 | 1): State {
  const from = state.tools.findIndex((t) => t.id === id)
  const to = from + step
  return from < 0 || to < 0 || to >= state.tools.length ? state : { ...state, tools: state.tools.toSpliced(from, 1).toSpliced(to, 0, state.tools[from]) }
}

export const isTool = (t: Tool | null) => !!t && typeof t.id === 'string' && typeof t.name === 'string' && isAddress(t.url)
