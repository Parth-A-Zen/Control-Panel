import assert from 'node:assert/strict'
import { test } from 'node:test'
import { initialState, parseState, type State } from '../../core/state.ts'
import {
  LATER, LONGEST, NO_FILTER, addBook, addTask, areaOf, branchOf, cameAt, cancelTask, cancelled, dealWith, deleteBook, deleteTask, dueTasks, editTask, findTasks, finishTasks, finishedIn, groupTasks, hasReminder, matrixOf, moveBook, moveTask, moveTasks, isFilter, isImportant, isUrgent, leftOver, lengthText, outline, nextDay, remindAt, remindFrom, renameBook, repeatAlong, repeatFrom, rescheduleTasks, setArea, severalDone, severalMoved, severalRescheduled, stepTask, tasksFor, toggleTask, topOf, type Filter, type Repeat, type Task,
} from './rules.ts'
import { periodOf } from '../analytics/rules.ts'

const add = (id: string, day: string, time = '', state = initialState) => addTask(state, { id, title: ` ${id} `, day, time })

test('titles are trimmed and blank ones ignored', () => {
  assert.equal(add('a', '2026-12-28').tasks[0].title, 'a')
  assert.equal(addTask(initialState, { id: 'x', title: '  ', day: '2026-12-28', time: '' }), initialState)
})

test('a task not finished on its day stays on that day, and is among today\'s once it is finished today', () => {
  const s = add('old', '2026-12-26')
  const seen = (state: typeof s, day: string, today: string) => tasksFor(state.tasks, day, today).length
  assert.equal(seen(s, '2026-12-28', '2026-12-28'), 0)
  assert.equal(seen(s, '2026-12-26', '2026-12-28'), 1)
  const done = toggleTask(s, 'old', '2026-12-28')
  assert.equal(seen(done, '2026-12-28', '2026-12-28'), 1)
  assert.equal(seen(done, '2026-12-29', '2026-12-29'), 0)
  assert.equal(toggleTask(done, 'old', '2026-12-28').tasks[0].done, null)
})

test('the Inbox has every open task without a day, of all books, but not the steps inside others', () => {
  let s = addTask(addBook(initialState, { id: 'other', name: 'Other' }), { id: 'o', title: 'o', day: '', time: '', book: 'other' })
  s = addTask(addTask(add('dated', '2026-12-28', '', add('a', '', '', s)), { id: 'step', title: 'step', day: '', time: '', parent: 'a' }), { id: 'c', title: 'c', day: '', time: '' })
  const inbox = (s: State) => groupTasks(s.tasks, '2026-12-28').inbox.map((t) => t.id).join()
  assert.equal(inbox(s), 'o,a,c')
  assert.equal(inbox(cancelTask(toggleTask(s, 'a', '2026-12-28'), 'c', '2026-12-28')), 'o')
  assert.equal(inbox(editTask(s, 'o', { day: '2026-12-28' })), 'a,c')
  assert.equal(inbox(editTask(s, 'dated', { day: '' })), 'o,a,dated,c')
})

const left = (s: State, today: string) => leftOver(s.tasks, today).map((t) => t.id).join()

test('left over from midnight on, until it is moved, finished or cancelled, and again when reopened', () => {
  const s = add('b', '2026-12-26', '', add('a', '2026-12-26', '09:00', add('c', '2026-12-25', '', add('none', '', '', add('today', '2026-12-28')))))
  assert.deepEqual(['2026-12-25', '2026-12-26', '2026-12-28', '2026-12-29'].map((d) => left(s, d)), ['', 'c', 'c,a,b', 'c,a,b,today'])
  for (const day of ['2026-12-28', '2026-12-30', '']) assert.equal(left(editTask(s, 'a', { day }), '2026-12-28'), 'c,b')
  assert.equal(editTask(s, 'a', { day: '2026-12-28' }).tasks.find((t) => t.id === 'a')!.time, '09:00')
  for (const close of [toggleTask, cancelTask]) {
    const closed = close(s, 'a', '2026-12-28')
    assert.equal(left(closed, '2026-12-28'), 'c,b')
    assert.deepEqual(toggleTask(closed, 'a', '2026-12-29'), s)
  }
})

test('inside one another, each task is left over by its own day', () => {
  const day = (id: string, day: string, s: State) => editTask(s, id, { day })
  const s = day('a', '2026-12-30', day('b', '2026-12-20', day('c', '2026-12-29', nested())))
  assert.equal(left(s, '2026-12-28'), 'b')
  assert.equal(left(day('a', '', s), '2026-12-28'), 'b')
  assert.equal(left(day('a', '2026-12-19', s), '2026-12-28'), 'a,b')
  assert.equal(left(toggleTask(s, 'a', '2026-12-28'), '2026-12-28'), '')
  assert.equal(left(toggleTask(toggleTask(s, 'a', '2026-12-28'), 'b', '2026-12-28'), '2026-12-28'), 'b')
})

test('a cancelled task is kept with the finished ones, but never counts as finished', () => {
  const s = cancelTask(toggleTask(add('x', '2026-12-28', '', nested()), 'c', '2026-12-27'), 'b', '2026-12-28')
  assert.deepEqual(s.tasks.filter((t) => t.cancelled).map((t) => t.id), ['b'], 'what was finished inside stays finished')
  assert.equal(cancelled(nested().tasks[0], nested().tasks), 'Cancelled “a” and 3 inside')
  assert.equal(shape(s, 'first', ['a']), 'a -d -(1) -b --(1) e x')
  const [a] = outline(s.tasks, 'first', new Set())
  assert.ok('task' in a && a.inside === 3 && a.kept === 2 && a.finished === 1)
  const x = cancelTask(s, 'x', '2026-12-28')
  assert.deepEqual(tasksFor(x.tasks, '2026-12-28', '2026-12-28'), [])
  assert.deepEqual(groupTasks(x.tasks, '2026-12-28').finished.map((t) => t.id), ['x'])
  assert.equal(finishedIn(x.tasks, periodOf('2026-12-28', 'week', '2027-02-01')).all.reduce((sum, n) => sum + n), 0)
  assert.equal(matrixOf(x.tasks)[''].map((t) => t.id).join(''), 'ae')
})

