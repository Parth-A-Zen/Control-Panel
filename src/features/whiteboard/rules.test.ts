import assert from 'node:assert/strict'
import { test } from 'node:test'
import { around, boardText, parseBoard, settleStroke, stretch, topAt, touches, type Item } from './rules.ts'

const item = (kind: Item['kind'], x: number, y: number, w: number, h: number, more: Partial<Item> = {}): Item => ({ id: kind, kind, ink: 'ink', size: 0, x, y, w, h, ...more })

test('a stroke is kept as a box with points counted from it', () => {
  const stroke = settleStroke([10, 20, 0.5, 4, 30, 1])
  assert.deepEqual(stroke, { x: 4, y: 20, w: 6, h: 10, points: [6, 0, 0.5, 0, 10, 1] })
  const twice = stretch(item('pen', 0, 0, 0, 0, stroke), stroke, { x: 0, y: 0, w: 12, h: 20 })
  assert.deepEqual([twice.x, twice.y, twice.points], [0, 0, [12, 0, 0.5, 0, 20, 1]])
})

test('things are touched where they are drawn, and shapes also inside when asked', () => {
  const line = item('line', 100, 100, -100, -100)
  assert.ok(touches(line, 50, 52, 2))
  assert.ok(!touches(line, 80, 20, 2))
  const box = item('box', 0, 0, 100, 100)
  assert.ok(touches(box, 100, 50, 2))
  assert.ok(!touches(box, 50, 50, 2))
  assert.ok(touches(box, 50, 50, 2, true))
  assert.ok(!touches(item('oval', 0, 0, 100, 100), 2, 2, 2))
  assert.ok(touches(item('pen', 5, 5, 0, 0, { points: [0, 0, 1] }), 6, 6, 2))
  assert.equal(topAt([line, box], 50, 50, 2), line) // seen through the middle of the box in front
  assert.equal(topAt([line, box], 80, 20, 2), box)
})

test('stretching keeps flat things flat, and boxes go around lines in any direction', () => {
  const flat = item('line', 0, 10, 50, 0)
  assert.deepEqual(stretch(flat, flat, { x: 0, y: 20, w: 100, h: 0 }), { ...flat, y: 20, w: 100 })
  assert.deepEqual(around([item('line', 100, 100, -50, -80), item('note', 90, 90, 30, 30)]), { x: 50, y: 20, w: 70, h: 100 })
  assert.equal(around([]), null)
})

test('a board is saved and read back the same, and one that could not be drawn is refused', () => {
  const all = [item('pen', 1, 2, 3, 4, { points: [0, 0, 0.5, 3, 4, 1] }), item('line', 0, 0, -5, 5), item('text', 0, 0, 9, 9, { text: 'a\n"b" 你好' }), item('note', 0, 0, 9, 9, { text: '' })]
  const text = boardText(all)
  assert.deepEqual(parseBoard(text), all)
  assert.equal(boardText(parseBoard(text)), text)
  assert.deepEqual(parseBoard(boardText([])), [])
  const [pen, line, words] = all
  for (const bad of [[null], [{ ...line, x: null }], [{ ...line, x: 1e300 }], [{ ...line, kind: 'constructor' }], [{ ...line, ink: '#fff' }], [{ ...line, size: 3 }], [{ ...line, id: '' }], [{ ...pen, points: undefined }], [{ ...pen, points: [] }], [{ ...pen, points: [1, 2] }], [{ ...pen, points: [1, 2, 'x'] }], [{ ...words, text: 5 }], [line, line]])
    assert.throws(() => parseBoard(JSON.stringify({ items: bad })), JSON.stringify(bad))
  for (const bad of ['', '{', 'null', '[]', '{}', '{"items": {}}']) assert.throws(() => parseBoard(bad), bad)
})
