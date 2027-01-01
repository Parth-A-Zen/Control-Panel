import { invoke } from '@tauri-apps/api/core'
import type { Disk, Seen } from './disk.ts'

// The one place that knows the Windows app. Only loaded in there, by disk.ts. What it asks for is in src/windows/src/main.rs.

/** Rust gives back only the name of what went wrong. */
const call = <T>(what: string, args?: Record<string, unknown> | Uint8Array, headers?: Record<string, string>) =>
  invoke<T>(what, args, headers && { headers }).catch((e) => {
    throw new DOMException('', String(e))
  })

/** How much is written at once. */
const PIECE = 8e6

/** `where` is the path of a folder, or '' for Data beside the app, wherever that is. */
export function openDisk(where: string): Disk {
  const at = <T>(what: string, path: string[], more?: object) => call<T>(`disk_${what}`, { root: where, path, ...more })
  const about = (path: string[]) => at<Seen | null>('about', path)
  const read = async (path: string[]): Promise<File | null> => {
    const seen = await about(path)
    if (!seen) return null
    const pieces: Blob[] = [] // the browser part keeps these, so that only one is in the page's own memory
    for (let from = 0; from < seen.size!; ) {
      const piece = await at<ArrayBuffer>('read', path, { from })
      if (!piece.byteLength) break
      from += piece.byteLength
      pieces.push(new Blob([piece]))
    }
    const file = new File(pieces, seen.name, { lastModified: seen.changed })
    const after = await about(path)
    if (file.size !== seen.size || after?.size !== seen.size || after?.changed !== seen.changed) throw new DOMException('', 'NotReadableError') // changed meanwhile
    return file
  }
  return {
    name: where.split('\\').filter(Boolean).at(-1) ?? 'Data',
    where,
    allowed: async () => true,
    same: async (other) => other.where === where,
    list: (path) => at('list', path),
    has: (path) => at('has', path),
    read,
    address: (path) => `http://disk.localhost/?${new URLSearchParams([where, ...path].map((name) => ['n', name]))}`,
    write: async (path, contents) => {
      const id = await at<number>('start', path)
      try {
        for (let from = 0; from < contents.size; from += PIECE) {
          await call('disk_add', new Uint8Array(await contents.slice(from, from + PIECE).arrayBuffer()), { write: String(id) })
        }
      } catch (e) {
        await call('disk_stop', { id }).catch(() => {})
        throw e
      }
      const seen = await call<Seen>('disk_end', { id, size: contents.size })
      // Rust has made sure that it is whole and on the disk, so a large file is not read back.
      return new File([contents], seen.name, { lastModified: seen.changed })
    },
    makeFolder: (path) => at('make', path),
    move: (path, to) => at('move', path, { to }),
    remove: (path) => at('remove', path),
  }
}

export async function pickDisk(): Promise<Disk | null> {
  const where = await call<string | null>('pick')
  return where === null ? null : openDisk(where)
}

/** Before a window closes, what is not saved yet is saved. */
export const onClose = (save: () => Promise<unknown>) => addEventListener('app-close', () => {
  void save().catch(() => {}).then(() => call('close', { day: document.documentElement.style.colorScheme === 'light' }))
})

let latest: Notice | null = null
/** In place of a Notification, which shows nothing here. A click brings the app to the front by itself. */
export class Notice {
  onclick: (() => void) | null = null
  constructor(title: string, { body = '' }: NotificationOptions) {
    latest = this
    void call('tell', { title, text: body })
  }
  close() {
    if (latest === this) void call('untell')
  }
}
