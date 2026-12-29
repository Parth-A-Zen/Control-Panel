import assert from 'node:assert/strict'
import { test } from 'node:test'
import { initialState, parseState, type State } from './panel.ts'
import { addressOf, moveTool, saveTool } from './tools.ts'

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
  assert.equal(moveTool(full, 'x', -1), full)
  assert.equal(moveTool(full, 'gone', 1), full)
})

test('shortcuts are saved and read back, data from before them loads whole, and unsafe ones are refused', () => {
  assert.deepEqual(parseState(JSON.stringify(full)), full)
  const { tools, ...old } = { ...full, note: 'keep' }
  assert.deepEqual(parseState(JSON.stringify(old)), { ...old, tools: [] })
  for (const bad of ['x', [null], [{ ...tool('x'), url: 'javascript:alert(1)' }]]) assert.throws(() => parseState(JSON.stringify({ ...full, tools: bad })))
})
