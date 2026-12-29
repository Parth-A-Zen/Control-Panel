import type { State } from '../../core/state.ts'

/** `folder` is the one it is in, or '' for the top. Only the list knows about folders, so moving never touches contents. */
type Entry = { id: string; name: string; folder: string; day: string }
export type Folder = Entry & { size?: undefined }
/** `type` is one from the list below, or '' for a file that can only be downloaded. `day` is when it was added, or last changed on the disk (YYYY-MM-DD), and `changed` the exact moment of that. The contents are kept apart. */
export type StoredFile = Entry & { type: string; size: number; changed?: number }
export type Item = Folder | StoredFile
export type FilesData = {
  files: StoredFile[]
  folders: Folder[]
  /** Files and folders that were deleted while they may still be there. */
  trash: string[]
}
export type Kind = 'image' | 'pdf' | 'text' | 'sound' | 'video' | 'other'

/** The only files that are ever shown, by the end of their name, and what they are shown as. A web page is not one of them, as its scripts could read everything saved here. */
const TYPES = new Map(Object.entries({
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', svg: 'image/svg+xml',
  pdf: 'application/pdf',
  txt: 'text/plain', md: 'text/plain', csv: 'text/plain', log: 'text/plain', json: 'text/plain',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
}))
const KNOWN = new Set(TYPES.values())

export const typeOf = (name: string) => TYPES.get(/\.(\w+)$/.exec(name)?.[1].toLowerCase() ?? '') ?? ''

export function kindOf(type: string): Kind {
  if (!KNOWN.has(type)) return 'other'
  if (type === 'application/pdf') return 'pdf'
  return ({ image: 'image', text: 'text', audio: 'sound', video: 'video' } as const)[type.split('/')[0]]!
}

export const isFolder = (item: Item): item is Folder => item.size === undefined

/** What it is, in words. */
export function kindName(item: Item): string {
  if (isFolder(item)) return 'Folder'
  const kind = kindOf(item.type)
  if (kind !== 'other') return { image: 'Image', pdf: 'PDF', text: 'Text', sound: 'Sound', video: 'Video' }[kind]
  const ending = /.\.(\w{1,5})$/.exec(item.name)?.[1]
  return ending ? `${ending.toUpperCase()} file` : 'File'
}

export const SORTS = ['name', 'day', 'kind', 'size'] as const
export type Sort = { by: (typeof SORTS)[number]; down: boolean }
const names = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/** Folders always come first, and equal ones go by name. */
export function sortItems(items: Item[], { by, down }: Sort): Item[] {
  const way = down ? -1 : 1
  const size = (i: Item) => (isFolder(i) ? 0 : i.size)
  const compare = (a: Item, b: Item) =>
    by === 'day' ? a.day.localeCompare(b.day) : by === 'size' ? size(a) - size(b) : by === 'kind' ? names.compare(kindName(a), kindName(b)) : 0
  return items.toSorted((a, b) => Number(isFolder(b)) - Number(isFolder(a)) || way * compare(a, b) || (by === 'name' ? way : 1) * names.compare(a.name, b.name))
}

/** The folders on the way to one, from the top, with that one last. */
export function pathOf(folders: Folder[], id: string): Folder[] {
  const byId = new Map(folders.map((f) => [f.id, f]))
  const path: Folder[] = []
  for (let f = byId.get(id); f; f = byId.get(f.folder)) path.unshift(f)
  return path
}

/** These folders and all folders inside them. */
function branch(folders: Folder[], ids: Set<string>): Set<string> {
  const inside = Map.groupBy(folders, (f) => f.folder)
  const all = new Set(folders.filter((f) => ids.has(f.id)).map((f) => f.id))
  for (const id of all) for (const f of inside.get(id) ?? []) all.add(f.id) // also visits those added on the way
  return all
}

/** These files, and every file inside these folders. */
export function filesIn({ files, folders }: Pick<State, 'files' | 'folders'>, ids: Set<string>): StoredFile[] {
  const inside = branch(folders, ids)
  return files.filter((f) => ids.has(f.id) || inside.has(f.folder))
}

/** A name that Windows allows too. */
export function safeName(name: string): string {
  const safe = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim().replace(/[. ]+$/, '')
  const dot = safe.lastIndexOf('.')
  const short = safe.length > 200 ? safe.slice(0, 180) + (dot > 0 ? safe.slice(dot).slice(0, 20) : '') : safe
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(short) ? `_${short}` : short || 'Untitled'
}

/** The name, or the next one free in its folder: "Trip (2).jpg". */
export function freeName(taken: Set<string>, name: string): string {
  const dot = name.lastIndexOf('.')
  const [start, ending] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, '']
  let free = name
  for (let n = 2; taken.has(free.toLowerCase()); n++) free = `${start} (${n})${ending}`
  taken.add(free.toLowerCase())
  return free
}
const namesIn = ({ files, folders }: State, folder: string, except?: Set<string>) =>
  new Set([...folders, ...files].filter((i) => i.folder === folder && !except?.has(i.id)).map((i) => i.name.toLowerCase()))