test('cancelling twice is the same as once, and reopening or adding inside takes it back', () => {
  const s = cancelTask(nested(), 'a', '2026-12-28')
  assert.deepEqual(cancelTask(s, 'a', '2026-12-29'), s)
  assert.deepEqual(cancelTask(toggleTask(nested(), 'a', '2026-12-27'), 'a', '2026-12-28'), toggleTask(nested(), 'a', '2026-12-27'))
  const open = (state: State) => state.tasks.filter((t) => !t.done && !('cancelled' in t)).map((t) => t.id).join('')
  assert.equal(open(toggleTask(s, 'b', '2026-12-28')), 'abe')
  assert.equal(open(addTask(s, { id: 'f', title: 'f', day: '', time: '', parent: 'b' })), 'abef')
  assert.ok(!('remind' in cancelTask(reminded(10), 'a', '2026-12-28').tasks[0]))
})

test('a cancelled task survives a reload, and a mark that makes no sense is dropped', () => {
  const s = cancelTask(nested(), 'a', '2026-12-28')
  assert.deepEqual(parseState(JSON.stringify(s)), s)
  const load = (edit: object) => parseState(JSON.stringify({ ...s, tasks: [{ ...s.tasks[0], ...edit }] })).tasks[0]
  for (const cancelled of [false, null, 'yes', 1, {}]) assert.ok(!('cancelled' in load({ cancelled })))
  assert.ok(!('cancelled' in load({ done: null })), 'reopened by a version that does not know it')
  assert.ok(!('cancelled' in toggleTask(nested(), 'a', '2026-12-28').tasks[0]))
})

test('every open task is in exactly one group', () => {
  const task = (id: string, day: string, done: string | null = null, time = '') => ({ id, title: id, day, time, done, book: 'first', parent: null, folded: false, area: '' as const })
  const groups = groupTasks([
    task('later', '2027-01-02'), task('tomorrow', '2026-12-29'), task('tomorrow early', '2026-12-29', null, '08:00'),
    task('today', '2026-12-28'), task('late', '2026-12-20'), task('later still', '2026-12-26'),
    task('late, done today', '2026-12-20', '2026-12-28'), task('done before', '2026-12-20', '2026-12-21'),
    task('done after', '2026-12-19', '2026-12-22'), task('done ahead', '2026-12-30', '2026-12-28'), task('no date', ''),
  ], '2026-12-28')
  assert.deepEqual(Object.values(groups).map((g) => g.map((t) => t.id)), [
    ['late', 'later still'],
    ['today', 'late, done today'],
    ['no date'],
    ['tomorrow early', 'tomorrow', 'later'],
    ['done ahead', 'done after', 'done before'],
  ])
})

test('timed tasks come first, in order', () => {
  const s = add('early', '2026-12-28', '08:00', add('late', '2026-12-28', '17:30', add('any', '2026-12-28')))
  assert.deepEqual(tasksFor(s.tasks, '2026-12-28', '2026-12-28').map((t) => t.id), ['early', 'late', 'any'])
})

/** Two books. In the first: a holds b and d, b holds c. Then e. */
const nested = (): State => {
  let s: State = { ...initialState, books: [{ id: 'first', name: 'Home' }, { id: 'work', name: 'Work' }] }
  for (const [id, parent] of [['a', null], ['b', 'a'], ['c', 'b'], ['d', 'a'], ['e', null]] as const) s = addTask(s, { id, title: id, day: '', time: '', parent })
  return s
}
const shape = (s: State, book = 'first', opened: string[] = []) =>
  outline(s.tasks, book, new Set(opened)).map((r) => '-'.repeat(r.depth) + ('task' in r ? r.task.id : `(${r.count})`)).join(' ')
const finished = (s: State) => s.tasks.filter((t) => t.done).map((t) => t.id).join('')

test('tasks nest, fold and count what is finished inside', () => {
  const s = nested()
  assert.equal(shape(s), 'a -b --c -d e')
  assert.equal(shape(editTask(s, 'b', { folded: true })), 'a -b -d e')
  const done = toggleTask(s, 'b', '2026-12-28')
  assert.equal(shape(done), 'a -d -(1) e')
  assert.equal(shape(done, 'first', ['a']), 'a -d -(1) -b --(1) e')
  const [a] = outline(done.tasks, 'first', new Set())
  assert.ok('task' in a && a.inside === 3 && a.finished === 2)
})

test('finishing goes down, reopening goes up, deleting takes the branch', () => {
  const s = toggleTask(nested(), 'a', '2026-12-28')
  assert.equal(finished(s), 'abcd')
  assert.equal(finished(toggleTask(s, 'c', '2026-12-28')), 'd')
  assert.equal(finished(addTask(s, { id: 'f', title: 'f', day: '', time: '', parent: 'b' })), 'cd')
  assert.equal(finished(moveTask(s, 'e', { book: 'first', parent: 'd', before: null })), 'bc')
  const earlier = toggleTask(toggleTask(nested(), 'c', '2026-12-01'), 'a', '2026-12-28')
  assert.equal(earlier.tasks.find((t) => t.id === 'c')!.done, '2026-12-01')
  assert.equal(shape(deleteTask(nested(), 'b')), 'a -d e')
})

test('a task moves with everything inside it, also to another book, but never into itself', () => {
  const s = nested()
  for (const parent of ['a', 'b', 'c']) assert.equal(moveTask(s, 'a', { book: 'first', parent, before: null }), s)
  assert.equal(moveTask(s, 'a', { book: 'work', parent: 'e', before: null }), s)
  assert.equal(moveTask(s, 'a', { book: 'gone', parent: null, before: null }), s)
  assert.equal(shape(moveTask(s, 'a', { book: 'first', parent: 'e', before: null })), 'e -a --b ---c --d')
  assert.equal(shape(moveTask(s, 'e', { book: 'first', parent: 'a', before: 'd' })), 'a -b --c -e -d')
  const moved = moveTask(s, 'b', { book: 'work', parent: null, before: null })
  assert.equal(shape(moved), 'a -d e')
  assert.equal(shape(moved, 'work'), 'b -c')
  assert.equal(branchOf(moved.tasks, 'b').size, 2)
})

