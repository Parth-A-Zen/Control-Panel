import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { FEATURES } from '../features.ts'
import { show } from '../features/calendar/rules.ts'
import { goBack } from '../features/files/rules.ts'
import { addTask } from '../features/tasks/rules.ts'
import { BLANK, PIECES, aboutState, initialState, parseState, stateText, takeOver } from './state.ts'

const add = (id: string, day: string, time = '', state = initialState) => addTask(state, { id, title: ` ${id} `, day, time })

test('saved data survives a round trip; damaged data is refused', () => {
  const s = add('a', '2026-12-28', '09:00')
  assert.deepEqual(parseState(JSON.stringify(s)), s)
  for (const bad of ['', 'null', '{}', JSON.stringify({ ...s, theme: 'pink' }), JSON.stringify(add('a', '2026-13-40')), JSON.stringify(add('a', '2026-12-28', '25:00'))])
    assert.throws(() => parseState(bad), bad)
})

test('goals are taken out for now, and what was saved of them stays word for word', () => {
  const goals = [{ id: 'g', title: ' g é ', start: '2026-12-28', target: '2027-06-30', milestones: [{ id: 'm', title: 'm', done: '2026-12-29' }], more: 1 }]
  const home = { items: [{ id: 'goals', w: 4, h: 3 }, { id: 'next', w: 2, h: 1 }] }
  const old = { ...initialState, goals, home, styles: { goals: 'x' }, eventTypes: { list: [{ id: 'a', name: 'A', colour: 'sage' }], hidden: ['goal'] } }
  const kept = (s: object) => assert.deepEqual({ ...s, tasks: [] }, old)
  const opened = parseState(JSON.stringify(old))
  kept(opened)
  const saved = parseState(JSON.stringify(show(show(add('a', '2026-12-28', '', opened), 'task', false), 'task', true)))
  kept(saved)
  kept(takeOver(parseState(stateText(saved)), initialState)) // from a folder or a backup
  kept(goBack(saved, opened)) // an undo
})

test('untouched data is the same from before goals, and with none of them', () => {
  const { goals, ...older } = { goals: [], ...initialState }
  for (const s of [older, { ...older, goals: [] }]) assert.equal(stateText(parseState(JSON.stringify(s))), BLANK)
  assert.equal(parseState(JSON.stringify({ ...older, theme: 'auto' })).theme, 'night')
})

test('data saved before the tree settings existed still loads', () => {
  const { leaves, growth, origin, ...older } = initialState
  assert.deepEqual(parseState(JSON.stringify(older)), initialState)
  assert.equal(parseState(JSON.stringify({ ...initialState, leaves: 'none', growth: 'slow' })).leaves, 'none')
  assert.throws(() => parseState(JSON.stringify({ ...initialState, growth: 'sideways' })))
  assert.throws(() => parseState(JSON.stringify({ ...initialState, origin: 'middle' })))
})

const read = (more: object) => parseState(JSON.stringify({ ...initialState, ...more }))

test('no two features share an id, and no two pieces a part of the data', () => {
  const ids = FEATURES.map((f) => f.id)
  assert.equal(new Set(ids).size, ids.length)
  const keys = ['damaged', ...PIECES.flatMap((p) => Object.keys({ ...p.first, ...p.later }))]
  assert.equal(new Set(keys).size, keys.length)
  for (const p of PIECES) if (p.later) assert.deepEqual(p.first, {}, 'a later piece is absent until used')
})

test('the text of new data never changes, or everyone would be asked which data to use', () => {
  assert.equal(createHash('sha256').update(BLANK).digest('hex'), '2a5c5c6ff8f9f52f5eb600f024ae6f33d7b778b66a3f91ab46217ffa3ed5285e')
  assert.equal(stateText(parseState(BLANK)), BLANK)
})

test('reading and saving gives back the same text, with parts of features that are not here', () => {
  const text = JSON.stringify({ later: { a: [1] }, ...add('a', '2026-12-28'), plugin: null, styles: { theme: 'x', 'tree/rune/ink': 'red' }, damaged: [{ gone: 1 }] })
  const state = parseState(text)
  assert.deepEqual(state, JSON.parse(text))
  const changed = parseState(JSON.stringify(addTask(state, { id: 'b', title: 'b', day: '', time: '' })))
  assert.deepEqual({ ...changed, tasks: state.tasks }, state)
  assert.deepEqual(JSON.parse(stateText(state)).later, { a: [1] })
  // As taken from a folder.
  assert.deepEqual(takeOver(parseState(stateText(state)), initialState), state)
})

test('styles are absent until one is chosen, and unknown ones stay', () => {
  assert.ok(!('styles' in read({})))
  assert.ok(!('styles' in read({ styles: {} })))
  assert.deepEqual(read({ styles: { tree: 'rune' } }), { ...initialState, styles: { tree: 'rune' } })
})

test('a later piece that is damaged is set aside once, and the rest is read', () => {
  for (const styles of [null, 5, 'x', [], ['a'], { tree: 1 }, { tree: 'rune', lms: null }]) {
    const state = read({ styles, note: 'here' })
    assert.deepEqual(state, { ...initialState, note: 'here', damaged: [{ styles }] })
    // The same each time, and for two tabs that found it at the same moment.
    assert.deepEqual(parseState(JSON.stringify(state)), state)
    assert.equal(stateText(parseState(stateText(state))), stateText(state))
    assert.deepEqual(read({ styles, note: 'here', damaged: state.damaged }), state)
    // Chosen anew, both stay.
    assert.deepEqual(read({ styles: { a: 'b' }, damaged: state.damaged }), { ...initialState, styles: { a: 'b' }, damaged: [{ styles }] })
    assert.throws(() => read({ styles, lamp: 'x' }), 'damage in the first pieces still refuses everything')
  }
  assert.deepEqual(read({ damaged: 'x' }).damaged, ['x'])
  assert.ok(!('damaged' in read({ damaged: [] })))
})

test('a piece that arrives damaged does not take the sound one here along', () => {
  const here = read({ styles: { tree: 'rune' } })
  const hurt = read({ styles: 5, note: 'theirs' })
  assert.deepEqual(takeOver(hurt, here), { ...hurt, styles: { tree: 'rune' } })
  assert.deepEqual(takeOver(hurt, { ...here, damaged: hurt.damaged }), hurt) // known here already, and gone since
  assert.deepEqual(takeOver(read({ note: 'theirs' }), here), read({ note: 'theirs' })) // the default was chosen there
  assert.deepEqual(takeOver(read({ styles: { tree: 'x' }, damaged: [{ styles: 5 }] }), here).styles, { tree: 'x' })
  assert.deepEqual(takeOver(read({ damaged: [{ note: 5 }, null] }), read({ note: 'here' })).note, '')
})

test('what is in the data is said by the features that have something to say', () => {
  assert.equal(aboutState(initialState), '0 tasks, 0 habits')
  assert.equal(aboutState(add('a', '')), '1 task, 0 habits')
})
