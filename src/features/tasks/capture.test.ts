import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readCapture } from './capture.ts'

const BOOKS = [{ id: 'first', name: 'My tasks' }, { id: 'w', name: 'Work' }, { id: 'wt', name: 'Work trip' }, { id: 'g', name: 'Gärten' }]
/** A Thursday. */
const NOW = new Date(2026, 11, 31, 10, 30)
const read = (text: string, { now = NOW, plain = [] as string[] } = {}) => {
  const { pieces, ...task } = readCapture(text, now, BOOKS, plain)
  return Object.fromEntries(Object.entries(task).filter(([k, v]) => k === 'title' || (v !== '' && v !== undefined)))
}

test('a line of plain words', () => {
  assert.deepEqual(read('Pay rent tomorrow 5pm 15m'), { title: 'Pay rent', day: '2027-01-01', time: '17:00', length: 15 })
  assert.deepEqual(read('Report ! #work fri at 17:30 for 1h30 remind 1h, 1d'), { title: 'Report', day: '2027-01-01', time: '17:30', length: 90, area: 'plan', book: 'w', remind: [1440, 60] })
  assert.deepEqual(readCapture('Pay rent Tomorrow, 5 PM.', NOW, BOOKS).pieces, [{ kind: 'day', words: 'Tomorrow' }, { kind: 'time', words: '5 PM' }])
})

test('words that are not clearly anything else stay text', () => {
  for (const text of [
    'Buy 2 chairs', 'Read chapter 5', 'May report', 'Call Sunny', 'Meet at 5th avenue', '1984', 'Read 1984', 'Meet at 5', 'Buy sun cream', 'Get some sun', 'Sit in the sun', 'Sunday', 'Monday report', 'Prepare Monday meeting',
    'Plan for tomorrow', 'Plan tomorrow morning', 'Read today\'s paper', 'Is it due tomorrow?', 'Wait until friday', 'Prepare Black Friday', 'Watch Good Friday',
    'Swim 100m', 'Buy 15m cable', 'Do a 30 minute workout', 'Read John 3:16', 'Screen 16:9', 'Shift 5pm - 6pm', 'Shift 5pm-6pm', 'Open from 9am to 5pm', 'Be there around 5pm', 'Leave in 30 min', 'Call at 25:00', 'Call 13pm', 'Call 0am', 'Call 12:60',
    'Fix issue #5', 'Fix #workshop', 'Learn C# basics', 'Say hello!', 'Wow !!!', 'Remind mum', 'Remind 10m', 'Call mum remind 10m', 'Remind everyone about 5 things', 'Every other day', 'Every 3 days', 'Read every book', 'Read the daily mail', 'Weekly report',
    'Report 5 jan 2020', 'Report 31 apr', 'Taxes 5 jan 1984', 'Call 5 january people', 'March 5 km', 'May 5 people come', 'Pay 12 dec invoice', 'Jan', 'Do it in 0 days', 'Do it within 3 days', 'tomorrow 5pm', 'Marry', 'Satisfy', 'Mon Repos', '5pm',
    'दिन की चाय', '#', '!', '',
  ]) assert.deepEqual(read(text), { title: text }, text)
})

