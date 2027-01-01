import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addDays } from '../../core/dates.ts'
import { initialState, parseState } from '../../core/state.ts'
import {
  addHabit, amountOf, archive, bringBack, daysOf, habitsDue, isHabit, keptIn, linksOf, marksOf, moveHabit, pause, pauseNow, press, replan, runOf, takeUp, setAmount, shareOf, slip, streakMarks, streakOf, toggleDay, toggleWeekday, type Habit,
} from './rules.ts'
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

const streak = (habits: Habit[], today: string) => streakOf(habits.map((h) => streakMarks(h, today)))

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

const water = { goal: 8, unit: 'glasses', step: 1 }

test('an amount is added press by press or typed, and the day is kept once it is enough', () => {
  const h = replan(habit('2026-12-28', []), () => ({ amount: water }), '2026-12-28')
  assert.deepEqual(h.plans, [{ from: '2026-12-28', days: EVERY, amount: water }])
  const three = [1, 2, 3].reduce((x) => press(x, '2026-12-28', '2026-12-28'), h)
  assert.deepEqual([amountOf(three, '2026-12-28'), three.done], [3, []])
  const full = setAmount(three, '2026-12-28', 8.5, '2026-12-28')
  assert.deepEqual([full.amounts, full.done], [{ '2026-12-28': 8.5 }, ['2026-12-28']])
  assert.equal(amountOf(press(full, '2026-12-28', '2026-12-28'), '2026-12-28'), 9.5, 'more than enough is fine')
  assert.deepEqual(setAmount(full, '2026-12-28', 0, '2026-12-28'), h, 'nothing leaves no trace')
  assert.equal(setAmount(h, '2026-12-29', 8, '2026-12-28'), h, 'a day to come')
  const tenths = replan(h, () => ({ amount: { ...water, step: 0.1 } }), '2026-12-28')
  assert.equal(amountOf([1, 2, 3].reduce((x) => press(x, '2026-12-28', '2026-12-28'), tenths), '2026-12-28'), 0.3)
})

test('another target counts from today, and the past stays as it was', () => {
  const ticked = habit('2026-12-26', ['2026-12-26', '2026-12-28'])
  const h = replan(ticked, () => ({ amount: water }), '2026-12-28')
  assert.deepEqual(marksOf(h, '2026-12-28'), ['kept', 'missed', 'kept'], 'nor is the tick of today lost')
  assert.equal(amountOf(h, '2026-12-28'), 8)
  assert.deepEqual(press(h, '2026-12-27', '2026-12-28').done, ['2026-12-26', '2026-12-27', '2026-12-28'], 'yesterday it was yes or no')
  const six = setAmount(h, '2026-12-28', 6, '2026-12-28')
  assert.deepEqual(six.done, ['2026-12-26'])
  const less = replan(six, () => ({ amount: { ...water, goal: 5 } }), '2026-12-28')
  assert.deepEqual(marksOf(less, '2026-12-28')[0], 'kept')
  assert.deepEqual(replan(less, () => ({ amount: water }), '2026-12-28'), six)
  const next = replan(setAmount(h, '2026-12-28', 8, '2026-12-28'), () => ({ amount: { ...water, goal: 10 } }), '2026-12-29')
  assert.deepEqual(marksOf(next, '2026-12-29').slice(0, 2), ['open', 'kept'])
  assert.deepEqual(replan(h, () => ({}), '2026-12-28'), ticked)
})

test('so many times a week, on any days: only a whole week that is over can be missed', () => {
  // 7 December 2026 is a Monday.
  const run3 = (done: string[], from = '2026-12-07'): Habit => ({ ...habit(from, done), plans: [{ from, days: EVERY, times: 3 }] })
  const marks = (h: Habit, today: string) => marksOf(h, today).toReversed().map((m) => m[0]).join('')
  assert.equal(marks(run3(['2026-12-07', '2026-12-09']), '2026-12-13'), 'krkrrrf', 'still time on Sunday')
  assert.equal(marks(run3(['2026-12-07', '2026-12-09']), '2026-12-14'), 'krkrrrm' + 'f', 'one was missing')
  assert.equal(marks(run3(['2026-12-07', '2026-12-09', '2026-12-13']), '2026-12-14'), 'krkrrrk' + 'f')
  assert.equal(marks(run3(span('2026-12-07', 3)), '2026-12-10'), 'kkkr', 'enough for this week')
  assert.equal(marks(run3([], '2026-12-08'), '2026-12-14'), 'rrrrrr' + 'f', 'a week that was not whole asks for nothing')
  assert.equal(run(run3([...span('2026-12-07', 3), ...span('2026-12-15', 3)]), '2026-12-18'), 6)
  const fewer = replan(run3(['2026-12-07', '2026-12-08']), () => ({ times: 2 }), '2026-12-10')
  assert.equal(marks(fewer, '2026-12-14'), 'kkrrrrr' + 'f')
  const back = replan(run3(['2026-12-07']), () => ({}), '2026-12-09')
  assert.equal(marks(back, '2026-12-14'), 'krmmmmm' + 'o', 'every day from Wednesday on')
  assert.equal(shareOf([marksOf(run3([]), '2026-12-08'), ['kept']], 0), 1, 'today is not asked for')
})

