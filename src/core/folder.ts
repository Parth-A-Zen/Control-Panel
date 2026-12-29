import { freeName, isFolder, safeName, typeOf, type Item, type StoredFile } from './files.ts'
import { dayKey, initialState, type State } from './panel.ts'

// The rules for keeping everything in a folder on the computer. Nothing here touches the disk itself.

/** In the chosen folder. Nothing else in it is ever read or changed. */
export const DATA = 'control-panel.json'
export const FILES = 'Files'
export const TRASH = 'Trash'
export const BACKUPS = 'Backups'

/** 2026-12-29 14.05.33, as a name for a file or folder. */
export const stamp = (now: Date) => `${dayKey(now)} ${now.toTimeString().slice(0, 8).replaceAll(':', '.')}`
/** Only what the app named itself is ever emptied, as the folder may have had a Trash of its own. */
export const isTrash = (name: string) => /^\d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d$/.test(name)

/** `name` is that of the file without its ending. */
export const backupName = (name: string, day: string) => `${name} ${day}.json`
/** The daily copies that can go. Copies made for another reason are not among them. */
export const oldBackups = (name: string, all: string[]) => all.filter((n) => n.startsWith(`${name} `) && /^\d{4}-\d\d-\d\d\.json$/.test(n.slice(name.length + 1))).sort().slice(0, -14)

/** What goes in the file. Always the same for the same data, so that it can be compared. The files are left out, as the folder itself is the list of those. */
export function stateText(state: State): string {
  const { files, folders, trash, ...rest } = state
  return JSON.stringify(Object.fromEntries(Object.entries(rest).sort(([a], [b]) => (a < b ? -1 : 1))), null, 2)
}
export const BLANK = stateText(initialState)

/** Which data counts. `known` is what both had when they last agreed, or null if they never did, `theirs` what is in the folder, if anything, and `blank` what there is before anything was done. */
export function whose(known: string | null, mine: string, theirs: string | null, blank: string): 'same' | 'mine' | 'theirs' | 'ask' {
  if (theirs === null) return 'mine'
  if (mine === theirs) return 'same'
  if (known === null) return mine === blank ? 'theirs' : 'ask'
  return mine === known ? 'theirs' : theirs === known ? 'mine' : 'ask'
}

export const itemsOf = ({ files, folders }: Pick<State, 'files' | 'folders'>): Item[] => [...folders, ...files]
export const listsOf = (items: Item[]): Pick<State, 'files' | 'folders'> => ({ folders: items.filter(isFolder), files: items.filter((i): i is StoredFile => !isFolder(i)) })
const byId = (items: Iterable<Item>) => new Map([...items].map((i) => [i.id, i]))

const PARTS = ['id', 'name', 'folder', 'day', 'size', 'type', 'changed'] as const
const alike = (a: Partial<StoredFile>, b: Partial<StoredFile>) => PARTS.every((p) => a[p] === b[p])
export const sameItems = (a: Item[], b: Item[]) => a.length === b.length && a.every((item, i) => item === b[i] || alike(item as StoredFile, b[i] as StoredFile))

/** Turns `was` into `next` on a list where more may have been changed since. That is kept. */
export function mergeItems(now: Item[], was: Item[], next: Item[]): Item[] {
  const [is, before, after] = [byId(now), byId(was), byId(next)]
  const same = (a: Item, b: Item) => alike(a as StoredFile, b as StoredFile)
  return [
    ...next.flatMap((i) => {
      const [mine, old] = [is.get(i.id), before.get(i.id)]
      return !mine ? (old ? [] : i) : old && same(mine, old) ? i : mine
    }),
    ...now.filter((i) => !after.has(i.id) && !(before.has(i.id) && same(i, before.get(i.id)!))),
  ]
}

/** Something seen on the disk. A folder has no size, and comes before what is in it. */
export type Found = { path: string[]; size?: number; changed?: number }

/**
 * Compares what is on the disk with what is on the list. Things on the disk have no id, so they are known by where they are.
 * `before` is the disk as last seen, `mine` the list, `waiting` holds the files whose contents are still in this browser, and `deleted` what was deleted here.
 * What was changed here since counts as wanted, and what was changed on the disk as true.
 */
