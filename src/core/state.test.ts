import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addTask } from '../features/tasks/rules.ts'
import { ORIGINS, initialState, knownPanels, movePanel, originAt, parseState, type State } from './state.ts'

const add = (id: string, day: string, time = '', state = initialState) => addTask(state, { id, title: ` ${id} `, day, time })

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