test('a task steps up, down, in and out, and stays put at the ends', () => {
  const s = nested()
  assert.equal(shape(stepTask(s, 'd', 'up')), 'a -d -b --c e')
  assert.equal(shape(stepTask(s, 'b', 'down')), 'a -d -b --c e')
  assert.equal(shape(stepTask(s, 'e', 'in')), 'a -b --c -d -e')
  assert.equal(shape(stepTask(editTask(s, 'b', { folded: true }), 'd', 'in')), 'a -b --c --d e')
  assert.equal(shape(stepTask(s, 'b', 'out')), 'a -d b -c e')
  for (const [id, step] of [['a', 'up'], ['e', 'down'], ['a', 'in'], ['a', 'out']] as const) assert.equal(stepTask(s, id, step), s)
})

test('an emptied title keeps the old one, and a time needs a day', () => {
  const s = editTask(add('a', '2026-12-28', '09:00'), 'a', { title: '  ' })
  assert.equal(s.tasks[0].title, 'a')
  assert.deepEqual([editTask(s, 'a', { day: '' }).tasks[0].day, editTask(s, 'a', { day: '' }).tasks[0].time], ['', ''])
})

test('tasks without a date are on no day', () => {
  const s = nested()
  for (const day of ['2026-12-28', '']) assert.deepEqual(tasksFor(s.tasks, day, '2026-12-28'), [])
  assert.deepEqual(tasksFor(toggleTask(s, 'a', '2026-12-28').tasks, '2026-12-28', '2026-12-28'), [])
  assert.deepEqual(parseState(JSON.stringify(s)), s)
})

test('books are added, renamed, moved and deleted with their tasks; the last one stays', () => {
  const s = addBook(nested(), { id: 'x', name: ' Garden ' })
  assert.deepEqual([s.books[2].name, s.openBook], ['Garden', 'x'])
  assert.equal(renameBook(s, 'x', ' ').books[2].name, 'Garden')
  assert.deepEqual(moveBook(s, 'x', -1).books.map((b) => b.id), ['first', 'x', 'work'])
  assert.equal(moveBook(s, 'x', 1), s)
  const less = deleteBook(deleteBook(s, 'x'), 'first')
  assert.deepEqual([less.books.map((b) => b.id), less.tasks, less.openBook], [['work'], [], ''])
  assert.equal(deleteBook(less, 'work'), less)
})

test('tasks saved before books existed all go into the first book', () => {
  const tasks = [{ id: 'a', title: 'a', day: '2026-12-28', time: '09:00', done: null }, { id: 'b', title: 'b', day: '2026-12-20', time: '', done: '2026-12-21' }]
  const { books, openBook, ...old } = initialState
  const s = parseState(JSON.stringify({ ...old, tasks }))
  assert.deepEqual([s.books, s.openBook], [books, openBook])
  assert.deepEqual(s.tasks, tasks.map((t) => ({ ...t, book: 'first', parent: null, folded: false, area: '' })))
})

test('tasks with a missing, foreign or circular parent come to the top level', () => {
  const s = nested()
  const load = (parents: Record<string, unknown>, rest = {}) => {
    const loaded = parseState(JSON.stringify({ ...s, tasks: s.tasks.map((t) => ({ ...t, ...(t.id in parents && { parent: parents[t.id] }), ...rest })) }))
    assert.equal(s.books.flatMap((b) => outline(loaded.tasks, b.id, new Set())).length, s.tasks.length)
    return loaded
  }
  assert.equal(shape(load({ b: 'gone', d: 7 })), 'a b -c d e')
  assert.equal(shape(load({ a: 'a' })), 'a -b --c -d e')
  load({ a: 'c' })
  load({ a: 'e', e: 'c' })
  assert.equal(shape(load({}, { book: 'gone' })), 'a -b --c -d e')
  const foreign = parseState(JSON.stringify({ ...s, openBook: 'gone', tasks: s.tasks.map((t) => (t.id === 'b' ? { ...t, book: 'work' } : t)) }))
  assert.deepEqual([shape(foreign), shape(foreign, 'work'), foreign.openBook], ['a -d c e', 'b', ''])
  const twins = parseState(JSON.stringify({ ...s, tasks: [...s.tasks, { ...s.tasks[0], parent: 'c' }] }))
  assert.equal(new Set(twins.tasks.map((t) => t.id)).size, 6)
  for (const books of [[], [null], [{ id: '', name: 'x' }], 'x', [s.books[0], s.books[0]]]) assert.throws(() => parseState(JSON.stringify({ ...s, books })))
})

test('the matrix has every open task: by itself, or inside one that is there', () => {
  const ids = (s: State) => Object.fromEntries(Object.entries(matrixOf(s.tasks)).flatMap(([a, all]) => (all.length ? [[a, all.map((t) => t.id).join('')]] : [])))
  const s = setArea(setArea(nested(), 'c', 'plan'), 'e', 'let')
  assert.deepEqual(ids(nested()), { '': 'ae' })
  assert.deepEqual(ids(s), { '': 'a', plan: 'c', let: 'e' })
  assert.deepEqual(ids(toggleTask(s, 'a', '2026-12-28')), { let: 'e' })
  assert.deepEqual(ids(setArea(s, 'c', '')), { '': 'a', let: 'e' })
  assert.equal(setArea(s, 'c', 'plan'), s)
  assert.equal(setArea(s, 'gone', 'plan'), s)
  const stray = { ...s, tasks: s.tasks.map((t) => (t.id === 'a' ? { ...t, done: '2026-12-28' } : t)) }
  assert.deepEqual(ids(stray), { '': 'bd', plan: 'c', let: 'e' })
})

test('an area stays with a task that moves, and an unknown one becomes unsorted', () => {
  const s = setArea(setArea(nested(), 'c', 'plan'), 'b', 'now')
  const moved = moveTask(s, 'b', { book: 'work', parent: null, before: null })
  assert.deepEqual(matrixOf(moved.tasks).now.concat(matrixOf(moved.tasks).plan).map((t) => [t.id, t.book]), [['b', 'work'], ['c', 'work']])
  assert.deepEqual(parseState(JSON.stringify(s)), s)
  for (const area of [undefined, null, 7, 'later', 'toString']) {
    const loaded = parseState(JSON.stringify({ ...s, tasks: s.tasks.map((t) => ({ ...t, area })) }))
    assert.deepEqual(loaded.tasks, nested().tasks)
  }
})

