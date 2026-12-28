import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ORIGINS, addDays, addTask, initialState, monthGrid, movePanel, originAt, parseState, tasksFor, toggleTask } from './panel.ts'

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

test('unknown and duplicate panels are dropped, missing ones added', () => {
  const panels = [{ id: 'week', on: false, wide: true }, { id: 'gone', on: true, wide: true }, { id: 'week', on: true, wide: true }]
  const parsed = parseState(JSON.stringify({ ...initialState, panels }))
  assert.deepEqual(parsed.panels.map((p) => p.id), ['week', 'tasks', 'calendar', 'note'])
  assert.equal(parsed.panels[0].on, false)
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
