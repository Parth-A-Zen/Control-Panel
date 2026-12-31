import assert from 'node:assert/strict'
import { test } from 'node:test'
import { initialState, parseState, stateText } from '../../core/state.ts'
import { addDays } from '../../core/dates.ts'
import {
  addLectures, answerQuestion, attach, changeCourse, changeLecture, changeSection, countIn, guessText, countOf, courseNow, currentIn, deleteLecture, deleteSection, detach, dueOn, editQuestions, finishedIn, lecturesOf, moveCourse, moveSection, newQuestion, paceOf, percent, planOf, putLecture, readCourses, retype, searchIn, sizeOf, stepLecture, stopAt, timeOf, timeText, toggleLecture, visit, weeksOf, writeNote,
  type Course, type Lecture,
} from './rules.ts'

const TODAY = '2026-12-29'
const lecture = (id: string, more: Partial<Lecture> = {}): Lecture => ({ id, title: id, ...more })
/** Sections named s1, s2 with these lectures. */
const course = (id: string, sections: (string | Lecture)[][], more: Partial<Course> = {}): Course => ({
  id, title: id, icon: 'book', sections: sections.map((all, i) => ({ id: `s${i + 1}`, title: `s${i + 1}`, lectures: all.map((l) => (typeof l === 'string' ? lecture(l) : l)) })), ...more,
})
const finish = (c: Course, ...ids: string[]) => ids.reduce((c, id) => toggleLecture(c, id, TODAY), c)
const order = (c: Course) => c.sections.map((s) => s.lectures.map((l) => l.id).join('')).join('|')

test('carries on with the last lecture opened, then the next unfinished one, then any skipped', () => {
  let c = course('a', [['1', '2'], ['3']])
  assert.equal(currentIn(c)?.id, '1')
  c = visit([c], 'a', '2', 1)[0]
  assert.equal(currentIn(c)?.id, '2')
  c = finish(c, '2')
  assert.equal(currentIn(c)?.id, '3')
  c = finish(c, '3')
  assert.equal(currentIn(c)?.id, '1')
  assert.equal(currentIn(finish(c, '1')), undefined)
  assert.equal(currentIn(course('b', [])), undefined)
})

test('carries on with the last course opened that has something left and is not archived', () => {
  let all = [course('a', [['1']]), course('b', [['1', '2']]), course('empty', [])]
  assert.equal(courseNow(all)?.id, 'a')
  all = visit(visit(all, 'a', '1', 1), 'b', '1', 2)
  assert.equal(courseNow(all)?.id, 'b')
  assert.equal(visit(all, 'b', '1', 3), all, 'nothing to save for the one that is last already')
  assert.notEqual(visit(all, 'a', '1', 3), all)
  assert.equal(courseNow(changeCourse(all, 'b', (c) => ({ ...c, archived: TODAY })))?.id, 'a')
  assert.equal(courseNow(changeCourse(all, 'b', (c) => finish(c, '1', '2')))?.id, 'a')
  assert.equal(courseNow([course('empty', [])]), undefined)
})

test('space is kept for what is not there yet, and what is there counts when it is more', () => {
  let c = course('a', [['1', '2', '3'], ['4']])
  assert.deepEqual(countOf([c]), { done: 0, here: 4, all: 4 })
  c = changeSection(c, 's1', (s) => ({ ...s, expected: 10 }))
  c = changeSection(c, 's2', (s) => ({ ...s, expected: 0 }))
  assert.equal(sizeOf(c), 11)
  assert.equal(sizeOf({ ...c, expected: 5 }), 11, 'the sections add up to more')
  assert.equal(sizeOf({ ...c, expected: 40 }), 40)
  assert.equal(sizeOf(changeSection(c, 's1', (s) => ({ ...s, expected: 2 }))), 4, 'more is here than was expected')
  assert.deepEqual(countIn(finish(c, '1').sections[0]), { done: 1, here: 3, all: 10 })
  assert.deepEqual(countOf([finish({ ...c, expected: 40 }, '1'), course('b', [['1']])]), { done: 1, here: 5, all: 41 })
  assert.deepEqual(countOf([]), { done: 0, here: 0, all: 0 })
})

test('a percentage is never above 100, and says 100 only when all is done', () => {
  assert.deepEqual([percent(0, 0), percent(0, 5), percent(1, 900), percent(12, 40), percent(199, 200), percent(5, 5), percent(9, 5)], [0, 0, 1, 30, 99, 100, 100])
})