test('tasks finished in a period, and those after their day', () => {
  const done = (day: string, done: string | null) => ({ id: day + done, title: 't', day, time: '', done, book: 'first', parent: null, folded: false, area: '' as const })
  const all = [done('2026-12-28', '2026-12-28'), done('2026-12-27', '2026-12-29'), done('', '2026-12-29'), done('2027-01-09', '2027-01-03'), done('2026-12-01', null), done('2026-12-01', '2026-12-27'), done('', '2027-01-04')]
  assert.deepEqual(finishedIn(all, periodOf('2027-01-01', 'week', '2027-02-01')), { all: [1, 2, 0, 0, 0, 0, 1], late: [0, 1, 0, 0, 0, 0, 0] })
})

test('importance and urgency make up the area', () => {
  assert.deepEqual([areaOf(true, true), areaOf(true, false), areaOf(false, true), areaOf(false, false)], ['now', 'plan', 'hand', ''])
  for (const area of ['now', 'plan', 'hand', ''] as const) assert.equal(areaOf(isImportant(area), isUrgent(area)), area)
  assert.deepEqual([isImportant('let'), isUrgent('let')], [false, false])
})

/** One task on 2026-12-28. */
const reminded = (remind: Task['remind'], time = '14:00', day = '2026-12-28') => addTask(initialState, { id: 'a', title: 'a', day, time, remind })
const at = (text: string) => +new Date(text)

test('a reminder comes its minutes before the task, which counts from 9:00 without a time', () => {
  const when = (remind: number, time?: string, day?: string) => remindAt(reminded(remind, time, day).tasks[0], remind)
  assert.equal(when(0), at('2026-12-28T14:00'))
  assert.equal(when(10), at('2026-12-28T13:50'))
  assert.equal(when(60, '00:30'), at('2026-12-27T23:30'))
  assert.equal(when(1440), at('2026-12-27T14:00'))
  assert.equal(when(0, ''), at('2026-12-28T09:00'))
  assert.equal(when(90), at('2026-12-28T12:30'))
  // Wherever this runs, a day before is at the same time on the clock, also when that changes.
  for (let i = 0; i < 366; i++) {
    const day = new Date(2027, 0, 1 + i, 12)
    const text = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
    assert.equal(when(1440, '14:00', text), +new Date(2027, 0, i, 14))
    assert.equal(when(7 * 1440, '14:00', text), +new Date(2027, 0, i - 6, 14))
  }
})

test('due from its moment on, until it is put off, dismissed, finished or deleted', () => {
  const s = reminded(10)
  const due = (state: State, now: number) => dueTasks(state.tasks, now).map((t) => t.id).join('')
  const now = at('2026-12-28T13:50')
  assert.deepEqual([due(s, now - 1), due(s, now), due(s, at('2027-03-01T00:00'))], ['', 'a', 'a'])
  const later = dealWith(s, 'a', now, now + LATER)
  assert.deepEqual([due(later, now), due(later, now + LATER - 1), due(later, now + LATER)], ['', '', 'a'])
  assert.deepEqual(parseState(JSON.stringify(later)), later)
  assert.equal(due(dealWith(s, 'a', now, now + 100 * LATER), now), 'a', 'the clock was set back')
  assert.equal(due(dealWith(s, 'a', now), at('2027-03-01T00:00')), '')
  assert.equal(due(editTask(s, 'a', { remind: undefined }), now), '')
  assert.equal(due(toggleTask(s, 'a', '2026-12-28'), now), '')
  assert.equal(due(deleteTask(s, 'a'), now), '')
  const two = addTask(s, { id: 'b', title: 'b', day: '2026-12-27', time: '', remind: 0 })
  assert.equal(due(two, now), 'ba')
})

test('a reminder goes along to another day, and goes with the day', () => {
  const later = dealWith(reminded(10), 'a', at('2026-12-28T13:50'), 5)
  const moved = editTask(later, 'a', { day: '2026-12-30' }).tasks[0]
  assert.deepEqual([moved.remind, 'again' in moved, 'told' in moved], [10, false, false])
  assert.equal(editTask(later, 'a', { title: 'b' }).tasks[0].again, 5)
  for (const t of [editTask(later, 'a', { day: '' }).tasks[0], toggleTask(later, 'a', '2026-12-28').tasks[0], editTask(later, 'a', { remind: undefined }).tasks[0]]) assert.ok(!('remind' in t) && !('again' in t))
})

test('a wrong reminder is dropped, and a task without one is saved as before', () => {
  const s = reminded(10)
  const load = (edit: object) => parseState(JSON.stringify({ ...s, tasks: [{ ...s.tasks[0], ...edit }] })).tasks[0]
  for (const remind of [2.5, LONGEST * 1440 + 1, [], ['10', -1], -10, '10', null, true, {}]) assert.ok(!('remind' in load({ remind, again: 5 })) && !('again' in load({ remind, again: 5 })))
  assert.ok(!('remind' in load({ day: '', time: '' })))
  assert.deepEqual([load({ again: 'x' }).remind, 'again' in load({ again: 'x' })], [10, false])
  assert.deepEqual(Object.keys(addTask(initialState, { id: 'a', title: 'a', day: '', time: '', remind: undefined }).tasks[0]), ['book', 'parent', 'folded', 'done', 'area', 'id', 'title', 'day', 'time'])
})