test('days', () => {
  const day = (words: string, now = NOW) => read(`Call ${words}`, { now }).day
  for (const [words, date] of [
    ['today', '2026-12-31'], ['tomorrow', '2027-01-01'], ['TMRW', '2027-01-01'], ['by tomorrow', '2027-01-01'],
    ['friday', '2027-01-01'], ['mon', '2027-01-04'], ['tues', '2027-01-05'], ['wed', '2027-01-06'], ['thursday', '2027-01-07'], ['this thursday', '2026-12-31'], ['thurs', '2027-01-07'], ['on sun', '2027-01-03'], ['sun 5pm', '2027-01-03'], ['sat', '2027-01-02'],
    ['next monday', '2027-01-04'], ['next friday', '2027-01-08'], ['by next sun', '2027-01-10'],
    ['in 3 days', '2027-01-03'], ['in 1 day', '2027-01-01'], ['in 2 weeks', '2027-01-14'],
    ['5 jan', '2027-01-05'], ['jan 5', '2027-01-05'], ['5th January', '2027-01-05'], ['on the 5th of january', '2027-01-05'], ['January 5th, 2028', '2028-01-05'], ['31 dec', '2026-12-31'], ['30 dec', '2027-12-30'], ['29 feb', '2028-02-29'], ['5 may', '2027-05-05'], ['may 5', '2027-05-05'], ['1 sept', '2027-09-01'],
  ]) assert.equal(day(words), date, words)
  const monday = new Date(2027, 0, 4, 9), sunday = new Date(2027, 0, 3, 9)
  assert.deepEqual(['monday', 'next monday', 'next friday', 'friday'].map((d) => day(d, monday)), ['2027-01-11', '2027-01-11', '2027-01-15', '2027-01-08'])
  assert.deepEqual(['next monday', 'next sunday', 'sunday'].map((d) => day(d, sunday)), ['2027-01-04', '2027-01-10', '2027-01-10'])
  assert.deepEqual(read('Tomorrow call mum'), { title: 'call mum', day: '2027-01-01' })
  assert.deepEqual(read('Call mum on monday about the car'), { title: 'Call mum about the car', day: '2027-01-04' })
  assert.deepEqual(read('Monday 5pm call mum'), { title: 'call mum', day: '2027-01-04', time: '17:00' })
  assert.deepEqual(read('Prepare Monday meeting tomorrow'), { title: 'Prepare Monday meeting', day: '2027-01-01' })
  assert.deepEqual(read('Read chapter 5 tomorrow'), { title: 'Read chapter 5', day: '2027-01-01' })
})

test('a time without a day is today, or tomorrow when it has passed', () => {
  const at = (words: string) => {
    const { day, time } = read(`Call ${words}`)
    return `${day} ${time}`
  }
  for (const [words, moment] of [
    ['5pm', '2026-12-31 17:00'], ['5:30pm', '2026-12-31 17:30'], ['5.30 pm', '2026-12-31 17:30'], ['17:30', '2026-12-31 17:30'], ['at 5pm', '2026-12-31 17:00'], ['at 7:42', '2027-01-01 07:42'], ['10:30', '2026-12-31 10:30'], ['10:29', '2027-01-01 10:29'],
    ['9am', '2027-01-01 09:00'], ['12am', '2027-01-01 00:00'], ['12pm', '2026-12-31 12:00'], ['9:30', '2027-01-01 09:30'], ['07:42', '2027-01-01 07:42'], ['today 9am', '2026-12-31 09:00'],
  ]) assert.equal(at(words), moment, words)
})

test('an hour that was picked is today, also when it has passed, until the words say otherwise', () => {
  const at = (text: string) => {
    const { title, day, time, pieces } = readCapture(text, NOW, BOOKS, [], '09:00')
    return [title, day, time, pieces.map((p) => p.kind).join()]
  }
  assert.deepEqual(at(''), ['', '2026-12-31', '09:00', 'time'])
  assert.deepEqual(at('Call mum'), ['Call mum', '2026-12-31', '09:00', 'time'])
  assert.deepEqual(at('Call mum tomorrow'), ['Call mum', '2027-01-01', '09:00', 'day,time'])
  assert.deepEqual(at('Call mum 9:30'), ['Call mum', '2027-01-01', '09:30', 'time'])
  assert.deepEqual(at('tomorrow'), ['tomorrow', '2026-12-31', '09:00', 'time'])
  assert.deepEqual(readCapture('Call mum remind 10m', NOW, BOOKS, [], '09:00').remind, 10)
})