test('time that is not known is estimated from what is', () => {
  assert.equal(timeOf([course('a', [['1', '2']])]), null)
  assert.equal(timeOf([]), null)
  const all = [lecture('1', { minutes: 40, done: TODAY }), lecture('2', { minutes: 60 })]
  assert.deepEqual(timeOf([course('a', [all])]), { done: 40, left: 60, doneGuessed: false, leftGuessed: false, average: 50 })
  assert.deepEqual(timeOf([course('a', [[...all, lecture('3', { done: TODAY }), '4']], { expected: 10 })]), { done: 90, left: 60 + 7 * 50, doneGuessed: true, leftGuessed: true, average: 50 })
  // One that knows nothing of its own goes by the others.
  assert.equal(timeOf([course('a', [all]), course('b', [['1']])])!.left, 110)
  assert.deepEqual(finishedIn([course('a', [[...all, lecture('3', { done: TODAY })]])]).map((l) => [l.minutes, l.guessed]), [[40, false], [50, true]])
  assert.equal(finishedIn([course('a', [[lecture('1', { done: TODAY })]])])[0].minutes, null)
  assert.deepEqual([0, 45.4, 60, 90, 599.6, 860].map(timeText), ['0 min', '45 min', '1 h', '1 h 30 min', '10 h', '14 h'])
  assert.deepEqual([guessText(560, true), guessText(560, false), guessText(47.2, true), guessText(0, true)], ['about 9 h', '9 h 20 min', 'about 47 min', '0 min'])
})

test('a pace is only given once there is enough to go by', () => {
  const on = (...ago: number[]) => course('a', [ago.map((n, i) => lecture(`${i}`, { done: addDays(TODAY, -n) }))], { expected: 20 })
  assert.equal(paceOf([course('a', [['1']])], TODAY), null)
  assert.equal(paceOf([on(0, 1, 2, 3)], TODAY), null, 'not a week yet')
  assert.equal(paceOf([on(6, 6, 6, 6, 0)], TODAY), null, 'only two days')
  assert.deepEqual(paceOf([on(6, 3, 0)], TODAY), { week: 3, until: addDays(TODAY, Math.ceil((17 * 7) / 3)) })
  // What came before the last four weeks makes them whole, and no more.
  assert.equal(paceOf([on(200, 27, 14, 13, 0)], TODAY)!.week, 1)
  assert.equal(paceOf([on(200, 100, 90)], TODAY), null, 'nothing lately')
  assert.equal(paceOf([{ ...on(6, 3, 0), expected: 3 }], TODAY)!.until, null, 'nothing left')
  assert.equal(paceOf([course('a', [[lecture('1', { done: '' })]])], TODAY), null)
  assert.deepEqual(weeksOf([on(0, 6, 7, 55, 56, -1)], TODAY), [1, 0, 0, 0, 0, 0, 1, 2])
})

test('a day to finish says what it takes from now on', () => {
  // TODAY is a Tuesday.
  const by = (finish: string | undefined, more: Partial<Course> = {}) => planOf(course('a', [['1', '2', '3']], { expected: 12, finish, ...more }), TODAY)
  assert.equal(by(undefined), null)
  assert.deepEqual(by(addDays(TODAY, 27)), { left: 12, days: 28, week: 3, each: 12 / 28, share: 0.25, short: false, reached: null })
  assert.deepEqual(by(addDays(TODAY, 27), { days: [1, 3] }), { left: 12, days: 8, week: 3, each: 1.5, share: 0.25, short: false, reached: null })
  assert.equal(by(addDays(TODAY, 8), { days: [2] })!.days, 2, 'this Tuesday and the next')
  assert.deepEqual([by(TODAY)!.days, by(TODAY)!.week, by(TODAY)!.short], [1, 12, true])
  assert.deepEqual([by(TODAY, { days: [1] })!.days, by(addDays(TODAY, -5))!.days, by(addDays(TODAY, -5))!.week], [0, 0, 12])
  assert.equal(planOf(course('a', [[]], { finish: TODAY }), TODAY), null, 'no lectures yet')
  assert.equal(planOf(finish(course('a', [['1']], { finish: TODAY }), '1'), TODAY), null, 'finished')
  const paced = (until: number) => planOf(course('a', [[6, 3, 0].map((n, i) => lecture(`${i}`, { done: addDays(TODAY, -n) }))], { expected: 20, finish: addDays(TODAY, until) }), TODAY)!.reached
  assert.deepEqual([paced(39), paced(40)], [false, true])
})

