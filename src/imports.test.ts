import assert from 'node:assert/strict'
import { existsSync, globSync, readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { test } from 'node:test'

const ROOT = import.meta.dirname
const files = globSync('**/*.{ts,tsx}', { cwd: ROOT, exclude: ['windows/**'] }).map((f) => f.replaceAll('\\', '/')).filter((f) => !f.endsWith('.test.ts'))
const textOf = (file: string) => readFileSync(`${ROOT}/${file}`, 'utf8')

/** What a file loads from this folder. Types are gone by the time it runs, so they can come from anywhere. */
function importsOf(file: string): string[] {
  const found = [...textOf(file).matchAll(/^(?:import|export)\s(?:([^'"]*?)\sfrom\s)?['"](\.[^'"]+)['"]|\bimport\(\s*['"](\.[^'"]+)['"]/gm)]
  return found
    .filter(([, names]) => !names?.startsWith('type ') && !(names && /^\{(\s*type\s[^,}]+,?)+\s*\}$/.test(names)))
    .map(([, , from, late]) => posix.join(posix.dirname(file), from ?? late))
}

const RULES = /^features\/[^/]+\/rules\.ts$/
/** Who may import what. The first that fits a file counts. Pages, panels and themes follow with their packages. */
const MAY: [who: RegExp, what: RegExp[]][] = [
  [/^feature\.ts$/, []],
  [/^features\.ts$/, [/^features\/[^/]+\/feature\.ts$/]],
  [/^core\//, [/^core\//, /^features\.ts$/]],
  [/^features\/[^/]+\/(feature|rules)\.ts$/, [/^core\/dates\.ts$/, RULES]],
  [/^ui\//, [/^ui\//, /^core\//, /^features\.ts$/]],
  [/^features\//, [/^features\//, /^core\//, /^ui\//, /^storage\//]],
]

test('each file imports only what it may', () => {
  const wrong = files.flatMap((file) => {
    const may = MAY.find(([who]) => who.test(file))?.[1]
    return may ? importsOf(file).filter((from) => !may.some((m) => m.test(from))).map((from) => `${file} imports ${from}`) : []
  })
  assert.deepEqual(wrong, [])
})

test('every import is found, so that none slips through', () => {
  assert.ok(importsOf('core/state.ts').includes('features.ts'))
  assert.ok(!importsOf('core/state.ts').includes('feature.ts'), 'only types')
  assert.ok(importsOf('app/main.tsx').includes('features/notes/Notes.tsx'), 'loaded later')
  for (const file of files) for (const from of importsOf(file)) assert.ok(existsSync(`${ROOT}/${from}`), `${file}: ${from}`)
})

test('rules know nothing of the browser', () => {
  for (const file of files) if (RULES.test(file)) assert.doesNotMatch(textOf(file).replace(/\/\*[^]*?\*\/|\/\/.*/g, ''), /\b(document|window|localStorage)\b/, file)
})

test('only one place knows the Windows app', () => {
  const knows = (what: RegExp) => files.filter((f) => what.test(textOf(f)))
  assert.deepEqual(knows(/@tauri-apps/), ['storage/windows.ts'])
  assert.deepEqual(knows(/__TAURI/), ['storage/disk.ts'])
  assert.deepEqual(files.filter((f) => importsOf(f).includes('storage/windows.ts')), ['storage/disk.ts'])
  assert.doesNotMatch(textOf('storage/disk.ts'), /^import .*windows\.ts/m, 'a browser never loads it')
})

test('every feature that has facts is on the list', () => {
  assert.deepEqual(importsOf('features.ts').sort(), files.filter((f) => /^features\/[^/]+\/feature\.ts$/.test(f)).sort())
})
