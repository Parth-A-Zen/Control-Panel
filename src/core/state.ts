import type { Feature, Piece } from '../feature.ts'
import { FEATURES } from '../features.ts'
import type { Layout } from '../features/home/rules.ts'

export const THEMES = ['night', 'day'] as const
export const LAMPS = ['amber', 'coral', 'sky', 'violet'] as const
export const SPACINGS = ['roomy', 'compact'] as const

export type Look = {
  theme: (typeof THEMES)[number]
  lamp: (typeof LAMPS)[number]
  spacing: (typeof SPACINGS)[number]
}
const look: Piece<Look> = {
  first: { theme: 'night', lamp: 'amber', spacing: 'roomy' },
  read({ theme, lamp, spacing }) {
    if ((theme as string) === 'auto') theme = 'night' // an option in the first version
    if (!THEMES.includes(theme!) || !LAMPS.includes(lamp!) || !SPACINGS.includes(spacing!)) throw new Error('The look is damaged')
    return { theme: theme!, lamp: lamp!, spacing: spacing! }
  },
}

/** The style chosen for a feature, by its id, where that is not the default. One that is unknown here stays, and the default is shown. */
type Styles = { styles?: Record<string, string> }
const styles: Piece<Styles> = {
  first: {},
  later: { styles: true },
  read({ styles }) {
    if (!styles || typeof styles !== 'object' || Array.isArray(styles) || Object.values(styles).some((s) => typeof s !== 'string')) throw new Error('The styles are damaged')
    return Object.keys(styles).length ? { styles } : {}
  },
}

/** Goals are taken out for now. What was saved of them stays as it is. New data still says that there are none, or untouched data from before would seem changed. */
const goals: Piece<{ goals: unknown }> = { first: { goals: [] }, read: ({ goals = [] }) => ({ goals }) }

type Join<F> = (F extends Feature<infer D> ? (data: D) => void : never) extends (data: infer All) => void ? All : never
/** All the saved data. It can also have parts that only another version knows, which stay as they are. */
export type State = Join<(typeof FEATURES)[number]> & Look & Styles & {
  /** Later pieces that could not be read, as they were saved. */
  damaged?: Record<string, unknown>[]
  /** How Home is arranged. Not there until something is, and only `layoutOf` may read it, as it can be damaged. */
  home?: Layout
}

export const PIECES: Piece<any>[] = [...FEATURES.flatMap((f: Feature<any>) => f.data ?? []), goals, look, styles]
const LATER = new Set(PIECES.flatMap((p) => Object.keys(p.later ?? {})))

export const initialState: State = Object.assign({}, ...PIECES.map((p) => p.first))

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const pick = (from: object, keys: string[]) => Object.fromEntries(Object.entries(from).filter(([k]) => keys.includes(k)))

/** Reads saved data. Throws if it is damaged, so the caller can keep the original. The same data always gives the same, as tabs and the folder compare it. */
export function parseState(raw: string): State {
  const saved = JSON.parse(raw)
  const { damaged = [], ...state } = Object.fromEntries(Object.entries(saved).filter(([k]) => !LATER.has(k)))
  const aside: unknown[] = Array.isArray(damaged) ? [...damaged] : [damaged]
  for (const { read, later } of PIECES) {
    if (!later) {
      Object.assign(state, read(saved))
      continue
    }
    const own = pick(saved, Object.keys(later))
    if (!Object.keys(own).length) continue
    try {
      Object.assign(state, read(own))
    } catch {
      if (!aside.some((a) => same(a, own))) aside.push(own)
    }
  }
  return (aside.length ? { ...state, damaged: aside } : state) as State
}

/** `theirs` in place of `here`. Where a piece was lost there to damage not known here yet, the one here stays. */
export function takeOver(theirs: State, here: State): State {
  const lost = (theirs.damaged ?? []).filter((d) => !here.damaged?.some((h) => same(h, d))).flatMap((d) => Object.keys(d ?? {}))
  return { ...pick(here, lost.filter((k) => LATER.has(k))), ...theirs }
}

/** What is in the data, in a few words. */
export const aboutState = (state: State) => PIECES.flatMap((p) => p.about?.(state) || []).join(', ')

/** What goes in the file. Always the same for the same data, so that it can be compared. The files are left out, as the folder itself is the list of those. */
export function stateText(state: State): string {
  const { files, folders, trash, ...rest } = state
  return JSON.stringify(Object.fromEntries(Object.entries(rest).sort(([a], [b]) => (a < b ? -1 : 1))), null, 2)
}
export const BLANK = stateText(initialState)
