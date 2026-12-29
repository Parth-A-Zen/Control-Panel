import assert from 'node:assert/strict'
import { test } from 'node:test'
import { reachedIn, addGoal, byNeed, pace, setTarget, toggleMilestone, type Goal } from './rules.ts'
import { periodOf } from '../analytics/rules.ts'

const goal = (done: number, total: number, over: Partial<Goal> = {}): Goal => ({
  id: 'g', title: 'g', start: '2026-01-01', target: '2026-01-11',
  milestones: Array.from({ length: total }, (_, i) => ({ id: `${i}`, title: `${i}`, done: i < done ? '2026-01-02' : null })),
  ...over,
})

test('a goal needs a title and a target after its start', () => {
  const g = { id: 'a', title: ' Run ', start: '2026-01-01', target: '2026-02-01' }
  assert.equal(addGoal([], g)[0].title, 'Run')
  assert.deepEqual(addGoal([], { ...g, title: ' ' }), [])
  assert.deepEqual(addGoal([], { ...g, target: g.start }), [])
  assert.deepEqual(addGoal([], { ...g, target: '' }), [])
  assert.equal(setTarget(goal(0, 1), '2025-12-01').target, '2026-01-11')
})

test('pace compares milestones done with time used', () => {
  const half = '2026-01-06'
  assert.equal(pace(goal(0, 0), half).state, 'unplanned')
  assert.deepEqual(pace(goal(1, 4), half), { state: 'behind', gap: 1, progress: 0.25, time: 0.5 })
  assert.equal(pace(goal(2, 4), half).state, 'on')
  assert.equal(pace(goal(3, 4), half).state, 'on')
  assert.equal(pace(goal(5, 8), half).state, 'on')
  assert.deepEqual([pace(goal(6, 8), half).state, pace(goal(6, 8), half).gap], ['ahead', 2])
  assert.equal(pace(goal(4, 4), half).state, 'reached')
})

test('nothing is due on the first day, everything is due once the target passes', () => {
  assert.equal(pace(goal(0, 3), '2026-01-01').state, 'on')
  assert.deepEqual([pace(goal(1, 3), '2026-03-01').state, pace(goal(1, 3), '2026-03-01').gap], ['behind', 2])
})

test('the goal furthest behind comes first, then the nearest target; reached goals drop out', () => {
  const goals = [goal(1, 2, { id: 'late', target: '2026-02-01' }), goal(1, 2, { id: 'soon' }), goal(0, 8, { id: 'behind' }), goal(2, 2, { id: 'reached' })]
  assert.deepEqual(byNeed(goals, '2026-01-06').map((g) => g.id), ['behind', 'soon', 'late'])
})

test('milestones can be ticked and unticked', () => {
  const once = toggleMilestone(goal(0, 2), '1', '2026-01-03')
  assert.deepEqual(once.milestones.map((m) => m.done), [null, '2026-01-03'])
  assert.equal(toggleMilestone(once, '1', '2026-01-04').milestones[1].done, null)
})

test('milestones reached in a period', () => {
  const milestones = ['2026-11-30', '2026-12-01', '2026-12-31', '2027-01-01', null].map((done, i) => ({ id: String(i), title: 'm', done }))
  assert.equal(reachedIn({ id: 'g', title: 'g', start: '2026-01-01', target: '2027-06-01', milestones }, periodOf('2026-12-10', 'month', '2027-02-01')), 2)
})
