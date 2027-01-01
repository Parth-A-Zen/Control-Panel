import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { PIECES, parseState, stateText, type State } from '../core/state.ts'
import { freeName } from '../features/files/rules.ts'
import { BACKUPS, DATA, stamp } from '../storage/folder.ts'
import { USE, act, todayText } from './commands.ts'

/** Lets an AI, or any other program, read and change the data in the folder on the computer. GUIDE.md says how. The app takes over what changed when it is looked at again. */

export const versionOf = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 12)
/** Files, folders and the trash are not in this file, and what was set aside as damaged is not to be touched. */
const PARTS = new Set(PIECES.flatMap((p) => Object.keys({ ...p.first, ...p.later })).filter((k) => !['files', 'folders', 'trash'].includes(k)))

export function show(text: string, saved: string, parts: string[] = []): object {
  const all = JSON.parse(text)
  const unknown = parts.find((p) => !PARTS.has(p))
  if (unknown) throw new Error(`There is no “${unknown}”. There are: ${[...PARTS].sort().join(', ')}`)
  return { version: versionOf(text), saved, ...Object.fromEntries((parts.length ? parts : Object.keys(all).filter((k) => PARTS.has(k))).map((p) => [p, all[p] ?? null])) }
}

/** The text with the given parts in place of those that are there. Throws if anything in them would be lost or repaired by the app. */
export function change(text: string, { version, saved: _, ...parts }: Record<string, unknown>): string {
  if (version !== versionOf(text)) throw new Error('The data has changed since it was read, or “version” is missing. Show it again and make the change in that.')
  const names = Object.keys(parts)
  const unknown = names.find((p) => !PARTS.has(p))
  if (unknown) throw new Error(`There is no “${unknown}”.`)
  if (!names.length) throw new Error('There is nothing to change.')
  const next = stateText(parseState(JSON.stringify({ ...JSON.parse(text), ...parts })))
  const read = JSON.parse(next)
  const other = names.find((p) => !isDeepStrictEqual(read[p], parts[p]))
  if (other) throw new Error(`“${other}” is not right. The app would ${other in read ? `read it as: ${JSON.stringify(read[other])}` : 'set it aside as damaged.'}`)
  return next
}

/** Puts `next` in place of `text`, all or nothing, with a copy of what was there. Gives back where that is. Throws if the data is no longer `text`. */
export function save(folder: string, text: string, next: string): string {
  const [at, backups] = [join(folder, DATA), join(folder, BACKUPS)]
  // Two at the same moment do not write over each other's.
  const fresh = `${at}.${process.pid}.new`
  mkdirSync(backups, { recursive: true })
  // Short commands can follow each other within a second, and each copy is kept.
  const backup = join(backups, freeName(new Set(readdirSync(backups).map((n) => n.toLowerCase())), `control-panel ${stamp(new Date())} before an agent.json`))
  // shortcut: one copy for each change, never cleared; drop the oldest when there are hundreds
  copyFileSync(at, backup)
  try {
    writeFileSync(fresh, next)
    if (readFileSync(at, 'utf8') !== text) throw new Error('The data was changed at this moment. Show it again.')
    renameSync(fresh, at)
  } finally {
    rmSync(fresh, { force: true })
  }
  return backup
}

/** What goes in the file. Throws if the app would read it as something else. */
function textOf(state: State): string {
  const text = stateText(state)
  const next = stateText(parseState(text))
  if (!isDeepStrictEqual(JSON.parse(next), JSON.parse(text))) throw new Error('The app would not read this back as it is. Nothing was changed.')
  return next
}

if (import.meta.main) {
  try {
    const [folder, what, ...parts] = process.argv.slice(2)
    if (!folder || !what) throw new Error(`Use: node data.ts <folder> and then one of\n  ${USE}`)
    const at = join(resolve(folder), DATA)
    const text = readFileSync(at, 'utf8')
    const saved = statSync(at).mtime.toLocaleString('en-GB')
    if (what === 'show') console.log(JSON.stringify(show(text, saved, parts), null, 2))
    else if (what === 'guide') {
      const own = fileURLToPath(import.meta.url)
      writeFileSync(join(resolve(folder), 'AGENTS.md'), readFileSync(new URL('GUIDE.md', import.meta.url), 'utf8').replaceAll('TOOL', `node "${own}" "${resolve(folder)}"`))
      console.log('AGENTS.md is in the folder.')
    } else if (what === 'change') {
      const next = change(text, JSON.parse(readFileSync(parts[0] ?? 0, 'utf8').replace(/^\uFEFF/, '')))
      console.log(`Saved. The data from before is in ${save(resolve(folder), text, next)}`)
    } else {
      const now = new Date()
      const state = parseState(text)
      if (what === 'today' && !parts.length) console.log(todayText(state, saved, now))
      else {
        const { state: next, said } = act(state, [what, ...parts], now)
        if (next !== state) save(resolve(folder), text, textOf(next))
        console.log(said)
      }
    }
  } catch (e) {
    console.error((e as Error).message)
    process.exitCode = 1
  }
}
