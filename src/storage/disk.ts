/**
 * A folder on the computer, as the rest of the app sees it. A path is a list of names from the top of that folder.
 * This is all that another version of the app, such as one for Windows, has to bring along.
 */
export type Disk = {
  name: string
  /** Something to keep, from which openDisk() makes it again on the next visit. */
  where: unknown
  /** Whether it may be used. Asking only works right after a click. */
  allowed: (ask?: boolean) => Promise<boolean>
  same: (other: Disk) => Promise<boolean>
  /** What is in a folder. Nothing if it is not there. */
  list: (path: string[]) => Promise<Seen[]>
  has: (path: string[]) => Promise<boolean>
  /** Null when it is not there. Any other trouble is an error, so that it is never taken for that. */
  read: (path: string[]) => Promise<File | null>
  /** Where a sound or video plays from, piece by piece. Without it, it has to be read first. */
  address?: (path: string[]) => string
  /** All or nothing: until the last byte is there, what was there before stays. */
  write: (path: string[], contents: Blob) => Promise<File>
  makeFolder: (path: string[]) => Promise<void>
  /** Never replaces anything. */
  move: (from: string[], to: string[]) => Promise<void>
  /** For good. */
  remove: (path: string[]) => Promise<void>
}
export type Seen = { name: string; size?: number; changed?: number }

// Not yet in TypeScript's own list.
type Handle = FileSystemHandle & { move?: (to: FileSystemDirectoryHandle, name: string) => Promise<void>; queryPermission?: (how: object) => Promise<string>; requestPermission?: (how: object) => Promise<string> }
type Folder = FileSystemDirectoryHandle & { values: () => AsyncIterable<FileSystemFileHandle | FileSystemDirectoryHandle> }
declare global {
  interface Window { showDirectoryPicker?: (how: object) => Promise<FileSystemDirectoryHandle> }
}

/** In the Windows app, a folder is reached in another way. A browser never loads that. */
export const inApp = '__TAURI_INTERNALS__' in globalThis
export const app = inApp ? await import('./windows.ts') : null
/** Where everything is kept before it is in the folder. */
export const HERE = inApp ? 'the app' : 'this browser'

export const canUseFolders = () => inApp || 'showDirectoryPicker' in window

/** Null when nothing was chosen. */
export async function pickDisk(): Promise<Disk | null> {
  if (app) return app.pickDisk()
  try {
    return openDisk(await window.showDirectoryPicker!({ id: 'control-panel', mode: 'readwrite' }))
  } catch (e) {
    if ((e as Error).name === 'AbortError') return null
    throw e
  }
}

const isMissing = (e: unknown) => (e as Error | null)?.name === 'NotFoundError'
/** What is still being written, and what Windows keeps hidden. */
const HIDDEN = /\.crswap$|^(desktop\.ini|thumbs\.db)$/i

/** Compared piece by piece, so that a large file does not have to fit in memory. */
export async function sameContents(a: Blob, b: Blob) {
  if (a.size !== b.size) return false
  const PIECE = 8e6
  for (let at = 0; at < a.size; at += PIECE) {
    const [x, y] = await Promise.all([a, b].map(async (blob) => new Uint8Array(await blob.slice(at, at + PIECE).arrayBuffer())))
    if (x.length !== y.length || !x.every((byte, i) => byte === y[i])) return false
  }
  return true
}

