import { format } from '../../ui/format.ts'
import { addDays } from '../../core/dates.ts'
import { amountOf, keptThisWeek, press, targetOf, targetOn, type Habit, type Mark } from './rules.ts'

export const plural = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`

/** “3 of 8 glasses” */
export function amountText(habit: Habit, day: string): string {
  const { amount } = targetOn(habit, day)
  return amount ? `${amountOf(habit, day)} of ${amount.goal} ${amount.unit}`.trim() : ''
}

export function timesText(habit: Habit, marks: Mark[], today: string): string {
  const { times } = targetOf(habit)
  return times ? `${keptThisWeek(marks, today)} of ${times} this week` : ''
}

export const slipText = (habit: Habit, on = '') => `Marked a slip for “${habit.name}”${on}`

/** What a press on a day did, for the undo. */
export function pressText(habit: Habit, day: string, today: string): string {
  const after = press(habit, day, today)
  const on = day === today ? '' : ` on ${format(day, day > addDays(today, -7) ? { weekday: 'long' } : { day: 'numeric', month: 'long' })}`
  const amount = amountText(after, day)
  if (after.slips?.includes(day)) return slipText(habit, on)
  return amount ? `“${habit.name}”${on}: ${amount}` : `${after.done.includes(day) ? 'Kept' : 'Cleared'} “${habit.name}”${on}`
}
