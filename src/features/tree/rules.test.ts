import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BLANK, aboutState, initialState, parseState, stateText } from '../../core/state.ts'
import { goBack } from '../files/rules.ts'
import { addSkill, changeSkill, deleteSkill, deletedSkill, isWithin, levelAt, moveSkill, parentOf, pathTo, readSkills, stepSkill, toggleCourse, treeOf, type Skill } from './rules.ts'

/** 'a b/a c/b' is a, with b in it, and c in that. */
const make = (text: string): Skill[] => text.split(' ').filter(Boolean).map((one) => {
  const [id, parent] = one.split('/')
  return { id, ...(parent && { parent }), name: id.toUpperCase(), level: 0 }
})
const shape = (skills: Skill[]) => skills.map((s) => (s.parent ? `${s.id}/${s.parent}` : s.id)).join(' ')

test('sound skills are read as they are, and data without them stays the same', () => {
  const all = [{ id: 'a', name: 'Music', level: 5, note: ' Two\nlines ', courses: ['x', 'gone'], later: { kept: 1 } }, { id: 'b', parent: 'a', name: 'Cello', level: 0 }] as Skill[]
  assert.deepEqual(readSkills(all), all)
  const text = stateText({ ...initialState, skills: all })
  assert.equal(stateText(parseState(text)), text)
  assert.ok(!('skills' in parseState(JSON.stringify(initialState))))
  assert.equal(stateText(parseState(BLANK)), BLANK)
})

test('damage is repaired the same way each time, and what was written stays', () => {
  const read = readSkills([null, { name: 5, level: '3' }, { id: 'a/b', parent: 'gone', level: 9 }, { id: 'x', level: -2, note: '', courses: [] }, { id: 'x', parent: 'x', level: 'high', courses: ['c', 'c', 5] }])
  assert.deepEqual(read, [
    { id: 'skill-1', name: '5', level: 3 },
    { id: 'skill-2', name: 'Untitled', level: 5 },
    { id: 'x', name: 'Untitled', level: 0 },
    { id: 'x-', parent: 'x', name: 'Untitled', level: 0, courses: ['c'] },
  ])
  assert.deepEqual(readSkills(read), read)
})

test('no loop and no missing parent gets through', () => {
  for (const [saved, sound] of [['a/a', 'a'], ['a/b b/a', 'a/b b'], ['d/a a/b b/c c/a', 'd/a a/b b/c c'], ['a/gone b/a', 'a b/a'], ['b/a a', 'b/a a']]) assert.equal(shape(readSkills(make(saved))), sound, saved)
  const chain = Array.from({ length: 20000 }, (_, i) => ({ id: `s${i}`, parent: `s${(i + 1) % 20000}`, name: 'x', level: 0 }))
  const read = readSkills(chain)
  assert.equal(read.filter((s) => !s.parent).length, 1)
  assert.equal(pathTo(treeOf(read), 's0').length, 20000)
})

test('what cannot be repaired is set aside whole, and the rest is read', () => {
  for (const skills of [null, 5, {}, ['Music'], [{ name: { a: 1 } }], [{ id: 'a', courses: 'all' }], [{ id: 'a', note: ['x'] }]]) {
    const state = parseState(JSON.stringify({ ...initialState, skills }))
    assert.deepEqual(state, { ...initialState, damaged: [{ skills }] })
  }
})

test('what is saved says how many skills there are', () => {
  assert.match(aboutState({ ...initialState, skills: make('a') }), /, 1 skill$/)
  assert.match(aboutState({ ...initialState, skills: make('a b/a') }), /, 2 skills$/)
  assert.doesNotMatch(aboutState({ ...initialState, skills: [] }), /skill/)
})

test('skills are added last among their neighbours, once', () => {
  let all = addSkill([], { id: 'a', name: 'A' })
  all = addSkill(all, { id: 'b', name: 'B', parent: 'a' })
  all = addSkill(all, { id: 'c', name: 'C', parent: 'a' })
  assert.deepEqual(all[0], { id: 'a', name: 'A', level: 0 })
  assert.deepEqual(treeOf(all).inside.get('a')!.map((s) => s.id), ['b', 'c'])
  assert.equal(addSkill(all, { id: 'c', name: 'C', parent: 'a' }), all)
  assert.equal(shape(addSkill(all, { id: 'd', name: 'D', parent: 'gone' })), 'a b/a c/a d', 'what was typed is not lost')
})

test('a changed field that is empty leaves nothing behind', () => {
  const all = make('a')
  assert.deepEqual(changeSkill(changeSkill(all, 'a', { note: 'x', level: 2 }), 'a', { note: undefined, level: 0 }), all)
  assert.deepEqual(changeSkill(all, 'gone', { level: 2 }), all)
})

test('choosing a level sets it, and choosing it again takes it one down', () => {
  assert.deepEqual([levelAt(0, 1), levelAt(1, 1), levelAt(3, 5), levelAt(5, 5), levelAt(4, 2)], [1, 0, 5, 4, 2])
})

test('a skill moves with everything in it, but never into itself', () => {
  const all = make('a b/a c/b d e/d')
  assert.equal(shape(moveSkill(all, 'b', 'd')), 'a c/b d e/d b/d')
  assert.equal(shape(moveSkill(all, 'b', '')), 'a c/b d e/d b')
  for (const [id, to] of [['a', 'a'], ['a', 'b'], ['a', 'c'], ['b', 'a'], ['a', ''], ['gone', 'a'], ['a', 'gone']]) assert.equal(moveSkill(all, id, to), all, `${id} into ${to || 'the top'}`)
})

test('neighbours change place, and stop at the ends', () => {
  const all = make('a x/a b y/a c')
  assert.equal(shape(stepSkill(all, 'c', -1)), 'a x/a c y/a b')
  assert.equal(shape(stepSkill(all, 'x', 1)), 'a y/a b x/a c')
  for (const [id, by] of [['a', -1], ['c', 1], ['y', 1], ['gone', 1]] as const) assert.equal(stepSkill(all, id, by), all)
})

test('deleting takes everything inside along, says so, and can be undone', () => {
  const skills = make('a b/a c/b d')
  assert.equal(shape(deleteSkill(skills, 'a')), 'd')
  assert.equal(shape(deleteSkill(skills, 'c')), 'a b/a d')
  assert.equal(deletedSkill(skills, 'a'), 'Deleted “A” and 2 inside')
  assert.equal(deletedSkill(skills, 'd'), 'Deleted “D”')
  const before = { ...initialState, skills }
  assert.deepEqual(goBack({ ...before, skills: deleteSkill(skills, 'a') }, before), before)
})

test('courses are linked and unlinked, and never touch the level', () => {
  const linked = toggleCourse(toggleCourse(make('a'), 'a', 'x'), 'a', 'y')
  assert.deepEqual(linked, [{ id: 'a', name: 'A', level: 0, courses: ['x', 'y'] }])
  assert.deepEqual(toggleCourse(toggleCourse(linked, 'a', 'x'), 'a', 'y'), make('a'))
})

test('a skill knows what it is inside of', () => {
  const tree = treeOf(make('a b/a c/b d'))
  assert.deepEqual(pathTo(tree, 'c'), ['a', 'b', 'c'])
  assert.deepEqual(pathTo(tree, ''), [])
  assert.equal(parentOf(tree, 'a'), '')
  assert.ok(isWithin(tree, 'c', 'a') && isWithin(tree, 'c', 'c') && isWithin(tree, 'c', ''))
  assert.ok(!isWithin(tree, 'a', 'c') && !isWithin(tree, 'd', 'a'))
})
