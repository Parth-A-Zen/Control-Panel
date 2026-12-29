import assert from 'node:assert/strict'
import { test } from 'node:test'
import { brief, findNotes, notesText, parseNotes, type Note } from './notes.ts'

const note = (id: string, text: string, changed = 0, pinned = false): Note => ({ id, text, changed, pinned })
const ids = (notes: Note[]) => notes.map((n) => n.id).join('')

test('pinned notes come first, then the last changed, and the list itself stays as it is', () => {
  const all = [note('a', 'x', 1), note('b', 'x', 3), note('c', 'x', 2, true)]
  assert.equal(ids(findNotes(all)), 'cba')
  assert.equal(ids(all), 'abc')
})

test('a search finds notes with all the words, in any order and in any capitals', () => {
  const all = [note('a', 'Buy milk\nand Oats', 3), note('b', 'milk', 2), note('c', 'ÉCOLE (a+b)', 1)]
  assert.equal(ids(findNotes(all, ' oat MILK ')), 'a')
  assert.equal(ids(findNotes(all, 'milk')), 'ab')
  assert.equal(ids(findNotes(all, 'école (a+')), 'c')
  assert.equal(ids(findNotes(all, 'tea')), '')
  assert.equal(ids(findNotes(all, '  ')), 'abc')
})

test('a note is called by its first line, with a piece of the rest', () => {
  assert.deepEqual(brief('\n  Shopping \n\n milk\n oats'), { title: 'Shopping', piece: 'milk oats', at: 11 })
  assert.deepEqual(brief(''), { title: '', piece: '', at: 0 })
  assert.deepEqual(brief(' \n '), { title: '', piece: '', at: 0 })
  const long = brief('word '.repeat(20000))
  assert.ok(long.title.length <= 200 && long.piece.length <= 120 && long.piece.startsWith('word'))
})

test('in a search the piece is from where a word is', () => {
  const text = `Title\n${'far away '.repeat(50)}the needle is here`
  assert.match(brief(text, 'NEEDLE').piece, /^….*\bthe needle is here$/)
  assert.ok(brief(text, 'needle').piece.length < 60)
  assert.match(brief(`T\nthe ${text}`, 'the needle').piece, /needle is here$/)
  assert.equal(brief(text, 'title').piece, brief(text).piece)
  assert.match(brief(`T\n${'a'.repeat(500)}needle`, 'needle').piece, /needle$/) // no space to start from
})

test('notes are saved and read back the same, without the empty ones, and damaged ones are refused', () => {
  const all = [note('a', 'a\n"b" 你好 <b>', 5, true), note('b-1_', 'x')]
  const text = notesText(all)
  assert.deepEqual(parseNotes(text), all)
  assert.equal(notesText(parseNotes(text)), text)
  assert.equal(notesText([...all, note('c', ' \n')]), text)
  assert.deepEqual(parseNotes(notesText([])), [])
  assert.equal(parseNotes(JSON.stringify({ notes: [note('a', 'a\r\nb\rc')] }))[0].text, 'a\nb\nc')
  const one = all[1]
  for (const bad of [[null], ['x'], [{ ...one, id: '' }], [{ ...one, id: 'a b' }], [{ ...one, text: 5 }], [{ ...one, text: undefined }], [{ ...one, changed: null }], [{ ...one, changed: 1e300 }], [{ ...one, pinned: 'no' }], [one, one]])
    assert.throws(() => parseNotes(JSON.stringify({ notes: bad })), JSON.stringify(bad))
  for (const bad of ['', '{', 'null', '[]', '{}', '{"notes": {}}']) assert.throws(() => parseNotes(bad), bad)
})
