import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ORIGINS, addBook, addDays, addTask, branchOf, deleteBook, deleteTask, editTask, groupTasks, initialState, knownPanels, matrixOf, monthGrid, moveBook, movePanel, moveTask,
  originAt, outline, parseState, renameBook, setArea, stepTask, tasksFor, toggleTask, type State,
} from './panel.ts'

const add = (id: string, day: string, time = '', state = initialState) => addTask(state, { id, title: ` ${id} `, day, time })

test('titles are trimmed and blank ones ignored', () => {
  assert.equal(add('a', '2026-12-28').tasks[0].title, 'a')
  assert.equal(addTask(initialState, { id: 'x', title: '  ', day: '2026-12-28', time: '' }), initialState)
})

test('unfinished tasks carry over to today, and stay visible the day they are finished', () => {
  const s = add('old', '2026-12-26')
  const seen = (state: typeof s, day: string, today: string) => tasksFor(state.tasks, day, today).length
  assert.equal(seen(s, '2026-12-28', '2026-12-28'), 1)
  assert.equal(seen(s, '2026-12-29', '2026-12-28'), 0)
  const done = toggleTask(s, 'old', '2026-12-28')
  assert.equal(seen(done, '2026-12-28', '2026-12-28'), 1)
  assert.equal(seen(done, '2026-12-29', '2026-12-29'), 0)
  assert.equal(toggleTask(done, 'old', '2026-12-28').tasks[0].done, null)
})

test('every dated task is in exactly one group', () => {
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
    ['tomorrow early', 'tomorrow', 'later'],
    ['done ahead', 'done after', 'done before'],
  ])
})

test('timed tasks come first, in order', () => {
  const s = add('early', '2026-12-28', '08:00', add('late', '2026-12-28', '17:30', add('any', '2026-12-28')))
  assert.deepEqual(tasksFor(s.tasks, '2026-12-28', '2026-12-28').map((t) => t.id), ['early', 'late', 'any'])
})

test('dates cross month and year ends, and months start on Monday', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2028-02-28', 1), '2028-02-29')
  const grid = monthGrid('2026-12-28')
  assert.equal(grid[0], '2026-11-30')
  assert.equal(new Set(grid).size, 42)
  assert.equal(monthGrid('2026-06-15')[0], '2026-06-01')
})

test('panels move but not past the ends', () => {
  assert.equal(movePanel(initialState, 'tasks', 1).panels[1].id, 'tasks')
  assert.equal(movePanel(initialState, 'tasks', -1), initialState)
})

test('saved data survives a round trip; damaged data is refused', () => {
  const s = add('a', '2026-12-28', '09:00')
  assert.deepEqual(parseState(JSON.stringify(s)), s)
  for (const bad of ['', 'null', '{}', JSON.stringify({ ...s, theme: 'pink' }), JSON.stringify(add('a', '2026-13-40')), JSON.stringify(add('a', '2026-12-28', '25:00'))])
    assert.throws(() => parseState(bad), bad)
})

test('data saved before goals existed still loads; damaged goals are refused', () => {
  const { goals: _, ...old } = add('a', '2026-12-28')
  assert.deepEqual(parseState(JSON.stringify(old)).goals, [])
  assert.equal(parseState(JSON.stringify({ ...old, theme: 'auto' })).theme, 'night')
  const goal = { id: 'g', title: 'g', start: '2026-12-28', target: '2027-06-30', milestones: [{ id: 'm', title: 'm', done: null }] }
  assert.deepEqual(parseState(JSON.stringify({ ...old, goals: [goal] })).goals, [goal])
  for (const bad of [{}, [null], [{ ...goal, target: goal.start }], [{ ...goal, milestones: [{ id: 'm' }] }]])
    assert.throws(() => parseState(JSON.stringify({ ...old, goals: bad })), JSON.stringify(bad))
})

/** As a newer version could have saved it, with a panel that has more to it and one with the name of something every object has. */
const newer = () => {
  const extra = { id: 'later', on: true, wide: false, tall: true }
  const panels = [{ id: 'week', on: false, wide: true }, extra, { id: 'note', on: true, wide: false }, { id: 'toString', on: true, wide: true }]
  return { extra, panels, state: parseState(JSON.stringify({ ...initialState, panels: [null, 'x', { id: 7 }, ...panels, panels[0], { ...extra, on: false }] })) }
}

test('unknown panels are kept as they are but not shown, each once, and missing ones added', () => {
  const { panels, state } = newer()
  assert.deepEqual(state.panels, [...panels, initialState.panels[0], initialState.panels[1]])
  assert.deepEqual(knownPanels(state.panels).map((p) => p.id), ['week', 'note', 'tasks', 'calendar'])
  assert.deepEqual(parseState(JSON.stringify(state)), state)
})

test('moving a panel steps over the unknown ones, which stay where they are', () => {
  const { state } = newer()
  const ids = (s: State) => s.panels.map((p) => p.id).join()
  const down = movePanel(state, 'week', 1)
  assert.equal(ids(down), 'note,later,week,toString,tasks,calendar')
  assert.deepEqual(movePanel(down, 'week', -1), state)
  assert.equal(movePanel(state, 'week', -1), state)
  // At the ends, an unknown one beyond the last shown one is no place to go.
  const last = { ...state, panels: [state.panels[1], state.panels[0], state.panels[3]] }
  for (const step of [-1, 1] as const) assert.equal(movePanel(last, 'week', step), last)
})

test('data saved before the tree settings existed still loads', () => {
  const { leaves, growth, origin, ...older } = initialState
  assert.deepEqual(parseState(JSON.stringify(older)), initialState)
  assert.equal(parseState(JSON.stringify({ ...initialState, leaves: 'none', growth: 'slow' })).leaves, 'none')
  assert.throws(() => parseState(JSON.stringify({ ...initialState, growth: 'sideways' })))
  assert.throws(() => parseState(JSON.stringify({ ...initialState, origin: 'middle' })))
})

test('every origin is a different point on the edge of the screen', () => {
  const points = ORIGINS.map((o) => originAt(o))
  assert.equal(new Set(points.map((p) => `${p.x} ${p.y}`)).size, 8)
  assert.ok(points.every((p) => p.x !== 0.5 || p.y !== 0.5))
  assert.deepEqual(originAt('bottom-left'), { x: 0, y: 1 })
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
