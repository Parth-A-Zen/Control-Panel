import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BLANK, aboutState, initialState, parseState, stateText, type State } from '../../core/state.ts'
import { goBack } from '../files/rules.ts'
import { addTask, cancelTask, deleteTask, editTask, isFinished, isInInbox, toggleTask } from '../tasks/rules.ts'
import { FIRST, addFirst, addNodeTask, addSkill, addStepTask, addTo, canMove, changeIn, changeList, changeSkill, deleteSkill, deletedSkill, dropFrom, editSkills, findSkills, historyOf, isLate, isWaiting, isWithin, kindsFor, kindsIn, levelAt, linesOf, linkTask, monthsOf, moveSkill, needsOf, parentOf, pathTo, putIn, readSkills, readyIn, saidOf, setKind, setLevel, stepSkill, tasksIn, tickTask, timelineOf, toggleId, toggleNeed, treeOf, unlinkTask, untouchedSince, usualIn, wayOn, withTasks, type Direction, type Kind, type Proof, type Skill, type Step } from './rules.ts'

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
  const about = (text: string) => aboutState({ ...initialState, skills: make(text) }).replace('0 tasks, 0 habits', '')
  assert.equal(about('a'), ', 1 branch')
  assert.equal(about('a b/a c/b'), ', 1 branch, 1 skill set, 1 skill')
  assert.equal(about('a b c/a d/a e/c f/e'), ', 2 branches, 2 skill sets, 2 skills')
  assert.equal(about(''), '')
})

test('the tree starts with branches, until it is changed', () => {
  assert.deepEqual(readSkills(FIRST), FIRST)
  const start = parseState(BLANK)
  assert.equal(start.skills, undefined, 'nothing is saved for it')
  const { id } = FIRST[0]
  assert.deepEqual(editSkills(start, (all) => deleteSkill(all, id), '2026-12-31').skills, FIRST.slice(1))
  assert.deepEqual(editSkills({ ...start, skills: [] }, (all) => all, '2026-12-31').skills, [], 'an emptied tree stays empty')
})

test('the branches it starts with can be added to a tree in use', () => {
  const own: Skill[] = [{ id: 'x', name: 'art', level: 0 }, { id: 'y', parent: 'x', name: 'Tech', level: 2 }]
  const all = addFirst(own)
  assert.deepEqual(all, [...own, ...FIRST.filter((s) => s.name !== 'Art')], 'what is there stays, and is not added twice')
  assert.equal(addFirst(all), all)
  assert.deepEqual(addFirst([]), FIRST)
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
  const linked = toggleId(toggleId(make('a'), 'a', 'courses', 'x'), 'a', 'courses', 'y')
  assert.deepEqual(linked, [{ id: 'a', name: 'A', level: 0, courses: ['x', 'y'] }])
  assert.deepEqual(toggleId(toggleId(linked, 'a', 'courses', 'x'), 'a', 'courses', 'y'), make('a'))
})

const levels = (text: string, of: Record<string, number>) => make(text).map((s) => ({ ...s, level: of[s.id] ?? 0 }))
const standing = (skills: Skill[], id: string) => {
  const { kind, count, part } = treeOf(skills).standing.get(id)!
  return [kind, count, part]
}

/** 'a:branch b:skill/a' says what each is. */
const kinds = (skills: Skill[]) => [...treeOf(skills).standing].map(([id, { kind }]) => `${id}:${kind}`).sort().join(' ')
const typed = (text: string) => text.split(' ').map((one) => {
  const [, id, kind, parent] = one.match(/^(\w+)(?::(\w+))?(?:\/(\w+))?$/)!
  return { id, ...(parent && { parent }), name: id.toUpperCase(), ...(kind && { kind }), level: 0 } as Skill
})

test('one without a kind is what is usual in its place, and loading does not write that down', () => {
  const all = make('a b/a c/b d/c z')
  assert.equal(kinds(all), 'a:branch b:set c:skill d:skill z:branch')
  assert.deepEqual(readSkills(all), all)
})

test('a branch holds all three, a set no branch, and a skill only skills', () => {
  assert.deepEqual([undefined, 'branch', 'set', 'skill'].map((k) => kindsIn(k as Kind)), [['branch', 'set', 'skill'], ['branch', 'set', 'skill'], ['set', 'skill'], ['skill']])
  assert.deepEqual([undefined, 'branch', 'set', 'skill'].map((k) => usualIn(k as Kind)), ['branch', 'set', 'skill', 'skill'])
  const all = typed('a:branch b:branch/a c:skill/b d:set/a e:set/d f:skill/e s:skill t:set')
  assert.equal(kinds(all), 'a:branch b:branch c:skill d:set e:set f:skill s:skill t:set')
  assert.deepEqual(readSkills(all), all)
})

