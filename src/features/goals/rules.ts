import { dayNumber, isDay, isDone } from '../../core/dates.ts'
import { within, type Period } from '../analytics/rules.ts'

/** Dates are local days (YYYY-MM-DD). `done` is the day it was finished, or null. */
export type Milestone = { id: string; title: string; done: string | null }
export type Goal = { id: string; title: string; start: string; target: string; milestones: Milestone[] }
export type GoalsData = { goals: Goal[] }

export function isGoal(g: Goal | null): boolean {
  return (
    !!g && typeof g.id === 'string' && typeof g.title === 'string' &&
    isDay(g.start) && isDay(g.target) && g.target > g.start &&
    Array.isArray(g.milestones) &&
    g.milestones.every((m) => m && typeof m.id === 'string' && typeof m.title === 'string' && isDone(m.done))
  )
}

export type Pace = {
  state: 'unplanned' | 'behind' | 'on' | 'ahead' | 'reached'
  /** How many milestones behind or ahead. */
  gap: number
  /** Share of milestones finished, and share of the time used, from 0 to 1. */
  progress: number
  time: number
}

export function addGoal(goals: Goal[], goal: Omit<Goal, 'milestones'>): Goal[] {
  const title = goal.title.trim()
  return title && goal.target > goal.start ? [...goals, { ...goal, title, milestones: [] }] : goals
}

export function changeGoal(goals: Goal[], id: string, change: (goal: Goal) => Goal): Goal[] {
  return goals.map((g) => (g.id === id ? change(g) : g))
}

export function setTarget(goal: Goal, target: string): Goal {
  return target > goal.start ? { ...goal, target } : goal
}

export function toggleMilestone(goal: Goal, id: string, today: string): Goal {
  return { ...goal, milestones: goal.milestones.map((m) => (m.id === id ? { ...m, done: m.done ? null : today } : m)) }
}

/** Compares finished milestones with how many would be done by now if they were spread evenly up to the target. */
export function pace(goal: Goal, today: string): Pace {
  const total = goal.milestones.length
  const done = goal.milestones.filter((m) => m.done).length
  const start = dayNumber(goal.start)
  const time = Math.min(Math.max((dayNumber(today) - start) / (dayNumber(goal.target) - start), 0), 1)
  const progress = total ? done / total : 0
  if (!total) return { state: 'unplanned', gap: 0, progress, time }
  if (done === total) return { state: 'reached', gap: 0, progress, time }
  const due = Math.floor(time * total)
  if (done < due) return { state: 'behind', gap: due - done, progress, time }
  if (done > due + 1) return { state: 'ahead', gap: done - due, progress, time }
  return { state: 'on', gap: 0, progress, time }
}

/** Unfinished goals, the one that most needs work first. */
export function byNeed(goals: Goal[], today: string): Goal[] {
  const behind = (g: Goal) => {
    const p = pace(g, today)
    return p.state === 'behind' ? p.gap : 0
  }
  return goals
    .filter((g) => pace(g, today).state !== 'reached')
    .sort((a, b) => behind(b) - behind(a) || a.target.localeCompare(b.target))
}

export function paceText({ state, gap }: Pace): string {
  const milestones = `${gap} ${gap === 1 ? 'milestone' : 'milestones'}`
  return { unplanned: 'No milestones yet', behind: `${milestones} behind`, on: 'On pace', ahead: `${milestones} ahead`, reached: 'Reached' }[state]
}

/** How many milestones of a goal were reached in a period. */
export const reachedIn = (goal: Goal, period: Period) => goal.milestones.filter((m) => m.done && within(period, m.done)).length
