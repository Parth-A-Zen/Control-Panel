import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { addDays } from '../../core/dates.ts'
import { initialState, parseState, stateText } from '../../core/state.ts'
import { addTask } from '../tasks/rules.ts'
import { COLOURS, addType, busyDays, changeType, deleteType, show, timeIn, addEvent, changeEvent, isEvent, itemsOn, typeOf, typesOf, layOut, snap, startAt, toMinutes, toTime, type Event } from './rules.ts'
import { periodOf } from '../analytics/rules.ts'

const event = (edit: Partial<Event> = {}): Event => ({ id: 'e', title: 'e', day: '2026-12-31', start: '09:00', end: '10:30', ...edit })

test('events are trimmed when added; blank or impossible ones are ignored', () => {
  assert.equal(addEvent([], event({ title: ' Lunch ' }))[0].title, 'Lunch')
  for (const bad of [{ title: ' ' }, { day: '2026-02-30' }, { day: '0002-12-28' }, { day: '' }, { end: '09:00' }, { end: '08:00' }, { end: '' }, { start: '' }, { start: '24:00', end: '24:00' }, { end: '25:00' }])
    assert.deepEqual(addEvent([], event(bad)), [], JSON.stringify(bad))
  assert.ok(isEvent(event({ start: '', end: '' })) && isEvent(event({ start: '23:45', end: '24:00' })))
})

test('changing an event keeps it valid', () => {
  const all = [event(), event({ id: 'other' })]
  assert.deepEqual(changeEvent(all, 'e', { title: ' ', day: '2027-01-01' }), [event({ day: '2027-01-01' }), all[1]])
  assert.deepEqual(changeEvent(all, 'e', { end: '08:00' }), all)
  assert.deepEqual(changeEvent(all, 'e', { day: '' }), all)
})

test('a moved event keeps its length and stays within its day', () => {
  assert.deepEqual(startAt(event(), '14:15'), { start: '14:15', end: '15:45' })
  assert.deepEqual(startAt(event(), '23:30'), { start: '22:30', end: '24:00' })
  assert.deepEqual(startAt(event(), ''), { start: '', end: '' })
  assert.deepEqual(startAt({ start: '', end: '' }, '08:00'), { start: '08:00', end: '09:00' })
})

test('times land on quarters of an hour, inside the day', () => {
  assert.deepEqual([snap(67), snap(68), snap(-40), snap(1439), snap(1439, 60)], [60, 75, 0, 1440, 1380])
  assert.deepEqual([toTime(0), toTime(1440), toMinutes('24:00'), toMinutes('09:05')], ['00:00', '24:00', 1440, 545])
})

const places = (...times: [string, string][]) => layOut(times.map(([start, end], i) => ({ id: i, start, end }))).map((p) => `${p.id}:${p.at}/${p.of}`)

test('things that overlap share the width, things that only touch do not', () => {
  assert.deepEqual(places(['09:00', '10:00'], ['10:00', '11:00']), ['0:0/1', '1:0/1'])
  assert.deepEqual(places(['09:00', '12:00'], ['09:30', '10:00'], ['10:00', '11:00'], ['13:00', '14:00']), ['0:0/2', '1:1/2', '2:1/2', '3:0/1'])
  assert.deepEqual(places(['09:00', '10:00'], ['09:00', '11:00'], ['09:30', '12:00']), ['1:0/3', '0:1/3', '2:2/3'])
  assert.deepEqual(places(['09:00', ''], ['09:20', '09:25'], ['09:55', '']), ['0:0/2', '1:1/2', '2:0/1'])
  const [last] = layOut([{ start: '23:50', end: '' }])
  assert.deepEqual([last.from, last.to], [1410, 1440])
})

test('a day shows goals, all-day events, timed things in order, then tasks for any time', () => {
  let s = { ...initialState, events: [event({ id: 'noon', start: '12:00', end: '13:00' }), event({ id: 'all', start: '', end: '' }), event({ id: 'next', day: '2027-01-01' })] }
  s = { ...s, goals: [{ id: 'goal', title: 'g', start: '2026-01-01', target: '2026-12-31', milestones: [] }] }
  for (const [id, day, time] of [['any', '2026-12-31', ''], ['early', '2026-12-31', '08:00'], ['late', '2026-12-20', '14:00'], ['undated', '', '']]) s = { ...s, ...addTask(s, { id, title: id, day, time }) }
  const ids = (day: string, today: string) => itemsOn(s, day, today).map((i) => i.id)
  assert.deepEqual(ids('2026-12-31', '2026-12-31'), ['goal', 'all', 'early', 'noon', 'any'])
  assert.deepEqual(ids('2026-12-31', '2026-12-30'), ['goal', 'all', 'early', 'noon', 'any'])
  assert.deepEqual(ids('2026-12-20', '2026-12-31'), ['late'], 'left over stays on its own day')
  assert.deepEqual(ids(addDays('2026-12-31', 1), '2026-12-30'), ['next'])
  assert.deepEqual(ids('', '2026-12-31'), [])
})

