import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BLANK, stateText, initialState, parseState, type State } from '../core/state.ts'
import { addItems, deleteItems, goBack, renameItem, safeName, type Item, type StoredFile } from '../features/files/rules.ts'
import { applyStep, backupName, compare, isTrash, mergeItems, oldBackups, placeOf, plan, sameItems, stamp, whose, type Found, type Trashed } from './folder.ts'

const day = '2026-12-29'
const at = +new Date(2026, 11, 29, 12)
const file = (id: string, folder = '', name = `${id}.txt`, size = 5): StoredFile => ({ id, name, folder, day, type: name.endsWith('.txt') ? 'text/plain' : '', size, changed: at })
const dir = (id: string, folder = '', name = id): Item => ({ id, name, folder, day })
/** The paths of a list, as the disk would have them. */
const paths = (items: Item[]) => {
  const now = new Map(items.map((i) => [i.id, i]))
  return items.map((i) => placeOf(now, i).join('/')).sort()
}
const found = (items: Item[]): Found[] => {
  const now = new Map(items.map((i) => [i.id, i]))
  return items.map((i) => ({ path: placeOf(now, i), size: i.size, changed: (i as StoredFile).changed })).sort((a, b) => a.path.length - b.path.length)
}
const see = (before: Item[], mine: Item[], disk: Item[], waiting: string[] = []) => {
  let n = 0
  return compare(before, mine, found(disk), new Set(waiting), new Set(before.filter((b) => !mine.some((m) => m.id === b.id)).map((b) => b.id)), day, () => `new${n++}`)
}
/** Does the steps on a pretend disk, which refuses what a real one would. */
function act(disk: Item[], wanted: Item[], trashed: Trashed = {}) {
  const now = new Map(disk.map((i) => [i.id, i]))
  const steps = plan(disk, wanted, trashed)
  for (const s of steps) {
    if (s.do !== 'trash') {
      assert.ok(!s.item.folder || now.has(s.item.folder), 'its folder is there')
      for (let up = now.get(s.item.folder); up; up = now.get(up.folder)) assert.notEqual(up.id, s.item.id, 'not into itself')
      const taken = [...now.values()].find((i) => i.id !== s.item.id && i.folder === s.item.folder && i.name.toLowerCase() === s.item.name.toLowerCase())
      assert.equal(taken, undefined, `${s.do} lands on ${taken?.name}`)
    }
    applyStep(now, s, trashed)
  }
  assert.deepEqual(paths([...now.values()]), paths(wanted))
  return steps.map((s) => `${s.do} ${s.item.id}`).join(', ')
}

test('which data counts', () => {
  const which = (known: string | null, mine: string, theirs: string | null) => whose(known, mine, theirs, 'blank')
  assert.equal(which(null, 'a', null), 'mine')
  assert.equal(which('a', 'b', null), 'mine')
  assert.equal(which(null, 'a', 'a'), 'same')
  assert.equal(which('x', 'a', 'a'), 'same')
  assert.equal(which(null, 'a', 'b'), 'ask')
  assert.equal(which(null, 'blank', 'b'), 'theirs')
  assert.equal(which('a', 'a', 'b'), 'theirs')
  assert.equal(which('b', 'a', 'b'), 'mine')
  assert.equal(which('c', 'a', 'b'), 'ask')
  // Emptying everything here is a change like any other.
  assert.equal(which('b', 'blank', 'b'), 'mine')
  assert.equal(which('c', 'blank', 'b'), 'ask')
})

test('the data reads back the same, in any order of its parts, and old data too', () => {
  const s: State = { ...initialState, note: 'hi', files: [file('a')], trash: ['x'] }
  const text = stateText(s)
  assert.ok(!text.includes('a.txt'))
  assert.equal(stateText(parseState(text)), text)
  assert.equal(stateText(parseState(BLANK)), BLANK)
  assert.equal(stateText(Object.fromEntries(Object.entries(s).reverse()) as State), text)
  const { habits, tools, books, ...old } = JSON.parse(text)
  assert.equal(stateText(parseState(JSON.stringify(old))), text)
  assert.ok(stateText(parseState(JSON.stringify({ ...JSON.parse(text), later: 1 }))).includes('later'))
})