test('each of several reminders comes once, and dismissing or putting off one keeps the later ones', () => {
  const s = reminded(remindFrom([0, 1440, 10, 60, 10]))
  assert.deepEqual(s.tasks[0].remind, [1440, 60, 10, 0])
  const day = at('2026-12-27T14:00'), hour = at('2026-12-28T13:00'), ten = at('2026-12-28T13:50'), zero = at('2026-12-28T14:00')
  const came = (state: State, now: number) => dueTasks(state.tasks, now).map((t) => cameAt(t, now))
  assert.deepEqual([came(s, day - 1), came(s, day), came(s, hour)], [[], [day], [hour]], 'the next one is told apart')
  assert.deepEqual(came(s, zero + 5), [zero], 'after a while away it is there once')
  let one = dealWith(s, 'a', day)
  assert.deepEqual([one.tasks[0].told, came(one, hour - 1), came(one, hour)], [[1440], [], [hour]])
  assert.deepEqual(dealWith(one, 'a', day), one, 'the same when applied twice')
  one = dealWith(one, 'a', ten - 5 * 60000, ten + 5 * 60000) // the hour is put off past the ten minutes
  assert.deepEqual([came(one, ten - 1), came(one, ten)], [[], [ten]])
  one = dealWith(one, 'a', ten)
  assert.deepEqual([came(one, ten), came(one, ten + 5 * 60000)], [[], [ten + 5 * 60000]], 'and still comes back after those are dismissed')
  one = dealWith(one, 'a', ten + 5 * 60000)
  assert.deepEqual([one.tasks[0].told, 'again' in one.tasks[0], hasReminder(one.tasks[0])], [[1440, 60, 10], false, true])
  const last = dealWith(one, 'a', zero)
  assert.deepEqual([came(last, zero), hasReminder(last.tasks[0]), last.tasks[0].remind], [[], false, [1440, 60, 10, 0]])
  assert.deepEqual(dealWith(s, 'a', zero).tasks[0].told, [1440, 60, 10, 0], 'all at once')
  assert.deepEqual(parseState(JSON.stringify(one)), one)
  // Finished it is over, and on another day all come again.
  assert.deepEqual(['remind', 'told', 'again'].filter((k) => k in toggleTask(one, 'a', '2026-12-28').tasks[0]), [])
  const moved = editTask(last, 'a', { day: '2026-12-30' })
  assert.deepEqual([came(moved, at('2026-12-29T13:59')), came(moved, at('2026-12-29T14:00'))], [[], [at('2026-12-29T14:00')]])
  assert.deepEqual(dealWith(moved, 'a', zero), moved, 'moved in another tab at the same moment')
})

test('adding or removing a reminder leaves the others as they are', () => {
  const now = at('2026-12-28T13:50')
  const s = dealWith(reminded(10), 'a', now, now + LATER)
  const two = editTask(s, 'a', { remind: remindFrom([10, 60 * 24 * 2, 0]) }).tasks[0]
  assert.deepEqual([two.remind, two.told, two.again], [[2880, 10, 0], [10], now + LATER])
  assert.equal(cameAt(two, now), at('2026-12-26T14:00'), 'one that is past comes at once')
  const none = editTask(s, 'a', { remind: 0 }).tasks[0]
  assert.deepEqual([none.remind, 'told' in none, 'again' in none], [0, false, false])
})

test('one reminder put off before there could be several is as it was', () => {
  const now = at('2026-12-28T13:50'), raw = { ...reminded(10).tasks[0], again: now + LATER }
  const s = parseState(JSON.stringify({ ...initialState, tasks: [raw] }))
  assert.equal(JSON.stringify(s.tasks[0]), JSON.stringify(raw))
  assert.deepEqual([dueTasks(s.tasks, now + LATER - 1).length, cameAt(s.tasks[0], now + LATER)], [0, now + LATER])
  const two = editTask(s, 'a', { remind: [10, 0] }).tasks[0]
  assert.deepEqual([two.told, two.again], [[10], now + LATER])
  assert.deepEqual([dealWith(s, 'a', now + LATER).tasks[0]].map((t) => [t.told, 'again' in t]), [[[10], false]])
})

test('several reminders that are damaged are repaired', () => {
  const load = (edit: object) => {
    const { remind, told, again } = parseState(JSON.stringify({ ...initialState, tasks: [{ ...reminded(10).tasks[0], ...edit }] })).tasks[0]
    return [remind, told, again]
  }
  assert.deepEqual(load({ remind: [0, '5', 60, 60, -3, null] }), [[60, 0], undefined, undefined])
  assert.deepEqual(load({ remind: [15] }), [15, undefined, undefined])
  assert.deepEqual(load({ remind: [60, 10], told: [10, 5, 10, 'x'], again: 7 }), [[60, 10], [10], 7])
  assert.deepEqual(load({ remind: [60, 10], told: 'x', again: 7 }), [[60, 10], undefined, undefined], 'rather once too often than never')
  assert.deepEqual(load({ remind: null, told: [10], again: 7 }), [undefined, undefined, undefined])
})

test('the next one of a repeating task has all reminders again', () => {
  const s = dealWith(addTask(initialState, { id: 'a', title: 'a', day: '2026-12-28', time: '14:00', remind: [60, 0], repeat: { kind: 'day' } }), 'a', at('2026-12-28T13:00'), 5)
  const next = toggleTask(s, 'a', '2026-12-28').tasks[1]
  assert.deepEqual([next.remind, 'told' in next, 'again' in next], [[60, 0], false, false])
})

test('a search finds tasks with every word in the title or the notes, in any order, without capitals and accents', () => {
  const s = [['a', 'Buy milk', 'and Oats'], ['b', 'Café CRÈME (1+1)', undefined], ['c', 'दिन की', 'x']].reduce((s, [id, title, notes]) => addTask(s, { id: id!, title: title!, day: '', time: '', notes }), initialState)
  const find = (words: string) => findTasks(s.tasks, { ...NO_FILTER, words }, '2026-12-28').map((t) => t.id).join('')
  assert.deepEqual(['oat MILK ', 'cafe creme', 'CAFE\u0301', '(1+', 'milk tea', 'milkand', 'की', 'का', ' '].map(find), ['a', 'b', 'b', 'b', '', '', 'c', '', 'abc'])
})

test('filters work together, and what is found goes by day, with the closed ones last', () => {
  const today = '2026-12-28'
  const s = ([['none', ''], ['week', '2027-01-03', 60], ['later', '2027-01-04', 61], ['today', today, 15], ['left', '2026-12-20', 16], ['cancelled', today, 30], ['done', '2026-12-20', 1440]] as const)
    .reduce((s, [id, day, length]) => addTask(s, { id, title: id, day, time: '', ...(length && { length }) }), addBook(initialState, { id: 'other', name: 'Other' }))
  const { tasks } = cancelTask(toggleTask(moveTask(s, 'week', { book: 'other', parent: null, before: null }), 'done', '2026-12-26'), 'cancelled', '2026-12-27')
  const find = (filter: Partial<Filter>) => findTasks(tasks, { ...NO_FILTER, ...filter }, today).map((t) => t.id).join()
  assert.equal(find({}), 'left,today,week,later,none,cancelled,done')
  assert.deepEqual((['left', 'today', 'week', 'none'] as const).map((day) => find({ day })), ['left', 'today,cancelled', 'today,week,cancelled', 'none'])
  assert.deepEqual(([15, 30, 60, 'more', 'none'] as const).map((length) => find({ length })), ['today', 'left,today,cancelled', 'left,today,week,cancelled', 'later,done', 'none'])
  assert.equal(find({ book: 'other' }), 'week')
  assert.equal(find({ day: 'week', length: 30, words: 'o' }), 'today')
  assert.deepEqual([NO_FILTER, { ...NO_FILTER, words: ' ' }, { ...NO_FILTER, length: 15 as const }].map(isFilter), [false, false, true])
})

