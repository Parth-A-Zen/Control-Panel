import assert from 'node:assert/strict'
import { test } from 'node:test'
import { initialState, parseState } from '../../core/state.ts'

test('the note and the panels of the page that was here stay as they are, also those of another version, each once, and missing ones are added', () => {
  const extra = { id: 'later', on: true, wide: false, tall: true }
  const panels = [{ id: 'week', on: false, wide: true }, extra, { id: 'note', on: true, wide: false }, { id: 'toString', on: true, wide: true }]
  const state = parseState(JSON.stringify({ ...initialState, note: 'Milk', panels: [null, 'x', { id: 7 }, ...panels, panels[0], { ...extra, on: false }] }))
  assert.equal(state.note, 'Milk')
  assert.deepEqual(state.panels, [...panels, initialState.panels[0], initialState.panels[1]])
  assert.equal(JSON.stringify(parseState(JSON.stringify(state))), JSON.stringify(state))
})
