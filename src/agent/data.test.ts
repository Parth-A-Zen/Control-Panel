import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BLANK, parseState, stateText } from '../core/state.ts'
import { FIRST } from '../features/tree/rules.ts'
import { change, show, versionOf } from './data.ts'

const version = versionOf(BLANK)

test('a part that was shown can be given back changed, and the rest stays', () => {
  assert.deepEqual(show(BLANK, 'now', ['habits', 'skills']), { version, saved: 'now', habits: [], skills: null })
  const next = change(BLANK, { version, saved: 'now', skills: FIRST })
  assert.deepEqual(JSON.parse(next), { ...JSON.parse(BLANK), skills: FIRST })
  assert.equal(stateText(parseState(next)), next, 'as the app writes it')
})

test('nothing is lost or repaired unseen', () => {
  const refused = (parts: object, why: RegExp) => assert.throws(() => change(BLANK, { version, ...parts }), why)
  refused({ version: 'old', skills: FIRST }, /has changed/)
  refused({}, /nothing/)
  refused({ skils: FIRST }, /no “skils”/)
  refused({ files: [] }, /no “files”/)
  refused({ skills: [{ ...FIRST[0], parent: 'gone' }] }, /read it as/)
  refused({ skills: 5 }, /set it aside/)
  refused({ tasks: 5 }, /./)
  assert.throws(() => show(BLANK, '', ['x']), /There are: .*tasks/)
})