/** Adds files and folders. One whose folder is gone by now goes to the top. A folder comes before what is inside it. */
export function addItems(state: State, items: Item[]): State {
  const folders = [...state.folders]
  const files: StoredFile[] = []
  const known = new Set(folders.map((f) => f.id))
  const here = new Set([...known, ...state.files.map((f) => f.id)]) // another tab may have found them in the folder already
  const taken = new Map<string, Set<string>>()
  for (const item of items) {
    if (here.has(item.id)) continue
    const folder = known.has(item.folder) ? item.folder : ''
    if (!taken.has(folder)) taken.set(folder, namesIn(state, folder))
    const added = { ...item, folder, name: freeName(taken.get(folder)!, safeName(item.name)) }
    if (isFolder(added)) {
      folders.push(added)
      known.add(added.id)
    } else files.push(added)
  }
  return { ...state, folders, files: [...state.files, ...files] }
}

/** Changes some of the items, and leaves lists without any as they are. */
function edit(state: State, ids: Set<string>, how: <T extends Item>(item: T) => T): State {
  const list = <T extends Item>(all: T[]) => (all.some((i) => ids.has(i.id)) ? all.map((i) => (ids.has(i.id) ? how(i) : i)) : all)
  return { ...state, files: list(state.files), folders: list(state.folders) }
}

export function renameItem(state: State, id: string, name: string): State {
  const item = [...state.folders, ...state.files].find((i) => i.id === id)
  const next = name.trim() && safeName(name)
  if (!item || !next || next === item.name) return state
  const free = freeName(namesIn(state, item.folder, new Set([id])), next)
  return edit(state, new Set([id]), (i) => ({ ...i, name: free }))
}

/** Moves files and folders with everything in them. What is there already, or would end up inside itself, stays. Gives back the same state if nothing moves. */
export function moveItems(state: State, ids: Set<string>, folder: string): State {
  if (folder && !state.folders.some((f) => f.id === folder)) return state
  const around = new Set(pathOf(state.folders, folder).map((f) => f.id))
  const moving = new Set([...state.folders, ...state.files].filter((i) => ids.has(i.id) && i.folder !== folder && !around.has(i.id)).map((i) => i.id))
  if (!moving.size) return state
  const taken = namesIn(state, folder)
  return edit(state, moving, (i) => ({ ...i, folder, name: freeName(taken, i.name) }))
}

/** Deletes files, and folders with everything in them. Only what goes through here is in the trash, and nothing is ever removed that is not in there. */
export function deleteItems(state: State, ids: Set<string>): State {
  const gone = new Set(filesIn(state, ids).map((f) => f.id))
  const inside = branch(state.folders, ids)
  return { ...state, files: state.files.filter((f) => !gone.has(f.id)), folders: state.folders.filter((f) => !inside.has(f.id)), trash: [...state.trash, ...gone, ...inside] }
}

/** Goes back to an earlier state. What was added since counts as deleted. */
export function goBack(now: State, before: State): State {
  const were = new Set([...before.folders, ...before.files].map((i) => i.id))
  const added = [...now.folders, ...now.files].filter((i) => !were.has(i.id)).map((i) => i.id)
  return added.length ? { ...before, trash: [...before.trash, ...added] } : before
}

/** Files from before there were folders are at the top. What is in a missing folder, or in a circle, comes to the top. */
export function settleItems(files: StoredFile[], folders: Folder[]): Pick<State, 'files' | 'folders'> {
  const ids = new Set(folders.map((f) => f.id))
  const byId = new Map(folders.map((f) => [f.id, { ...f, folder: ids.has(f.folder) ? f.folder : '' }]))
  const sound = new Set([''])
  for (const f of byId.values()) {
    const path = new Set<string>()
    for (let up = f; !sound.has(up.id); up = byId.get(up.folder)!) {
      path.add(up.id)
      if (path.has(up.folder)) up.folder = ''
      if (!up.folder) break
    }
    for (const id of path) sound.add(id)
  }
  return { folders: [...byId.values()], files: files.map((f) => ({ ...f, folder: byId.has(f.folder) ? f.folder : '' })) }
}

const isText = (v: unknown) => typeof v === 'string'
export const isListed = (f: Item | null) => !!f && isText(f.id) && f.id !== '' && isText(f.name) && isText(f.day) && /^\d{4}-\d\d-\d\d$/.test(f.day)
export const isFile = (f: StoredFile | null) => isListed(f) && isText(f!.type) && Number.isFinite(f!.size)

/** How many files there are of each kind, and how large they are together, largest first. */
export function byKind(files: StoredFile[]): { kind: Kind; count: number; size: number }[] {
  return [...Map.groupBy(files, (f) => kindOf(f.type))].map(([kind, all]) => ({ kind, count: all.length, size: all.reduce((sum, f) => sum + f.size, 0) })).sort((a, b) => b.size - a.size)
}
