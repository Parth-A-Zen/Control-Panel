import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { BLANK, initialState, parseState, stateText, type State } from '../core/state.ts'
import type { Habit } from '../features/habits/rules.ts'
import { addTask, type Task } from '../features/tasks/rules.ts'
import { FIRST, type Skill } from '../features/tree/rules.ts'
import { act, todayText } from './commands.ts'
import { save } from './data.ts'

const NOW = new Date(2027, 0, 1, 12) // a Friday
const TODAY = '2027-01-01'
const run = (state: State, ...args: string[]) => act(state, args, NOW)
const refused = (state: State, args: string[], why: RegExp) => assert.throws(() => run(state, ...args), why)
/** Doing it once more changes nothing. */
function twice(state: State, ...args: string[]) {
  const first = run(state, ...args)
  const again = run(first.state, ...args)
  assert.equal(again.state, first.state, args.join(' '))
  assert.match(again.said, /already/i)
  return first
}
const withTasks = (...all: (Partial<Task> & { id: string })[]) => all.reduce((s, t) => addTask(s, { title: t.id, day: '', time: '', ...t }), initialState)
const task = (s: State, id: string) => s.tasks.find((t) => t.id === id)!
const habit = (id: string, more: Partial<Habit> & { target?: object } = {}): Habit => {
  const { target, ...rest } = more
  return { id, name: id, plans: [{ from: '2026-12-01', days: [0, 1, 2, 3, 4, 5, 6], ...target }], done: [], ...rest }
}
const withHabits = (...habits: Habit[]): State => ({ ...initialState, habits })
const skill = (id: string, more: Partial<Skill> = {}): Skill => ({ id, name: id, kind: 'skill', level: 0, ...more })

test('add task takes the words as the capture box does, and puts it on top', () => {
  const state = { ...withTasks({ id: 'old' }), books: [...initialState.books, { id: 'w', name: 'Work' }] }
  const { state: next, said } = run(state, 'add', 'task', 'Pay rent tomorrow 5pm 15m every month #work !')
  const { id, ...rest } = next.tasks[0]
  assert.ok(id)
  assert.deepEqual(rest, { title: 'Pay rent', day: '2027-01-02', time: '17:00', length: 15, repeat: { kind: 'month', on: 2 }, book: 'w', area: 'plan', parent: null, folded: false, done: null })
  assert.match(said, /Added “Pay rent”.*Sat 2027-01-02 at 17:00.*“every month”/)
  assert.match(run(state, 'add', 'task', 'Buy milk').said, /Added “Buy milk” in the Inbox/)
})

test('done finishes a task with what is inside it, once', () => {
  const state = withTasks({ id: 'Trip' }, { id: 'Pack', parent: 'Trip' }, { id: 'Trip to Rome' })
  const { state: next, said } = twice(state, 'done', 'task', 'trip')
  assert.deepEqual(next.tasks.map((t) => t.done), [TODAY, TODAY, null], 'the exact name, and not another with it in there when repeated')
  assert.match(said, /Finished “Trip” and 1 inside on Fri 2027-01-01/)
  assert.equal(task(twice(state, 'done', 'task', 'ROME').state, 'Trip to Rome').done, TODAY)
})

test('done does not run on to the next one of a task that repeats', () => {
  const state = withTasks({ id: 'Water', title: 'Water the plants', day: '2026-12-30', repeat: { kind: 'day' } })
  const { state: next, said } = twice(state, 'done', 'task', 'plants')
  assert.match(said, /Next: Fri 2027-01-01/)
  const id = next.tasks[1].id
  assert.match(run(next, 'done', 'task', 'plants').said, new RegExp(id))
  assert.equal(task(run(next, 'done', 'task', id).state, id).done, TODAY, 'by its id it does')
})

test('several matches, or none, change nothing and say so', () => {
  const state = withTasks({ id: 'a', title: 'Call Ann' }, { id: 'b', title: 'Call Bob', day: TODAY }, { id: 'c', title: 'Old', done: '2026-12-01' })
  refused(state, ['done', 'task', 'call'], /Several.*\n.*a .*Call Ann.*\n.*b .*Call Bob/)
  refused(state, ['plan', 'task', 'call', 'tomorrow'], /Several/)
  refused(state, ['done', 'task', 'old'], /no open task “old”/)
  refused(state, ['log', 'habit', 'x'], /no habit “x”/)
  refused(state, ['add', 'skill', 'X', 'under', 'nowhere'], /“nowhere”/)
  for (const args of [['done', 'task'], ['done', 'task', ' '], ['done', 'task', 'Call', 'Ann'], ['delete', 'task', 'a'], ['add', 'skill', 'X', 'in', 'Tech'], []]) refused(state, args, /Use:/)
})

