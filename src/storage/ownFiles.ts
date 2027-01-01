import { sameContents, type Disk } from './disk.ts'

/**
 * Files that belong to a feature and have nothing to do with those in Files, such as the pictures on its page.
 * A new one is stored in this browser first. Where there is a folder on the computer, sync.ts has it moved there, into a folder of the feature's own.
 * The app never changes such a file, and gives each a name that nothing else can have, so nothing is ever replaced.
 */
// shortcut: for one feature, make this a list when a second one needs it.
export type Own = {
  /** Its folder, inside the one on the computer. */
  folder: string
  /** From what is saved now: the names that are needed, also by an undo, and those that can go for good. That folder may hold other files too, so only names that the feature made up itself may go. */
  names: () => { needed: string[]; gone: string[] }
}
let own: Own | null = null
/** The folder on the computer. Set by sync.ts. */
export const place: { disk: () => Disk | null } = { disk: () => null }

/** Apart from the database of Files. `files` waits to go to the folder, or stays when there is none. What is in `made` can be made again. */
let opening: Promise<IDBDatabase> | null = null
function open() {
  opening ??= new Promise<IDBDatabase>((ok, fail) => {
    const asked = indexedDB.open('control-panel-own', 1)
    asked.onupgradeneeded = () => {
      asked.result.createObjectStore('files')
      asked.result.createObjectStore('made')
    }
    asked.onerror = () => fail(asked.error)
    asked.onsuccess = () => {
      asked.result.onclose = () => (opening = null)
      ok(asked.result)
    }
  })
  opening.catch(() => (opening = null)) // so that the next time asks again
  return opening
}
/** Done only once it is safely on the disk. */
async function run<T>(name: 'files' | 'made', mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((ok, fail) => {
    const all = db.transaction(name, mode, { durability: 'strict' })
    const asked = work(all.objectStore(name))
    all.oncomplete = () => ok(asked.result)
    all.onabort = () => fail(all.error ?? asked.error)
  })
}
/** This browser's own storage. The tests bring another one. */
export const browser = {
  names: () => run('files', 'readonly', (s) => s.getAllKeys()) as Promise<string[]>,
  get: (name: string) => run<Blob | undefined>('files', 'readonly', (s) => s.get(name)),
  put: (name: string, file: Blob) => run('files', 'readwrite', (s) => s.put(file, name)),
  drop: (name: string) => run('files', 'readwrite', (s) => s.delete(name)),
  dropMade: (name: string) => run('made', 'readwrite', (s) => s.delete(name)),
}
/** Something made from a file, such as a smaller picture. */
export const readMade = <T>(name: string) => run<T | undefined>('made', 'readonly', (s) => s.get(name))
export const writeMade = (name: string, made: unknown) => run('made', 'readwrite', (s) => s.put(made, name))

/** Stores a file. Only once this is done may the data name it. */
export async function keepOwn(name: string, file: Blob) {
  await browser.put(name, file)
  navigator.storage.persist().catch(() => {}) // asks the browser not to clear it by itself
}
/** `changed` is when it was last changed in the folder, or 0 for one that is still in this browser. Null when it is in neither, or the folder is out of reach. */
export async function readOwn(name: string): Promise<{ file: Blob; changed: number } | null> {
  const there = await place.disk()?.read([own!.folder, name]).catch(() => null)
  if (there) return { file: there, changed: there.lastModified }
  const file = await browser.get(name)
  return file ? { file, changed: 0 } : null
}

/** Puts a file in the folder. What is there already stays, and then this says whether it is the same. */
async function putThere(disk: Disk, folder: string, name: string, file: Blob) {
  const there = await disk.read([folder, name])
  if (there) return sameContents(file, there)
  await disk.makeFolder([folder])
  if (await sameContents(file, await disk.write([folder, name], file))) return true
  await disk.remove([folder, name])
  throw new Error('The copy is not the same')
}
/** Changed in the folder before the one here was let go. Both stay, and are not compared again on this visit. */
const apart = new Set<string>()

/** Moves what waits in this browser to the folder, and removes what can go. For sync.ts, once the data is settled. One that fails does not hold up the others. */
export async function settleOwn(disk: Disk) {
  if (!own) return
  const { folder, names } = own
  const { needed, gone } = names()
  const failed: unknown[] = []
  const waiting = new Set(needed.length ? await browser.names() : [])
  for (const name of needed) {
    if (!waiting.has(name) || apart.has(name)) continue
    try {
      const file = await browser.get(name)
      if (!file) continue // another tab was first
      if (await putThere(disk, folder, name, file)) await browser.drop(name)
      else apart.add(name)
    } catch (e) {
      failed.push(e)
    }
  }
  await clear(gone, disk).catch((e) => failed.push(e))
  if (failed.length) throw failed[0]
}

async function clear(gone: string[], disk?: Disk) {
  for (const name of gone) {
    if (await disk?.read([own!.folder, name])) await disk!.remove([own!.folder, name])
    await browser.drop(name)
    await browser.dropMade(name)
  }
}

/** Copies everything to another folder, before that one is used. Nothing here or in the old one is removed. */
export async function copyOwn(next: Disk, old: Disk | null) {
  if (!own) return
  for (const name of own.names().needed) {
    const file = (await old?.read([own.folder, name])) ?? (await browser.get(name))
    if (file) await putThere(next, own.folder, name, file)
  }
}

/** Call changed() of sync.ts after this, so that what waits goes to the folder. */
export async function lookAfter(files: Own) {
  own = files
  if (!place.disk()) await clear(files.names().gone)
}
