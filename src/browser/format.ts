import type { Pace } from '../core/goals.ts'
import { branchOf, dateOf, type Task } from '../core/panel.ts'

const formatters = new Map<string, Intl.DateTimeFormat>()
/** Making one of these takes about 100 times as long as using it, so each is made once, and again after a move to another time zone, which it would not follow. */
export function formatter(options: Intl.DateTimeFormatOptions) {
  const key = JSON.stringify(options) + new Date().getTimezoneOffset()
  if (!formatters.has(key)) formatters.set(key, new Intl.DateTimeFormat(undefined, options))
  return formatters.get(key)!
}

export const format = (day: string, options: Intl.DateTimeFormatOptions) => formatter(options).format(dateOf(day))
export const sameYear = (a: string, b: string) => a.slice(0, 4) === b.slice(0, 4)
export const longDate = (day: string) => format(day, { weekday: 'long', day: 'numeric', month: 'long' })
export const clock = (date: Date) => formatter({ hour: 'numeric', minute: '2-digit' }).format(date)
export const clockAt = (time: string) => clock(new Date(`2000-01-01T${time}`))

export function paceText({ state, gap }: Pace): string {
  const milestones = `${gap} ${gap === 1 ? 'milestone' : 'milestones'}`
  return { unplanned: 'No milestones yet', behind: `${milestones} behind`, on: 'On pace', ahead: `${milestones} ahead`, reached: 'Reached' }[state]
}

const withInside = (verb: string, title: string, inside: number) => `${verb} “${title}”${inside ? ` and ${inside} inside` : ''}`
/** What ticking a task is about to do, for the undo message. */
export function toggled(task: Task, tasks: Task[]): string {
  if (task.done) return withInside('Reopened', task.title, 0)
  const branch = branchOf(tasks, task.id)
  return withInside('Finished', task.title, tasks.filter((t) => branch.has(t.id) && !t.done).length - 1)
}
export const deleted = (task: Task, tasks: Task[]) => withInside('Deleted', task.title, branchOf(tasks, task.id).size - 1)