export function openDisk(where: unknown): Disk {
  if (app) return app.openDisk(where as string)
  const root = where as Folder & Handle
  const folderAt = async (path: string[], create = false) => {
    let dir = root as Folder
    for (const name of path) dir = (await dir.getDirectoryHandle(name, { create })) as Folder
    return dir
  }
  const around = (path: string[]) => folderAt(path.slice(0, -1))
  const find = async (path: string[]): Promise<(FileSystemFileHandle | FileSystemDirectoryHandle) & Handle> => {
    const dir = await around(path)
    return dir.getFileHandle(path.at(-1)!).catch((e) => {
      if (e.name !== 'TypeMismatchError') throw e
      return dir.getDirectoryHandle(path.at(-1)!)
    })
  }
  const has = (path: string[]) => find(path).then(() => true, (e) => {
    if (isMissing(e)) return false
    throw e
  })
  const write = async (path: string[], contents: Blob) => {
    const dir = await around(path)
    const was = await has(path)
    const handle = await dir.getFileHandle(path.at(-1)!, { create: true })
    try {
      // The browser writes to a file beside it, which takes its place on closing.
      const out = await handle.createWritable()
      try {
        await out.write(contents)
        await out.close()
      } catch (e) {
        await out.abort().catch(() => {})
        throw e
      }
      const written = await handle.getFile()
      if (written.size !== contents.size) throw new Error('It was not written whole')
      return written
    } catch (e) {
      if (!was) await dir.removeEntry(path.at(-1)!).catch(() => {}) // the empty one made above
      throw e
    }
  }
  const move = async (from: string[], to: string[]): Promise<void> => {
    // Only other capitals: for Windows that is the same name, so it goes by way of another.
    if (from.join('/') !== to.join('/') && from.join('/').toLowerCase() === to.join('/').toLowerCase()) {
      const between = [...from.slice(0, -1), `${from.at(-1)} ${crypto.randomUUID().slice(0, 8)}`]
      await move(from, between)
      return move(between, to)
    }
    if (await has(to)) throw new DOMException('That name is taken', 'InvalidModificationError')
    const it = await find(from)
    const dir = await around(to)
    if (it.move) {
      try {
        return await it.move(dir, to.at(-1)!)
      } catch {
        if (await has(to)) throw new DOMException('That name is taken', 'InvalidModificationError')
      } // not everything can be moved by the browser itself
    }
    const source = await around(from)
    if (it.kind === 'directory') {
      await dir.getDirectoryHandle(to.at(-1)!, { create: true })
      for await (const { name } of (it as Folder).values()) await move([...from, name], [...to, name])
    } else {
      const file = await it.getFile()
      const copy = await write(to, file)
      try {
        if (!(await sameContents(file, copy))) throw new Error('The copy is not the same')
        await source.removeEntry(from.at(-1)!)
      } catch (e) {
        if (await has(from)) await dir.removeEntry(to.at(-1)!).catch(() => {})
        throw e
      }
      return
    }
    await source.removeEntry(from.at(-1)!) // refused if something is still in it
  }
  return {
    name: root.name,
    where,
    allowed: async (ask) => {
      const how = { mode: 'readwrite' }
      return ((await (ask ? root.requestPermission : root.queryPermission)?.call(root, how)) ?? 'granted') === 'granted'
    },
    same: (other) => root.isSameEntry(other.where as FileSystemHandle),
    list: async (path) => {
      const all: Promise<Seen | null>[] = []
      try {
        for await (const one of (await folderAt(path)).values()) {
          if (HIDDEN.test(one.name)) continue
          all.push(one.kind === 'directory' ? Promise.resolve({ name: one.name }) : one.getFile().then(
            (f) => ({ name: one.name, size: f.size, changed: f.lastModified }),
            (e) => (isMissing(e) ? null : { name: one.name, size: 0, changed: 0 }), // there, but it cannot be read
          ))
        }
      } catch (e) {
        if (!isMissing(e)) throw e
      }
      return (await Promise.all(all)).filter((s) => s !== null)
    },
    has,
    read: async (path) => {
      try {
        return await (await (await around(path)).getFileHandle(path.at(-1)!)).getFile()
      } catch (e) {
        if (isMissing(e)) return null
        throw e
      }
    },
    write,
    makeFolder: async (path) => void (await folderAt(path, true)),
    move,
    remove: async (path) => (await around(path)).removeEntry(path.at(-1)!, { recursive: true }),
  }
}