test('a kind that cannot be is repaired, and nothing is dropped', () => {
  assert.equal(shape(readSkills(typed('a:skill b:branch/a c:set/b d:tree/a e:set/gone'))), 'a b/a c/b d/a e')
  assert.equal(kinds(readSkills(typed('a:skill b:branch/a c:set/b d:tree/a e:set/gone'))), 'a:skill b:skill c:skill d:skill e:set')
  assert.equal(kinds(readSkills(typed('a:set b:branch/a c:set/b'))), 'a:set b:set c:set')
  for (const kind of ['tree', '', 5, null, {}]) assert.deepEqual(readSkills([{ ...make('a')[0], kind }]), make('a'))
  const read = readSkills(typed('a:skill b:branch/a c:branch/b'))
  assert.deepEqual(readSkills(read), read)
})

test('one is added as the kind that was chosen, or the largest that still fits', () => {
  const all = typed('a:branch b:set/a')
  assert.deepEqual(addSkill(all, { id: 'c', name: 'C', parent: 'a', kind: 'skill' }).at(-1), { id: 'c', parent: 'a', name: 'C', kind: 'skill', level: 0 })
  assert.equal(addSkill(all, { id: 'c', name: 'C', parent: 'b', kind: 'branch' }).at(-1)!.kind, 'set')
  assert.equal(addSkill(all, { id: 'c', name: 'C', parent: 'gone', kind: 'skill' }).at(-1)!.kind, 'skill')
})

test('all that moves stays what it is, also when that was never saved', () => {
  const all = make('a b/a c/b d/c z')
  const moved = moveSkill(all, 'b', 'z')
  assert.equal(kinds(moved), kinds(all))
  assert.deepEqual(moved.map((s) => s.kind), [undefined, 'skill', 'skill', undefined, 'set'], 'only what moved is written down')
  assert.equal(kinds(moveSkill(all, 'b', '')), kinds(all))
  assert.equal(kinds(moveSkill(all, 'c', '')), kinds(all))
  assert.equal(kinds(moveSkill(all, 'a', 'z')), kinds(all))
  for (const [id, to] of [['a', 'b'], ['z', 'b'], ['z', 'c'], ['b', 'd']]) assert.equal(moveSkill(all, id, to), all, `${id} is too large for ${to}`)
  const tree = treeOf(typed('a:branch b:set/a c:skill/b y:set x:skill'))
  assert.deepEqual(['', 'a', 'b', 'c', 'x', 'y', 'gone'].filter((to) => canMove(tree, 'y', to)), ['a', 'b'])
  assert.deepEqual(['', 'a', 'b', 'c', 'x', 'y'].filter((to) => canMove(tree, 'x', to)), ['a', 'b', 'c', 'y'])
})

test('a kind changes to one that fits what is around it and in it, and the rest stays', () => {
  const all = make('a b/a c/b d/c')
  const can = (id: string) => kindsFor(treeOf(all), id).join()
  assert.deepEqual(['a', 'b', 'c', 'd'].map(can), ['branch,set', 'branch,set,skill', 'set,skill', 'skill'])
  assert.equal(kinds(setKind(all, 'b', 'branch')), 'a:branch b:branch c:skill d:skill')
  assert.equal(kinds(setKind(all, 'b', 'skill')), 'a:branch b:skill c:skill d:skill')
  assert.equal(kinds(setKind(all, 'a', 'set')), 'a:set b:set c:skill d:skill')
  for (const [id, kind] of [['a', 'skill'], ['c', 'branch'], ['d', 'set'], ['b', 'set'], ['gone', 'skill']] as const) assert.equal(setKind(all, id, kind), all)
  const one: Skill = { id: 'a', name: 'A', level: 3, note: 'n', courses: ['x'] }
  assert.deepEqual(setKind(setKind([one], 'a', 'set'), 'a', 'skill'), [{ ...one, kind: 'skill' }])
})

test('a set is as far as all the skills in it, at any depth, and a branch only counts them', () => {
  const all = levels('a b/a c/b d/c e/b f/a', { c: 5, d: 1, e: 0 })
  assert.deepEqual(standing(all, 'b'), ['set', 3, 6 / 15])
  assert.deepEqual(standing(all, 'a'), ['branch', 3, 0])
  assert.deepEqual(standing(all, 'c'), ['skill', 2, 1], 'a skill keeps its own level')
  assert.deepEqual(standing(all, 'f'), ['set', 0, 0], 'nothing in it')
  assert.deepEqual(standing(levels('a b/a c/b d/b', { c: 5, d: 5 }), 'b'), ['set', 2, 1])
})

test('a level left on a branch or a set counts for nothing, and comes back where it is a skill', () => {
  const all = levels('a b/a c/b z y/z', { a: 5, b: 4, c: 2 })
  assert.deepEqual(standing(all, 'a'), ['branch', 1, 0])
  assert.deepEqual(standing(all, 'z'), ['branch', 0, 0])
  assert.deepEqual(readSkills(all), all)
  const now = setKind(all, 'b', 'skill')
  assert.deepEqual(standing(now, 'b'), ['skill', 2, 0.8])
  assert.deepEqual(standing(now, 'a'), ['branch', 2, 0])
})

test('a set counts the skills of the sets in it too, and a branch in a branch only counts', () => {
  const all = typed('a:branch b:branch/a c:skill/b d:set/a e:set/d f:skill/e g:skill/d').map((s) => ({ ...s, level: { f: 5, g: 1 }[s.id] ?? 0 }))
  assert.deepEqual(['a', 'b', 'd', 'e'].map((id) => standing(all, id)), [['branch', 3, 0], ['branch', 1, 0], ['set', 2, 0.6], ['set', 1, 1]])
})

