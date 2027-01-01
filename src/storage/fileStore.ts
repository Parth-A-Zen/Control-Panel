import { useEffect, useMemo } from 'react'
import type { State } from '../core/state.ts'
import { kindOf, typeOf, type Item, type StoredFile } from '../features/files/rules.ts'
import { allSaved, load, saved } from './stateStore.ts'

/** The contents of files, and a small picture of each image. Apart from the rest, which has room for only about 5 MB. */
const STORES = ['contents', 'pictures', 'notes'] as const
let opening: Promise<IDBDatabase> | null = null
function open() {
  opening ??= new Promise<IDBDatabase>((ok, fail) => {
    const asked = indexedDB.open('control-panel-files', 3)
    asked.onupgradeneeded = () => {
      if (asked.result.objectStoreNames.contains('folder')) asked.transaction!.objectStore('folder').name = 'notes' // as it was called for a while
      for (const name of STORES) if (!asked.result.objectStoreNames.contains(name)) asked.result.createObjectStore(name)
    }
    asked.onerror = () => fail(asked.error)
    asked.onsuccess = () => {
      const db = asked.result
      db.onclose = () => (opening = null)
      db.onversionchange = () => {
        db.close()
        opening = null
      }
      ok(db)
    }
  })
  opening.catch(() => (opening = null)) // so that the next time asks again
  return opening
}