test('plan puts a task on a day and time, and keeps what is not said', () => {
  const state = withTasks({ id: 'a', day: '2026-12-30', time: '09:00', repeat: { kind: 'day' } }, { id: 'b', day: '2027-01-08' })
  const { state: next, said } = twice(state, 'plan', 'task', 'a', 'tomorrow 5pm')
  assert.deepEqual(task(next, 'a'), { ...task(state, 'a'), day: '2027-01-02', time: '17:00' })
  assert.match(said, /“a”.*Sat 2027-01-02 at 17:00/)
  const when = (id: string, words: string) => { const t = task(twice(state, 'plan', 'task', id, words).state, id); return [t.day, t.time] }
  assert.deepEqual(when('a', 'on monday'), ['2027-01-04', '09:00'])
  assert.deepEqual(when('a', '3pm'), [TODAY, '15:00'])
  assert.deepEqual(when('a', '9am'), ['2027-01-02', '09:00'], 'past already today')
  assert.deepEqual(when('b', '3pm'), ['2027-01-08', '15:00'], 'a day to come stays')
  for (const words of ['someday', 'tomorrow maybe', 'every day', 'tomorrow 15m']) refused(state, ['plan', 'task', 'a', words], /day and time/)
})

test('a step of a skill follows its task', () => {
  const skills = [skill('s', { steps: [{ id: 'p', name: 'Read', task: 'a' }] })]
  const state = { ...withTasks({ id: 'a' }), skills }
  assert.equal(run(state, 'done', 'task', 'a').state.skills![0].steps![0].done, TODAY)
  assert.equal(run(state, 'plan', 'task', 'a', 'tomorrow').state.skills![0].steps![0].day, '2027-01-02')
  assert.equal('skills' in run(withTasks({ id: 'a' }), 'done', 'task', 'a').state, false, 'and no tree is made for it')
})

test('log keeps a habit, and never clears it', () => {
  const state = withHabits(habit('Read'), habit('Water', { target: { amount: { goal: 8, unit: 'glasses', step: 1 } } }), habit('Sugar', { target: { avoid: true }, slips: [TODAY] }), habit('Gone', { archived: '2026-12-20' }))
  const of = (s: State, id: string) => s.habits.find((h) => h.id === id)!
  const read = twice(state, 'log', 'habit', 'read')
  assert.deepEqual(of(read.state, 'Read').done, [TODAY])
  assert.match(read.said, /Kept “Read” on Fri 2027-01-01/)
  const some = twice(state, 'log', 'habit', 'water', '3')
  assert.deepEqual([of(some.state, 'Water').amounts, of(some.state, 'Water').done], [{ [TODAY]: 3 }, []])
  assert.match(some.said, /3 of 8 glasses/)
  assert.deepEqual(of(twice(some.state, 'log', 'habit', 'water').state, 'Water').done, [TODAY])
  assert.deepEqual(of(twice(state, 'log', 'habit', 'water', '9.5').state, 'Water').done, [TODAY])
  const sugar = of(twice(state, 'log', 'habit', 'sugar').state, 'Sugar')
  assert.deepEqual([sugar.done, sugar.slips], [[TODAY], undefined])
  refused(state, ['log', 'habit', 'read', '3'], /no amount/)
  for (const bad of ['0', '-1', 'x', '0.001']) refused(state, ['log', 'habit', 'water', bad], /amount/)
  refused(state, ['log', 'habit', 'gone'], /no habit/)
})

test('slip is only for a habit to avoid, and never taken back', () => {
  const state = withHabits(habit('Read'), habit('Sugar', { target: { avoid: true }, done: [TODAY] }))
  const { state: next, said } = twice(state, 'slip', 'habit', 'sugar')
  assert.deepEqual([next.habits[1].done, next.habits[1].slips], [[], [TODAY]])
  assert.match(said, /slip for “Sugar” on Fri 2027-01-01/)
  refused(state, ['slip', 'habit', 'read'], /no habit to avoid/)
})

test('add skill starts from the default tree when there is none yet', () => {
  const { state, said } = run(initialState, 'add', 'skill', ' Python ', 'under', 'tech')
  assert.deepEqual(state.skills!.slice(0, -1), FIRST)
  const { id, ...rest } = state.skills!.at(-1)!
  assert.ok(id)
  assert.deepEqual(rest, { parent: 'tech', name: 'Python', kind: 'skill', level: 0 })
  assert.match(said, /“Python” in Tech/)
  assert.equal(run(initialState, 'add', 'skill', 'Chess').state.skills!.at(-1)!.parent, undefined)
})

