import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BLANK, initialState, parseState, stateText } from '../../core/state.ts'
import { COLUMNS, addWidget, dock, layoutOf, moveTo, moveWidget, nextTo, pack, reading, removeWidget, resize, resizeWidget, same, shownOf, sizeNear, sizeStep, sized, step, type Item, type Known, type Layout, type Size } from './rules.ts'

const known: Known[] = [
  { id: 'a', sizes: [[4, 3], [2, 2]], first: true },
  { id: 'b', sizes: [[2, 2], [1, 1], [4, 2]], first: true },
  { id: 'c', sizes: [[2, 2], [2, 3]] },
  { id: 'd', sizes: [[1, 1], [2, 1]] },
]
const item = (id: string, w: number, h: number): Item => ({ id, w, h })
const ids = (items: { id: string }[]) => items.map((i) => i.id).join('')
const at = (items: Item[], id: string, columns = COLUMNS) => {
  const { x, y } = pack(items, columns).find((p) => p.id === id)!
  return [x, y]
}
const four = [item('a', 2, 2), item('b', 2, 1), item('c', 2, 1), item('d', 4, 1)]

test('each goes to the first place where it fits: beside, above and below others', () => {
  assert.deepEqual(four.map((i) => at(four, i.id)), [[0, 0], [2, 0], [2, 1], [0, 2]])
  assert.deepEqual(four.map((i) => at(four, i.id, 1)), [[0, 0], [0, 1], [0, 2], [0, 3]])
})

test('nothing ever overlaps, sticks out, floats or leaves an empty row', () => {
  let seed = 7
  const random = (n: number) => (seed = (seed * 16807) % 2147483647) % n
  for (let round = 0; round < 300; round++) {
    const placed = pack(Array.from({ length: 1 + random(10) }, (_, i) => item(`${i}`, 1 + random(5), 1 + random(4))), COLUMNS)
    const cells = placed.flatMap((p) => Array.from({ length: p.across * p.down }, (_, i) => `${p.x + (i % p.across)} ${p.y + Math.floor(i / p.across)}`))
    assert.equal(new Set(cells).size, cells.length)
    for (const p of placed) {
      assert.ok(p.x >= 0 && p.x + p.across <= COLUMNS)
      assert.ok(!p.y || Array.from({ length: p.across }, (_, i) => `${p.x + i} ${p.y - 1}`).some((c) => cells.includes(c)), 'something is right above it')
    }
  }
})

test('a held widget docks at the nearest place, and the others make room', () => {
  assert.equal(dock(four, 'a', 1.8, 0.1, COLUMNS), 'c')
  assert.deepEqual(at(moveTo(four, 'a', 'c'), 'a'), [2, 0])
  assert.equal(dock(four, 'd', 0, 0.2, COLUMNS), 'a')
  assert.equal(dock(four, 'a', 0, 9, COLUMNS), null)
  // Halfway between two places it stays where it is, from either side.
  for (const items of [four, moveTo(four, 'a', 'c')]) assert.equal(dock(items, 'a', 1, 0, COLUMNS), nextTo(items, 'a'))
})

test('steps go the way they are asked to, or nowhere', () => {
  assert.deepEqual(at(moveTo(four, 'a', step(four, 'a', 1, 0, COLUMNS)!), 'a'), [2, 0])
  assert.equal(step(four, 'a', -1, 0, COLUMNS), undefined)
  assert.equal(step(four, 'd', 1, 0, COLUMNS), undefined)
  assert.equal(step(four, 'd', 0, 1, COLUMNS), undefined)
  assert.ok(at(moveTo(four, 'd', step(four, 'd', 0, -1, COLUMNS)!), 'd')[1] < 2)
  assert.equal(step(four, 'b', 0, 1, 1), 'd')
})

