import { useEffect, useMemo } from 'react'
import { kindOf, typeOf, type StoredFile } from '../core/files.ts'
import type { State } from '../core/panel.ts'
import { load } from './storage.ts'

/** The contents of files, and a small picture of each image. Apart from the rest, which has room for only about 5 MB. */
let opening: Promise<IDBDatabase> | null = null
function open() {
  opening ??= new Promise<IDBDatabase>((ok, fail) => {
    const asked = indexedDB.open('control-panel-files', 1)
    asked.onupgradeneeded = () => {
      asked.result.createObjectStore('contents')
      asked.result.createObjectStore('pictures')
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
async function run<T>(mode: IDBTransactionMode, work: (contents: IDBObjectStore, pictures: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((ok, fail) => {
    const all = db.transaction(['contents', 'pictures'], mode, { durability: 'strict' })
    const asked = work(all.objectStore('contents'), all.objectStore('pictures'))
    all.oncomplete = () => ok(asked.result)
    all.onabort = () => fail(all.error ?? asked.error)
  })
}

export async function keep(id: string, file: File) {
  const picture = kindOf(typeOf(file.name)) === 'image' ? await pictureOf(file).catch(() => null) : null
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

export const readPicture = (id: string) => run<Blob | undefined>('readonly', (_, pictures) => pictures.get(id))

/** The contents, as the kind the list says and never as what the file itself claims. Null when they are gone. */
export async function read({ id, type }: StoredFile): Promise<Blob | null> {
  try {
    const blob = await run<Blob | undefined>('readonly', (contents) => contents.get(id))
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

/** Twice the size of a tile, for sharp screens. */
const [WIDE, HIGH] = [400, 300]
async function pictureOf(file: File) {
  const url = URL.createObjectURL(file.slice(0, file.size, typeOf(file.name)))
  const image = new Image()
  try {
    image.src = url
    await image.decode()
    const { naturalWidth: w, naturalHeight: h } = image
    const scale = Math.max(WIDE / w, HIGH / h) // fills it, and what sticks out is cut off
    const canvas = new OffscreenCanvas(WIDE, HIGH)
    const paint = canvas.getContext('2d')!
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
export function useEmptyTrash(trash: string[], undoable: StoredFile[] | undefined, arrive: (change: (state: State) => State) => void) {
  const held = useMemo(() => {
    const waiting = new Set(trash)
    return !waiting.size || !!undoable?.some((f) => waiting.has(f.id))
  }, [trash, undoable])
  useEffect(() => {
    if (held) return
    // If another tab holds it, that one does this later, or the next visit does.
    release().then(() => navigator.locks.request(LOCK, { ifAvailable: true }, async (lock) => {
      const gone = lock ? load().state.trash : [] // what is saved counts, as this tab may be behind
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