test('a length and notes are kept, repaired when wrong, and absent when unused', () => {
  const s = editTask(add('a', '2026-12-28', '09:00'), 'a', { length: 90, notes: ' one\n\ntwo ' })
  assert.deepEqual([s.tasks[0].length, s.tasks[0].notes], [90, ' one\n\ntwo '])
  assert.deepEqual(parseState(JSON.stringify(s)), s)
  const bare = add('a', '2026-12-28', '09:00')
  assert.equal(JSON.stringify(editTask(s, 'a', { length: undefined, notes: '' })), JSON.stringify(bare))
  assert.equal(JSON.stringify(addTask(initialState, { id: 'a', title: 'a', day: '2026-12-28', time: '09:00', length: undefined })), JSON.stringify(bare))
  const load = (edit: object) => parseState(JSON.stringify({ ...s, tasks: [{ ...s.tasks[0], ...edit }] })).tasks[0]
  for (const length of [0, -5, 1.5, 1441, '30', null, {}]) assert.ok(!('length' in load({ length })))
  for (const notes of ['', 7, null, []]) assert.ok(!('notes' in load({ notes })))
  assert.deepEqual([load({ length: 1 }).length, load({ length: 1440 }).length], [1, 1440])
  const done = toggleTask(editTask(s, 'a', { day: '' }), 'a', '2026-12-28').tasks[0]
  assert.deepEqual([done.length, done.notes], [90, ' one\n\ntwo '])
})

test('a length is short to read', () => {
  assert.deepEqual([1, 30, 60, 90, 120, 65, 1440].map(lengthText), ['1 min', '30 min', '1 h', '1 h 30', '2 h', '1 h 5', '24 h'])
})

/** Two books: a holds b, which holds c; d is finished; e is by itself; f holds g, in the other book. */
const mixed = () => {
  const s = ([['a'], ['b', 'a'], ['c', 'b'], ['d'], ['e'], ['f', null, 'other'], ['g', 'f', 'other']] as const)
    .reduce((s, [id, parent = null, book = 'first']) => addTask(s, { id, title: id, day: '2026-12-26', time: '09:00', remind: 10, parent, book }), addBook(initialState, { id: 'other', name: 'Other' }))
  return toggleTask(s, 'd', '2026-12-27')
}
const DAY = '2026-12-28'

test('several at once do the same as one after another', () => {
  const s = mixed()
  for (const text of ['e', 'eb', 'ge', 'aeg', 'fae', 'da', 'ecgbfa']) {
    const ids = new Set(text)
    const top = topOf(s.tasks, ids)
    const each = (does: (s: State, id: string) => State, some = top) => some.reduce((s, t) => does(s, t.id), s)
    const open = s.tasks.filter((t) => ids.has(t.id) && !t.done)
    assert.deepEqual(finishTasks(s, ids, DAY), each((s, id) => toggleTask(s, id, DAY), top.filter((t) => !t.done)), text)
    assert.deepEqual(cancelTask(s, ids, DAY), each((s, id) => cancelTask(s, id, DAY)), text)
    assert.deepEqual(deleteTask(s, ids), each(deleteTask), text)
    for (const book of ['first', 'other']) assert.deepEqual(moveTasks(s, ids, book), each((s, id) => moveTask(s, id, { book, parent: null, before: null }), top.filter((t) => t.book !== book)), text)
    for (const day of [DAY, '']) assert.deepEqual(rescheduleTasks(s, ids, day), each((s, id) => editTask(s, id, { day }), open), text)
  }
})

test('several at once leave closed ones and those that are gone alone', () => {
  const s = mixed()
  const find = (s: State, id: string) => s.tasks.find((t) => t.id === id)!
  for (const does of [(s: State, ids: Set<string>) => finishTasks(s, ids, DAY), (s: State, ids: Set<string>) => cancelTask(s, ids, DAY), (s: State, ids: Set<string>) => rescheduleTasks(s, ids, DAY)]) {
    const after = does(s, new Set(['d', 'e', 'gone']))
    assert.equal(find(after, 'd'), find(s, 'd'))
    assert.notDeepEqual(find(after, 'e'), find(s, 'e'))
    assert.deepEqual(does(s, new Set(['gone'])).tasks, s.tasks)
  }
  assert.deepEqual([rescheduleTasks(s, new Set('d'), DAY), rescheduleTasks(s, new Set('e'), '2026-12-26'), moveTasks(s, new Set('ab'), 'first'), moveTasks(s, new Set('a'), 'gone')].map((r) => r === s), [true, true, true, true])
  assert.deepEqual([find(rescheduleTasks(s, new Set('e'), DAY), 'e').time, find(rescheduleTasks(s, new Set('e'), ''), 'e').time], ['09:00', ''])
})

test('what is said of several counts a task and one inside it once', () => {
  const { tasks } = mixed()
  const other = { id: 'other', name: 'Other' }
  assert.equal(severalDone('Finished', tasks, new Set('ed')), 'Finished “e”')
  assert.equal(severalDone('Cancelled', tasks, new Set('abe')), 'Cancelled 2 tasks and 2 inside')
  assert.equal(severalDone('Deleted', tasks, new Set('ed')), 'Deleted 2 tasks')
  assert.equal(severalMoved(tasks, new Set('abef'), other), 'Moved 2 tasks to Other')
  assert.equal(severalRescheduled(tasks, new Set('abd'), DAY, 'Today'), 'Rescheduled 2 tasks: Today')
})

test('two thousand at once take no time', () => {
  let s = initialState
  s = { ...s, tasks: Array.from({ length: 2000 }, (_, i) => ({ id: `${i}`, title: 't', day: '', time: '', done: null, book: 'first', parent: i % 4 ? `${i - 1}` : null, folded: false, area: '' as const })), books: [...s.books, { id: 'other', name: 'Other' }] }
  const ids = new Set(s.tasks.map((t) => t.id))
  const from = performance.now()
  for (const does of [() => finishTasks(s, ids, DAY), () => cancelTask(s, ids, DAY), () => deleteTask(s, ids), () => moveTasks(s, ids, 'other'), () => rescheduleTasks(s, ids, DAY), () => severalDone('Finished', s.tasks, ids)]) does()
  assert.ok(performance.now() - from < 500)
})