/** Done only once it is safely on the disk. */
async function run<T>(mode: IDBTransactionMode, work: (contents: IDBObjectStore, pictures: IDBObjectStore, notes: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((ok, fail) => {
    const all = db.transaction(STORES, mode, { durability: 'strict' })
    const asked = work(all.objectStore('contents'), all.objectStore('pictures'), all.objectStore('notes'))
    all.oncomplete = () => ok(asked.result)
    all.onabort = () => fail(all.error ?? asked.error)
  })
}

export async function keep(id: string, file: File) {
  const picture = kindOf(typeOf(file.name)) === 'image' ? await pictureOf(file, file.name).catch(() => null) : null
  const put = () => run('readwrite', (contents, pictures) => {
    if (picture) pictures.put(picture, id)
    return contents.put(file, id)
  })
  await put().catch(async (e) => {
    if (e?.name !== 'QuotaExceededError') throw e
    // The browser takes a moment to give back the room of a file deleted just before.
    await new Promise((ok) => setTimeout(ok, 1500))
    return put()
  })
  navigator.storage.persist().catch(() => {}) // asks the browser not to clear it by itself
}

/** Things with a name of their own, such as what sync.ts knows of the folder in use. */
export const readNote = <T>(name: string) => run<T | undefined>('readonly', (_, __, notes) => notes.get(name))
export const writeNote = (note: unknown, name: string) => run('readwrite', (_, __, notes) => notes.put(note, name))

/** The files whose contents are in this browser. */
export const keptIds = async () => new Set((await run('readonly', (contents) => contents.getAllKeys())) as string[])
export const readKept = (id: string) => run<Blob | undefined>('readonly', (contents) => contents.get(id))
export const dropKept = async (ids: string[]) => {
  if (ids.length) await run('readwrite', (contents) => ids.map((id) => contents.delete(id)).at(-1)!)
}

/** Reads a file that is in the folder on the computer. Set by sync.ts. */
export const folder: { read?: (id: string) => Promise<File | null>; address?: (id: string) => string | null | undefined } = {}

/** One of a file in the folder also says from when it is, as that file can change. */
type Picture = Blob | { picture: Blob; changed: number }
/** One at a time, as a photo takes some 50 MB until its picture is made. */
let making: Promise<unknown> = Promise.resolve()
/** When it still has to be made, `wanted` is asked once it is its turn. */
export async function readPicture({ id, name, changed }: StoredFile, wanted: () => boolean): Promise<Blob | null> {
  const kept = await run<Picture | undefined>('readonly', (_, pictures) => pictures.get(id))
  const old = kept instanceof Blob ? kept : kept?.picture ?? null
  if (kept && (kept instanceof Blob ? !changed : kept.changed === changed)) return old
  const made = making.then(async () => {
    const file = wanted() && (await folder.read?.(id))
    if (!file) return old
    const picture = await pictureOf(file, name)
    await run('readwrite', (_, pictures) => pictures.put({ picture, changed: file.lastModified }, id))
    return picture
  })
  making = made.catch(() => {})
  return made
}
export async function dropPictures(but: Item[]) {
  const listed = new Set<unknown>(but.map((i) => i.id))
  const gone = (await run('readonly', (_, pictures) => pictures.getAllKeys())).filter((id) => !listed.has(id))
  if (gone.length) await run('readwrite', (_, pictures) => gone.map((id) => pictures.delete(id)).at(-1)!)
}

/** The contents, as the kind the list says and never as what the file itself claims. Null when they are gone. */
export async function read({ id, type }: StoredFile): Promise<Blob | null> {
  try {
    const blob = (await folder.read?.(id)) ?? (await readKept(id))
    if (!blob) return null
    await blob.slice(0, 1).arrayBuffer() // it can be listed and still be gone from the disk
    return blob.slice(0, blob.size, type || 'application/octet-stream')
  } catch {
    return null
  }
}

/** False when the contents are gone. */
export async function download(file: StoredFile) {
  const blob = await read({ ...file, type: '' })
  if (!blob) return false
  const url = URL.createObjectURL(blob)
  Object.assign(document.createElement('a'), { href: url, download: file.name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10000) // once the browser has surely begun
  return true
}

/** Larger than a tile, for sharp screens. Memory grows with it. */
const [WIDE, HIGH] = [320, 240]
async function pictureOf(file: File, name: string) {
  const url = URL.createObjectURL(file.slice(0, file.size, typeOf(name)))
  const image = new Image()
  try {
    image.src = url
    await image.decode()
    const { naturalWidth: w, naturalHeight: h } = image
    const scale = Math.max(WIDE / w, HIGH / h) // fills it, and what sticks out is cut off
    const canvas = new OffscreenCanvas(WIDE, HIGH)
    const paint = canvas.getContext('2d', { willReadFrequently: true })! // or the whole photo goes to the graphics card, and stays there for a while
    paint.imageSmoothingQuality = 'high'
    paint.drawImage(image, (WIDE - w * scale) / 2, (HIGH - h * scale) / 2, w * scale, h * scale)
    return await canvas.convertToBlob({ type: 'image/webp', quality: 0.8 })
  } finally {
    image.src = ''
    URL.revokeObjectURL(url)
  }
}

/** Held by every tab that still offers to bring a file back, so that no other tab empties the trash. */
const LOCK = 'control-panel-files'
let release = async () => {}
/** Call this before deleting a file. */
export const holdTrash = () => new Promise<void>((ok) => {
  const released = navigator.locks.request(LOCK, { mode: 'shared' }, () => {
    const last = release
    return new Promise<void>((done) => {
      release = () => {
        done()
        return released
      }
      last()
      ok()
    })
  })
})

/** Removes the contents of deleted files, once no undo can bring them back. */
export function useEmptyTrash(trash: string[], undoable: StoredFile[] | undefined, arrive: (change: (state: State) => State) => unknown) {
  const held = useMemo(() => {
    const waiting = new Set(trash)
    return !waiting.size || !!undoable?.some((f) => waiting.has(f.id))
  }, [trash, undoable])
  useEffect(() => {
    if (held) return
    // If another tab holds it, that one does this later, or the next visit does. An undo has to be saved before anyone may empty it.
    saved().then(() => allSaved() ? release() : Promise.reject()).then(() => navigator.locks.request(LOCK, { ifAvailable: true }, async (lock) => {
      if (lock) await saved()
      const gone = lock && allSaved() ? [...load().state.trash] : [] // what is saved counts, as this tab may be behind
      // What is in the folder on the computer has to be known as deleted until it is out of there.
      const still = new Set((await readNote<{ items: Item[] }>('link'))?.items.map((i) => i.id))
      for (let i = gone.length; i--; ) if (still.has(gone[i])) gone.splice(i, 1)
      if (!gone.length) return
      await run('readwrite', (contents, pictures) => {
        for (const id of gone) pictures.delete(id)
        return gone.map((id) => contents.delete(id)).at(-1)!
      })
      const removed = new Set(gone)
      arrive((s) => ({ ...s, trash: s.trash.filter((id) => !removed.has(id)) }))
    })).catch(() => {}) // tried again on the next visit
  }, [held, trash])
}