test('damaged targets and amounts are refused, sound ones come back as they were', () => {
  const plan = { from: '2026-12-28', days: EVERY }
  const good = { ...habit('2026-12-28', []), plans: [{ ...plan, times: 3, amount: water }], amounts: { '2026-12-28': 2.5 } }
  assert.ok(isHabit(good))
  const text = JSON.stringify({ ...initialState, habits: [good] })
  assert.equal(JSON.stringify(parseState(text).habits), JSON.stringify([good]))
  for (const bad of [
    { ...good, amounts: { x: 1 } }, { ...good, amounts: { '2026-12-28': 0 } }, { ...good, amounts: { '2026-12-28': '3' } }, { ...good, amounts: [] }, { ...good, amounts: null },
    ...[0, 8, 1.5, '3'].map((times) => ({ ...good, plans: [{ ...plan, times }] })),
    ...[null, { ...water, goal: 0 }, { ...water, step: -1 }, { ...water, unit: 1 }, { goal: 8 }].map((amount) => ({ ...good, plans: [{ ...plan, amount }] })),
  ]) assert.equal(isHabit(bad as unknown as Habit), false, JSON.stringify(bad))
})

test('paused days are rest: they break nothing, and what was kept on them counts', () => {
  const h = pause(habit('2026-12-20', [...span('2026-12-20', 3), '2026-12-25', '2026-12-28']), '2026-12-23', '2026-12-27')
  assert.deepEqual(marksOf(h, '2026-12-28'), ['kept', 'rest', 'rest', 'kept', 'rest', 'rest', 'kept', 'kept', 'kept'])
  assert.equal(run(h, '2026-12-28'), 5)
  assert.equal(streak([h], '2026-12-28').days, 5)
  const open = pause(habit('2026-12-20', span('2026-12-20', 3)), '2026-12-23')
  assert.deepEqual([run(open, '2027-02-01'), marksOf(open, '2027-02-01')[0]], [3, 'rest'])
  assert.equal(pause(h, '2026-12-28', '2026-12-27'), h, 'ends before it begins')
  const thrice: Habit = { ...habit('2026-12-07', []), plans: [{ from: '2026-12-07', days: EVERY, times: 3 }] }
  assert.ok(!marksOf(pause(thrice, '2026-12-10', '2026-12-10'), '2026-12-14').includes('missed'), 'a week with a pause asks for nothing')
})

test('taking up again ends every pause from today on, and leaves the past at rest', () => {
  const h = habit('2026-12-20', [])
  assert.deepEqual(takeUp(pause(h, '2026-12-23'), '2026-12-28').pauses, [{ from: '2026-12-23', until: '2026-12-27' }])
  assert.deepEqual(takeUp(pause(pause(h, '2026-12-28'), '2026-12-30', '2026-12-31'), '2026-12-28'), h, 'nothing is left of one that never began')
  const past = pause(h, '2026-12-23', '2026-12-24')
  assert.deepEqual(takeUp(past, '2026-12-28'), past)
  assert.equal(pauseNow(past, '2026-12-25'), undefined)
  assert.deepEqual(pauseNow(pause(past, '2027-01-02', '2027-01-03'), '2026-12-28'), { from: '2027-01-02', until: '2027-01-03' })
})

test('an archived habit keeps its past, asks for nothing, and comes back where it was', () => {
  const h = habit('2026-12-20', span('2026-12-20', 5))
  const old = archive(h, '2026-12-25')
  assert.deepEqual(marksOf(old, '2026-12-28').slice(0, 5), ['rest', 'rest', 'rest', 'rest', 'kept'])
  assert.equal(streak([old], '2026-12-28').days, 5)
  assert.deepEqual(bringBack(old, '2026-12-25'), h)
  const back = bringBack(old, '2026-12-28')
  assert.ok(!('archived' in back))
  assert.deepEqual(marksOf(back, '2026-12-28').slice(0, 5), ['open', 'rest', 'rest', 'rest', 'kept'])
  const all = [h, old, h].map((x, i) => ({ ...x, id: 'abc'[i] }))
  assert.deepEqual(moveHabit(all, 'c', -1).map((x) => x.id), ['c', 'a', 'b'], 'past the archived one, which is not seen')
  assert.equal(moveHabit(all.slice(0, 2), 'a', 1).map((x) => x.id).join(), 'a,b')
})