test('courses never change how far anything is', () => {
  const all = levels('a b/a c/b', { c: 2 })
  const linked = ['a', 'b', 'c'].reduce((skills, id) => toggleId(skills, id, 'courses', 'x'), all)
  assert.deepEqual([...treeOf(linked).standing], [...treeOf(all).standing])
})

test('how far something is, in words', () => {
  const tree = treeOf(levels('a b/a c/b d/b e z', { c: 5, d: 4 }))
  const said = (id: string) => saidOf(tree, id)
  assert.deepEqual(['a', 'b', 'c', 'e'].map(said), ['branch, 2 skills', 'skill set, 2 skills, 90%', 'skill, level 5 of 5', 'branch'])
  assert.equal(saidOf(treeOf(make('a b/a c/b')), 'c'), 'skill, not started')
  assert.equal(saidOf(treeOf(levels('a b/a c/b', { c: 1 })), 'a'), 'branch, 1 skill')
})

test('progress is worked out for a very deep tree too', () => {
  const chain = Array.from({ length: 20000 }, (_, i) => ({ id: `s${i}`, ...(i && { parent: `s${i - 1}` }), name: 'x', level: 5 }))
  assert.deepEqual(standing(chain, 's1'), ['set', 19998, 1])
})

test('a skill can need others, never itself or in a circle, and waits until they are learned', () => {
  const start = make('t s/t a/s b/s c/s d/s')
  const need = (skills: Skill[], pairs: string) => pairs.split(' ').reduce((all, [id, other]) => toggleNeed(all, id, other), skills)
  const needs = (skills: Skill[]) => skills.filter((s) => s.needs).map((s) => s.id + s.needs!.join('')).join(' ')
  const skills = need(start, 'ba cb')
  assert.equal(needs(skills), 'ba cb')
  for (const [id, other] of ['aa', 'ab', 'ac', 'as', 'sa', 'ax', 'xa']) assert.equal(toggleNeed(skills, id, other), skills, id + other)
  assert.deepEqual(need(skills, 'ba cb'), start, 'taken away again')

  const ids = (list: Skill[]) => list.map((s) => s.id).join('')
  const about = (list: Skill[], tree = treeOf(list)) => [ids(readyIn(tree, list)), ids(list.filter((s) => isWaiting(tree, s)))]
  assert.deepEqual(about(skills), ['ad', 'bc'])
  assert.deepEqual(about(changeSkill(skills, 'a', { level: 2 })), ['d', 'bc'])
  assert.deepEqual(about(changeSkill(skills, 'a', { level: 3 })), ['bd', 'c'])
  assert.deepEqual(about(changeSkill(skills, 'a', { steps: [{ id: 'x', name: 'X', done: true }] })), ['bd', 'c'])
  assert.deepEqual(about(changeSkill(skills, 'b', { level: 1 })), ['ad', 'c'], 'nothing is locked')
  assert.match(saidOf(treeOf(skills), 'b'), /not started, learn A first$/)
  assert.deepEqual(ids(needsOf(treeOf(setKind(skills, 'a', 'set')), 'b')), '', 'a set is not learned')

  assert.equal(needs(deleteSkill(skills, 'a')), 'cb')
  assert.equal(needs(moveSkill(skills, 'b', 't')), 'cb ba')
  const read = (...list: unknown[]) => needs(readSkills(start.map((s, i) => ({ ...s, needs: list[i - 2] }))))
  assert.equal(read(['b'], ['c', 'c', 5, null, 'gone', 'b'], ['a', 'd']), 'ab bc cd')
  assert.equal(read('b', 7, {}), '')
  assert.deepEqual(readSkills(skills), skills)
})

test('proof is read one by one, and keeps its name when its file is gone', () => {
  const proof: Proof[] = [{ id: 'l', name: 'Site', day: '2026-03-01', url: 'https://example.com/' }, { id: 'f', name: 'Plan.pdf', file: 'gone' }]
  const read = (list: unknown) => readSkills([{ id: 'a', name: 'A', proof: list }])[0].proof
  assert.deepEqual(read(proof), proof)
  assert.deepEqual([read([]), read('x'), read([null, 4, {}, { day: '2026-03-01' }])?.length], [undefined, undefined, 1])
  assert.deepEqual(read([{ id: 'l', url: 'a.com', day: 'soon' }, { id: 'l', name: 'B', poster: 'p' }]), [{ id: 'l', url: 'a.com', name: '' }, { id: 'l-', name: 'B', poster: 'p' }])
})

