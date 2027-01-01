import assert from 'node:assert/strict'
import { test } from 'node:test'
import { near, shift, way } from './moves.ts'

test('things slide the way their order goes, by number and by date', () => {
  assert.equal(way('2', '10'), 1)
  assert.equal(way('10', '2'), -1)
  assert.equal(way('2026-12', '2027-01'), 1)
  assert.equal(way('2027-01-01', '2026-12-31'), -1)
  assert.equal(way('2026-12-31', '2026-12-31'), 0)
})

test('a piece moves only by what the piece around it does not already move it', () => {
  const box = { width: 10, height: 10 }
  const [was, is] = [{ left: 20, top: 100, ...box }, { left: 20, top: 148, ...box }]
  assert.deepEqual(shift(was, is), { x: 0, y: -48 })
  assert.deepEqual(shift(was, is, shift(was, is)), { x: 0, y: 0 })
})

test('in a long list only what is on the screen or about to be moves', () => {
  const row = (top: number, height = 46) => near({ left: 0, width: 700, top, height }, 800)
  assert.ok(row(100) && row(1100) && row(-300))
  assert.ok(!row(1300) && !row(-500))
  assert.ok(row(-5000, 9000), 'a tall plate that reaches over the screen')
})