test('damaged pauses and notes are refused', () => {
  const h = habit('2026-12-28', [])
  assert.ok(isHabit({ ...h, archived: '2026-12-28', pauses: [{ from: '2026-12-28' }, { from: '2026-12-28', until: '2026-12-28' }] }))
  assert.ok(isHabit({ ...h, note: 'Ten pages' }))
  for (const bad of [{ slips: ['x'] }, { slips: null }, { plans: [{ from: '2026-12-28', days: EVERY, avoid: 1 }] }, { reminders: ['24:00'] }, { reminders: '08:00' }, { note: 1 }, { archived: 'x' }, { archived: null }, { pauses: {} }, { pauses: [null] }, { pauses: [{ from: 1 }] }, { pauses: [{ from: '2026-12-28', until: '2026-12-27' }] }]) assert.equal(isHabit({ ...h, ...bad } as unknown as Habit), false, JSON.stringify(bad))
})

test('a reminder speaks up once for each time, only on its days and only while the habit waits', () => {
  const h = { ...habit('2026-12-21', [], WORK), reminders: ['08:00', '20:00'] }
  const at = (time: string, x: Habit = h, dealt = {}, day = '2026-12-28') => habitsDue([x], day, time, dealt).map((d) => d.at).join()
  assert.equal(at('07:59'), '')
  assert.equal(at('08:00'), '2026-12-28 08:00')
  assert.equal(at('21:00'), '2026-12-28 20:00', 'only the last one')
  assert.equal(at('19:59', h, { h: '2026-12-28 08:00' }), '')
  assert.equal(at('20:00', h, { h: '2026-12-28 08:00' }), '2026-12-28 20:00')
  assert.equal(at('08:00', h, { h: '2026-12-28 20:00' }, '2026-12-29'), '2026-12-29 08:00', 'the next day anew')
  assert.equal(at('08:00', toggleDay(h, '2026-12-28', '2026-12-28')), '')
  assert.equal(at('08:00', h, {}, '2026-12-27'), '', 'a Sunday')
  assert.equal(at('08:00', pause(h, '2026-12-28')), '')
  assert.equal(at('08:00', archive(h, '2026-12-28')), '')
})

test('a habit to avoid is kept unless it was marked as a slip, and today waits', () => {
  const sugar: Habit = { ...habit('2026-12-24', []), plans: [{ from: '2026-12-24', days: EVERY, avoid: true }] }
  assert.deepEqual(marksOf(sugar, '2026-12-28'), ['open', 'kept', 'kept', 'kept', 'kept'])
  const slipped = press(sugar, '2026-12-26', '2026-12-28')
  assert.deepEqual([slipped.slips, marksOf(slipped, '2026-12-28')], [['2026-12-26'], ['open', 'kept', 'missed', 'kept', 'kept']])
  assert.deepEqual(press(slipped, '2026-12-26', '2026-12-28'), sugar)
  const today = press(sugar, '2026-12-28', '2026-12-28')
  assert.deepEqual([today.done, run(today, '2026-12-28')], [['2026-12-28'], 5], 'a tick today says so already')
  const bad = slip(today, '2026-12-28')
  assert.deepEqual([bad.done, marksOf(bad, '2026-12-28')[0], run(bad, '2026-12-28')], [[], 'missed', 0])
  assert.deepEqual(press(bad, '2026-12-28', '2026-12-28'), sugar)
  assert.equal(marksOf(press(sugar, '2026-12-22', '2026-12-28'), '2026-12-28')[5], 'rest', 'before it began nothing is kept by itself')
  assert.deepEqual(replan(bad, () => ({}), '2026-12-28').slips, undefined, 'a slip of today goes when it is no longer to be avoided')
  assert.deepEqual(marksOf(replan(slipped, () => ({}), '2026-12-28'), '2026-12-28'), marksOf(slipped, '2026-12-28'))
  assert.ok(isHabit(slipped))
})

test('a habit to avoid lights the flame only when it is ticked, and a slip breaks nothing', () => {
  const sugar: Habit = { ...habit('2026-12-20', ['2026-12-22']), plans: [{ from: '2026-12-20', days: EVERY, avoid: true }], slips: ['2026-12-24'] }
  assert.deepEqual([streak([sugar], '2026-12-28').days, streak([sugar], '2026-12-28').marks[0]], [1, 'open'])
  const read = habit('2026-12-20', span('2026-12-20', 4))
  assert.equal(streak([sugar, read], '2026-12-28').last, 4, 'a missed day of another habit still counts')
})