test('a day when the clocks change is still a whole day of local hours', () => {
  // Between them, these change on their own dates in Europe, America, Chile and Australia.
  for (const day of ['2026-03-08', '2026-03-29', '2026-04-05', '2026-09-06', '2026-10-04', '2026-10-25', '2026-11-01']) {
    assert.equal(addDays(addDays(day, 1), -1), day)
    const [e] = addEvent([], event({ day, start: '00:30', end: '04:00' }))
    assert.deepEqual(changeEvent([e], 'e', startAt(e, '02:15'))[0], { ...e, start: '02:15', end: '05:45' })
    assert.deepEqual([layOut([e])[0].from, layOut([e])[0].to], [30, 240])
  }
})

test('events are saved and read back; damaged ones are refused', () => {
  const s = { ...initialState, events: [event(), event({ id: 'all', start: '', end: '' })] }
  assert.deepEqual(parseState(JSON.stringify(s)), s)
  for (const bad of [{}, [null], [event({ end: '08:00' })], [event({ day: '2026-13-01' })], [{ ...event(), title: 7 }], [{ ...event(), start: null }]])
    assert.throws(() => parseState(JSON.stringify({ ...s, events: bad })), JSON.stringify(bad))
})

test('data saved before events existed loads with nothing lost', () => {
  const s = { ...addTask(initialState, { id: 't', title: 't', day: '2026-12-31', time: '09:00' }), note: 'words', goals: [{ id: 'g', title: 'g', start: '2026-12-01', target: '2027-01-31', milestones: [] }] }
  const { events, ...old } = s
  assert.deepEqual(parseState(JSON.stringify(old)), { ...s, events: [] })
})

test('hours in the calendar by column and title', () => {
  const e = (title: string, day: string, start: string, end: string) => ({ id: title + day, title, day, start, end })
  const all = [e('Work', '2026-03-29', '01:00', '04:00'), e(' work', '2026-03-23', '09:00', '10:30'), e('Run', '2026-03-24', '23:00', '24:00'), e('Trip', '2026-03-25', '', ''), e('Work', '2026-03-30', '09:00', '10:00')]
  const { hours, titles, allDay } = timeIn(all, periodOf('2026-03-25', 'week', '2026-04-10'))
  assert.deepEqual(hours, [1.5, 1, 0, 0, 0, 0, 3]) // the night the clocks go forward counts as it is written
  assert.deepEqual(titles, [{ title: 'Work', hours: 4.5 }, { title: 'Run', hours: 1 }])
  assert.equal(allDay, 1)
})

test('a task with a time and a length ends after that, at midnight at the latest', () => {
  const end = (time: string, length?: number) => itemsOn(addTask(initialState, { id: 'a', title: 'a', day: '2026-12-31', time, length }), '2026-12-31', '2026-12-31')[0].end
  assert.deepEqual([end('09:00', 90), end('23:00', 60), end('23:00', 120), end('09:00'), end('', 90)], ['10:30', '24:00', '24:00', '', ''])
})

const read = (more: object) => parseState(JSON.stringify({ ...initialState, ...more }))
const names = (s: object) => typesOf(s).list.map((t) => t.name).join()

test('types are absent until one is changed, and events from before are of the first', () => {
  const s = read({ events: [event()] })
  assert.ok(!('eventTypes' in s) && !stateText(s).includes('type'))
  assert.equal(names(s), 'Personal,Work,Health,Family')
  assert.equal(itemsOn(s, '2026-12-31', '2026-12-31')[0].type!.name, 'Personal')
  assert.equal(show(s, 'work', true), s, 'shown already')
})

test('types are added in a colour that is free, renamed, recoloured and saved', () => {
  let s = addType(initialState, { id: 'n', name: ' Garden ' })
  assert.deepEqual(typesOf(s).list.at(-1), { id: 'n', name: 'Garden', colour: 'tomato' })
  assert.equal(addType(s, { id: 'x', name: ' ' }), s)
  s = changeType(changeType(s, 'n', { name: ' ' }), 'n', { colour: 'basil' })
  assert.deepEqual(typesOf(s).list.at(-1), { id: 'n', name: 'Garden', colour: 'basil' })
  assert.deepEqual(parseState(JSON.stringify(s)), s)
  for (let i = 0; i < 20; i++) s = addType(s, { id: `t${i}`, name: 'x' })
  assert.ok(typesOf(s).list.every((t) => COLOURS.includes(t.colour)))
})