test('lengths', () => {
  const length = (words: string) => read(`Call ${words}`).length
  assert.deepEqual(['15m', '1h', '1h30', '1h30m', '1 h 30', '30 min', '45 minutes', '2 hours', '1.5h', '1 hour 15 min', '1 hour and 15 minutes', 'for 20 mins', '24h'].map(length), [15, 60, 90, 90, 90, 30, 45, 120, 90, 75, 75, 20, 1440])
  assert.deepEqual(['25h', '0m', '91m'].map(length), [undefined, undefined, undefined])
  assert.deepEqual(read('Walk for 30 min with Bo'), { title: 'Walk with Bo', length: 30 })
})

test('repeating starts on the first day that fits', () => {
  const week = (...days: number[]) => ({ kind: 'week', days })
  const both = (words: string, now = NOW) => {
    const { day, repeat } = read(`Call ${words}`, { now })
    return [day, repeat]
  }
  assert.deepEqual(both('every day'), ['2026-12-31', { kind: 'day' }])
  assert.deepEqual(both('daily 9am'), ['2027-01-01', { kind: 'day' }])
  assert.deepEqual(both('every monday'), ['2027-01-04', week(1)])
  assert.deepEqual(both('every thu'), ['2026-12-31', week(4)])
  assert.deepEqual(both('every thu 9am'), ['2027-01-07', week(4)])
  assert.deepEqual(both('every mon, wed and Friday'), ['2027-01-01', week(1, 3, 5)])
  assert.deepEqual(both('every weekday', new Date(2027, 0, 2, 9)), ['2027-01-04', week(1, 2, 3, 4, 5)])
  assert.deepEqual(both('every week'), ['2026-12-31', week(4)])
  assert.deepEqual(both('every week on monday'), ['2027-01-04', week(1)])
  assert.deepEqual(both('every month'), ['2026-12-31', { kind: 'month', on: 31 }])
  assert.deepEqual(both('monthly 5 jan'), ['2027-01-05', { kind: 'month', on: 5 }])
  assert.deepEqual(read('Every monday water the plants'), { title: 'water the plants', day: '2027-01-04', repeat: week(1) })
})

test('importance, books and reminders', () => {
  assert.deepEqual(['Call !', '! Call', 'Call !! Bo'].map((t) => [read(t).title, read(t).area]), [['Call', 'plan'], ['Call', 'plan'], ['Call Bo', 'now']])
  assert.deepEqual(['#work', '#WORK', '#work trip', '#worktrip', '#my tasks', '#mytasks', '#gärten', '#other'].map((b) => read(`Call ${b}`).book), ['w', 'w', 'wt', 'wt', 'first', 'first', 'g', undefined])
  assert.deepEqual(['remind 10m', 'remind me 1 hour before', 'reminder 1h, 1d', 'remind 1d and 30 min, 10m', 'remind 0m', 'remind 10m, 10m', 'remind 900d'].map((r) => read(`Call tomorrow ${r}`).remind), [10, 60, [1440, 60], [1440, 30, 10], 0, 10, undefined])
  assert.deepEqual(read('Call remind 10m 5pm'), { title: 'Call', day: '2026-12-31', time: '17:00', remind: 10 })
})

test('a piece turned back is text, all of it', () => {
  assert.deepEqual(read('Pay rent tomorrow 5pm', { plain: ['tomorrow'] }), { title: 'Pay rent tomorrow', day: '2026-12-31', time: '17:00' })
  assert.deepEqual(read('Pay rent tomorrow 5pm 15m !', { plain: ['15m'] }), { title: 'Pay rent 15m', day: '2027-01-01', time: '17:00', area: 'plan' }, 'and those beside it stay')
  assert.deepEqual(read('Gym  Every  monday', { plain: ['every monday'] }), { title: 'Gym  Every  monday' })
  assert.deepEqual(read('Call mum next monday', { plain: ['next monday'] }), { title: 'Call mum next monday' })
  assert.deepEqual(read('Ask #work', { plain: ['#work'] }), { title: 'Ask #work' })
})
