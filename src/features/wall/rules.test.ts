import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BLANK, aboutState, initialState, parseState, stateText, type State } from '../../core/state.ts'
import { goBack } from '../files/rules.ts'
import { EDGE, FONTS, MAX, MIN, SMALL, arrange, blankText, boxOf, fit, grow, hang, move, pictureName, picturesOf, raise, readGone, readPosters, resize, takeDown, titleOf, typeOf, type Box, type Poster } from './rules.ts'

const poster = (id: string, more: Partial<Poster> = {}): Poster => ({ id, file: `${id} 0123abcd.png`, x: 0.1, y: 0.1, w: 0.2, shape: 1.5, z: 1, ...more })
const covers = (a: Box, b: Box) => a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.y < b.y + b.h - 1e-9 && b.y < a.y + a.h - 1e-9
const inside = (p: Poster) => {
  const { x, y, w } = boxOf(p)
  assert.ok(x >= 0 && y >= 0 && x + w <= 1 + 1e-9, JSON.stringify(p))
}

test('sound posters are read as they are, and data without them stays the same', () => {
  const wall = [{ ...poster('a'), later: { kept: 1 } }, poster('b', { x: 0.7, z: 4 })] as Poster[]
  assert.deepEqual(readPosters(wall), wall)
  const text = stateText({ ...initialState, wall })
  assert.equal(stateText(parseState(text)), text)
  assert.ok(!('wall' in parseState(JSON.stringify(initialState))))
  assert.equal(stateText(parseState(BLANK)), BLANK)
  assert.match(aboutState({ ...initialState, wall }), /, 2 posters$/)
  assert.match(aboutState({ ...initialState, wall: [wall[0]] }), /, 1 poster$/)
  assert.doesNotMatch(aboutState({ ...initialState, wall: [] }), /poster/)
})

test('damage is repaired the same way each time, onto the wall', () => {
  const read = readPosters([null, { file: 'a.png' }, { id: 'x', x: 5, y: -3, w: 40, shape: 0, z: 'top' }, { id: 'x', x: 'left', y: 1e12, w: -1, shape: 1e9 }, { id: 'c', x: 0.99999, y: 0.123456, w: 0.33333, shape: 0.7777777 }])
  assert.equal(read.length, 4)
  assert.deepEqual(read.map((p) => p.id), ['poster-1', 'x', 'x-', 'c'])
  read.forEach(inside)
  assert.deepEqual(readPosters(read), read)
  assert.deepEqual(readPosters(JSON.parse(JSON.stringify(read))), read)
})

test('what cannot be repaired is set aside whole, and the rest is read', () => {
  for (const wall of [null, 5, {}, ['a'], [{ file: { a: 1 } }]]) assert.deepEqual(parseState(JSON.stringify({ ...initialState, wall })), { ...initialState, damaged: [{ wall }] })
})

test('one is hung around where it was dropped, and never off the wall', () => {
  const [p] = arrange([{ shape: 1, long: 4000 }], { x: 0.5, y: 0.6 }, [])
  const box = boxOf(p)
  assert.ok(Math.abs(box.x + box.w / 2 - 0.5) < 0.001 && Math.abs(box.y + box.h / 2 - 0.6) < 0.001)
  for (const at of [{ x: -1, y: -1 }, { x: 2, y: 0 }, { x: 0, y: 3 }]) for (const shape of [0.05, 0.5, 1, 3, 20]) inside({ ...poster('a'), ...arrange([{ shape, long: 4000 }], at, [])[0] })
  assert.ok(boxOf(arrange([{ shape: 1, long: 16 }], { x: 0, y: 0 }, [])[0]).w < box.w, 'a tiny one is hung small')
})

test('several hang beside each other, and none covers another', () => {
  for (const count of [2, 3, 5, 12, 40]) for (const x of [0, 0.5, 1]) {
    const shapes = Array.from({ length: count }, (_, i) => ({ shape: [0.4, 1, 1.5, 6][i % 4], long: 3000 }))
    const all = arrange(shapes, { x, y: 0.3 }, [])
    all.forEach((p) => inside({ ...poster('a'), ...p }))
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => assert.ok(!covers(boxOf(a), boxOf(b)), `${count} at ${x}`)))
  }
  const [a, b] = arrange([{ shape: 1, long: 3000 }, { shape: 1, long: 3000 }], { x: 0.5, y: 0.5 }, [])
  assert.ok(b.x > a.x && a.y === b.y)
})

test('without a place of its own, one goes where nothing hangs', () => {
  const others: Box[] = []
  for (let i = 0; i < 12; i++) {
    const [p] = arrange([{ shape: 1.4, long: 3000 }], null, others)
    assert.ok(!others.some((o) => covers(o, boxOf(p))))
    inside({ ...poster('a'), ...p })
    others.push(boxOf(p))
  }
})

test('moving stops at the sides and the top', () => {
  const p = poster('a')
  assert.deepEqual(move(p, 0.1, 0.05), { ...p, x: 0.2, y: 0.15 })
  for (const [dx, dy] of [[-9, -9], [9, -9], [9, 9]]) inside(move(p, dx, dy))
  assert.equal(move(p, -9, -9).x, 0)
  assert.equal(move(p, -9, -9).y, 0)
})

