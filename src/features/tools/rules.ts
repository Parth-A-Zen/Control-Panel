import type { State } from '../../core/state.ts'

/** A shortcut to a website. */
export type Tool = { id: string; name: string; url: string }
export type ToolsData = {
  tools: Tool[]
  /** The ids of the tools kept on top, in order. As with panels, some can be unknown here. */
  pinned: string[]
}

/** The tools that are part of this app. Each has a page of its own, at /tools/ and its id. */
export const OWN = [{ id: 'whiteboard', name: 'Whiteboard' }, { id: 'notes', name: 'Notes' }] as const
export type OwnTool = (typeof OWN)[number]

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

/** The three levels of the page. A pinned tool is only in the first. */
export function levelsOf({ tools, pinned }: Pick<State, 'tools' | 'pinned'>) {
  const all = [...OWN, ...tools]
  const loose = <T extends { id: string }>(some: readonly T[]) => some.filter((t) => !pinned.includes(t.id))
  return { pinned: pinned.flatMap((id) => all.find((t) => t.id === id) ?? []), internal: loose(OWN), external: loose(tools) }
}

/** Pins a tool after the others, or lets it go back to its own level. */
export function pinTool(state: State, id: string): State {
  return { ...state, pinned: state.pinned.includes(id) ? state.pinned.filter((p) => p !== id) : [...state.pinned, id] }
}

/** Adds a shortcut, or changes the one with this id. */
export function saveTool(state: State, { id, name, url }: Tool): State {
  const address = addressOf(url)
  if (!name.trim() || !address) return state
  const tool = { id, name: name.trim(), url: address }
  return { ...state, tools: state.tools.some((t) => t.id === id) ? state.tools.map((t) => (t.id === id ? tool : t)) : [...state.tools, tool] }
}

export function deleteTool(state: State, id: string): State {
  return { ...state, tools: state.tools.filter((t) => t.id !== id), pinned: state.pinned.filter((p) => p !== id) }
}

/** One step among the tools of its own level. */
export function moveTool(state: State, id: string, step: -1 | 1): State {
  const { pinned, external } = levelsOf(state)
  const at = pinned.findIndex((t) => t.id === id)
  if (at >= 0) return { ...state, pinned: swap(state.pinned, id, pinned[at + step]?.id) }
  const from = external.findIndex((t) => t.id === id)
  return from < 0 ? state : { ...state, tools: swap(state.tools, external[from], external[from + step]) }
}
/** Lets two change places. Without a second one, all stay where they are. */
export const swap = <T>(all: T[], one: T, other: T | undefined) => (other === undefined ? all : all.map((t) => (t === one ? other : t === other ? one : t)))

export const isTool = (t: Tool | null) => !!t && typeof t.id === 'string' && typeof t.name === 'string' && isAddress(t.url)
/** Each once. One that is unknown stays, as it can be a tool of another version. Deleting a shortcut takes its pin along. */
export const settlePins = (pinned: unknown[]) => [...new Set(pinned)].filter((id) => typeof id === 'string')