test('a damaged day or week is left out, and the course stays', () => {
  const read = (more: object) => readCourses([{ id: 'a', title: 'a', icon: 'book', sections: [], ...more }])[0]
  assert.deepEqual(read({ finish: TODAY, days: [1, 3] }), { ...course('a', []), finish: TODAY, days: [1, 3] })
  for (const more of [{ finish: 'soon', days: 5 }, { finish: 5, days: [] }, { finish: '2026-02-30', days: [9, 'x', null] }]) assert.deepEqual(read(more), course('a', []))
  assert.deepEqual(read({ days: [3, 1, 1, '2', 8] }).days, [1, 3])
})

test('search finds courses, sections, lectures, notes and questions, and says where they are', () => {
  const force = lecture('1', { title: 'Résumé of forces', notes: 'Intro\nAt 12:34 the force of gravity', questions: [newQuestion('q', 'What is F?', 'A force', TODAY)] })
  const all = [course('a', [[force, '2']], { title: 'Mechanics' }), course('b', [[]], { title: 'The Force', archived: TODAY })]
  const found = (words: string) => searchIn(all, words).map((f) => [f.kind, f.key, f.title, f.where].join(' | '))
  assert.deepEqual(found('FORCE'), [
    'Course | b | The Force | Archived', 'Lecture | a/1 | Résumé of forces | Mechanics, s1',
    'Note | a/1/note | At 12:34 the force of gravity | Mechanics, Résumé of forces', 'Question | a/1/q | What is F? | Mechanics, Résumé of forces',
  ])
  assert.deepEqual(found('resume  of'), ['Lecture | a/1 | Résumé of forces | Mechanics, s1'])
  assert.deepEqual(found('s1'), ['Section | a/s1 | s1 | Mechanics', 'Section | b/s1 | s1 | The Force'])
  assert.deepEqual([found(' '), found('force nowhere')], [[], []])
  assert.equal(searchIn([course('a', [[lecture('1', { notes: `${'x '.repeat(100)}needle ${'y '.repeat(200)}` })]])], 'needle')[0].title.indexOf('needle'), 41)
})

test('lectures, sections and courses change place', () => {
  let c = course('a', [['1', '2'], [], ['3']])
  assert.equal(order(stepLecture(c, '1', 1)), '21||3')
  assert.equal(order((c = stepLecture(c, '2', 1))), '1|2|3')
  assert.equal(order((c = stepLecture(c, '2', 1))), '1||23')
  assert.equal(order(stepLecture(c, '2', -1)), '1|2|3')
  assert.equal(stepLecture(c, '1', -1), c)
  assert.equal(stepLecture(c, '3', 1), c)
  assert.equal(order(putLecture(c, '1', 's3')), '||231')
  assert.equal(putLecture(c, '1', 'gone'), c)
  assert.equal(order(moveSection(c, 's3', -1)), '1|23|')
  assert.equal(order(moveSection(c, 's1', -1)), '1||23')
  assert.equal(order(deleteLecture(c, '2')), '1||3')
  assert.equal(order(deleteSection(c, 's3')), '1|')
  assert.equal(order(addLectures(c, 's2', [lecture('4'), lecture('5')])), '1|45|23')
  assert.equal(lecturesOf(changeLecture(c, '3', (l) => ({ ...l, minutes: 5 })))[2].minutes, 5)
  const all = [course('a', []), course('old', [], { archived: TODAY }), course('b', [])]
  assert.deepEqual(moveCourse(all, 'b', -1).map((c) => c.id), ['b', 'old', 'a'])
  assert.deepEqual(moveCourse(all, 'old', 1), all)
})

test('finishing and reopening leaves nothing behind', () => {
  const c = course('a', [['1']])
  assert.equal(finish(c, '1').sections[0].lectures[0].done, TODAY)
  assert.deepEqual(finish(c, '1', '1'), c)
})