test('resizing keeps the shape, and the opposite corner where it is', () => {
  const p = poster('a', { x: 0.3, y: 0.4 })
  const old = boxOf(p)
  for (const corner of ['nw', 'ne', 'sw', 'se'] as const) for (const by of [-9, -0.05, 0.03, 0.1, 9]) {
    const next = resize(p, corner, corner.includes('e') ? by : -by, corner.includes('s') ? by : -by)
    const box = boxOf(next)
    assert.equal(next.shape, p.shape)
    assert.ok(Math.abs((box.h - 2 * EDGE) / (box.w - 2 * EDGE) - p.shape) < 1e-9)
    inside(next)
    const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.0003, `${corner} ${by}: ${a} ${b}`)
    if (corner.includes('e')) close(box.x, old.x); else close(box.x + box.w, old.x + old.w)
    if (corner.includes('s')) close(box.y, old.y); else close(box.y + box.h, old.y + old.h)
    const long = Math.max(next.w, next.w * next.shape)
    assert.ok(long >= MIN - 0.001 && long <= MAX + 0.001, `${long}`)
  }
  assert.ok(resize(p, 'se', 0.1, 0).w > p.w && resize(p, 'nw', 0.1, 0).w < p.w)
})

test('the keys make it larger and smaller around its middle', () => {
  const p = poster('a', { x: 0.4, y: 0.4 })
  const [a, b] = [boxOf(p), boxOf(grow(p, 1.1))]
  assert.ok(b.w > a.w && Math.abs(a.x + a.w / 2 - b.x - b.w / 2) < 0.001)
  let q = p
  for (let i = 0; i < 60; i++) inside((q = grow(q, 1.1)))
  assert.deepEqual(grow(q, 1.1), q)
  for (let i = 0; i < 60; i++) q = grow(q, 1 / 1.1)
  assert.deepEqual(grow(q, 1 / 1.1), q)
})

test('the one last touched is on top, and the others stay in order', () => {
  const wall = [poster('a', { z: 1 }), poster('b', { z: 2 }), poster('c', { z: 3 })]
  const next = raise(wall, 'a', (p) => move(p, 0.1, 0))
  assert.deepEqual(next.map((p) => [p.id, p.z]), [['a', 4], ['b', 2], ['c', 3]])
  assert.equal(next[0].x, 0.2)
  assert.equal(raise(next, 'a', (p) => p)[0].z, 4)
  assert.equal(raise(next, 'gone', (p) => p), next)
})

test('hanging puts new ones on top, and each only once', () => {
  const start = { ...initialState, wall: [poster('a', { z: 7 })] }
  const add = (s: State) => hang(s, [poster('b', { z: 0 })])
  assert.deepEqual(add(start).wall, [poster('a', { z: 7 }), poster('b', { z: 8 })])
  assert.deepEqual(add(add(start)), add(start))
  assert.equal(hang(initialState, [poster('b')]).wall!.length, 1)
})

test('taking one down touches no files, and undo brings back all of it', () => {
  const file = { id: 'f', name: 'a 0123abcd.png', folder: '', type: 'image/png', size: 5, day: '2026-12-30' }
  const start: State = { ...initialState, files: [file], wall: [poster('a'), poster('b')] }
  const s = takeDown(start, 'a', '2026-12-30')
  assert.deepEqual([s.files, s.trash, s.wall], [start.files, start.trash, [poster('b')]])
  assert.deepEqual(s.wallGone, [{ file: 'a 0123abcd.png', day: '2026-12-30' }])
  assert.deepEqual(parseState(JSON.stringify(s)).wallGone, s.wallGone)
  assert.equal(goBack(s, start), start)
  assert.equal(takeDown(s, 'a', '2026-12-30'), s)
})

test('a picture goes a week after its poster was deleted, and not when the clock looks wrong', () => {
  const name = 'a 0123abcd.png'
  const goes = (today: string, day = '2026-12-01') => picturesOf({ wall: [], wallGone: [{ file: name, day }] }, today).gone.length === 1
  assert.deepEqual(['2026-12-01', '2026-12-07', '2026-12-08', '2027-01-30', '2027-01-31', '2030-01-01', '1970-01-01', '2026-11-01'].map((d) => goes(d)), [false, false, true, true, false, false, false, false])
  assert.ok(!goes('2026-12-20', '1970-01-01'))
  assert.deepEqual(picturesOf({ wallGone: [{ file: name, day: '2026-12-01' }] }, '2026-12-03'), { needed: [name], gone: [] }, 'an undo can still need it')
})

test('what a poster uses never goes, also when an older copy of the data is back', () => {
  const wallGone = [{ file: 'a 0123abcd.png', day: '2026-12-01' }, { file: 'A 0123ABCD.png', day: '2026-12-01' }]
  assert.deepEqual(picturesOf({ wall: [poster('a')], wallGone }, '2026-12-20'), { needed: ['a 0123abcd.png'], gone: [] })
  assert.deepEqual(picturesOf({ wall: [poster('a')] }, '2026-12-20').gone, [])
  assert.deepEqual(picturesOf({}, '2026-12-20'), { needed: [], gone: [] })
})