test('names that Windows refuses are changed', () => {
  for (const [from, to] of [['a/b:c?.txt', 'a-b-c-.txt'], ['end. .', 'end'], ['CON', '_CON'], ['nul.txt', '_nul.txt'], ['console.txt', 'console.txt'], ['..', 'Untitled'], ['.env', '.env'], ['Ärger 你好.png', 'Ärger 你好.png'], ['..\\up', '..-up']]) assert.equal(safeName(from), to)
  const long = safeName(`${'x'.repeat(300)}.jpeg`)
  assert.ok(long.length <= 200 && long.endsWith('.jpeg'))
  const s = addItems(initialState, [{ ...file('a'), name: 'x?.txt' }, { ...file('b'), name: 'x*.txt' }])
  assert.deepEqual(s.files.map((f) => f.name), ['x-.txt', 'x- (2).txt'])
  assert.equal(renameItem(s, 'a', 'a/b').files[0].name, 'a-b')
})

test('only daily copies of the same data are cleared away, after fourteen', () => {
  const days = Array.from({ length: 16 }, (_, i) => backupName('board', `2026-12-${String(i + 1).padStart(2, '0')}`))
  assert.deepEqual(oldBackups('board', [...days, 'mine.json', 'control-panel 2026-01-01.json', 'board 2026-01-01 14.05.33 browser.json'].reverse()), days.slice(0, 2))
  assert.deepEqual(oldBackups('board', days.slice(0, 14)), [])
  assert.ok(isTrash(stamp(new Date())) && !isTrash('Old letters') && !isTrash('2026-12-29'))
})

const disk = [dir('A'), dir('B', 'A'), file('a'), file('b', 'A'), file('c', 'B')]

test('nothing changed: the list stays, and there is nothing to do', () => {
  const r = see(disk, disk, disk)
  assert.ok(sameItems(r.wanted, disk))
  assert.equal(act(r.disk, r.wanted), '')
})

test('what was added, changed or removed on the disk shows up', () => {
  const r = see(disk, disk, [dir('A'), dir('N', 'A'), file('x', 'N'), file('a', '', 'a.txt', 9), file('b', 'A')])
  assert.deepEqual(paths(r.wanted), ['A', 'A/N', 'A/N/x.txt', 'A/b.txt', 'a.txt'])
  assert.equal(r.wanted.find((i) => i.id === 'a')!.size, 9)
  assert.equal(act(r.disk, r.wanted), '')
})

test('what was done here while apart is done on the disk, next to what happened there', () => {
  const mine = [dir('A', '', 'Renamed'), dir('B', 'A'), file('b', ''), file('c', 'B'), dir('N'), file('n', 'N')]
  const r = see(disk, mine, [...disk, file('out', 'A')], ['n'])
  assert.deepEqual(paths(r.wanted), ['N', 'N/n.txt', 'Renamed', 'Renamed/B', 'Renamed/B/c.txt', 'Renamed/out.txt', 'b.txt'])
  assert.deepEqual(act(r.disk, r.wanted).split(', ').sort(), ['make N', 'move A', 'move b', 'trash a', 'write n'])
})

test('a deleted folder stays when something new is in it, and a changed file is not deleted', () => {
  const r = see(disk, [file('b', '')], [dir('A'), dir('B', 'A'), file('b', 'A'), file('c', 'B'), file('new', 'B'), file('a', '', 'a.txt', 6)])
  assert.deepEqual(paths(r.wanted), ['A', 'A/B', 'A/B/new.txt', 'a.txt', 'b.txt'])
  act(r.disk, r.wanted)
})

test('what is only missing from the list is not deleted', () => {
  const r = compare(disk, [], found(disk), new Set(), new Set(['a']), day, () => 'new')
  assert.deepEqual(paths(r.wanted), ['A', 'A/B', 'A/B/c.txt', 'A/b.txt'])
  const s = addItems(initialState, disk)
  assert.deepEqual(deleteItems(s, new Set(['A'])).trash.sort(), ['A', 'B', 'b', 'c'])
  // Undoing an addition is a deletion, and undoing a deletion is not one any more.
  assert.deepEqual(goBack(s, initialState).trash.sort(), ['A', 'B', 'a', 'b', 'c'])
  assert.equal(goBack(deleteItems(s, new Set(['A'])), s), s)
})

test('a file still in this browser never takes the place of another, nor is it taken for one', () => {
  const r = see([], [file('mine', '', 'a.txt'), dir('D', '', 'A'), file('gone')], disk, ['mine'])
  assert.deepEqual(paths(r.wanted), ['A', 'A/B', 'A/B/c.txt', 'A/b.txt', 'a (2).txt', 'a.txt'])
  assert.equal(act(r.disk, r.wanted), 'write mine')
})

test('stopping halfway: what was moved already keeps its id, and nothing is done twice', () => {
  const mine = [dir('A', '', 'Z'), dir('B', 'A'), file('b', 'A'), file('c', 'B'), file('a', 'A')]
  const half = see(disk, mine, [dir('A', '', 'Z'), dir('B', 'A'), file('a'), file('b', 'A'), file('c', 'B')])
  assert.deepEqual(half.disk.map((i) => i.id).sort(), ['A', 'B', 'a', 'b', 'c'])
  assert.equal(act(half.disk, half.wanted), 'move a')
  const all = see(disk, mine, mine)
  assert.equal(act(all.disk, all.wanted), '')
  assert.ok(sameItems(all.wanted, mine))
})

