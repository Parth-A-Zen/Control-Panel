import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addDays } from '../../core/dates.ts'
import { initialState, parseState } from '../../core/state.ts'
import { keptIn, addHabit, daysOf, isHabit, linksOf, marksOf, moveHabit, runOf, shareOf, streakOf, toggleDay, toggleWeekday, type Habit } from './rules.ts'
import { periodOf } from '../analytics/rules.ts'

const EVERY = [0, 1, 2, 3, 4, 5, 6]
const WORK = [1, 2, 3, 4, 5]
const habit = (from: string, done: string[], days = EVERY): Habit => ({ id: 'h', name: 'h', plans: [{ from, days }], done })
const span = (from: string, count: number) => Array.from({ length: count }, (_, i) => addDays(from, i))
const run = (h: Habit, today: string) => runOf(marksOf(h, today))

test('a habit needs a name, and starts out for every day', () => {
  assert.deepEqual(addHabit([], { id: 'h', name: ' Read ' }, '2026-12-28'), [{ ...habit('2026-12-28', []), name: 'Read' }])
  assert.deepEqual(addHabit([], { id: 'h', name: '  ' }, '2026-12-28'), [])
})

test('a run crosses month and year ends, leap days and clock changes', () => {
  assert.equal(run(habit('2026-12-01', span('2026-12-25', 10)), '2027-01-03'), 10)
  assert.equal(run(habit('2028-02-01', span('2028-02-27', 4)), '2028-03-01'), 4)
  assert.equal(run(habit('2025-01-01', span('2025-01-01', 730)), '2026-12-31'), 730)
})

test('a missed day ends a run', () => {
  const h = habit('2026-12-01', ['2026-12-24', '2026-12-26', '2026-12-27', '2026-12-28'])
  assert.equal(run(h, '2026-12-28'), 3)
  assert.equal(run(h, '2026-12-30'), 0)
})

test('today does not end a run until it is over', () => {
  const h = habit('2026-12-26', ['2026-12-26', '2026-12-27'])
  assert.deepEqual(marksOf(h, '2026-12-28'), ['open', 'kept', 'kept'])
  assert.equal(run(h, '2026-12-28'), 2)
  assert.equal(run(toggleDay(h, '2026-12-28', '2026-12-28'), '2026-12-28'), 3)
  assert.equal(run(h, '2026-12-29'), 0)
})

test('days of rest do not end a run, and count when ticked', () => {
  // 24 and 25 December 2026 are a Thursday and a Friday.
  const h = habit('2026-12-24', ['2026-12-24', '2026-12-25', '2026-12-28'], WORK)
  assert.deepEqual(marksOf(h, '2026-12-28'), ['kept', 'rest', 'rest', 'kept', 'kept'])
  assert.equal(run(h, '2026-12-28'), 3)
  assert.equal(run(toggleDay(h, '2026-12-27', '2026-12-28'), '2026-12-28'), 4)
})

test('new weekdays leave the past as it was', () => {
  const full = habit('2026-12-21', span('2026-12-21', 5)) // Monday to Friday, then nothing
  const work = [6, 0].reduce((h, d) => toggleWeekday(h, d, '2026-12-28'), full)
  assert.deepEqual(daysOf(work), WORK)
  assert.deepEqual(marksOf(work, '2026-12-28').slice(0, 4), ['open', 'missed', 'missed', 'kept'])
  assert.equal(run(work, '2027-01-02'), 0)

  const rested = habit('2026-12-21', span('2026-12-21', 5), WORK)
  const more = toggleWeekday(rested, 6, '2026-12-28')
  assert.equal(run(more, '2026-12-28'), 5)
  assert.equal(marksOf(more, '2027-01-03')[1], 'missed') // the first Saturday it is for
})

test('changing weekdays twice on one day keeps one plan, and changing back leaves no trace', () => {
  const h = habit('2026-12-21', [])
  const once = toggleWeekday(h, 0, '2026-12-28')
  assert.equal(toggleWeekday(once, 1, '2026-12-28').plans.length, 2)
  assert.deepEqual(toggleWeekday(once, 0, '2026-12-28'), h)
  const one = habit('2026-12-21', [], [3])
  assert.equal(toggleWeekday(one, 3, '2026-12-28'), one)
})

test('days are ticked and unticked, but not days to come', () => {
  const h = habit('2026-12-28', ['2026-12-28'])
  assert.equal(toggleDay(h, '2026-12-29', '2026-12-28'), h)
  const earlier = toggleDay(h, '2026-12-26', '2026-12-28')
  assert.deepEqual(earlier.done, ['2026-12-26', '2026-12-28'])
  assert.deepEqual(marksOf(earlier, '2026-12-28'), ['kept', 'missed', 'kept']) // it now begins with the first day ticked
  assert.deepEqual(toggleDay(earlier, '2026-12-26', '2026-12-28'), h)
})

test('links join the days of a run, across rest', () => {
  assert.deepEqual(linksOf(['open', 'kept', 'rest', 'kept', 'missed', 'rest', 'kept']), [false, true, true, false, false, true, false])
})

test('the share of a day leaves out habits at rest', () => {
  assert.equal(shareOf([['kept'], ['open'], ['rest'], []], 0), 0.5)
  assert.equal(shareOf([['rest'], []], 0), null)
})

test('habits move, but not past the ends', () => {
  const all = ['a', 'b', 'c'].map((id) => ({ ...habit('2026-12-28', []), id }))
  assert.deepEqual(moveHabit(all, 'c', -1).map((h) => h.id), ['a', 'c', 'b'])
  assert.equal(moveHabit(all, 'c', 1), all)
})

