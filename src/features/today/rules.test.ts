import assert from 'node:assert/strict'
import { test } from 'node:test'
import { initialState, parseState, type State } from '../../core/state.ts'
import { knownPanels, movePanel } from './rules.ts'

test('panels move but not past the ends', () => {
  assert.equal(movePanel(initialState, 'tasks', 1).panels[1].id, 'tasks')
  assert.equal(movePanel(initialState, 'tasks', -1), initialState)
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