test('deleting a type keeps its events, also those that never had one, and the last type stays', () => {
  let s = read({ events: [event({ id: 'old' }), event({ id: 'lost', type: 'gone' }), event({ id: 'w', type: 'work' }), event({ id: 'h', type: 'health' })] })
  const types = () => s.events.map((e) => typeOf(typesOf(s).list, e.type).id).join()
  s = deleteType(show(s, 'work', false), 'work')
  assert.equal(types(), 'personal,personal,personal,health')
  assert.deepEqual(typesOf(s).hidden, [])
  s = deleteType(s, 'personal')
  assert.equal(types(), 'health,health,health,health')
  s = deleteType(deleteType(s, 'family'), 'health')
  assert.equal(names(s), 'Health')
  assert.equal(s.events.length, 4)
})

test('damaged types and types of events are repaired, and no event is lost', () => {
  for (const eventTypes of [null, 5, 'x', [], {}, { list: 'x', hidden: 7 }, { list: [] }, { list: [null, 3, { name: 'no id' }] }]) {
    const s = read({ eventTypes, events: [event(), { ...event({ id: 'b' }), type: 7 }] })
    assert.equal(names(s), 'Personal,Work,Health,Family', JSON.stringify(eventTypes))
    assert.equal(itemsOn(s, '2026-12-31', '2026-12-31').length, 2)
    assert.ok(!('damaged' in s))
    assert.deepEqual(parseState(JSON.stringify(s)), s)
    assert.equal(names(addType(s, { id: 'n', name: 'New' })), 'Personal,Work,Health,Family,New')
  }
  const { list, hidden } = typesOf(read({ eventTypes: { list: [{ id: 'a', name: 5 }, { id: 'a', name: 'twice' }, { id: 'b', name: 'B', colour: 'neon' }], hidden: ['b', 4] } }))
  assert.deepEqual([list, hidden], [[{ id: 'a', name: 'No name', colour: 'graphite' }, { id: 'b', name: 'B', colour: 'neon' }], ['b']])
})

test('what is hidden is not on any day, and has no dot', () => {
  let s = read({ events: [event(), event({ id: 'w', day: '2027-01-02', type: 'work' })], goals: [{ id: 'g', title: 'g', start: '2026-01-01', target: '2027-01-03', milestones: [] }] })
  for (const [id, day] of [['t', '2027-01-04'], ['late', '2026-12-20'], ['none', '']]) s = addTask(s, { id, title: id, day, time: '' })
  s = { ...s, tasks: s.tasks.map((t) => (t.id === 'late' ? { ...t, done: '2027-01-05' } : t)) }
  const today = '2027-01-05'
  const days = Array.from({ length: 40 }, (_, i) => addDays('2026-12-10', i))
  const same = () => {
    const busy = busyDays(s, today)
    assert.deepEqual([...busy].sort(), days.filter((d) => itemsOn(s, d, today).length))
    return busy.size
  }
  const counts = [same()]
  for (const key of ['work', 'goal', 'task', 'personal']) {
    s = show(s, key, false)
    counts.push(same())
  }
  assert.deepEqual(counts, [6, 5, 4, 1, 0])
  assert.equal(same(), 0)
  s = show(s, 'personal', true)
  assert.equal(same(), 1)
})

test('text on every colour is readable, by night and by day', () => {
  const css = readFileSync(`${import.meta.dirname}/calendar.css`, 'utf8')
  const light = (hex: string) => {
    const [r, g, b] = (hex.length === 4 ? [...hex.slice(1)].map((c) => c + c) : hex.match(/\w\w/g)!).map((c) => parseInt(c, 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const both = (text: string, name: string) => {
    const [, day, night = day] = text.match(new RegExp(`${name}: (?:light-dark\\()?(#\\w+)(?:, (#\\w+))?`)) ?? []
    return day && [day, night]
  }
  const usual = both(css.match(/^\[data-colour\] .*/m)![0], '--event-ink')!
  for (const colour of COLOURS) {
    const line = css.match(new RegExp(`^\\[data-colour='${colour}'\\] .*`, 'm'))![0]
    const [back, ink] = [both(line, '--event')!, both(line, '--event-ink') ?? usual]
    for (const i of [0, 1]) {
      const [low, high] = [light(back[i]), light(ink[i])].sort((a, b) => a - b)
      assert.ok((high + 0.05) / (low + 0.05) >= 4.5, `${colour} ${i ? 'by night' : 'by day'}: ${(high + 0.05) / (low + 0.05)}`)
    }
  }
})