test('level sets the level with its day, and only of a skill', () => {
  const state: State = { ...initialState, skills: [...FIRST, skill('py', { name: 'Python', level: 1 })] }
  const { state: next, said } = twice(state, 'level', 'skill', 'python', '3')
  assert.deepEqual(next.skills!.at(-1), { ...state.skills!.at(-1), level: 3, levels: [{ day: TODAY, from: 1, to: 3 }] })
  assert.match(said, /“Python”.*level 3 of 5.*was 1/)
  assert.equal(run(state, 'level', 'skill', 'python', '0').state.skills!.at(-1)!.level, 0)
  refused(state, ['level', 'skill', 'tech', '2'], /no skill “tech”/)
  for (const bad of ['6', '-1', '2.5', 'x']) refused(state, ['level', 'skill', 'python', bad], /0 to 5/)
  refused(initialState, ['level', 'skill', 'python', '2'], /no skill/)
})

test('today says what matters now', () => {
  const state: State = {
    ...withTasks({ id: 'Late', day: '2026-12-30' }, { id: 'Call', day: TODAY, time: '15:00' }, { id: 'Ran', day: TODAY, done: TODAY }, { id: 'Later', day: '2027-01-05' }, { id: 'Loose' }),
    habits: [habit('Read'), habit('Done', { done: [TODAY] }), habit('Water', { target: { amount: { goal: 8, unit: 'glasses', step: 1 } }, amounts: { [TODAY]: 3 } }), habit('Sugar', { target: { avoid: true } })],
    events: [{ id: 'e', title: 'Dentist', day: TODAY, start: '10:00', end: '11:00' }, { id: 'f', title: 'Trip', day: TODAY, start: '', end: '' }, { id: 'g', title: 'Not now', day: '2027-01-02', start: '', end: '' }],
    eventTypes: { list: [], hidden: ['personal'] },
  }
  assert.equal(todayText(state, 'yesterday', NOW), [
    'Fri 2027-01-01. Data saved: yesterday',
    'Left over: 1', '- Late (Wed 2026-12-30)',
    'Tasks today: 1 open, 1 finished', '- Call (15:00)',
    'Inbox: 1',
    'Habits still open: 3', '- Read', '- Water (3 of 8 glasses)', '- Sugar (to avoid)',
    'Events today: 2', '- Trip (all day)', '- Dentist (10:00 to 11:00)',
  ].join('\n'))
})

test('for real: a command saves with a backup, and what is refused leaves the data alone', () => {
  const folder = mkdtempSync(join(tmpdir(), 'control-panel-'))
  const at = join(folder, 'control-panel.json')
  const cli = (...args: string[]) => spawnSync(process.execPath, [fileURLToPath(new URL('data.ts', import.meta.url)), folder, ...args], { encoding: 'utf8' })
  const backups = () => readdirSync(join(folder, 'Backups')).map((n) => readFileSync(join(folder, 'Backups', n), 'utf8'))
  try {
    // A skill with needs is written in another order than it is read.
    const start = stateText({ ...initialState, skills: [skill('a'), skill('b', { needs: ['a'], level: 1 })] })
    writeFileSync(at, start)
    const added = cli('add', 'task', 'Pay rent tomorrow 5pm')
    assert.equal(added.status, 0, added.stderr)
    assert.equal(added.stdout.trim().split('\n').length, 1)
    assert.equal(cli('level', 'skill', 'b', '2').status, 0)
    const text = readFileSync(at, 'utf8')
    assert.equal(stateText(parseState(text)), text, 'as the app writes it')
    assert.equal(JSON.parse(text).tasks[0].title, 'Pay rent')
    assert.equal(backups().length, 2)
    assert.ok(backups().includes(start))

    const not = cli('done', 'task', 'nothing')
    assert.deepEqual([not.status, not.stdout], [1, ''])
    assert.match(not.stderr, /no open task/)
    assert.match(cli('level', 'skill', 'b', '2').stdout, /already/)
    assert.match(cli('today').stdout, /Inbox: 0/)
    assert.equal(backups().length, 2, 'without a change there is no copy')

    assert.throws(() => save(folder, start, BLANK), /changed at this moment/)
    assert.equal(readFileSync(at, 'utf8'), text)
    assert.deepEqual(readdirSync(folder).sort(), ['Backups', 'control-panel.json'])
    // Two changes within a second each keep what was there before.
    save(folder, text, start)
    save(folder, start, BLANK)
    save(folder, BLANK, text)
    for (const was of [start, text, BLANK]) assert.ok(backups().includes(was))
    assert.equal(backups().length, 6)
  } finally {
    rmSync(folder, { recursive: true })
  }
})