test('a note is saved as typed, and one typed in two tabs at once keeps both', () => {
  let c = writeNote(course('a', [['1', '2']]), '1', '', ' Forces\n')
  assert.equal(lecturesOf(c)[0].notes, ' Forces\n')
  assert.ok(!('notes' in lecturesOf(writeNote(c, '1', ' Forces\n', ''))[0]), 'an empty one leaves nothing behind')
  assert.equal(lecturesOf(putLecture(c, '1', 's1'))[1].notes, ' Forces\n', 'it moves along')
  assert.equal(retype('ab', 'ab', 'abc'), 'abc')
  // Letter by letter on top of what the other tab saved meanwhile.
  assert.equal(retype(retype('theirs', '', 'a'), 'a', 'ab'), 'abtheirs')
  assert.equal(retype('one TWO', 'one', 'one!'), 'one! TWO')
  assert.equal(retype('one TWO', 'one', 'o'), 'o TWO')
  assert.equal(retype('other', 'one two', 'one 2 two'), 'other2 ')
  assert.equal(retype('other', 'one', ''), 'other', 'what they wrote is not taken out')
  assert.equal(retype('aa', 'a', 'aa'), 'aa')
})

test('a question comes back after a longer time each time it is known, and starts over when it is not', () => {
  const ask = (c: Course, q: ReturnType<typeof newQuestion>) => editQuestions(c, '1', (all) => [...all, q])
  let c = ask(course('a', [['1', '2']]), newQuestion('q', 'What is F?', 'ma', TODAY))
  const now = () => lecturesOf(c)[0].questions![0]
  assert.deepEqual(dueOn([c], TODAY), { due: [], next: addDays(TODAY, 1) }, 'not on the day it was written')
  let day = TODAY
  const gaps = [true, true, true, true, true, true, false, true].map((knew) => {
    day = now().due!
    c = answerQuestion(c, '1', 'q', knew, day)
    return (Date.parse(now().due!) - Date.parse(day)) / 86400000
  })
  assert.deepEqual(gaps, [3, 7, 16, 35, 90, 90, 1, 3])
  assert.deepEqual(answerQuestion(c, '1', 'q', false, day), c, 'answered already, such as in another tab')
  // Those that wait longest come first, and none of an archived course.
  c = ask(course('a', [['1']]), { ...newQuestion('late', '', '', TODAY), due: '2026-12-20' })
  c = ask(ask(c, newQuestion('new', '', '', TODAY)), { ...newQuestion('later', '', '', TODAY), due: '2026-12-10' })
  assert.deepEqual(dueOn([c], TODAY).due.map((a) => a.question.id), ['later', 'late'])
  assert.deepEqual(dueOn([{ ...c, archived: TODAY }], TODAY), { due: [], next: undefined })
  assert.ok(!('questions' in lecturesOf(editQuestions(c, '1', () => []))[0]), 'the last one leaves nothing behind')
  assert.equal(lecturesOf(putLecture(c, '1', 's1'))[0].questions!.length, 3, 'they move along')
})

test('damaged questions are repaired one by one', () => {
  const read = (questions: unknown) => lecturesOf(readCourses([{ id: 'a', sections: [{ id: 's', lectures: [{ id: 'l', questions }] }] }])[0])[0].questions
  const sound = [{ ...newQuestion('q', 'What?', 'That', TODAY), later: 1 }, { id: 'r', ask: 'a', answer: '', step: 5 }]
  assert.equal(JSON.stringify(read(sound)), JSON.stringify(sound))
  assert.deepEqual([undefined, null, [], [null]].map(read), Array(4).fill(undefined))
  const repaired = read([{ id: 'q', ask: { a: 1 }, step: 'x', due: 'soon' }, 'Only words', { id: 'q', ask: 'b', answer: 5, step: 99 }])
  assert.deepEqual(repaired, [{ id: 'q', ask: '{"a":1}', answer: '', step: 0 }, { ask: 'Only words', id: 'question-2', answer: '', step: 0 }, { id: 'q-', ask: 'b', answer: '5', step: 5 }])
  assert.deepEqual(read(repaired), repaired)
  assert.equal(read('Only words')![0].ask, 'Only words')
})