test('sizes are only those a widget has', () => {
  const { sizes } = known[1]
  assert.deepEqual(sizeNear(sizes, 3.4, 1.8), [4, 2])
  assert.deepEqual(sizeStep(sizes, item('b', 2, 2), 1, 0), [4, 2])
  assert.deepEqual(sizeStep(sizes, item('b', 2, 2), 0, -1), [1, 1])
  assert.equal(sizeStep(sizes, item('b', 4, 2), 1, 0), null)
  const wide: Size = [4, 1]
  const next = moveTo(sized(four, 'b', wide), 'b', resize(four, 'b', wide, COLUMNS))
  assert.deepEqual(at(next, 'b'), [0, 0]) // as near as it can to where it was
})

test('without a layout, or with a damaged one, it is the first', () => {
  const first = { items: [item('a', 4, 3), item('b', 2, 2)] }
  for (const bad of [undefined, null, 7, 'x', [], {}, { items: {} }, { items: [null] }, { items: [{ w: 2 }] }, { items: ['a'] }]) assert.deepEqual(layoutOf(bad, known), first)
  assert.deepEqual(layoutOf({ items: [] }, known).items, []) // everything was taken away
  const repaired = layoutOf({ items: [{ id: 'a', w: 3, h: 'x' }, { id: 'b', w: 9, h: 9 }, { id: 'a', w: 2, h: 2 }], phone: 7 }, known)
  assert.deepEqual(repaired, { items: [item('a', 4, 3), item('b', 4, 2)], phone: undefined })
})

test('widgets of another version are kept as they are, and not shown', () => {
  const later = { id: 'later', w: 3, h: 1, colour: 'red' }
  let layout = { items: [later, item('b', 2, 2), { id: 'odd' }, item('d', 1, 1)], phone: ['d', 'later', 'b'], more: 1 } as Layout
  layout = layoutOf(layout, known)
  assert.equal(ids(shownOf(layout, known, COLUMNS)), 'bd')
  layout = removeWidget(resizeWidget(moveWidget(addWidget(layout, known[2]), known, 'd', 'b', COLUMNS), 'b', [1, 1], null), 'c')
  assert.deepEqual(layout.items, [later, item('d', 1, 1), { id: 'odd' }, item('b', 1, 1)])
  assert.equal((layout as { more?: number }).more, 1)
})

test('a phone has an order of its own, and the wide layout stays as it was', () => {
  const layout: Layout = { items: [item('b', 2, 2), item('d', 1, 1), item('c', 2, 2)] }
  assert.equal(ids(shownOf(layout, known, 1)), 'bdc')
  const moved = moveWidget(layout, known, 'c', 'b', 1)
  assert.equal(moved.items, layout.items)
  assert.equal(ids(shownOf(moved, known, 1)), 'cbd')
  assert.equal(ids(shownOf(addWidget(moved, known[0]), known, 1)), 'cbda')
  assert.equal(ids(shownOf(removeWidget(moved, 'b'), known, 1)), 'cd')
  assert.equal(ids(reading(pack(shownOf(moved, known, COLUMNS), COLUMNS))), 'bdc')
})

test('Home is only in the saved data once it is arranged, and never makes the rest unreadable', () => {
  assert.ok(!('home' in initialState) && !BLANK.includes('home'))
  assert.equal(stateText(parseState(JSON.stringify(initialState))), BLANK)
  const home = moveWidget(layoutOf(undefined, known), known, 'b', 'a', COLUMNS)
  assert.deepEqual(parseState(JSON.stringify({ ...initialState, home })).home, home)
  const { home: _, ...reset } = { ...initialState, home }
  assert.equal(stateText(reset), BLANK)
  for (const bad of [null, 7, { items: [null] }]) assert.equal(parseState(JSON.stringify({ ...initialState, note: 'x', home: bad })).note, 'x')
})

test('back where everything was it is the first layout again, however it is saved', () => {
  const first = layoutOf(undefined, known)
  const moved = moveWidget(first, known, 'b', 'a', COLUMNS)
  assert.ok(!same(moved.items, first.items))
  assert.ok(same(moveWidget(moved, known, 'b', null, COLUMNS).items, first.items))
  assert.ok(!same(resizeWidget(first, 'a', [2, 2], 'b').items, first.items))
  assert.ok(!same(removeWidget(first, 'b').items, first.items))
})