test('each day keeps one change of level, and growth is counted by month', () => {
  const set = (skills: Skill[], level: number, day: string) => setLevel(skills, 'a', level, day)
  let skills = set(set(make('a'), 1, '2026-01-30'), 3, '2026-01-30')
  assert.deepEqual(skills[0].levels, [{ day: '2026-01-30', from: 0, to: 3 }])
  skills = set(skills, 2, '2026-03-02')
  assert.deepEqual(skills[0].levels!.map((l) => l.to), [3, 2])
  assert.deepEqual(set(skills, 3, '2026-03-02')[0].levels!.length, 1, 'back where the day began')
  assert.deepEqual(set(set(make('a'), 1, '2026-01-30'), 0, '2026-01-30'), make('a'))
  assert.deepEqual(readSkills(skills), skills)
  assert.deepEqual(readSkills([{ id: 'a', levels: [{ day: '2026-03-02', from: 1, to: 2 }, null, { day: 'x', from: 1, to: 2 }, { day: '2026-03-03', from: 1, to: 9 }, { day: '2026-01-02', from: 0, to: 1 }] }])[0].levels!.map((l) => l.day), ['2026-01-02', '2026-03-02'])
  assert.equal(readSkills([{ id: 'a', levels: 'x' }])[0].levels, undefined)

  const all = { ...skills[0], steps: [{ id: 's', name: 'S', done: '2026-03-05' }, { id: 'u', name: 'U', done: true as const }], proof: [{ id: 'p', name: 'P', day: '2025-12-31' }] }
  assert.deepEqual(historyOf(all).map((e) => e.day), ['2026-03-05', '2026-03-02', '2026-01-30', '2025-12-31'])
  assert.deepEqual(monthsOf(historyOf(all), '2026-03-20').map((m) => [m.month, m.levels, m.steps, m.proof].join(' ')), ['2026-03 -1 1 0', '2026-02 0 0 0', '2026-01 3 0 0', '2025-12 0 0 1'])
  assert.equal(monthsOf([{ day: '2020-01-01', levels: 1 }], '2026-03-20').length, 12)

  assert.deepEqual(['2026-06-02', '2026-06-03'].map((day) => untouchedSince(all, day)), [undefined, '2026-03-05'])
  assert.equal(untouchedSince({ ...make('a')[0], level: 3 }, '2026-06-03'), undefined, 'no day is known')
  assert.equal(untouchedSince({ ...all, level: 0 }, '2026-06-03'), undefined)
})

test('a skill is found by its name or note, with all the words, and names come first', () => {
  const all = make('a b c d').map((s, i) => ({ ...s, name: ['Cooking', 'Éclairs', 'French', 'French sauces'][i], ...(i === 0 && { note: 'French\nsauces too' }) }))
  const found = (query: string) => findSkills(all, query).map((s) => s.id).join('')
  assert.deepEqual(['', '  ', 'french', 'SAUCES french', 'eclair', 'too', 'nothing'].map(found), ['', '', 'cda', 'da', 'b', 'a', ''])
})

test('a skill knows what it is inside of', () => {
  const tree = treeOf(make('a b/a c/b d'))
  assert.deepEqual(pathTo(tree, 'c'), ['a', 'b', 'c'])
  assert.deepEqual(pathTo(tree, ''), [])
  assert.equal(parentOf(tree, 'a'), '')
  assert.ok(isWithin(tree, 'c', 'a') && isWithin(tree, 'c', 'c') && isWithin(tree, 'c', ''))
  assert.ok(!isWithin(tree, 'a', 'c') && !isWithin(tree, 'd', 'a'))
})

const steps = (text: string) => text.split(' ').map((one) => ({ id: one.replace('!', ''), name: one.replace('!', '').toUpperCase(), ...(one.endsWith('!') && { done: true as const }) }))
const FULL: Skill = {
  id: 'c', parent: 'b', name: 'C', level: 4, note: 'n', courses: ['x'], difficulty: 'hard', start: '2026-01-01', finish: '2026-02-01',
  links: [{ id: 'l1', name: 'Docs', url: 'https://example.com/' }],
  steps: [{ id: 's1', name: 'Read', done: '2026-01-07', day: '2026-01-05' }, { id: 's2', name: 'Write' }],
}

test('all that a skill can have is read as it is, and is not there until it is used', () => {
  const all = [...make('a b/a'), FULL]
  assert.deepEqual(readSkills(all), all)
  const text = stateText({ ...initialState, skills: all })
  assert.equal(stateText(parseState(text)), text)
  assert.deepEqual(Object.keys(addSkill([], { id: 'a', name: 'A' })[0]), ['id', 'name', 'level'])
})

