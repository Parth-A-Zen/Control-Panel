import assert from 'node:assert/strict'
import { test } from 'node:test'
import { initialState, parseState, type State } from '../../core/state.ts'
import { addressOf, deleteTool, levelsOf, moveTool, pinTool, saveTool } from './rules.ts'

const tool = (id: string) => ({ id, name: id, url: `https://${id}.com/` })
const full: State = { ...initialState, tools: [tool('x'), tool('y')] }

test('shortcuts take web addresses only', () => {
  assert.equal(addressOf(' example.com '), 'https://example.com/')
  assert.equal(addressOf('HTTP://example.com/a?b#c'), 'http://example.com/a?b#c')
  assert.equal(addressOf('localhost:3000/x'), 'https://localhost:3000/x')
  assert.equal(addressOf('http://nas/'), 'http://nas/')
  for (const bad of ['', 'word', 'two words.com', 'javascript:alert(1)', 'JaVaScRiPt:alert(1)//a.com', 'java\nscript:alert(1)', 'data:text/html,<script>1</script>', 'file:///C:/a.txt', 'blob:https://a.com/1', 'vbscript:x', 'http://'])
    assert.equal(addressOf(bad), null, bad)
  assert.equal(saveTool(full, { id: 'z', name: 'z', url: 'javascript:alert(1)' }), full)
  assert.equal(saveTool(full, { id: 'z', name: ' ', url: 'z.com' }), full)
})

test('shortcuts are added last, changed in place, and moved but not past the ends', () => {
  const names = (s: State) => s.tools.map((t) => t.name).join('')
  assert.equal(names(saveTool(full, { id: 'z', name: ' z ', url: 'z.com' })), 'xyz')
  assert.equal(names(saveTool(full, { id: 'x', name: 'q', url: 'q.com' })), 'qy')
  assert.equal(names(moveTool(full, 'x', 1)), 'yx')
  assert.deepEqual(moveTool(full, 'x', -1), full)
  assert.equal(moveTool(full, 'gone', 1), full)
})

test('shortcuts are saved and read back, data from before them loads whole, and unsafe ones are refused', () => {
  assert.deepEqual(parseState(JSON.stringify(full)), full)
  const { tools, pinned, ...old } = { ...full, note: 'keep' }
  assert.deepEqual(parseState(JSON.stringify(old)), { ...old, tools: [], pinned: [] })
  for (const bad of ['x', [null], [{ ...tool('x'), url: 'javascript:alert(1)' }]]) assert.throws(() => parseState(JSON.stringify({ ...full, tools: bad })))
})

test('a pinned tool is only on the first level, and goes back to its own place', () => {
  const ids = (s: State) => Object.values(levelsOf(s)).map((level) => level.map((t) => t.id).join())
  const three = { ...full, tools: [tool('x'), tool('y'), tool('z')] }
  assert.deepEqual(ids(three), ['', 'whiteboard,notes', 'x,y,z'])
  const pinned = pinTool(pinTool(three, 'y'), 'whiteboard')
  assert.deepEqual(ids(pinned), ['y,whiteboard', 'notes', 'x,z'])
  assert.deepEqual(ids(moveTool(pinned, 'whiteboard', -1)), ['whiteboard,y', 'notes', 'x,z'])
  assert.deepEqual(ids(moveTool(pinned, 'y', -1)), ids(pinned))
  assert.deepEqual(ids(moveTool(pinned, 'x', 1)), ['y,whiteboard', 'notes', 'z,x']) // past the pinned one between them
  assert.deepEqual(ids(pinTool(pinned, 'y')), ['whiteboard', 'notes', 'x,y,z'])
  assert.deepEqual(deleteTool(pinned, 'y').pinned, ['whiteboard'])
})

test('pins are saved and read back, repeated ones once, and unknown ones are kept but not shown', () => {
  const s = { ...full, pinned: ['later', 'y', 'whiteboard'] }
  assert.deepEqual(parseState(JSON.stringify(s)), s)
  assert.deepEqual(parseState(JSON.stringify({ ...s, pinned: ['later', 'y', null, 'y', 7, 'whiteboard', 'later'] })), s)
  assert.deepEqual(levelsOf(s).pinned.map((t) => t.id), ['y', 'whiteboard'])
})

test('moving, pinning and deleting leave the unknown pins where they are', () => {
  const s = { ...full, pinned: ['later', 'y', 'other', 'whiteboard', 'last'] }
  const pins = (s: State) => s.pinned.join()
  assert.equal(pins(moveTool(s, 'y', 1)), 'later,whiteboard,other,y,last')
  assert.deepEqual(moveTool(moveTool(s, 'y', 1), 'y', -1), s)
  assert.deepEqual(moveTool(s, 'y', -1), s)
  assert.deepEqual(moveTool(s, 'whiteboard', 1), s)
  assert.equal(moveTool(s, 'later', 1), s)
  assert.equal(pins(pinTool(s, 'y')), 'later,other,whiteboard,last')
  assert.equal(pins(pinTool(s, 'x')), 'later,y,other,whiteboard,last,x')
  const less = deleteTool(s, 'y')
  assert.equal(pins(less), 'later,other,whiteboard,last')
  assert.deepEqual(parseState(JSON.stringify(less)), less) // and its pin does not come back
})