const week = (...days: number[]): Repeat => ({ kind: 'week', days })
const month = (on: number): Repeat => ({ kind: 'month', on })
const daily: Repeat = { kind: 'day' }
const NOW = '2026-12-30' // a Wednesday
const repeated = (repeat: Repeat, edit: Partial<Task> = {}) => addTask(initialState, { id: 'x', title: 'x', day: NOW, time: '', repeat, ...edit })
const brief = (s: State) => s.tasks.map((t) => `${t.id}${t.done ? (t.cancelled ? ' cancelled' : ' done') : ''}${t.repeat ? ' repeats' : ''}`)
const openOnes = (s: State) => s.tasks.filter((t) => !t.done)

test('the next day is today or later, and after the day of the one just closed', () => {
  const cases: [string, Repeat, string, string][] = [
    // every day: on time, missed for weeks, early, over a new year
    [NOW, daily, NOW, '2026-12-31'], ['2026-12-01', daily, NOW, NOW], ['2027-01-04', daily, NOW, '2027-01-05'], ['2026-12-31', daily, '2026-12-31', '2027-01-01'],
    // weekdays: the same week, the next one, missed, missed and due again today, early
    [NOW, week(1, 4), NOW, '2026-12-31'], ['2026-12-31', week(1, 4), '2026-12-31', '2027-01-04'], [NOW, week(3), NOW, '2027-01-06'],
    ['2026-12-07', week(1), NOW, '2027-01-04'], ['2026-12-09', week(3), NOW, NOW], ['2027-01-04', week(1), NOW, '2027-01-11'], ['2027-01-03', week(7), '2027-01-03', '2027-01-10'],
    // months: short ones, back to the 31st, leap years, a new year, missed, early, moved within the month
    ['2027-01-31', month(31), '2027-01-31', '2027-02-28'], ['2027-02-28', month(31), '2027-02-28', '2027-03-31'], ['2027-03-31', month(31), '2027-03-31', '2027-04-30'],
    ['2028-01-31', month(31), '2028-01-31', '2028-02-29'], ['2028-01-30', month(30), '2028-01-30', '2028-02-29'], ['2028-02-29', month(30), '2028-02-29', '2028-03-30'], ['2100-01-29', month(29), '2100-01-29', '2100-02-28'],
    ['2026-12-05', month(5), '2026-12-05', '2027-01-05'], ['2026-08-31', month(31), NOW, '2026-12-31'], ['2026-08-30', month(30), NOW, NOW], ['2027-01-05', month(5), NOW, '2027-02-05'],
    ['2027-01-03', month(5), '2027-01-03', '2027-01-05'], ['2027-01-08', month(5), '2027-01-08', '2027-02-05'],
    // after finishing: from today, also when missed, but never before the one closed early
    [NOW, { kind: 'after', after: 3 }, NOW, '2027-01-02'], ['2026-11-01', { kind: 'after', after: 3 }, NOW, '2027-01-02'], ['2027-02-01', { kind: 'after', after: 3 }, NOW, '2027-02-02'], ['2026-12-31', { kind: 'after', after: 1 }, NOW, '2027-01-01'],
    // where dates end
    ['9999-12-31', daily, NOW, ''], ['9999-12-31', month(31), NOW, ''], ['9999-12-27', { kind: 'after', after: 9 }, '9999-12-27', ''],
  ]
  for (const [day, repeat, today, next] of cases) assert.equal(nextDay(day, repeat, today), next, `${day} ${JSON.stringify(repeat)} on ${today}`)
})

test('finishing brings the next with all of it, in the same place, and cancelling skips it', () => {
  let s = repeated(month(31), { day: '2027-01-31', time: '09:00', notes: 'n', length: 30, area: 'now', remind: 10, again: 5 })
  s = addTask(addTask(s, { id: 'step', title: 'step', day: '2027-01-29', time: '', parent: 'x', remind: 0 }), { id: 'end', title: 'end', day: '', time: '' })
  s = toggleTask(s, 'step', '2027-01-29')
  const [x] = s.tasks
  for (const close of [toggleTask, cancelTask, finishTasks]) {
    const next = close(s, 'x', '2027-01-31')
    assert.deepEqual(close(s, 'x', '2027-01-31'), next, 'the same each time')
    assert.deepEqual(next.tasks.map((t) => t.id), ['x', 'x@2027-02-28', 'step@2027-02-28', 'step', 'end'])
    const { again, ...rest } = x
    assert.deepEqual(next.tasks[1], { ...rest, id: 'x@2027-02-28', day: '2027-02-28' })
    assert.deepEqual(next.tasks[2], { ...s.tasks[1], id: 'step@2027-02-28', parent: 'x@2027-02-28', day: '2027-02-26', done: null })
    assert.ok(!('repeat' in next.tasks[0]) && !('remind' in next.tasks[0]) && !('remind' in next.tasks[3]))
    assert.equal(next.tasks[0].cancelled, close === cancelTask || undefined)
    assert.deepEqual(parseState(JSON.stringify(next)), next)
    assert.deepEqual(openOnes(toggleTask(next, 'x@2027-02-28', '2027-02-28')).map((t) => t.day), ['2027-03-31', '2027-03-29', ''])
  }
})

test('there is one open task, however often it was missed, finished again or reopened', () => {
  let s = repeated(daily, { day: '2026-12-01' })
  s = finishTasks(finishTasks(s, 'x', NOW), 'x', NOW)
  assert.deepEqual(brief(s), ['x done', `x@${NOW} repeats`])
  s = toggleTask(s, `x@${NOW}`, NOW)
  assert.deepEqual(brief(s), ['x done', `x@${NOW} done`, 'x@2026-12-31 repeats'])
  const again = toggleTask(s, `x@${NOW}`, NOW)
  assert.deepEqual(brief(again), ['x done', `x@${NOW}`, 'x@2026-12-31 repeats'], 'reopened, it is just that one')
  assert.deepEqual(toggleTask(again, `x@${NOW}`, NOW), s, 'and brings nothing when finished again')
  const twice = toggleTask(editTask(again, `x@${NOW}`, { repeat: daily }), `x@${NOW}`, NOW)
  assert.deepEqual(brief(twice), ['x done', `x@${NOW} done`, 'x@2026-12-31.2 repeats', 'x@2026-12-31 repeats'], 'unless it is told to repeat again')
  assert.equal(new Set(twice.tasks.map((t) => t.id)).size, 4)
  assert.deepEqual(brief(toggleTask(twice, 'x@2026-12-31.2', NOW)).at(2), 'x@2026-12-31.2 done')
  assert.equal(openOnes(toggleTask(twice, 'x@2026-12-31.2', NOW))[0].id, 'x@2027-01-01')
})