test('each damaged detail is repaired by itself, and the skill stays', () => {
  const read = (more: object) => {
    const [first] = readSkills([{ id: 'a', name: 'A', level: 2, ...more }])
    assert.deepEqual(readSkills([first]), [first], 'the same the next time')
    const { id, name, level, ...rest } = first
    assert.deepEqual([id, name, level], ['a', 'A', 2])
    return rest
  }
  for (const difficulty of ['', 'Hard', 5, null, {}]) assert.deepEqual(read({ difficulty }), {})
  assert.deepEqual(read({ start: '2026-02-30', finish: '2026-02-01' }), { finish: '2026-02-01' })
  assert.deepEqual(read({ start: 5, finish: null }), {})
  for (const broken of [null, 5, {}, [], [null]]) assert.deepEqual(read({ steps: broken, links: broken }), {})
  assert.deepEqual(read({ steps: [null, 'Read', { name: { a: 1 }, done: 'yes' }, { id: 's', name: 'X', day: 'soon', done: false, later: 1 }, { id: 's', name: 'Y', day: '2026-01-01' }, [1]] }).steps, [
    { id: 'a-step-1', name: 'Read' },
    { id: 'a-step-2', name: 'Untitled', done: true },
    { id: 's', name: 'X', later: 1 },
    { id: 's-', name: 'Y', day: '2026-01-01' },
  ])
  assert.deepEqual(read({ links: ['https://a.example/', { name: '', url: '' }, { name: 'Only a name', url: [] }, { id: 'l', name: 5, url: 'javascript:alert(1)' }] }).links, [
    { id: 'a-link-1', name: '', url: 'https://a.example/' },
    { id: 'a-link-2', name: 'Only a name', url: '' },
    { id: 'l', name: '5', url: 'javascript:alert(1)' },
  ], 'it is checked again where it opens')
  const [one, two] = readSkills([{ id: 'a', steps: [{ id: 's', name: 'X' }] }, { id: 'b', steps: [{ id: 's', name: 'X' }] }])
  assert.notEqual(one.steps![0].id, two.steps![0].id, 'a step can be found by its id alone')
})

test('with a path, a skill is as far as its steps, and its level is a thing of its own', () => {
  const all = [...make('a b/a'), { ...FULL, steps: steps('p! q r') }, { id: 'd', parent: 'b', name: 'D', level: 5 }]
  assert.deepEqual(standing(all, 'c'), ['skill', 1, 1 / 3])
  assert.equal(saidOf(treeOf(all), 'c'), 'skill, level 4 of 5, 33% complete')
  assert.equal(saidOf(treeOf(all), 'b'), 'skill set, 2 skills, 66%')
  const none = ['p', 'q', 'r'].reduce((skills, id) => changeList(skills, 'c', 'steps', (list) => dropFrom(list, id)), all)
  assert.ok(!('steps' in none[2]))
  assert.equal(saidOf(treeOf(none), 'c'), 'skill, level 4 of 5')
  assert.equal(saidOf(treeOf([...make('a b/a'), { ...FULL, level: 0, steps: steps('p q') }]), 'c'), 'skill, 0% complete')
})

test('an average is exact: all done is all, and no percent is lost in adding', () => {
  const of = (...parts: string[]) => [...make('a b/a'), ...parts.map((text, i) => ({ id: `c${i}`, parent: 'b', name: 'C', level: 0, steps: steps(text) }))]
  assert.deepEqual(standing(of(...Array(49).fill('x! y! z!')), 'b'), ['set', 49, 1])
  assert.deepEqual(standing(of('x! y z', 'x! y z', 'x! y z'), 'b').slice(1), [3, 1 / 3])
  for (let done = 0; done <= 10; done++) {
    const tree = treeOf(levels('a b/a c/b d/b', { c: Math.min(done, 5), d: Math.max(0, done - 5) }))
    assert.equal(saidOf(tree, 'b'), `skill set, 2 skills, ${done * 10}%`)
  }
  assert.equal(saidOf(treeOf(of('x! y! z', 'x! y! z!')), 'b'), 'skill set, 2 skills, 83%')
})

test('steps and links are added, changed, moved and deleted, each by its id', () => {
  const path = (list: { id: string }[]) => list.map((s) => s.id).join('')
  const all = ['p', 'q', 'r'].map((id): Step => ({ id, name: id }))
  assert.equal(path(all.reduce<Step[]>(addTo, [])), 'pqr')
  assert.equal(addTo(all, { id: 'q', name: 'again' }), all, 'once')
  assert.deepEqual(changeIn(all, 'q', { done: '2026-01-02', day: '2026-01-01' })[1], { id: 'q', name: 'q', done: '2026-01-02', day: '2026-01-01' })
  assert.deepEqual(changeIn(changeIn(all, 'q', { done: '2026-01-02' }), 'q', { done: undefined }), all)
  assert.deepEqual(changeIn(all, 'gone', { name: 'x' }), all)
  for (const [id, before, is] of [['r', 'p', 'rpq'], ['p', 'r', 'qpr'], ['p', null, 'qrp'], ['q', 'q', 'pqr'], ['gone', 'p', 'pqr'], ['p', 'gone', 'qrp']] as const) assert.equal(path(putIn(all, id, before)), is, `${id} before ${before}`)
  const link = { id: 'l', name: 'Docs', url: 'https://example.com/' }
  const linked = changeList(make('a b'), 'a', 'links', (list) => addTo(list, link))
  assert.deepEqual(linked, [{ ...make('a')[0], links: [link] }, make('a b')[1]])
  assert.deepEqual(changeList(linked, 'a', 'links', (list) => dropFrom(list, 'l')), make('a b'), 'nothing is left behind')
})

