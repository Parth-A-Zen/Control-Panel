import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SHAPE, WHOLE, layout, nameAt, parentsFirst, roomIn, travel, within as inside, type Branch, type Id } from './branches.ts'
import { ORIGINS, addSkill, deleteSkill, isWithin, moveSkill, originAt, parentOf, pathTo, stepSkill, treeOf, type Kind, type Skill } from './rules.ts'

const skill = (id: string, parent = '', name = id): Skill => ({ id, ...(parent && { parent }), name, level: id.length % 6 })
/** So many in each, level by level. The id of one is the way to it: '2.0' is the first in the third. */
const grown = (...counts: number[]) => {
  const all: Skill[] = []
  let last = ['']
  for (const count of counts) {
    last = last.flatMap((up) => Array.from({ length: count }, (_, i) => (up ? `${up}.${i}` : `${i}`)))
    for (const id of last) all.push(skill(id, id.split('.').slice(0, -1).join('.')))
  }
  return all
}
const chain = Array.from({ length: 60 }, (_, i) => skill(`c${i}`, i ? `c${i - 1}` : ''))
/** Every kind of real tree. */
const TREES: Record<string, Skill[]> = {
  even: grown(5, 3, 2, 2, 2),
  'one skill': [skill('0')],
  'one chain': chain,
  'thirty at the top': grown(30),
  'thirty in one': [skill('a'), skill('b'), ...grown(1, 30)],
  'thirty in one, with more in them': [skill('a'), ...grown(1, 30, 1)],
  uneven: [skill('a'), ...grown(2, 1, 4), skill('b'), ...chain],
  hundreds: grown(6, 7, 7),
  'thirty in each': grown(3, 30, 4),
  'long names': grown(6, 6).map((s) => ({ ...s, name: `A very long name that goes on and on ${s.id} `.repeat(5) })),
}
/** All of a laptop screen, and what is left of it beside a panel and of a phone above one. */
const ROOMS = [WHOLE, roomIn(940, 860), roomIn(390, 400)]
const stopsIn = (skills: Skill[]) => ['', skills[0].id, skills[skills.length >> 1].id, skills[skills.length - 1].id]

test('an empty tree has no branches, and a branch with nothing in it is alone', () => {
  for (const origin of ORIGINS) {
    assert.deepEqual(layout(treeOf([]), '', origin), [])
    assert.deepEqual(layout(treeOf(grown(3)), '1', origin).map((b) => b.id), ['1'])
  }
})

test('three levels show from the main root and from any other branch, however deep', () => {
  const tree = treeOf([...grown(3, 2, 2, 2, 2), ...chain])
  for (const focus of ['', '2', '1.1', 'c30', 'c55']) {
    const shown = layout(tree, focus, 'bottom-left')
    assert.equal(Math.max(...shown.map((b) => b.depth)), 3)
    assert.ok(shown.every((b) => isWithin(tree, b.id, focus)))
  }
  assert.equal(Math.max(...layout(tree, 'c58', 'bottom-left').map((b) => b.depth)), 1, 'where the branches end, so does the view')
})

test('branches stay on screen, joined to their parent, and can turn into one another', () => {
  for (const [name, skills] of Object.entries(TREES)) {
    const tree = treeOf(skills)
    for (const origin of ORIGINS) {
      for (const room of ROOMS) for (const focus of stopsIn(skills)) {
        const shown = layout(tree, focus, origin, room)
        const byId = new Map(shown.map((b) => [b.id, b]))
        const want = skills.filter((s) => isWithin(tree, s.id, focus) && pathTo(tree, s.id).length - pathTo(tree, focus).length <= 3)
        assert.deepEqual([...byId.keys()].sort(), want.map((s) => s.id).sort(), 'every skill that is near enough is there, once')
        for (const b of shown) {
          assert.ok(b.x > 0 && b.x < room.w && b.y > 0 && b.y < room.h, `${name} ${origin} ${focus} ${b.id}`)
          assert.equal(b.shape.length, SHAPE.side + 2)
          assert.ok(b.shape.every(Number.isFinite))
          assert.deepEqual(b.shape.slice(12, 14), [b.x, b.y])
          const parent = byId.get(b.parent)
          assert.equal(!parent, b.id === focus || !b.parent)
          if (parent) assert.deepEqual(b.shape.slice(0, 2), [parent.x, parent.y], 'starts where its parent ends')
        }
      }
    }
  }
})