test('a step that repeats goes on by itself, and ends with the task it is inside', () => {
  const s = addTask(addTask(initialState, { id: 'p', title: 'p', day: '', time: '' }), { id: 'x', title: 'x', day: NOW, time: '', parent: 'p', repeat: daily })
  const one = toggleTask(s, 'x', NOW)
  assert.deepEqual(one.tasks.map((t) => [t.id, t.parent]), [['p', null], ['x', 'p'], ['x@2026-12-31', 'p']])
  for (const ids of ['p', new Set(['p', 'x@2026-12-31'])]) {
    const both = finishTasks(one, ids, NOW)
    assert.equal(openOnes(both).length, 0)
    assert.deepEqual(brief(toggleTask(both, 'x@2026-12-31', NOW)), ['p', 'x done', 'x@2026-12-31 repeats'], 'as nothing came after it, it still repeats when reopened')
  }
})

test('inside a task that repeats, a step that repeats comes along once, on a day of its own', () => {
  let s = addTask(repeated(daily), { id: 'y', title: 'y', day: NOW, time: '', parent: 'x', repeat: week(3, 5) })
  s = addTask(s, { id: 'z', title: 'z', day: '', time: '', parent: 'y' })
  s = toggleTask(toggleTask(s, 'y', NOW), 'y@2027-01-01', NOW)
  assert.deepEqual(brief(s), ['x repeats', 'y done', 'y@2027-01-01 done', 'y@2027-01-06 repeats', 'z@2027-01-06', 'z@2027-01-01 done', 'z done'])
  const next = openOnes(toggleTask(s, 'x', NOW))
  assert.deepEqual(next.map((t) => [t.id, t.parent, t.day]), [['x@2026-12-31', null, '2026-12-31'], ['y@2026-12-31', 'x@2026-12-31', '2027-01-06'], ['z@2026-12-31', 'y@2026-12-31', '']])
  assert.deepEqual(brief(toggleTask(s, 'x', NOW)).filter((b) => b.endsWith('repeats')), ['x@2026-12-31 repeats', 'y@2026-12-31 repeats'])
})

test('a step that repeats still does when it was moved above the one finished before it', () => {
  const s = toggleTask(addTask(repeated(daily), { id: 'y', title: 'y', day: NOW, time: '', parent: 'x', repeat: daily }), 'y', NOW)
  const moved = moveTask(s, 'y@2026-12-31', { book: s.books[0].id, parent: 'x', before: 'y' })
  assert.deepEqual(openOnes(toggleTask(moved, 'x', NOW)).map((t) => [t.id, t.day, t.repeat]), [['x@2026-12-31', '2026-12-31', daily], ['y@2026-12-31.2', '2026-12-31', daily]])
})

test('a step never comes back on a day that has passed', () => {
  const s = addTask(repeated(daily), { id: 'y', title: 'y', day: '2026-12-20', time: '', parent: 'x' })
  assert.equal(openOnes(toggleTask(s, 'x', NOW))[1].day, NOW)
})

test('several at once each bring their next', () => {
  let s = addTask(repeated(daily), { id: 'y', title: 'y', day: NOW, time: '', repeat: week(1) })
  s = addTask(s, { id: 'z', title: 'z', day: NOW, time: '' })
  assert.deepEqual(brief(finishTasks(s, new Set(['x', 'y', 'z']), NOW)), ['x done', 'x@2026-12-31 repeats', 'y done', 'y@2027-01-04 repeats', 'z done'])
})

test('another day moves only this one, and no day ends the repeating', () => {
  const s = editTask(repeated(week(3)), 'x', { day: '2027-01-01' })
  assert.deepEqual(s.tasks[0].repeat, week(3))
  assert.equal(openOnes(toggleTask(s, 'x', '2027-01-01'))[0].day, '2027-01-06')
  for (const none of [editTask(s, 'x', { day: '' }), rescheduleTasks(s, new Set('x'), '')]) assert.ok(!('repeat' in none.tasks[0]))
  assert.ok(!('repeat' in editTask(s, 'x', { repeat: undefined }).tasks[0]))
  assert.deepEqual(repeatAlong(repeatFrom('month', NOW), NOW, '2027-01-05'), month(5))
  assert.deepEqual(repeatAlong(repeatFrom('week', NOW), NOW, '2027-01-03'), week(7))
  assert.deepEqual(repeatAlong(week(1, 3), NOW, '2027-01-03'), week(1, 3), 'chosen by hand')
})

test('a damaged repeat is repaired or dropped, and the task stays', () => {
  const s = repeated(daily)
  const load = (repeat: unknown, edit = {}) => parseState(JSON.stringify({ ...s, tasks: [{ ...s.tasks[0], repeat, ...edit }] })).tasks[0]
  const { repeat, ...bare } = s.tasks[0]
  for (const bad of [null, 1, 'day', [], {}, { kind: 'year' }, { kind: 'week' }, { kind: 'week', days: [] }, { kind: 'week', days: [0, 8, '1'] }, { kind: 'month', on: 0 }, { kind: 'month', on: 32 }, { kind: 'month', on: '5' }, { kind: 'after' }, { kind: 'after', after: 0 }, { kind: 'after', after: 1.5 }, { kind: 'after', after: 1e9 }]) assert.deepEqual(load(bad), bare, JSON.stringify(bad))
  assert.deepEqual(load({ kind: 'week', days: [5, 1, 9, 1, null] }).repeat, week(1, 5))
  assert.ok(!('repeat' in load(daily, { day: '' })))
  for (const good of [daily, week(1, 4), month(31), { kind: 'after', after: 365 }]) assert.deepEqual(load(good).repeat, good)
})