test('moving and deleting take all of it along, hidden where it is no skill', () => {
  const all = [...make('a b/a z'), FULL]
  const top = moveSkill(all, 'c', '')
  const { parent: _, ...rest } = FULL
  assert.deepEqual(top.at(-1), { ...rest, kind: 'skill' })
  const set = setKind(top, 'c', 'set')
  assert.deepEqual(standing(set, 'c'), ['set', 0, 0])
  assert.deepEqual(readSkills(set), set)
  assert.deepEqual(moveSkill(setKind(set, 'c', 'skill'), 'c', 'b').at(-1), { ...FULL, kind: 'skill' })
  assert.deepEqual(readSkills(top), top)
  const before = { ...initialState, skills: all }
  assert.deepEqual(goBack({ ...before, skills: deleteSkill(all, 'a') }, before), before)
})

test('a step is late from the day after, until it is done', () => {
  const late = (more: object) => isLate({ id: 's', name: 'S', ...more }, '2026-01-10')
  assert.deepEqual([late({}), late({ day: '2026-01-10' }), late({ day: '2026-01-09' }), late({ day: '2026-01-09', done: true })], [false, false, true, false])
})

test('the timeline is made of the plan and today, in order', () => {
  const line = (more: object, today = '2026-01-10') => timelineOf({ id: 'a', name: 'A', level: 0, ...more }, today).map(({ what, day, name, gap }) => `${name ?? what} ${day.slice(5)} ${Math.round(gap * 100)}`)
  assert.deepEqual(line({}), [])
  assert.deepEqual(line({ start: '2026-01-01' }), [], 'one day is no line')
  assert.deepEqual(line({ start: '2026-01-01', finish: '2026-01-01', steps: [{ id: 's', name: 'S', day: '2026-01-01' }] }), [])
  assert.deepEqual(line({ start: '2026-01-01', finish: '2026-01-21', steps: [{ id: 'q', name: 'Q', day: '2026-01-21' }, { id: 'p', name: 'P', day: '2026-01-06' }, { id: 'r', name: 'R' }, { id: 't', name: 'T', day: '2026-01-06' }] }), ['start 01-01 0', 'P 01-06 25', 'T 01-06 0', 'today 01-10 20', 'Q 01-21 55', 'finish 01-21 0'])
  assert.deepEqual(line({ steps: [{ id: 'p', name: 'P', day: '2026-01-12' }, { id: 'q', name: 'Q', day: '2026-01-20' }] }), ['today 01-10 0', 'P 01-12 20', 'Q 01-20 80'])
  assert.deepEqual(line({ start: '2026-01-12', finish: '2026-01-10' }), ['today 01-10 0', 'finish 01-10 0', 'start 01-12 100'], 'the wrong way round')
})

const WAYS: Direction[] = [
  { id: 'w1', name: 'Build real robots', steps: [{ id: 'm1', name: 'First robot', done: '2026-01-11', day: '2026-01-05' }, { id: 'm2', name: 'ROS basics', day: '2026-02-20' }, { id: 'm3', name: 'Arm' }] },
  { id: 'w2', name: 'Teach' },
  { id: 'w3', name: 'Write', steps: [{ id: 'm4', name: 'Blog', done: '2026-01-21' }, { id: 'm5', name: 'Older', done: '2026-01-01' }, { id: 'm6', name: 'Some day', done: true }] },
]

test('a step in Tasks has the tick and the day of its task, whichever side changes them', () => {
  const day = '2026-03-10'
  const start: State = { ...initialState, skills: [...make('a b/a'), { ...FULL, steps: [{ id: 's', name: 'Read', day: '2026-03-12' }, { id: 'u', name: 'Write' }] }] }
  const step = (state: State, id = 's') => withTasks(state.skills!, state.tasks)[2]?.steps!.find((s) => s.id === id)
  const both = (state: State) => [step(state)?.done, step(state)?.day, state.tasks[0]?.done, state.tasks[0]?.day]
  const on = (state: State, fields: Partial<Step>, id = 's') => editSkills(state, (all) => changeList(all, 'c', 'steps', (list) => changeIn(list, id, fields)), day)

  const added = addStepTask(start, 'c', 's', 't')
  const { title, notes, book } = added.tasks[0]
  assert.deepEqual([title, notes, book, ...both(added)], ['Read', 'Skill: C', 'first', undefined, '2026-03-12', null, '2026-03-12'])
  assert.equal(addStepTask(added, 'c', 's', 't2'), added, 'only once')
  assert.equal(isInInbox(addStepTask(start, 'c', 'u', 't').tasks[0]), true)
  assert.deepEqual(goBack(added, start), start, 'undo takes back both')
  assert.deepEqual(parseState(stateText(added)), added)

  assert.deepEqual(both(on(added, { done: day })), [day, '2026-03-12', day, '2026-03-12'])
  assert.deepEqual(both(on(on(added, { done: day }), { done: undefined })), both(added))
  assert.deepEqual(both(on(added, { day: '2026-03-20' })), [undefined, '2026-03-20', null, '2026-03-20'])
  assert.deepEqual(both(on(added, { day: undefined })), [undefined, undefined, null, ''])
  assert.deepEqual(both(toggleTask(added, 't', day)), [day, '2026-03-12', day, '2026-03-12'])
  assert.deepEqual(both(editTask(added, 't', { day: '' })), [undefined, undefined, null, ''])
  assert.deepEqual(on(added, { done: day }, 'u').tasks, added.tasks, 'another step changes no task')

  const cancelled = cancelTask(added, 't', day)
  assert.deepEqual(both(cancelled).slice(0, 1), [undefined], 'cancelled is not done')
  assert.equal(isFinished(on(cancelled, { done: day }).tasks[0]), true)
  const again = on(editTask(added, 't', { repeat: { kind: 'day' } }), { done: day })
  assert.deepEqual([step(again)?.done, again.tasks.length], [day, 2], 'the next one of a task that repeats is not the step')

  const seen = editSkills(toggleTask(added, 't', day), (all) => all, day)
  const alone = deleteTask(seen, 't')
  assert.equal(step(alone)?.done, day, 'without its task it keeps what it had')
  assert.equal(addStepTask(deleteTask(added, 't'), 'c', 's', 't2').tasks.length, 1, 'and can be added again')
  for (const how of [(all: Skill[]) => deleteSkill(all, 'c'), (all: Skill[]) => changeList(all, 'c', 'steps', (list) => dropFrom(list, 's'))]) assert.deepEqual(editSkills(added, how, day).tasks, added.tasks, 'a task outlives its step')
  assert.equal(withTasks(added.skills!, added.tasks), added.skills, 'nothing is made anew when nothing differs')
})