test('a file is attached once, and only its id and name are kept', () => {
  const file = { id: 'f', name: 'Sheet.pdf', folder: '', day: TODAY, type: 'application/pdf', size: 5 }
  const c = attach(attach(course('a', [['1']]), '1', file), '1', file)
  assert.deepEqual(lecturesOf(c)[0].files, [{ id: 'f', name: 'Sheet.pdf' }])
  assert.deepEqual(readCourses([c]), [c])
  assert.deepEqual(detach(c, '1', 'f'), course('a', [['1']]))
  const read = (files: unknown) => lecturesOf(readCourses([{ id: 'a', sections: [{ id: 's', lectures: [{ id: 'l', files }] }] }])[0])[0].files
  assert.deepEqual([null, [], [null]].map(read), Array(3).fill(undefined))
  assert.deepEqual(read(['x.pdf', { id: 'f', name: 5 }, { id: 'f' }]), [{ name: 'x.pdf', id: 'file-1' }, { id: 'f', name: '5' }, { id: 'f-', name: 'Untitled' }])
})

test('the place in a video is kept with its lecture', () => {
  const all = [course('a', [['1', '2']])]
  const place = { url: 'https://youtu.be/x', at: 754 }
  const kept = stopAt(all, 'a', '2', place)
  assert.deepEqual(lecturesOf(kept[0])[1].place, place)
  assert.equal(stopAt(kept, 'a', '2', { ...place }), kept, 'nothing to save')
  assert.deepEqual(stopAt(kept, 'a', '2'), all)
  assert.equal(stopAt(all, 'a', '2'), all)
  assert.equal(stopAt(all, 'a', 'gone', place), all)
  assert.deepEqual(readCourses(kept), kept)
  const read = (place: unknown) => 'place' in lecturesOf(readCourses([{ id: 'a', sections: [{ id: 's', lectures: [{ id: 'l', place }] }] }])[0])[0]
  assert.deepEqual([null, 5, 'x', {}, { url: 5, at: 5 }, { url: 'x', at: '5' }, { url: 'x', at: -5 }].filter(read), [])
})

test('damaged notes keep what was written, and never set the courses aside', () => {
  const read = (notes: unknown) => lecturesOf(readCourses([{ id: 'a', sections: [{ id: 's', lectures: [{ id: 'l', notes }] }] }])[0])[0].notes
  assert.deepEqual([undefined, null, '', ' x\n', 5, { a: 'b' }, ['c']].map(read), [undefined, undefined, undefined, ' x\n', '5', '{"a":"b"}', '["c"]'])
})

test('sound courses are read as they are, and data without them stays the same', () => {
  const all = [course('a', [[lecture('1', { minutes: 5, links: [{ name: '', url: 'https://a.b/' }], done: TODAY, notes: ' 0:05 x\n' })], []], { expected: 9, about: 'x', from: { name: 'y', url: '' }, archived: TODAY, last: { lecture: '1', at: 5 }, later: 1 } as object)]
  assert.deepEqual(readCourses(all), all)
  assert.equal(JSON.stringify(readCourses(all)), JSON.stringify(all))
  assert.ok(!('courses' in parseState(JSON.stringify(initialState))))
  const text = stateText({ ...initialState, courses: all })
  assert.equal(stateText(parseState(text)), text)
})

test('damage is repaired the same way each time, and what was written stays', () => {
  const read = readCourses([null, {
    title: 5, sections: [{ id: 'a/b', title: ' ', expected: -3, lectures: [{ title: 'One', minutes: '12', done: true, links: [null, { url: 'javascript:alert(1)' }] }, { id: 'x' }, { id: 'x', minutes: 'long', done: null }, null] }],
    expected: 1e9, archived: 'yes', last: { lecture: 5 }, extra: { kept: true },
  }, { id: 'course-1' }])
  assert.deepEqual(read, [{
    title: '5', sections: [{ id: 'section-1', title: 'Untitled', lectures: [
      { title: 'One', minutes: 12, done: '', links: [{ url: 'javascript:alert(1)', name: '' }], id: 'lecture-1-1' }, { id: 'x', title: 'Untitled' }, { id: 'x-', title: 'Untitled' },
    ] }],
    expected: 9999, archived: '', extra: { kept: true }, id: 'course-1', icon: 'book',
  }, { id: 'course-1-', title: 'Untitled', icon: 'book', sections: [] }])
  assert.deepEqual(readCourses(read), read)
})

test('what cannot be repaired is set aside whole, and the rest is read', () => {
  for (const courses of [null, 5, {}, ['Physics'], [{ title: { a: 1 } }], [{ sections: 'all' }], [{ sections: [{ lectures: { a: 1 } }] }], [{ from: 'MIT' }]]) {
    const state = parseState(JSON.stringify({ ...initialState, courses }))
    assert.deepEqual(state, { ...initialState, damaged: [{ courses }] })
  }
})
