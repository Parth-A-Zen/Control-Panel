import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SHAPE, childrenOf, isWithin, layout, parentOf, travel } from './branches.ts'
import { ORIGINS, originAt } from './rules.ts'

test('three levels show from the main root and from any other branch, however deep', () => {
  let deep = '2'
  while (deep.split('.').length < 60) deep = childrenOf(deep)[0]
  for (const focus of ['', '2', '2.1', deep]) {
    const shown = layout(focus, 'bottom-left')
    assert.equal(Math.max(...shown.map((b) => b.depth)), 3)
    assert.ok(shown.every((b) => isWithin(b.id, focus)))
  }
})

test('branches stay on screen, joined to their parent, and can turn into one another', () => {
  for (const origin of ORIGINS) {
    for (const focus of ['', '0', '3.1', '4.2.1.0']) {
      const shown = layout(focus, origin)
      for (const b of shown) {
        assert.ok(b.x > 0 && b.x < 1600 && b.y > 0 && b.y < 900, `${origin} ${focus} ${b.id}`)
        assert.equal(b.shape.length, SHAPE.alpha + 1)
        assert.ok(b.shape.every(Number.isFinite))
        assert.deepEqual(b.shape.slice(12, 14), [b.x, b.y])
        const parent = shown.find((p) => p.id === parentOf(b.id))
        if (parent) assert.deepEqual(b.shape.slice(0, 2), [parent.x, parent.y], 'starts where its parent ends')
      }
    }
  }
})

test('a branch is not mistaken for one whose name starts the same', () => {
  assert.ok(isWithin('1.2', '1'))
  assert.ok(!isWithin('10', '1'))
})

test('branches stay joined to their parent all the way through a zoom, even one cut short', () => {
  const mix = (a: number[], b: number[], t: number) => a.map((n, i) => n + (b[i] - n) * t)
  const joined = (shapes: Map<string, number[]>, when: string) => {
    for (const [id, shape] of shapes) {
      const parent = id && shapes.get(parentOf(id))
      if (parent) assert.ok(Math.hypot(shape[0] - parent[12], shape[1] - parent[13]) < 0.01, `${id} is off its parent ${when}`)
    }
  }
  for (const origin of ORIGINS) {
    for (const stops of [['', '2', '2.1', '2', ''], ['', '2.1', ''], ['', '2.1.0', '2'], ['2.1.0.1.0', '2', ''], ['2.1.0.1.0', '']]) {
      for (const cut of [1, 0.4]) {
        let now = new Map(layout(stops[0], origin).map((b) => [b.id, b.shape]))
        for (let i = 1; i < stops.length; i++) {
          const { from, to } = travel(now, layout(stops[i], origin), stops[i - 1], stops[i])
          const at = (t: number) => new Map([...to].map(([id, end]) => [id, mix(from.get(id) ?? now.get(id)!, end, t)]))
          for (const t of [0, 0.3, 0.7, 1]) joined(at(t), `${stops[i - 1]} to ${stops[i]}, ${origin}, at ${t}`)
          now = at(cut)
        }
      }
    }
  }
})

test('every origin is a different point on the edge of the screen', () => {
  const points = ORIGINS.map((o) => originAt(o))
  assert.equal(new Set(points.map((p) => `${p.x} ${p.y}`)).size, 8)
  assert.ok(points.every((p) => p.x !== 0.5 || p.y !== 0.5))
  assert.deepEqual(originAt('bottom-left'), { x: 0, y: 1 })
})