test('a direction says what was reached last and what is next', () => {
  assert.deepEqual(WAYS.map(wayOn).map(({ reached, next }) => [reached?.name, next?.name]), [['First robot', 'ROS basics'], [undefined, undefined], ['Blog', undefined]])
})

test('directions share their days, and what was reached stands on the day it was', () => {
  const { today, lines } = linesOf(WAYS, '2026-01-31')!
  assert.equal(today, 0.6)
  assert.deepEqual(lines.map((line) => line.map((m) => `${m.step.name} ${m.at}`)), [['First robot 0.2', 'ROS basics 1'], [], ['Blog 0.4', 'Older 0']])
  assert.equal(linesOf([], '2026-01-31'), undefined)
  assert.equal(linesOf([{ id: 'a', name: 'A', steps: [{ id: 'b', name: 'B', day: '2026-01-31' }] }], '2026-01-31'), undefined)
})

test('directions are kept as they are, hidden on another type, repaired one by one, and change no progress', () => {
  const all: Skill[] = [{ ...make('a')[0], directions: WAYS }, ...make('z b/a c/b')]
  assert.deepEqual(readSkills(all), all)
  assert.deepEqual(standing(all, 'a'), standing(make('a z b/a c/b'), 'a'))
  assert.equal(saidOf(treeOf(all), 'a'), 'branch, 1 skill')
  assert.deepEqual(setKind(setKind(all, 'a', 'set'), 'a', 'branch').find((s) => s.id === 'a'), { ...all[0], kind: 'branch' })
  assert.deepEqual(moveSkill(all, 'a', 'z').find((s) => s.id === 'a')!.directions, WAYS)
  const [read] = readSkills([{ id: 'a', name: 'A', directions: [null, 'Teach', { id: 'w', name: 5, steps: ['One', { name: 'Two', done: 'x', day: 'y' }] }, { id: 'w', steps: 7 }] }])
  assert.deepEqual(read.directions, [
    { id: 'a-direction-1', name: 'Teach' },
    { id: 'w', name: '5', steps: [{ id: 'w-step-1', name: 'One' }, { id: 'w-step-2', name: 'Two', done: true }] },
    { id: 'w-', name: 'Untitled' },
  ])
  for (const broken of [null, 5, {}, [], 'x']) assert.deepEqual(readSkills([{ ...make('a')[0], directions: broken }]), make('a'))
})

test('300 skills with 20 steps each are read and counted fast', () => {
  const all: Skill[] = [...make('a b/a'), ...Array.from({ length: 300 }, (_, i): Skill => ({ id: `k${i}`, parent: 'b', name: 'K', level: 0, steps: Array.from({ length: 20 }, (_, n) => ({ id: `k${i}s${n}`, name: 'Step', ...(n % 2 && { done: true as const }) })) }))]
  assert.deepEqual(readSkills(all), all)
  assert.deepEqual(standing(all, 'b'), ['set', 300, 0.5])
  // The work of this process alone, and the best of a few runs, as other work on the computer slows all of them.
  const time = () => {
    const from = process.cpuUsage()
    treeOf(readSkills(all))
    return process.cpuUsage(from).user / 1000
  }
  assert.ok(Math.min(...Array.from({ length: 5 }, time)) < 250)
})

/** What `tasksIn` finds, as ids: its own open ones, its closed ones, and those further in with what they belong to. */
const found = (state: State, id: string, today = '2026-03-10') => {
  const { open, closed, inside } = tasksIn(treeOf(state.skills!), state.tasks, id, today)
  return [open.map((t) => t.id).join(' '), closed.map((t) => t.id).join(' '), inside.map(({ task, skill }) => `${task.id}/${skill.id}`).join(' ')]
}
const withTasksOf = (skills: Skill[], ...tasks: [string, string?][]) => tasks.reduce((state, [id, day = '']) => addTask(state, { id, title: id, day, time: '' }), { ...initialState, tasks: [], skills } as State)

