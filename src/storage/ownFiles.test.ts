import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import type { Disk } from './disk.ts'
import { browser, copyOwn, lookAfter, place, readOwn, settleOwn } from './ownFiles.ts'

/** A pretend folder on the computer, by path. */
function pretend(start: Record<string, string> = {}, refuse = '') {
  const files = new Map(Object.entries(start))
  const at = (path: string[]) => path.join('/')
  const read = async (path: string[]) => (files.has(at(path)) ? new File([files.get(at(path))!], path.at(-1)!, { lastModified: 5 }) : null)
  const disk = {
    read,
    write: async (path: string[], contents: Blob) => {
      if (at(path) === refuse) throw new DOMException('', 'QuotaExceededError')
      assert.ok(!files.has(at(path)), 'nothing is replaced')
      files.set(at(path), await contents.text())
      return (await read(path))!
    },
    makeFolder: async () => {},
    remove: async (path: string[]) => void files.delete(at(path)),
  } as unknown as Disk
  return { disk, all: () => Object.fromEntries(files) }
}
const kept = new Map<string, Blob>()
Object.assign(browser, {
  names: async () => [...kept.keys()],
  get: async (name: string) => kept.get(name),
  put: async (name: string, file: Blob) => kept.set(name, file),
  drop: async (name: string) => kept.delete(name),
  dropMade: async () => {},
})
const keep = (...names: string[]) => names.forEach((n) => kept.set(n, new Blob([`${n} here`])))
let names = { needed: [] as string[], gone: [] as string[] }
beforeEach(() => {
  kept.clear()
  names = { needed: [], gone: [] }
  place.disk = () => null
})

test('until a feature asks for it, nothing is touched', async () => {
  keep('a')
  const { disk, all } = pretend({ 'Pictures/a': 'theirs' })
  await settleOwn(disk)
  await copyOwn(disk, null)
  assert.deepEqual([all(), kept.size], [{ 'Pictures/a': 'theirs' }, 1])
})

test('what is needed moves to the folder, and what else is there stays as it is', async () => {
  await lookAfter({ folder: 'Pictures', names: () => names })
  keep('a', 'not listed')
  names.needed = ['a', 'elsewhere']
  const { disk, all } = pretend({ 'Pictures/mine.png': 'x', 'Files/a': 'y' })
  await settleOwn(disk)
  assert.deepEqual(all(), { 'Pictures/mine.png': 'x', 'Files/a': 'y', 'Pictures/a': 'a here' })
  assert.deepEqual([...kept.keys()], ['not listed'])
  place.disk = () => disk
  assert.equal((await readOwn('a'))!.changed, 5)
  assert.equal(await (await readOwn('not listed'))!.file.text(), 'not listed here')
  assert.equal(await readOwn('elsewhere'), null)
})

test('one that is refused stays in the browser, and the others go on', async () => {
  keep('full', 'b')
  names.needed = ['full', 'b']
  const { disk, all } = pretend({}, 'Pictures/full')
  await assert.rejects(settleOwn(disk), { name: 'QuotaExceededError' })
  assert.deepEqual(all(), { 'Pictures/b': 'b here' })
  assert.deepEqual([...kept.keys()], ['full'])
})

test('one that is there with other contents is not replaced, and none of the two is lost', async () => {
  keep('changed')
  names.needed = ['changed']
  const { disk, all } = pretend({ 'Pictures/changed': 'theirs' })
  await settleOwn(disk)
  assert.deepEqual([all(), kept.size], [{ 'Pictures/changed': 'theirs' }, 1])
})

test('only what can go is removed, there and here', async () => {
  keep('gone', 'b')
  names = { needed: ['b'], gone: ['gone', 'never there'] }
  const { disk, all } = pretend({ 'Pictures/gone': 'x', 'Pictures/other': 'y', 'Files/gone': 'z' })
  await settleOwn(disk)
  assert.deepEqual(all(), { 'Pictures/other': 'y', 'Files/gone': 'z', 'Pictures/b': 'b here' })
  assert.equal(kept.size, 0)
})

test('another folder gets a copy of everything, and the old one keeps its own', async () => {
  keep('new')
  names.needed = ['old', 'new', 'nowhere']
  const [from, to] = [pretend({ 'Pictures/old': 'o' }), pretend({ 'Pictures/mine.png': 'x' })]
  await copyOwn(to.disk, from.disk)
  assert.deepEqual(to.all(), { 'Pictures/mine.png': 'x', 'Pictures/old': 'o', 'Pictures/new': 'new here' })
  assert.deepEqual([from.all(), kept.size], [{ 'Pictures/old': 'o' }, 1])
})
