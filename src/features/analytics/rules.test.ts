import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addDays } from '../../core/dates.ts'
import { ceiling, levelOf, periodBefore, periodOf, spread, stepped, total } from './rules.ts'

const ends = ({ from, to, until, parts }: ReturnType<typeof periodOf>) => [from, to, until, parts]

test('weeks begin on Monday and cross month and year ends', () => {
  assert.deepEqual(ends(periodOf('2026-12-28', 'week', '2027-02-01')), ['2026-12-28', '2027-01-03', '2027-01-03', 7])
  assert.deepEqual(ends(periodOf('2027-01-03', 'week', '2027-02-01')), ['2026-12-28', '2027-01-03', '2027-01-03', 7])
  assert.deepEqual(ends(periodOf('2027-01-04', 'week', '2027-02-01')), ['2027-01-04', '2027-01-10', '2027-01-10', 7])
})

test('months and years have all their days, also in a leap year', () => {
  assert.deepEqual(ends(periodOf('2028-02-10', 'month', '2029-01-01')), ['2028-02-01', '2028-02-29', '2028-02-29', 29])
  assert.deepEqual(ends(periodOf('2026-12-31', 'month', '2027-01-01')), ['2026-12-01', '2026-12-31', '2026-12-31', 31])
  assert.deepEqual(ends(periodOf('2026-06-01', 'year', '2026-12-29')), ['2026-01-01', '2026-12-31', '2026-12-29', 12])
})

test('steps keep to the end of a shorter month', () => {
  assert.equal(stepped('2027-03-31', 'month', -1), '2027-02-28')
  assert.equal(stepped('2027-01-31', 'month', -1), '2026-12-31')
  assert.equal(stepped('2028-02-29', 'year', -1), '2027-02-28')
  assert.equal(stepped('2027-01-01', 'week', -1), '2026-12-25')
})

test('a period that is still going is compared with the same stretch of the one before', () => {
  const before = (day: string, by: 'week' | 'month' | 'year', today = day) => ends(periodBefore(periodOf(day, by, today))).slice(0, 3)
  assert.deepEqual(before('2026-12-30', 'week'), ['2026-12-21', '2026-12-27', '2026-12-23'])
  assert.deepEqual(before('2026-12-29', 'month'), ['2026-11-01', '2026-11-30', '2026-11-29'])
  assert.deepEqual(before('2027-03-30', 'month'), ['2027-02-01', '2027-02-28', '2027-02-28'])
  assert.deepEqual(before('2027-02-28', 'month'), ['2027-01-01', '2027-01-31', '2027-01-31'], 'the last day makes it whole')
  assert.deepEqual(before('2026-11-05', 'month', '2026-12-29'), ['2026-10-01', '2026-10-31', '2026-10-31'])
  assert.deepEqual(before('2028-02-29', 'year'), ['2027-01-01', '2027-12-31', '2027-02-28'])
})

test('every day lands in its own column, also when the clocks change', () => {
  for (const day of ['2026-03-15', '2026-10-15', '2026-11-15']) {
    const month = periodOf(day, 'month', '2027-01-01')
    const days = Array.from({ length: month.parts }, (_, i) => addDays(month.from, i))
    assert.deepEqual(spread(month, days.map((d, i) => [d, i + 1])), days.map((_, i) => i + 1))
  }
  const year = periodOf('2026-01-01', 'year', '2026-12-29')
  assert.deepEqual(spread(year, [['2025-12-31', 1], ['2026-01-01', 1], ['2026-01-31', 1], ['2026-02-01', 1], ['2026-12-29', 1], ['2026-12-30', 1], ['2027-01-01', 1]]), [2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1])
  assert.equal(total([]), 0)
})

test('scales end with a round number, and levels go from none to the most', () => {
  assert.deepEqual([0, 0.4, 1, 2, 7, 11, 15, 23, 100, 101].map(ceiling), [1, 1, 1, 2, 8, 15, 15, 30, 100, 150])
  assert.deepEqual([0, 1, 4, 16].map((n) => levelOf(n, 16)), [0, 1, 1, 4])
  assert.equal(levelOf(0, 0), 0)
  assert.equal(levelOf(1, 1), 1)
})