test('tasks and files are kept as they are, on all three types, and damaged ones cost nothing else', () => {
  const all: Skill[] = make('a b/a c/b').map((s) => ({ ...s, tasks: ['t', 'gone'], files: ['f', 'gone'] }))
  assert.deepEqual(readSkills(all), all)
  const state = { ...initialState, skills: all }
  assert.equal(stateText(parseState(stateText(state))), stateText(state))
  assert.deepEqual(readSkills([{ ...make('a')[0], tasks: ['t', 5, null, '', 't', { id: 'x' }], files: [[], 'f'] }]), [{ ...make('a')[0], tasks: ['t'], files: ['f'] }])
  for (const broken of [null, 5, {}, [], [7], 'x']) assert.deepEqual(readSkills([{ ...make('a')[0], tasks: broken, files: broken }]), make('a'))
})

test('a link to a task or a file is made and undone without a trace', () => {
  const all = make('a b/a')
  assert.deepEqual(linkTask(all, 'b', 't')[1], { ...all[1], tasks: ['t'] })
  assert.deepEqual(linkTask(linkTask(all, 'b', 't'), 'b', 't@2026-03-11')[1].tasks, ['t@2026-03-11'], 'one in a row of repeats stands for all')
  assert.deepEqual(unlinkTask(linkTask(all, 'b', 't'), 'b', 't@2026-03-11'), all)
  assert.deepEqual(toggleId(toggleId(all, 'a', 'files', 'f'), 'a', 'files', 'f'), all)
})

test('tasks show by day where they belong, and those further in name their place, each once', () => {
  const skills = [{ ...make('a')[0], tasks: ['t1', 't2', 't3', 'gone'] }, { ...make('b/a')[0], tasks: ['t1', 't4', 't5'] }, { ...make('c/b')[0], tasks: ['t4', 't6'] }]
  let state = withTasksOf(skills, ['t1'], ['t2', '2026-03-12'], ['t3', '2026-03-01'], ['t4'], ['t5', '2026-03-01'], ['t6', '2026-03-02'], ['other'])
  state = toggleTask(state, 't6', '2026-03-10')
  assert.deepEqual(found(state, 'a'), ['t3 t2 t1', '', 't5/b t4/b'])
  assert.deepEqual(found(state, 'c'), ['t4', 't6', ''])
  assert.deepEqual(found(deleteTask(state, 't2'), 'a')[0], 't3 t1', 'a deleted one is not shown')
  assert.deepEqual(found({ ...state, skills: deleteSkill(skills, 'b') }, 'a')[2], '')
  assert.equal(editSkills(state, (all) => deleteSkill(all, 'a'), '2026-03-10').tasks.length, 7, 'tasks outlive what they belonged to')
})

test('tasks of steps belong to their skill, once, and let go of both ways', () => {
  const day = '2026-03-10'
  const start = { ...withTasksOf([...make('a b/a'), { ...make('c/b')[0], steps: [{ id: 's', name: 'Read' }] }]) }
  const added = addStepTask(start, 'c', 's', 't')
  const twice = editSkills(added, (all) => linkTask(all, 'c', 't'), day)
  assert.deepEqual(found(twice, 'c'), ['t', '', ''])
  assert.deepEqual(found(twice, 'a')[2], 't/c')
  const off = editSkills(twice, (all) => unlinkTask(all, 'c', 't'), day)
  assert.deepEqual([found(off, 'c')[0], off.tasks.length, off.skills![2]], ['', 1, start.skills![2]])
  assert.deepEqual(found({ ...added, skills: setKind(added.skills!, 'c', 'set') }, 'c')[0], '', 'what waits on another type is not shown')
  const ticked = tickTask(added, 't', day)
  assert.equal(ticked.skills![2].steps![0].done, day, 'the step is saved with it, so that an undo takes back both')
  assert.equal(withTasks(ticked.skills!, ticked.tasks), ticked.skills)
})

test('a task is added to what is looked at, and the next of one that repeats belongs there too', () => {
  const day = '2026-03-10'
  const start = withTasksOf(make('a b/a'))
  const added = addNodeTask(start, 'b', { title: 'Practise', day, time: '17:00', area: '', repeat: { kind: 'day' } }, 't', day)
  assert.deepEqual([found(added, 'b')[0], found(added, 'a')[2]], ['t', 't/b'])
  const next = tickTask(added, 't', day)
  assert.deepEqual(found(next, 'b'), ['t@2026-03-11', 't', ''])
  assert.deepEqual(found(deleteTask(next, 't'), 'b'), ['t@2026-03-11', '', ''], 'also without the first one')
  assert.deepEqual(goBack(added, start), start)
  assert.equal(addNodeTask(start, 'b', { title: ' ', day: '', time: '', area: '' }, 't', day), start)
  assert.ok(addNodeTask({ ...start, skills: undefined }, 'tech', { title: 'X', day: '', time: '', area: '' }, 't', day).skills!.find((s) => s.id === 'tech')!.tasks, 'also on a branch it starts with')
})
