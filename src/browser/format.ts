import type { Pace } from '../core/goals.ts'
import { dateOf } from '../core/panel.ts'

export const format = (day: string, options: Intl.DateTimeFormatOptions) => dateOf(day).toLocaleDateString(undefined, options)
export const longDate = (day: string) => format(day, { weekday: 'long', day: 'numeric', month: 'long' })
export const clock = (date: Date) => date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
export const clockAt = (time: string) => clock(new Date(`2000-01-01T${time}`))

export function paceText({ state, gap }: Pace): string {
  const milestones = `${gap} ${gap === 1 ? 'milestone' : 'milestones'}`
  return { unplanned: 'No milestones yet', behind: `${milestones} behind`, on: 'On pace', ahead: `${milestones} ahead`, reached: 'Reached' }[state]
}