export function compare(before: Item[], mine: Item[], found: Found[], waiting: Set<string>, deleted: Set<string>, today: string, newId: () => string): { disk: Item[]; wanted: Item[] } {
  const old = byId(before)
  const listed = byId(mine)
  const key = (folder: string, name: string, isDir: boolean) => `${folder}/${isDir ? '' : '/'}${name}`
  const places = (items: Item[]) => new Map(items.map((i) => [key(i.folder, i.name, isFolder(i)), i.id]))
  const [wasAt, isAt] = [places(before), places(mine.filter((i) => !waiting.has(i.id)))]
  /** Gives each thing found an id, with that of the folder it is in. */
  const name = (find: (key: string) => string) => {
    const ids = new Map([['', '']])
    return found.map((f) => {
      const folder = ids.get(f.path.slice(0, -1).join('/'))!
      const id = find(key(folder, f.path.at(-1)!, f.size === undefined))
      if (f.size === undefined) ids.set(f.path.join('/'), id)
      return { ...f, id, folder }
    })
  }
  // What is still where it was last seen comes first, so that nothing else can pass for it.
  let n = 0
  const still = new Set(name((k) => wasAt.get(k) ?? `?${n++}`).map((f) => f.id))
  const given = new Set<string>()
  const disk = name((k) => {
    const [was, is] = [wasAt.get(k), isAt.get(k)]
    const id = was && !given.has(was) ? was : is && !still.has(is) && !given.has(is) ? is : newId()
    given.add(id)
    return id
  }).map(({ id, folder, path, size, changed }): Item => {
    const name = path.at(-1)!
    return size === undefined
      ? { id, name, folder, day: (old.get(id) ?? listed.get(id))?.day ?? today }
      : { id, name, folder, day: changed ? dayKey(new Date(changed)) : today, type: typeOf(name), size, changed }
  })

  const there = byId(disk)
  const wanted: Item[] = []
  for (const m of mine) {
    const [d, b] = [there.get(m.id), old.get(m.id)]
    if (d) wanted.push(b && (b.folder !== m.folder || b.name !== m.name) ? { ...d, folder: m.folder, name: m.name } : d)
    else if (waiting.has(m.id) || (isFolder(m) && !b)) wanted.push(m)
  }
  for (const d of disk) {
    if (listed.has(d.id)) continue
    const b = old.get(d.id)
    // Deleted here, unless it is another file by now. Only missing from the list is not enough.
    if (b && deleted.has(d.id) && (isFolder(d) || (b.size === d.size && (b as StoredFile).changed === d.changed))) continue
    wanted.push(d)
  }
  // A folder stays as long as something in it does.
  const kept = new Set(wanted.map((i) => i.id))
  for (let i = 0; i < wanted.length; i++) {
    const { folder } = wanted[i]
    if (!folder || kept.has(folder)) continue
    const around = there.get(folder) ?? listed.get(folder)
    if (around && isFolder(around)) {
      wanted.push(around)
      kept.add(folder)
    } else wanted[i] = { ...wanted[i], folder: '' }
  }
  // What is on the disk already keeps its name.
  const taken = new Map<string, Set<string>>()
  const names = (folder: string) => taken.get(folder) ?? taken.set(folder, new Set()).get(folder)!
  const settled = (i: Item) => there.get(i.id)?.folder === i.folder && there.get(i.id)?.name === i.name
  for (const i of wanted) if (settled(i)) names(i.folder).add(i.name.toLowerCase())
  return { disk, wanted: wanted.map((i) => (settled(i) ? i : { ...i, name: freeName(names(i.folder), safeName(i.name)) })) }
}

/** What was deleted: where it is in the trash, and everything in it. By the id of the outermost. */
export type Trashed = Record<string, { path: string[]; items: Item[] }>
/** One thing to do on the disk. `item` is as it will be, or for the trash as it is. */
export type Step = { do: 'make' | 'write' | 'move' | 'trash' | 'back'; item: Item }

/** An item with everything in it. */
export function branchIn(now: Map<string, Item>, id: string): Item[] {
  const inside = Map.groupBy(now.values(), (i) => i.folder)
  const all = [now.get(id)!]
  for (const i of all) all.push(...(inside.get(i.id) ?? [])) // also visits those added on the way
  return all
}

/** Where something is, by name, from the top. */
export function placeOf(now: Map<string, Item>, item: Item): string[] {
  const path = [item.name]
  for (let up = now.get(item.folder); up; up = now.get(up.folder)) path.unshift(up.name)
  return path
}

/** The disk after a step. */
export function applyStep(now: Map<string, Item>, step: Step, trashed: Trashed) {
  if (step.do === 'trash') return branchIn(now, step.item.id).forEach((i) => now.delete(i.id))
  if (step.do === 'back') for (const i of trashed[step.item.id].items) now.set(i.id, i)
  now.set(step.item.id, step.item)
}

/** What to do, in this order, to get the disk from one list to the other. Nothing ever lands on a name that is taken. */
export function plan(disk: Item[], wanted: Item[], trashed: Trashed): Step[] {
  const now = byId(disk)
  const steps: Step[] = []
  const spot = (i: Item) => `${i.folder}/${i.name.toLowerCase()}`
  const at = new Map(disk.map((i) => [spot(i), i.id]))
  const go = (step: Step) => {
    const was = now.get(step.item.id)
    if (was && at.get(spot(was)) === was.id) at.delete(spot(was))
    applyStep(now, step, trashed)
    if (step.do === 'back') for (const i of trashed[step.item.id].items) if (i.id !== step.item.id) at.set(spot(i), i.id)
    at.set(spot(step.item), step.item.id)
    steps.push(step)
  }
  // From the top down, so that a folder is always in place before anything goes into it.
  const inside = Map.groupBy(wanted, (i) => i.folder)
  const order = [...(inside.get('') ?? [])]
  for (const i of order) if (isFolder(i)) order.push(...(inside.get(i.id) ?? []))
  for (const item of order) {
    const is = now.get(item.id)
    if (is?.folder === item.folder && is.name === item.name) continue
    const other = now.get(at.get(spot(item)) ?? '')
    if (other && other.id !== item.id) {
      const names = new Set([...now.values(), ...wanted].filter((i) => i.folder === other.folder).map((i) => i.name.toLowerCase()))
      go({ do: 'move', item: { ...other, name: freeName(names, other.name) } })
    }
    go({ do: is ? 'move' : trashed[item.id] ? 'back' : isFolder(item) ? 'make' : 'write', item })
  }
  const stays = new Set(wanted.map((i) => i.id))
  const gone = [...now.values()].filter((i) => !stays.has(i.id))
  const going = new Set(gone.map((i) => i.id))
  for (const item of gone) if (!going.has(item.folder)) steps.push({ do: 'trash', item })
  return steps
}
