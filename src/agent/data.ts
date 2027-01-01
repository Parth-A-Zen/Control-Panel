import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { PIECES, parseState, stateText } from '../core/state.ts'
import { stamp } from '../storage/folder.ts'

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

if (import.meta.main) {
  try {
    const [folder, what, ...parts] = process.argv.slice(2)
    if (!folder || !['show', 'change', 'guide'].includes(what)) throw new Error('Use: node data.ts <folder> show [part ...] | change changed.json | guide')
    const at = join(resolve(folder), 'control-panel.json')
    const text = readFileSync(at, 'utf8')
    if (what === 'show') console.log(JSON.stringify(show(text, statSync(at).mtime.toLocaleString('en-GB'), parts), null, 2))
    else if (what === 'guide') {
      const own = fileURLToPath(import.meta.url)
      writeFileSync(join(resolve(folder), 'AGENTS.md'), readFileSync(new URL('GUIDE.md', import.meta.url), 'utf8').replaceAll('TOOL', `node "${own}" "${resolve(folder)}"`))
      console.log('AGENTS.md is in the folder.')
    } else {
      const next = change(text, JSON.parse(readFileSync(parts[0] ?? 0, 'utf8').replace(/^\uFEFF/, '')))
      const backup = join(resolve(folder), 'Backups', `control-panel ${stamp(new Date())} before an agent.json`)
      mkdirSync(join(resolve(folder), 'Backups'), { recursive: true })
      // shortcut: one copy for each change, never cleared; drop the oldest when there are hundreds
      copyFileSync(at, backup)
      writeFileSync(`${at}.new`, next)
      if (readFileSync(at, 'utf8') !== text) throw new Error('The data was changed at this moment. Show it again.')
      renameSync(`${at}.new`, at)
      console.log(`Saved. The data from before is in ${backup}`)
    }
  } catch (e) {
    console.error((e as Error).message)
    process.exitCode = 1
  }
}