test('something else at the new place does not pass for what was to be moved there', () => {
  const r = see(disk, [...disk.slice(0, 2), file('a', '', 'z.txt'), ...disk.slice(3)], [...disk, file('other', '', 'z.txt')])
  assert.deepEqual(paths(r.wanted), ['A', 'A/B', 'A/B/c.txt', 'A/b.txt', 'z (2).txt', 'z.txt'])
  assert.equal(act(r.disk, r.wanted), 'move a')
})

test('swapped names and turned around folders work out', () => {
  act([file('a'), file('b')], [file('a', '', 'b.txt'), file('b', '', 'a.txt')])
  act(disk, [dir('B'), dir('A', 'B'), file('a', 'A'), file('b', 'B'), file('c')])
  act(disk, [dir('A', '', 'a.txt'), file('a', 'A', 'B')])
  assert.equal(act([file('a')], [file('a', '', 'A.txt')]), 'move a')
  // The name of one that is deleted can be used at once.
  act([file('a'), file('b')], [file('b', '', 'a.txt')])
  act([dir('A'), file('b', 'A')], [file('b', '', 'A')])
})

test('a deleted folder goes to the trash as one, and comes back as one', () => {
  const rest = [file('a')]
  assert.equal(act(disk, rest), 'trash A')
  const trashed = { A: { path: ['Trash', 'x', 'A'], items: disk.filter((i) => i.id !== 'a') } }
  assert.equal(act(rest, disk, trashed), 'back A')
  assert.equal(act([...rest, file('z', '', 'A')], [...disk, file('z', '', 'A (2)')], trashed), 'move z, back A, move z')
})

test('any list can become any other', () => {
  let seed = 7
  const pick = (n: number) => (seed = (seed * 16807) % 2147483647) % n
  const make = (): Item[] => {
    const items: Item[] = []
    const names = new Set<string>()
    for (const id of ['A', 'B', 'C', 'D', 'e', 'f', 'g', 'h'].sort(() => pick(3) - 1)) {
      if (!pick(4)) continue
      const folders = items.filter((i) => i.size === undefined)
      const folder = ['', ...folders.map((i) => i.id)][pick(folders.length + 1)]
      const name = ['x', 'y', 'z', 'X'][pick(4)]
      if (names.has(`${folder}/${name.toLowerCase()}`)) continue
      names.add(`${folder}/${name.toLowerCase()}`)
      items.push(id < 'a' ? dir(id, folder, name) : file(id, folder, name))
    }
    return items
  }
  for (let i = 0; i < 3000; i++) {
    const [before, mine, there] = [make(), make(), make()]
    act(before, mine)
    // Whatever happened on both sides, the outcome can be reached and nothing unknown is thrown away.
    const r = see(before, mine, there, mine.filter((m) => m.size !== undefined && !before.some((b) => b.id === m.id)).map((m) => m.id))
    assert.deepEqual(paths(r.disk), paths(there))
    act(r.disk, r.wanted)
    const known = new Set(before.map((b) => b.id))
    for (const d of r.disk) if (!known.has(d.id)) assert.ok(r.wanted.some((w) => w.id === d.id))
    const again = see(r.wanted, r.wanted, r.wanted)
    assert.equal(act(again.disk, again.wanted), '')
  }
})

test('a new list from the folder leaves alone what was changed since it was made', () => {
  const was = [file('stays'), file('gone'), file('moved'), file('deleted'), file('renamed')]
  const next = [file('stays', '', 'stays.txt', 9), file('moved', '', 'by the folder.txt'), file('deleted'), file('renamed'), file('found'), file('both')]
  const now = [was[0], was[1], was[2], file('renamed', '', 'by me.txt'), file('added'), file('both', '', 'mine.txt')]
  assert.deepEqual(mergeItems(now, was, next).map((i) => `${i.id} ${i.name} ${i.size}`), ['stays stays.txt 9', 'moved by the folder.txt 5', 'renamed by me.txt 5', 'found found.txt 5', 'both mine.txt 5', 'added added.txt 5'])
  assert.deepEqual(mergeItems(was, was, next), next)
})

test('what another tab found in the folder already is not added twice', () => {
  const state: State = { ...initialState, files: [file('a')] }
  assert.deepEqual(addItems(state, [file('a'), file('b')]).files.map((f) => f.name), ['a.txt', 'b.txt'])
})