test('only names that the app made up can ever go', () => {
  const day = '2026-12-01'
  const own = ['Diploma.png', 'Photo 2.png', '../Files/a.png', 'x/b 0123abcd.png', '', 'a 0123abcd']
  assert.deepEqual(readGone([...own.map((file) => ({ file, day })), { file: 'a 0123abcd.png', day: 'x' }]), [])
  const s = takeDown({ ...initialState, wall: [poster('a', { file: 'Diploma.png' })] }, 'a', day)
  assert.deepEqual([s.wall, s.wallGone], [[], []])
})

test('a picture gets a name of its own that says what it is', () => {
  const code = '0123abcd-1111'
  for (const [from, name, title] of [['Chess final.PNG', 'Chess final 0123abcd.png', 'Chess final'], ['a.b:c?.jpg', 'a-b-c- 0123abcd.jpg', 'a-b-c-'], ['.png', 'Poster 0123abcd.png', 'Poster'], ['con.svg', 'con 0123abcd.svg', 'con'], [`${'🏆'.repeat(300)}.png`, `${'🏆'.repeat(100)} 0123abcd.png`, '🏆'.repeat(100)]]) {
    assert.equal(pictureName(from, code), name)
    assert.equal(titleOf({ file: name }), title)
    assert.deepEqual(readGone([{ file: name, day: '2026-12-01' }]).length, 1)
  }
  assert.deepEqual(['a.png', 'b.JPEG', 'c.svg', 'd.html', 'e.pdf', 'png', 'f.constructor'].map((n) => !!typeOf(n)), [true, true, true, false, false, false, false])
})

const text = (id: string, more: Partial<Poster> = {}): Poster => poster(id, { file: '', text: 'Chess\nclub', font: 'hand', em: 5, w: 0.2, shape: 0.5, ...more })

test('text is saved among the posters, and read as it was', () => {
  const wall = [poster('a'), text('b'), text('c', { font: 'of a later version' })]
  assert.deepEqual(readPosters(wall), wall)
  const saved = stateText({ ...initialState, wall })
  assert.equal(stateText(parseState(saved)), saved)
  assert.match(aboutState({ ...initialState, wall }), /, 1 poster, 2 texts$/)
  assert.match(aboutState({ ...initialState, wall: [text('b')] }), /, 1 text$/)
  assert.deepEqual([titleOf(text('b')), titleOf(text('b', { text: '' }))], ['Chess', 'Text'])
})

test('damaged text is repaired, and what was written is never dropped', () => {
  const read = readPosters([{ text: 'Kept' }, { text: 5, font: {}, em: -1, w: 90 }, { text: 'x', em: 1e9, shape: 1e9, w: 0 }, { text: null }])
  assert.deepEqual(read.map((p) => p.text), ['Kept', '5', 'x', ''])
  assert.equal(read[1].font, FONTS[0])
  read.forEach(inside)
  assert.deepEqual(readPosters(read), read)
  const wall = [{ text: { a: 1 } }]
  assert.deepEqual(parseState(JSON.stringify({ ...initialState, wall })), { ...initialState, damaged: [{ wall }] })
})

test('letters stay as large as they were when more is written, until the wall is full', () => {
  const size = (p: Poster) => p.w / p.em!
  const p = text('a', { x: 0.9 })
  const more = fit(p, { em: 12, shape: 0.2 })
  assert.ok(Math.abs(size(more) - size(p)) < 0.0001)
  inside(more)
  const full = fit({ ...p, w: 0.5 }, { em: 20, shape: 0.0625 })
  assert.ok(full.w <= MAX && size(full) < 0.1)
  inside(full)
})

test('new text goes where there is room for a few words', () => {
  const others = [boxOf(poster('a', { x: 0, y: 0 })), boxOf(poster('b', { x: 0.5, y: 0.1 }))]
  for (const size of [0.012, 0.03, 0.12]) {
    const start = blankText('n', size, others)
    const words = boxOf(fit(start, { em: 8, shape: 0.16 }))
    assert.deepEqual([start.w, start.text], [size, ''])
    assert.ok(!others.some((o) => covers(o, words)), `${size}`)
    assert.deepEqual(readPosters([start]), [start])
  }
})

test('text moves and resizes as a poster does, down to its smallest letters', () => {
  const p = text('a', { x: 0.3, y: 0.3 })
  const next = resize(p, 'se', 0.1, 0.05)
  assert.ok(next.w > p.w && next.shape === p.shape && next.em === p.em && next.x === p.x)
  let q = p
  for (let i = 0; i < 60; i++) inside((q = grow(q, 1 / 1.1)))
  assert.ok(Math.abs(q.w / q.em! - SMALL) < 0.0001)
  const s = takeDown({ ...initialState, wall: [p] }, 'a', '2026-12-31')
  assert.deepEqual([s.wall, s.wallGone], [[], []])
  assert.deepEqual(picturesOf({ wall: [p] }, '2026-12-31'), { needed: [], gone: [] })
})
