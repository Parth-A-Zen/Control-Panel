import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addDays, monthGrid } from './dates.ts'

test('dates cross month and year ends, and months start on Monday', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2028-02-28', 1), '2028-02-29')
  const grid = monthGrid('2026-12-28')
  assert.equal(grid[0], '2026-11-30')
  assert.equal(new Set(grid).size, 42)
  assert.equal(monthGrid('2026-06-15')[0], '2026-06-01')
})
