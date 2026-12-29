import assert from 'node:assert/strict'
import { test } from 'node:test'
import { childrenOf, nameOf } from '../tree/branches.ts'
import { courseNow, currentIn, keysOf, toggleDone, visit, type Course } from './rules.ts'
import { COURSES, PROGRESS } from './sample.ts'

const course = (id: string): Course => ({ id, title: id, icon: '', skill: '', sections: [['1', '2'], ['3']].map((ids) => ({ title: '', lessons: ids.map((l) => ({ id: l, title: l, minutes: 1, text: [] })) })) })
const [a, b] = [course('a'), course('b')]

test('carries on with the last lesson opened, then the next unfinished one, then any skipped', () => {
  let p = { done: [] as string[], recent: [] as string[] }
  assert.equal(currentIn(a, p), 'a/1')
  p = visit(p, 'a/2')
  assert.equal(currentIn(a, p), 'a/2')
  p = toggleDone(p, 'a/2')
  assert.equal(currentIn(a, p), 'a/3')
  p = toggleDone(p, 'a/3')
  assert.equal(currentIn(a, p), 'a/1')
  assert.equal(currentIn(a, toggleDone(p, 'a/1')), undefined)
})

test('carries on with the last course opened, and moves on once it is finished', () => {
  let p = visit(visit({ done: [], recent: [] }, 'a/1'), 'b/1')
  assert.equal(courseNow([a, b], p), b)
  for (const k of keysOf(b)) p = toggleDone(p, k)
  assert.equal(courseNow([a, b], p), a)
  for (const k of keysOf(a)) p = toggleDone(p, k)
  assert.equal(courseNow([a, b], p), undefined)
})

test('the sample fits together', () => {
  const keys = COURSES.flatMap(keysOf)
  assert.equal(new Set(keys).size, keys.length)
  assert.ok([...PROGRESS.done, ...PROGRESS.recent].every((k) => keys.includes(k)))
  const skills = childrenOf('').flatMap((id) => [id, ...childrenOf(id)]).map(nameOf)
  assert.ok(COURSES.every((c) => skills.includes(c.skill)))
})
