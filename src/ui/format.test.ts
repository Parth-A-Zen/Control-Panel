import assert from 'node:assert/strict'
import test from 'node:test'
import { clock, format } from './format.ts'

test('days and times follow the time zone of the computer when it changes', () => {
  const before = process.env.TZ
  const read = () => [format('2026-07-01', { day: 'numeric' }), clock(new Date(2026, 6, 1, 9, 5)).replace(/\D+/g, ' ').trim()]
  try {
    process.env.TZ = 'Asia/Kolkata'
    assert.deepEqual(read(), ['1', '9 05'])
    process.env.TZ = 'Pacific/Auckland'
    assert.deepEqual(read(), ['1', '9 05'])
  } finally {
    if (before === undefined) delete process.env.TZ
    else process.env.TZ = before
  }
})
