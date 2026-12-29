import type { ReactNode } from 'react'
import type { State } from '../../core/state.ts'
import type { Known } from './rules.ts'

/** What a widget is given: everything saved, and the ways to change it. */
export type App = {
  state: State
  /** The day last picked on another page. */
  day: string
  today: string
  /** Makes a change and offers to undo it. */
  change: (what: string, change: (state: State) => State) => void
  /** Makes a change without that, such as for each letter typed. */
  update: (change: (state: State) => State) => void
  openDay: (day: string) => void
  addTask: () => void
}

/** One piece of Home. It is in its feature's widget.tsx, and has a line in src/widgets.ts. */
export type Widget = Known & {
  name: string
  /** The path of a picture of 24 by 24. */
  icon: string
  /** At full width it lies on the page itself, without a plate. */
  bare?: boolean
  /** Shows more or less with its size, in columns and rows. A row grows when what is in it needs more. */
  draw: (app: App, size: { w: number; h: number }) => ReactNode
}