test('another room has the shape of its pixels, and as much space until things would get too small', () => {
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`)
  for (const [w, h] of [[940, 860], [1600, 900], [390, 400]]) near(roomIn(w, h).w / roomIn(w, h).h, w / h)
  near(roomIn(940, 860).w * roomIn(940, 860).h, WHOLE.w * WHOLE.h)
  near(roomIn(390, 400).w, 390 / 0.7)
})

test('every branch has a tip of its own to point at', () => {
  for (const [name, skills] of Object.entries(TREES)) {
    for (const origin of ORIGINS) {
      const shown = layout(treeOf(skills), '', origin)
      let nearest = Infinity
      for (const a of shown) for (const b of shown) if (a !== b) nearest = Math.min(nearest, Math.hypot(a.x - b.x, a.y - b.y))
      assert.ok(nearest > (shown.length > 200 ? 3 : 14), `${name} ${origin}: ${nearest}`)
    }
  }
})

test('branches, sets and skills are told apart by size, however crowded', () => {
  for (const [name, skills] of Object.entries(TREES)) {
    for (const origin of ORIGINS) {
      const shown = layout(treeOf(skills), '', origin)
      const sizes = (kind: string) => shown.filter((b) => b.kind === kind).map((b) => b.shape[SHAPE.size])
      assert.deepEqual(shown.map((b) => b.kind), shown.map((b) => (b.depth === 1 ? 'branch' : b.depth === 2 ? 'set' : 'skill')))
      assert.ok(Math.min(...sizes('branch')) > 1.1 * Math.max(0, ...sizes('set')), `${name} ${origin}: branches`)
      const last = new Map(shown.map((b) => [b.id, b.shape[SHAPE.size]]))
      for (const b of shown) if (b.kind === 'skill') assert.ok(b.shape[SHAPE.size] < 0.9 * last.get(b.parent)!, `${name} ${origin}: skills`)
    }
  }
  const entered = (id: string) => layout(treeOf(TREES.even), id, 'left')[0].shape[SHAPE.size]
  assert.ok(entered('0') > entered('0.0') && entered('0.0') > entered('0.0.0') && entered('0.0.0') === entered('0.0.0.0'))
})

test('what is near always shows its name, whole where it can, and no name or rim covers another near one', () => {
  const names = ['Art', 'Technology and engineering', 'Robotics', 'Very long name for a branch at the top', 'Music', 'Health and strength', 'Go', 'Languages of the world']
  const kinds: Kind[] = ['branch', 'set', 'skill']
  let [near, whole] = [0, 0]
  for (let top = 1; top <= 8; top++) for (const within of [0, 1, 3, 6]) for (const mixed of [0, 1, 2]) {
    const skills = grown(top, within, 2).map((s, i) => ({ ...s, name: names[(i + mixed) % 8], kind: mixed ? kinds[Math.max(0, s.id.split('.').length - 1, (i * mixed) % 3)] ?? 'skill' : undefined }))
    for (const origin of ORIGINS) for (const [focus, room] of [['', WHOLE], [skills[0].id, WHOLE], [skills[0].id, ROOMS[1]]] as const) {
      const shown = layout(treeOf(skills), focus, origin, room)
      const at = (b: Branch) => ({ ...nameAt(b.shape[SHAPE.side], b.shape[SHAPE.side + 1], b.shape[SHAPE.size], b.name.length / 2 + 1, 1), w: b.name.length / 2 + 1 })
      const boxes = shown.filter((b) => b.labelled).map((b) => ({ b, x: inside(b.x + at(b).x * 20, at(b).w * 20, room.w), y: b.y + at(b).y * 20, w: at(b).w * 20, h: 26 }))
      const what = `${top} with ${within}, ${mixed}, ${origin}, ${focus}`
      for (const b of shown) if (b.depth < 2) {
        near++
        if (!b.name.endsWith('…') || b.name.length > 30) whole++
        assert.ok(b.labelled, `${what}: ${b.id} has no name`)
      }
      for (const [i, a] of shown.entries()) for (const b of shown.slice(i + 1)) if (a.depth < 2 && b.depth < 2) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 0.66 * 20 * (a.shape[SHAPE.size] + b.shape[SHAPE.size]), `${what}: ${a.id} touches ${b.id}`)
      for (const m of boxes) {
        assert.ok(m.x - m.w / 2 >= 0 && m.x + m.w / 2 <= room.w && m.y > 0 && m.y < room.h, what)
        for (const n of boxes) if (m !== n) assert.ok(Math.abs(m.x - n.x) >= (m.w + n.w) / 2 - 1e-6 || Math.abs(m.y - n.y) >= 26 - 1e-6, `${what}: ${m.b.name} over ${n.b.name}`)
        for (const b of shown) if (b.depth < 2) assert.ok(Math.abs(m.x - b.x) >= (m.w + b.shape[SHAPE.size] * 20) / 2 || Math.abs(m.y - b.y) >= (26 + b.shape[SHAPE.size] * 20) / 2, `${what}: ${m.b.name} over ${b.id}`)
      }
    }
  }
  assert.ok(whole > 0.97 * near, `${whole} of ${near} are whole`)
})

test('nothing is drawn larger than what it is in, whatever is in what', () => {
  const as = (skills: Skill[], kindOf: (s: Skill, i: number) => Kind) => skills.map((s, i) => ({ ...s, kind: kindOf(s, i) }))
  const deep = (s: Skill) => s.id.split('.').length
  const MIXED: Record<string, Skill[]> = {
    'branches in branches': as(grown(3, 4, 3), (s) => (deep(s) < 3 ? 'branch' : 'set')),
    'skills in a branch': as(grown(3, 12), (s) => (deep(s) < 2 ? 'branch' : 'skill')),
    'sets in sets': as(grown(2, 4, 4), (s) => (deep(s) < 4 ? 'set' : 'skill')),
    'only skills': as(grown(4, 6, 6), () => 'skill'),
    'all three side by side': as(grown(5, 6, 6), (s, i) => (deep(s) < 3 && i % 3 ? (['set', 'branch'] as const)[i % 2] : 'skill')),
    hundreds: as(grown(5, 6, 9), (s, i) => (deep(s) < 2 ? 'branch' : deep(s) < 3 ? (['branch', 'set', 'skill'] as const)[i % 3] : 'skill')),
  }
  for (const [name, skills] of Object.entries(MIXED)) for (const origin of ORIGINS) for (const focus of stopsIn(skills)) {
    const tree = treeOf(skills)
    const shown = layout(tree, focus, origin)
    const size = new Map(shown.map((b) => [b.id, b.shape[SHAPE.size]]))
    const most = (kind: Kind) => Math.max(0, ...shown.filter((b) => b.depth && b.kind === kind).map((b) => size.get(b.id)!))
    const least = (kind: Kind) => Math.min(Infinity, ...shown.filter((b) => b.kind === kind).map((b) => size.get(b.id)!))
    assert.ok(least('branch') > 1.1 * most('set') && least('set') > 1.1 * most('skill') && least('branch') > 1.1 * most('skill'), `${name} ${origin} ${focus}`)
    for (const b of shown) if (b.depth > 1 || (focus && b.depth)) assert.ok(size.get(b.id)! <= size.get(b.parent)!, `${name} ${origin} ${b.id}`)
  }
})

test('the drawing has the progress of a set, none for a branch, and the level of a skill', () => {
  const all = [skill('a'), skill('b', 'a'), { ...skill('c', 'b'), level: 5 }, { ...skill('d', 'b'), level: 0 }]
  assert.deepEqual(layout(treeOf(all), '', 'left').map((b) => [b.id, b.part]), [['a', 0], ['b', 0.5], ['c', 1], ['d', 0]])
})

test('a branch with nothing in it takes the room of one tip', () => {
  const [a, b, c] = layout(treeOf([skill('a'), skill('b'), skill('c'), skill('d', 'c'), skill('e', 'c')]), '', 'left').filter((s) => s.depth === 1)
  assert.ok(a.y < b.y && b.y < c.y)
  const wide = layout(treeOf([skill('a'), skill('b'), skill('c')]), '', 'left')
  assert.ok(c.y > wide[2].y - 60 && b.y < wide[1].y, 'the one with two tips has more of it')
})

test('a branch is not mistaken for one whose name starts the same', () => {
  const tree = treeOf(grown(11, 3))
  assert.ok(isWithin(tree, '1.2', '1'))
  assert.ok(!isWithin(tree, '10', '1'))
})

const mix = (a: number[], b: number[], t: number) => a.map((n, i) => n + (b[i] - n) * t)
const joined = (shapes: Map<string, number[]>, above: (id: Id) => Id, when: string) => {
  for (const [id, shape] of shapes) {
    const parent = shapes.get(above(id))
    if (parent) assert.ok(Math.hypot(shape[0] - parent[12], shape[1] - parent[13]) < 0.01, `${id} is off its parent ${when}`)
  }
}
const shapesOf = (branches: Branch[]) => new Map(branches.map((b) => [b.id, b.shape]))
const during = (now: Map<Id, number[]>, { from, to }: ReturnType<typeof travel>, t: number) => new Map([...to].map(([id, end]) => [id, mix(from.get(id) ?? now.get(id)!, end, t)]))

test('branches stay joined to their parent all the way through a zoom, even one cut short', () => {
  const even = treeOf(TREES.even)
  const line = treeOf(chain)
  for (const origin of ORIGINS) {
    for (const [tree, stops] of [
      [even, ['', '2', '2.1', '2', '']], [even, ['', '2.1', '']], [even, ['', '2.1.0', '2']], [even, ['2.1.0.1.0', '2', '']], [even, ['2.1.0.1.0', '']],
      [line, ['', 'c0', 'c3', 'c20', 'c59', 'c57', '']], [treeOf(TREES['thirty in one']), ['', '0.29', '0', '']],
    ] as const) {
      const above = (id: Id) => parentOf(tree, id)
      for (const cut of [1, 0.4]) {
        let now = shapesOf(layout(tree, stops[0], origin))
        for (let i = 1; i < stops.length; i++) {
          const way = travel(now, layout(tree, stops[i], origin), stops[i - 1], stops[i], tree, above)
          for (const t of [0, 0.3, 0.7, 1]) joined(during(now, way, t), above, `${stops[i - 1]} to ${stops[i]}, ${origin}, at ${t}`)
          now = during(now, way, cut)
        }
      }
    }
  }
})

test('adding, deleting and changing order keep everything joined, and nothing jumps', () => {
  const start = TREES.even
  const steps: [string, (all: Skill[]) => Skill[]][] = [
    ['add a bough', (all) => addSkill(all, { id: 'new', name: 'New' })],
    ['add a twig', (all) => addSkill(all, { id: 'twig', name: 'Twig', parent: '2.1' })],
    ['order', (all) => stepSkill(all, '2', 1)],
    ['delete a twig', (all) => deleteSkill(all, '2.1.0')],
    ['delete a branch', (all) => deleteSkill(all, '2.1')],
    ['delete a bough', (all) => deleteSkill(all, '1')],
  ]
  for (const origin of ORIGINS) {
    for (const focus of ['', '2']) {
      for (const cut of [1, 0.4]) {
        let skills = start
        let now = shapesOf(layout(treeOf(skills), focus, origin))
        for (const [what, edit] of steps) {
          const old = treeOf(skills)
          const tree = treeOf((skills = edit(skills)))
          const next = layout(tree, focus, origin)
          const above = (id: Id) => (tree.byId.has(id) ? parentOf(tree, id) : parentOf(old, id))
          const way = travel(now, next, focus, focus, tree, (id) => parentOf(old, id))
          for (const [id, shape] of during(now, way, 0)) if (now.has(id)) assert.deepEqual(shape, now.get(id), `${what}: ${id} jumps`)
          for (const t of [0, 0.5, 1]) joined(during(now, way, t), above, `${what}, ${origin}, at ${t}`)
          for (const b of next) assert.ok(during(now, way, 1).get(b.id)!.every((n, i) => Math.abs(n - b.shape[i]) < 1e-6))
          now = cut === 1 ? shapesOf(next) : during(now, way, cut)
        }
      }
    }
  }
})

test('moving, and a view whose skill is gone, end in the right place', () => {
  const old = treeOf(TREES.even)
  const moved = treeOf(moveSkill(TREES.even, '1', '2'))
  for (const [tree, focus, nextFocus] of [
    [moved, '', ''], [moved, '1', '1'], [moved, '2', '2'], [treeOf(deleteSkill(TREES.even, '2.1')), '2.1', '2'], [treeOf(deleteSkill(TREES.even, '2')), '2.1.0', ''], [treeOf([]), '2', ''], [treeOf([]), '', ''],
  ] as const) {
    const now = shapesOf(layout(old, focus, 'top'))
    const next = layout(tree, nextFocus, 'top')
    const { from, to } = travel(now, next, focus, nextFocus, tree, (id) => parentOf(old, id))
    assert.equal(from.size, next.length)
    assert.deepEqual(new Set(to.keys()), new Set([...now.keys(), ...from.keys()]))
    for (const shape of [...from.values(), ...to.values()]) assert.ok(shape.length === SHAPE.side + 2 && shape.every(Number.isFinite))
  }
})

test('what is on its way comes after what it grows from, also in a circle', () => {
  const up: Record<string, string> = { c: 'b', b: 'a', a: 'gone' }
  assert.deepEqual(parentsFirst(['c', 'a', 'b'], (id) => up[id]), ['a', 'b', 'c'])
  assert.equal(parentsFirst(['a', 'b'], (id) => (id === 'a' ? 'b' : 'a')).length, 2)
})

test('every origin is a different point on the edge of the screen', () => {
  const points = ORIGINS.map((o) => originAt(o))
  assert.equal(new Set(points.map((p) => `${p.x} ${p.y}`)).size, 8)
  assert.ok(points.every((p) => p.x !== 0.5 || p.y !== 0.5))
  assert.deepEqual(originAt('bottom-left'), { x: 0, y: 1 })
})
