import assert from 'node:assert/strict'
import { test } from 'node:test'
import { initialState, parseState, type State } from '../../core/state.ts'
import { byKind, addItems, deleteItems, filesIn, kindOf, moveItems, pathOf, renameItem, sortItems, typeOf } from './rules.ts'

const day = '2026-12-29'
const file = (id: string, folder = '', size = 5) => ({ id, name: `${id}.png`, type: 'image/png', size, day, folder })
const folder = (id: string, inside = '') => ({ id, name: id, folder: inside, day })
/** A holds B, which holds C. */
const full: State = { ...initialState, folders: [folder('A'), folder('B', 'A'), folder('C', 'B'), folder('D')], files: [file('a'), file('b', 'A'), file('c', 'C')], trash: ['old'] }
const where = (s: State) => [...s.folders, ...s.files].map((i) => i.folder + i.id).join(' ')

test('only known kinds are shown, and nothing that could run scripts as a page', () => {
  const kind = (name: string) => kindOf(typeOf(name))
  assert.deepEqual(['a.PNG', 'b.svg', 'c.pdf', 'd.md', 'e.mp3', 'f.mp4'].map(kind), ['image', 'image', 'pdf', 'text', 'sound', 'video'])
  for (const name of ['a.html', 'a.htm', 'a.xhtml', 'a.xml', 'a.js', 'a.png.html', 'a.zip', 'png', 'none.', '', 'a.constructor']) assert.equal(kind(name), 'other', name)
  for (const type of ['text/html', 'image/x', 'application/xhtml+xml', '', 'constructor']) assert.equal(kindOf(type), 'other', type)
})

test('names are kept, trimmed, and never the same twice in a folder', () => {
  const name = (s: State, id: string) => [...s.folders, ...s.files].find((i) => i.id === id)!.name
  assert.equal(name(renameItem(full, 'a', ' New.png '), 'a'), 'New.png')
  assert.equal(renameItem(full, 'a', '  '), full)
  assert.equal(name(renameItem(full, 'A', 'd'), 'A'), 'd (2)')
  assert.equal(name(renameItem(full, 'A', 'a'), 'A'), 'a')
  const added = addItems(full, [{ ...file('x'), name: 'A.png' }, { ...file('y'), name: 'a.png' }, { ...file('z', 'A'), name: 'a.png' }])
  assert.deepEqual(['x', 'y', 'z'].map((id) => name(added, id)), ['A (2).png', 'a (3).png', 'a.png'])
  assert.equal(name(moveItems(added, new Set(['z']), ''), 'z'), 'a (4).png')
})

test('added folders keep what is in them, and what has no folder any more goes to the top', () => {
  const s = addItems(full, [folder('N', 'D'), folder('M', 'N'), file('n', 'M'), file('lost', 'gone')])
  assert.deepEqual(pathOf(s.folders, 'M').map((f) => f.id), ['D', 'N', 'M'])
  assert.equal(filesIn(s, new Set(['D']))[0].id, 'n')
  assert.equal(s.files.at(-1)!.folder, '')
})

test('things move with everything in them, but never into themselves', () => {
  assert.equal(where(moveItems(full, new Set(['B', 'a']), 'D')), 'A DB BC D Da Ab Cc')
  for (const to of ['A', 'B', 'C']) assert.equal(moveItems(full, new Set(['A']), to), full)
  assert.equal(where(moveItems(full, new Set(['A', 'a']), 'C')), 'A AB BC D Ca Ab Cc')
  assert.equal(moveItems(full, new Set(['a']), ''), full)
  assert.equal(moveItems(full, new Set(['a']), 'gone'), full)
})

test('deleting a folder takes everything in it, and only that goes in the trash', () => {
  const s = deleteItems(full, new Set(['B', 'a']))
  assert.equal(where(s), 'A D Ab')
  assert.deepEqual(s.trash, ['old', 'a', 'c', 'B', 'C'])
  // Undo goes back to the state before, which has to have everything still.
  assert.equal(where(full), 'A AB BC D a Ab Cc')
  assert.deepEqual(full.trash, ['old'])
})

test('folders come first, however it is sorted', () => {
  const items = [file('10', '', 3), file('9', '', 9), { ...file('x', '', 5), name: 'x.zip', type: '' }, folder('b'), folder('a')]
  const order = (by: 'name' | 'day' | 'kind' | 'size', down = false) => sortItems(items, { by, down }).map((i) => i.id).join(' ')
  assert.equal(order('name'), 'a b 9 10 x')
  assert.equal(order('name', true), 'b a x 10 9')
  assert.equal(order('size', true), 'a b 9 x 10')
  assert.equal(order('kind', true), 'a b x 9 10')
})

test('files are saved and read back, data from before them or before folders loads whole, and damaged ones are refused', () => {
  assert.deepEqual(parseState(JSON.stringify(full)), full)
  const { files, folders, trash, ...old } = { ...full, note: 'keep' }
  assert.deepEqual(parseState(JSON.stringify(old)), { ...old, files: [], folders: [], trash: [] })
  const { folder: _, ...flat } = file('a')
  assert.deepEqual(parseState(JSON.stringify({ ...old, files: [flat], trash })).files, [file('a')])
  // A listed file is never also up for removal.
  assert.deepEqual(parseState(JSON.stringify({ ...full, trash: ['a', 'old'] })).trash, ['old'])
  for (const bad of [{ files: 'x' }, { files: [null] }, { files: [{ ...file('a'), size: 'big' }] }, { files: [file('')] }, { folders: [null] }, { folders: 'x' }, { folders: [{ id: 'a' }] }, { trash: 'x' }, { trash: [1] }])
    assert.throws(() => parseState(JSON.stringify({ ...full, ...bad })), JSON.stringify(bad))
})

test('a missing or looping folder brings its contents to the top', () => {
  const load = (folders: unknown[]) => {
    const s = parseState(JSON.stringify({ ...full, folders }))
    assert.deepEqual([s.files.length, s.folders.length], [3, folders.length])
    for (const f of s.folders) assert.ok(!pathOf(s.folders, f.id)[0].folder)
    return where(s)
  }
  assert.equal(load([folder('B', 'A'), folder('C', 'B')]), 'B BC a b Cc')
  assert.equal(load([folder('A', 'A')]), 'A a Ab c')
  load([folder('A', 'C'), folder('B', 'A'), folder('C', 'B')])
  load([folder('D', 'A'), folder('A', 'B'), folder('B', 'A')])
  load([{ ...folder('A'), folder: 7 }])
})

test('files by kind, the largest kind first', () => {
  const f = (name: string, type: string, size: number) => ({ id: name, name, folder: '', day: '2026-12-29', type, size })
  assert.deepEqual(byKind([f('a', 'application/pdf', 5), f('b', 'image/png', 4), f('c', 'image/jpeg', 3), f('d', '', 0)]), [{ kind: 'image', count: 2, size: 7 }, { kind: 'pdf', count: 1, size: 5 }, { kind: 'other', count: 1, size: 0 }])
})