test('data saved before habits existed loads with nothing lost; damaged habits are refused', () => {
  const { habits: _, ...rest } = initialState
  const old = { ...rest, note: 'Keep me' }
  assert.deepEqual(parseState(JSON.stringify(old)), { ...old, habits: [] })
  const h = habit('2026-12-01', ['2026-12-27', '2026-12-28'])
  assert.deepEqual(parseState(JSON.stringify({ ...old, habits: [h] })).habits, [h])
  const plan = h.plans[0]
  for (const bad of [
    null, {}, { ...h, name: 1 }, { ...h, done: null }, { ...h, done: ['2026-02-30'] }, { ...h, done: ['2026-12-28', '2026-12-27'] }, { ...h, done: ['2026-12-28', '2026-12-28'] },
    { ...h, plans: [] }, { ...h, plans: [null] }, { ...h, plans: [{ ...plan, days: [] }] }, { ...h, plans: [{ ...plan, days: [7] }] }, { ...h, plans: [{ ...plan, days: [1, 1] }] }, { ...h, plans: [{ ...plan, from: '' }] }, { ...h, plans: [plan, plan] },
  ]) {
    assert.equal(isHabit(bad as Habit), false, JSON.stringify(bad))
    assert.throws(() => parseState(JSON.stringify({ ...old, habits: [bad] })))
  }
  assert.throws(() => parseState(JSON.stringify({ ...old, habits: null })))
})

test('how often a habit was kept in a period, and its longest run', () => {
  const kept = (h: Habit, day: string, by: 'week' | 'month', today: string) => keptIn(marksOf(h, today), periodOf(day, by, today), today)
  const h = habit('2026-12-01', [...span('2026-12-20', 10), '2026-12-31', '2027-01-01'])
  assert.deepEqual(kept(h, '2026-12-29', 'week', '2027-01-20'), { kept: 4, missed: 3, longest: 10 }, 'a run comes in from before')
  assert.deepEqual(kept(h, '2026-12-01', 'month', '2027-01-20'), { kept: 11, missed: 20, longest: 10 })
  assert.deepEqual(kept(h, '2027-01-01', 'month', '2027-01-02'), { kept: 1, missed: 0, longest: 2 }, 'today still waits')
  assert.deepEqual(kept(h, '2026-11-01', 'month', '2027-01-02'), { kept: 0, missed: 0, longest: 0 }, 'before it began')
  assert.deepEqual(kept(habit('2026-12-01', ['2026-12-25', '2026-12-28'], WORK), '2026-12-28', 'week', '2026-12-29'), { kept: 1, missed: 0, longest: 2 }, 'rest does not end a run')
})

const streak = (habits: Habit[], today: string) => streakOf(habits.map((h) => marksOf(h, today)))

test('the streak counts days on which at least one habit was kept', () => {
  const read = habit('2026-12-20', ['2026-12-26', '2026-12-28'])
  const walk = habit('2026-12-20', ['2026-12-27', '2026-12-28'])
  assert.equal(streak([], '2026-12-28').days, 0)
  assert.equal(streak([read, walk], '2026-12-28').days, 3)
  const unlit = streak([toggleDay(read, '2026-12-28', '2026-12-28')], '2026-12-28')
  assert.deepEqual([unlit.days, unlit.marks[0]], [0, 'open'])
  assert.equal(streak([read, walk], '2026-12-29').days, 3, 'today does not end it before it is over')
})

test('days on which nothing was planned do not break the streak, and do not count', () => {
  // 25 December 2026 is a Friday.
  const s = streak([habit('2026-12-24', ['2026-12-24', '2026-12-25'], WORK)], '2026-12-28')
  assert.deepEqual([s.days, s.marks], [2, ['open', 'rest', 'rest', 'kept', 'kept']])
})

test('every 7 days earn a freeze, at most 2 are held, and a missed day uses one by itself', () => {
  const s = streak([habit('2026-12-01', span('2026-12-01', 7))], '2026-12-09')
  assert.deepEqual([s.days, s.held, s.marks[1]], [7, 0, 'frozen'])
  assert.equal(streak([habit('2026-12-01', span('2026-12-01', 6))], '2026-12-08').days, 0, 'none earned yet')
  assert.equal(streak([habit('2026-12-01', span('2026-12-01', 28))], '2026-12-28').held, 2)
  const lost = streak([habit('2026-12-01', span('2026-12-01', 21))], '2026-12-25')
  assert.deepEqual([lost.days, lost.last, lost.best, lost.held], [0, 21, 21, 0])
  assert.deepEqual(lost.marks.slice(0, 5), ['open', 'missed', 'frozen', 'frozen', 'kept'])
  const again = streak([habit('2026-12-01', [...span('2026-12-01', 7), ...span('2026-12-09', 7)])], '2026-12-15')
  assert.deepEqual([again.days, again.held], [14, 1], 'a frozen day does not count, and the next freeze is earned at 14')
})

test('correcting a day corrects the streak, and nothing given is changed', () => {
  const h = habit('2026-12-01', [...span('2026-12-01', 5), ...span('2026-12-07', 5)])
  assert.deepEqual([streak([h], '2026-12-11').days, streak([h], '2026-12-11').last], [5, 5])
  assert.equal(streak([toggleDay(h, '2026-12-06', '2026-12-11')], '2026-12-11').days, 11)
  const marks = marksOf(h, '2026-12-11')
  const before = [...marks]
  assert.deepEqual(streakOf([marks]), streakOf([marks]))
  assert.deepEqual(marks, before)
})
