import assert from 'node:assert/strict'
import { test } from 'node:test'
import { initialState, type State } from '../core/state.ts'
import { addTask } from '../features/tasks/rules.ts'

// This tab, with a stand-in for storage and locks. What another tab saves arrives only with `hears`, as in a browser.
const kept = new Map<string, string>()
let full = false
const held: string[] = []
const events = new EventTarget()
Object.assign(globalThis, {
  localStorage: {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (full) throw new Error('full')
      kept.set(key, value)
    },
    removeItem: (key: string) => kept.delete(key),
  },
  addEventListener: events.addEventListener.bind(events),
  removeEventListener: events.removeEventListener.bind(events),
})
let queue: Promise<unknown> = Promise.resolve()
let hasTurn = true
/** Called when this tab has been told the last save, and is about to make its own. */
let aboutToSave = () => {}
const clientId = 'this tab'
Object.defineProperty(globalThis, 'navigator', { value: { locks: {
  query: async () => ({ held: [...held.map((name) => ({ name, clientId: name.endsWith(clientId) ? clientId : name.startsWith('control-panel-save') ? 'another' : clientId })), ...(hasTurn ? [{ name: 'control-panel-turn', clientId }] : [])] }),
  request: (name: string, ...rest: unknown[]) => {
    const work = rest.at(-1) as () => Promise<void>
    if (name === 'control-panel-turn') return (queue = queue.then(() => new Promise((ok) => setTimeout(ok))).then(work))
    held.push(name)
    if (name.startsWith('control-panel-save')) aboutToSave()
    return work().finally(() => held.splice(held.indexOf(name), 1))
  },
} } })

const KEY = 'control-panel'
const tell = (key: string) => events.dispatchEvent(Object.assign(new Event('storage'), { key }))
const hears = (text: string, number: number) => {
  kept.set(KEY, text)
  tell(KEY)
  kept.set('control-panel-count', String(number))
  tell('control-panel-count')
}
const add = (title: string) => (s: State) => addTask(s, { id: title, title, day: '', time: '' })
const titles = (s: State) => s.tasks.map((t) => t.title).join()
const inStorage = () => titles(JSON.parse(kept.get(KEY)!))

const { follow, latest, make, saved, start } = await import('./stateStore.ts')
const said: string[] = []
start()
follow({ heard: (s) => said.push(`heard ${titles(s)}`), saved: (ok) => said.push(ok ? 'saved' : 'not saved') })

test('a change is there at once, and those made together are saved together', async () => {
  assert.equal(titles(make(add('a'))), 'a')
  assert.equal(titles(make(add('b'))), 'a,b')
  assert.equal(kept.get(KEY), undefined)
  await saved()
  assert.equal(inStorage(), 'a,b')
  assert.deepEqual(said.splice(0), ['saved'])
  assert.deepEqual(held, [`control-panel-save 1 ${clientId}`])
})

test('a change waits for the save another tab made just before, and goes on top of it', async () => {
  held.push('control-panel-save 2')
  assert.equal(titles(make(add('mine'))), 'a,b,mine')
  await new Promise((ok) => setTimeout(ok, 1300))
  assert.equal(inStorage(), 'a,b', 'nothing is saved over it, however long it takes')
  hears(JSON.stringify(add('theirs')(JSON.parse(kept.get(KEY)!))), 2)
  assert.equal(titles(latest()), 'a,b,theirs,mine', 'and what is on screen stays there')
  await saved()
  assert.equal(inStorage(), 'a,b,theirs,mine')
  assert.deepEqual(said.splice(0), ['heard a,b,theirs,mine', 'saved'])
  held.splice(held.indexOf('control-panel-save 2'), 1)
  assert.deepEqual(held, [`control-panel-save 3 ${clientId}`])
})

test('a tab that stood still just before saving asks again, and hears what was saved meanwhile', async () => {
  const [now, before] = [performance.now.bind(performance), kept.get(KEY)!]
  aboutToSave = () => {
    aboutToSave = () => {}
    performance.now = () => now() + 60000
    held.push('control-panel-save 4')
    hears(JSON.stringify(add('meanwhile')(JSON.parse(before))), 4)
  }
  make(add('late'))
  await saved()
  assert.equal(inStorage(), 'a,b,theirs,mine,meanwhile,late')
  held.splice(held.indexOf('control-panel-save 4'), 1)

  aboutToSave = () => {
    aboutToSave = () => {}
    performance.now = () => now() + 120000
    hasTurn = false // taken by another tab, which has it for a while
    setTimeout(() => {
      assert.equal(inStorage(), 'a,b,theirs,mine,meanwhile,late', 'not without the turn')
      hasTurn = true
    }, 50)
  }
  make(add('later'))
  await saved()
  assert.equal(inStorage(), 'a,b,theirs,mine,meanwhile,late,later')
  said.length = 0
  make((s) => ({ ...s, tasks: s.tasks.slice(0, 4) }))
  await saved()
  said.length = 0
})

test('what could not be saved stays, also when another tab saves, and goes along with the next change', async () => {
  full = true
  make(add('unsaved'))
  await saved()
  assert.deepEqual(said.splice(0), ['not saved'])
  tell(KEY)
  assert.equal(titles(latest()), 'a,b,theirs,mine,unsaved')
  full = false
  hears(JSON.stringify({ ...initialState, tasks: JSON.parse(kept.get(KEY)!).tasks.slice(0, 1) }), 50)
  assert.equal(titles(latest()), 'a,unsaved')
  make(add('next'))
  await saved()
  assert.equal(inStorage(), 'a,unsaved,next')
  said.length = 0
})

test('a tab that is left saves without waiting for its turn', async () => {
  held.push('control-panel-save 99')
  make(add('last'))
  events.dispatchEvent(new Event('pagehide'))
  assert.equal(inStorage(), 'a,unsaved,next,last')
  held.splice(held.indexOf('control-panel-save 99'), 1)
  await saved()
})

test('when storage is cleared or damaged, what is here is saved again', async () => {
  const all = titles(latest())
  kept.clear()
  tell(KEY)
  assert.equal(titles(latest()), all)
  hears('{oops', 0)
  assert.equal(titles(latest()), all)
  assert.equal(kept.get('control-panel-damaged'), '{oops')
  make((s) => s)
  await saved()
  assert.equal(inStorage(), all)
})
