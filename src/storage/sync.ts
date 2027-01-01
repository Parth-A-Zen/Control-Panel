import { useSyncExternalStore } from 'react'
import { dayKey } from '../core/dates.ts'
import type { State } from '../core/state.ts'
import { freeName, isFolder, safeName, type Item, type StoredFile } from '../features/files/rules.ts'
import { HERE, app, canUseFolders, inApp, openDisk, pickDisk, sameContents, type Disk } from './disk.ts'
import { dropKept, dropPictures, folder, keep, keptIds, readKept, readNote, writeNote } from './fileStore.ts'
import {
  BACKUPS, FILES, TRASH,
  applyStep, backupName, branchIn, compare, isTrash, itemsOf, listsOf, mergeItems, oldBackups, placeOf, plan, sameItems, stamp, whose,
  type Found, type Step, type Trashed,
} from './folder.ts'
import { copyOwn, place, settleOwn } from './ownFiles.ts'
import { FOLDER_KEY, KEY, load, loadSaved, saved } from './stateStore.ts'

/**
 * Keeps the folder on the computer the same as this browser. The browser is always written first, and the folder follows.
 * Nothing about what is still to do is kept: it is worked out each time from what was last seen in the folder. So it can stop
 * anywhere and go on later, and any tab can do it for the others. Only one tab at a time touches the folder.
 */

/** Data that is kept in a file of its own. The texts are JSON, and always the same for the same data. */
export type Doc = {
  /** Where in the folder, such as ['Whiteboard', 'board.json']. */
  path: string[]
  /** What it is before anything was done. */
  blank: string
  read: () => string | Promise<string>
  /** Gives back the text as `read` would. Throws if it is damaged. */
  check: (text: string) => string
  /** Takes over what is in the folder. False if the data here is not `was` any more. */
  take: (text: string, was: string) => boolean | Promise<boolean>
  /** A few words about what is in it, for when a choice has to be made. */
  about: (text: string) => string
  /** Whether `mine` has less than `theirs` because something was damaged. What is in the folder is then copied to Backups before it is replaced. */
  loses?: (mine: string, theirs: string) => boolean
}

/** What was last seen in the folder. */
type Link = { id: string; where: unknown; known: Record<string, string>; items: Item[]; trashed: Trashed }
type Answer = { path: string; theirs: string; use: 'mine' | 'theirs' }
type Conflict = { doc: Doc; theirs: string; mine: string; saved: number }

export type Question = { title: string; text: string; choices: { id: string; name: string; note?: string }[]; done: (id: string | null) => void }
export type View = {
  /** none: not possible here. off: no folder yet. locked: the browser wants a click first. stuck: `why` says what is wrong. asking: two versions. */
  at: 'none' | 'off' | 'locked' | 'stuck' | 'asking' | 'on'
  name: string
  why: string
  /** Something here is not in the folder yet. */
  unsaved: boolean
  /** Moving into a folder for the first time. */
  busy: string
  question: Question | null
}

/** What the app itself brings along. Without it, only the other data is kept. */
type Host = {
  /** A change that ends the undo on offer, and one that leaves it. Both are done once it is saved. */
  update: (change: (state: State) => State) => Promise<void>
  arrive: (change: (state: State) => State) => Promise<void>
  tell: (problem: string) => void
}

const marker = (): { id: string; name: string } | null => {
  try {
    return JSON.parse(localStorage.getItem(FOLDER_KEY) ?? 'null')
  } catch {
    return null
  }
}

let view: View = { at: canUseFolders() ? 'off' : 'none', name: marker()?.name ?? (inApp ? 'Data' : ''), why: '', unsaved: false, busy: '', question: null }
const watchers = new Set<() => void>()
function show(next: Partial<View>) {
  view = { ...view, ...next }
  for (const w of watchers) w()
}
export const storage = () => view
const watch = (w: () => void) => {
  watchers.add(w)
  return () => void watchers.delete(w)
}
export const useStorage = () => useSyncExternalStore(watch, storage)

/** One question after the other. Null when it was put off. */
let asking: Promise<unknown> = Promise.resolve()
export function ask(question: Omit<Question, 'done'>): Promise<string | null> {
  const answer = asking.then(() => new Promise<string | null>((ok) => show({
    question: {
      ...question,
      done: (id) => {
        show({ question: null })
        ok(id)
      },
    },
  })))
  asking = answer
  return answer
}

let host: Host | null = null
const docs = new Map<string, Doc>()
let disk: Disk | null = null
/** What is in the folder, to find a file by its id. */
let seen = new Map<string, Item>()
/** Files that could not be written. They stay in this browser until someone tries again. */
const refused = new Map<string, unknown>()
/** False while this browser cannot save. What is saved is all that counts here, so then nothing may be concluded from it. */
let sound = true

const inLock = <T>(work: () => Promise<T>) => navigator.locks.request('control-panel-folder', work) as Promise<T>
const remember = (link: Link) => {
  seen = new Map(link.items.map((i) => [i.id, i]))
  return writeNote(link, 'link')
}
folder.read = async (id) => {
  const item = disk && seen.get(id)
  return item ? disk!.read([FILES, ...placeOf(seen, item)]) : null
}
place.disk = () => disk

folder.address = (id) => {
  const item = disk && seen.get(id)
  return item && disk!.address?.([FILES, ...placeOf(seen, item)])
}

/** If the data in this browser was cleared or replaced, nothing may be concluded from what is missing in it. */
async function readLink(): Promise<Link | null> {
  const link = (await readNote<Link>('link')) ?? null
  const mark = marker()
  if (!link || (mark?.id === link.id && localStorage.getItem(KEY) !== null)) return link
  const fresh = { ...link, known: {}, items: [], trashed: {} }
  await remember(fresh)
  localStorage.setItem(FOLDER_KEY, JSON.stringify({ id: link.id, name: openDisk(link.where).name }))
  await saveFirst()
  return fresh
}

/** A new browser has nothing saved until the first change. */
const saveFirst = async () => {
  if (localStorage.getItem(KEY) === null) await host?.arrive((s) => s)
}

const nameOf = (e: unknown) => (e as Error | null)?.name ?? ''
const TAKEN = 'InvalidModificationError'
/** What went wrong, in a few words. */
export function reason(e: unknown): string {
  switch (nameOf(e)) {
    case 'QuotaExceededError': return 'The disk is full.'
    case 'NotFoundError': return 'It is not there any more.'
    case 'NotAllowedError': return `${inApp ? 'Windows' : 'The browser'} does not allow it.`
    case 'NoModificationAllowedError': case 'InvalidStateError': case 'NotReadableError': return 'It may be open in another program.'
    case TAKEN: return 'That name is taken.'
    case 'TypeError': return `${inApp ? 'Windows' : 'The browser'} does not allow that name.`
    case 'AbortError': return 'The browser refused it.'
    default: return 'The disk did not accept it.'
  }
}

// The data

async function backUp(to: Disk, name: string, text: string) {
  await to.makeFolder([BACKUPS])
  if (!(await to.has([BACKUPS, name]))) await to.write([BACKUPS, name], new Blob([text]))
}
const backedUp = new Set<string>()
/** The first time each day, before anything is replaced. */
async function backUpDaily(to: Disk, name: string, text: string) {
  const today = backupName(name, dayKey(new Date()))
  if (backedUp.has(`${to.name}/${today}`)) return
  await backUp(to, today, text)
  for (const old of oldBackups(name, (await to.list([BACKUPS])).map((s) => s.name))) await to.remove([BACKUPS, old])
  backedUp.add(`${to.name}/${today}`)
}

/** Brings one file and the data here together. Gives back what has to be asked first, if anything. */
async function settleDoc(to: Disk, link: Link, doc: Doc, answer?: Answer, onlyLook = false): Promise<Conflict | null> {
  const path = doc.path.join('/')
  const name = doc.path.at(-1)!.replace(/\.json$/, '')
  for (;;) {
    const file = await to.read(doc.path)
    const raw = file ? await file.text() : ''
    let theirs: string | null = null
    if (raw && raw === link.known[path]) theirs = raw // most of the time, and a large one takes long to check
    else if (raw.trim()) {
      try {
        theirs = doc.check(raw)
      } catch {
        if (onlyLook) return null
        const aside = `${name} damaged ${stamp(new Date())}.json`
        await to.move(doc.path, [...doc.path.slice(0, -1), aside])
        const said = `“${path}” in “${to.name}” was damaged. It is kept there as “${aside}”.`
        if (host) host.tell(said)
        else void ask({ title: 'A damaged file', text: said, choices: [] })
      }
    }
    const mine = await doc.read()
    let use = whose(link.known[path] ?? null, mine, theirs, doc.blank)
    if (use === 'ask') {
      if (answer?.path !== path || answer.theirs !== theirs) return { doc, theirs: theirs!, mine, saved: file!.lastModified }
      use = answer.use
      if (onlyLook) return null
      const [other, from] = use === 'mine' ? [raw, 'the folder'] : [mine, inApp ? 'the app' : 'the browser']
      await backUp(to, `${name} ${stamp(new Date())} from ${from}.json`, other)
    }
    if (onlyLook) return null
    if (use === 'mine') {
      await backUpDaily(to, name, raw || mine)
      if (theirs && doc.loses?.(mine, theirs)) await backUp(to, `${name} ${stamp(new Date())} from the folder.json`, raw)
      if (doc.path.length > 1) await to.makeFolder(doc.path.slice(0, -1))
      if ((await (await to.write(doc.path, new Blob([mine]))).text()) !== mine) throw new Error('It was not written whole')
    } else if (use === 'theirs' && !(await doc.take(theirs!, mine))) continue
    link.known[path] = use === 'theirs' ? theirs! : mine
    return null
  }
}

const when = (time: number) => new Date(time).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
async function askWhich(name: string, { doc, theirs, mine, saved }: Conflict): Promise<Answer | null> {
  const use = await ask({
    title: 'Which data should be used?',
    text: `“${name}” and ${HERE} are different. The other one is kept in Backups, and files from both are kept.`,
    choices: [
      { id: 'theirs', name: 'The folder’s', note: `${doc.about(theirs)}. Saved ${when(saved)}` },
      { id: 'mine', name: inApp ? 'The app’s' : 'This browser’s', note: doc.about(mine) },
    ],
  })
  return use === null ? null : { path: doc.path.join('/'), theirs, use: use as Answer['use'] }
}

// The files

// shortcut: looks through every folder, some seconds for thousands of files. Look at the open folder first when that is too slow.
async function scan(of: Disk): Promise<Found[]> {
  await of.makeFolder([FILES]) // fails if the chosen folder itself is gone, which must not look like an empty one
  const found: Found[] = []
  const walk = async (path: string[]): Promise<unknown> => {
    const all = await of.list([FILES, ...path])
    for (const { name, size, changed } of all) found.push({ path: [...path, name], size, changed })
    return Promise.all(all.filter((s) => s.size === undefined).map((s) => walk([...path, s.name])))
  }
  await walk([])
  return found
}

/** Looks at what is there. `sure` holds the files that are there and here, and the same. */
async function lookAround(at: Disk, link: Link, mine: () => Item[], also = new Set<string>()) {
  const found = await scan(at)
  const kept = await keptIds()
  const there = new Map(found.map((f) => [f.path.join('/'), f]))
  const known = new Set(link.items.map((i) => i.id))
  const sure = new Set<string>()
  const now = new Map(mine().map((i) => [i.id, i]))
  for (const item of now.values()) {
    if (isFolder(item) || !kept.has(item.id)) continue
    const path = placeOf(now, item)
    if (there.get(path.join('/'))?.size !== item.size) continue
    const [a, b] = [await at.read([FILES, ...path]), await readKept(item.id)]
    if (a && b && (await sameContents(a, b))) sure.add(item.id)
  }
  // From here on without a pause, so that the list cannot change in between.
  const list = mine()
  const waiting = new Set(list.filter((i) => !isFolder(i) && (kept.has(i.id) || also.has(i.id)) && !sure.has(i.id) && !known.has(i.id)).map((i) => i.id))
  const { disk, wanted } = compare(link.items, list, found, waiting, new Set(load().state.trash), dayKey(new Date()), () => crypto.randomUUID())
  link.items = disk
  return { wanted, waiting, sure: [...sure] }
}

let moving = false
addEventListener('beforeunload', (e) => moving && e.preventDefault())

const DOING: Record<Step['do'], string> = { make: 'added', write: 'saved', move: 'moved', trash: 'deleted', back: 'brought back' }
/** Does what is needed on the disk to get to `wanted`. Files that cannot be written are left out, and anything else that fails ends it. */
async function carryOut(to: Disk, link: Link, wanted: Item[], contentsOf: (id: string) => Promise<Blob | null | undefined>, progress?: (done: number, all: number) => void) {
  const now = new Map(link.items.map((i) => [i.id, i]))
  const steps = plan(link.items, wanted, link.trashed)
  const written: string[] = []
  const lost: Item[] = []
  const at = (item: Item) => [FILES, ...placeOf(now, item)]
  const bin = [TRASH, stamp(new Date())]
  moving = steps.length > 0
  try {
    for (const [n, step] of steps.entries()) {
      progress?.(n, steps.length)
      const { item } = step
      try {
        if (step.do === 'make') await to.makeFolder(at(item))
        else if (step.do === 'move') await to.move(at(now.get(item.id)!), at(item))
        else if (step.do === 'back') await to.move(link.trashed[item.id].path, at(item))
        else if (step.do === 'trash') {
          await to.makeFolder(bin)
          let path = [...bin, item.name]
          for (const taken = new Set([item.name.toLowerCase()]); await to.has(path); ) path = [...bin, freeName(taken, item.name)]
          await to.move(at(item), path)
          link.trashed[item.id] = { path, items: branchIn(now, item.id) }
        } else {
          const contents = await contentsOf(item.id)
          if (!contents) {
            lost.push(item)
            continue
          }
          if (await to.has(at(item))) throw new DOMException('', TAKEN)
          const file = await to.write(at(item), contents)
          if (!(await sameContents(contents, file))) throw new Error('The copy is not the same')
          step.item = { ...(item as StoredFile), size: file.size, changed: file.lastModified, day: dayKey(new Date(file.lastModified)) }
          written.push(item.id)
        }
      } catch (e) {
        if (step.do === 'write' && nameOf(e) !== TAKEN) {
          refused.set(item.id, e)
          continue
        }
        const failed = new Error() as Error & { said: string }
        failed.name = nameOf(e)
        failed.said = `“${item.name}” could not be ${DOING[step.do]}. ${reason(e)}`
        throw failed
      }
      applyStep(now, step, link.trashed)
      if (step.do === 'back') delete link.trashed[item.id]
    }
  } finally {
    moving = false
    link.items = [...now.values()]
  }
  return { written, lost }
}

const mineNow = () => itemsOf(loadSaved())

/** Puts something on the list. If only sizes and dates are new, an undo on offer still works. */
async function setList(items: Item[]) {
  const next = itemsOf(listsOf(items))
  const mine = mineNow()
  if (sameItems(mine, next)) return
  const places = (all: Item[]) => all.map((i) => `${i.id} ${i.folder} ${i.name}`).sort().join('\n')
  if (places(mine) === places(next)) await refresh(next)
  else await host!.update((s) => ({ ...s, ...listsOf(mergeItems(itemsOf(s), mine, next)) }))
}
async function refresh(items: Item[]) {
  const now = new Map(items.map((i) => [i.id, i]))
  const fresh = <T extends Item>(i: T): T => {
    const n = now.get(i.id) as StoredFile | undefined
    return !n || isFolder(i) || (n.changed === (i as StoredFile).changed && n.size === i.size) ? i : { ...i, size: n.size, changed: n.changed, day: n.day }
  }
  if (mineNow().some((i) => fresh(i) !== i)) await host!.arrive((s) => ({ ...s, files: s.files.map(fresh) }))
}

let tidied = false
async function settleFiles(link: Link, look: boolean) {
  if (!disk || !host) return
  await saved()
  let sure: string[] = []
  if (look) {
    const around = await lookAround(disk, link, mineNow)
    await setList(around.wanted)
    sure = around.sure
    if (!tidied) await dropPictures([...link.items, ...mineNow(), ...Object.values(link.trashed).flatMap((t) => t.items)]).catch(() => {})
    tidied = true
  }
  for (let tries = 0; tries < 5; tries++) {
    // Another tab may have saved an older list over this one. What was not deleted by someone is put back on it.
    const [mine, deleted] = [mineNow(), new Set(loadSaved().trash)]
    const listed = new Set(mine.map((i) => i.id))
    const missing = link.items.filter((i) => !listed.has(i.id) && !deleted.has(i.id))
    if (missing.length) await setList([...mine, ...missing])
    const wanted = mineNow().filter((i) => !refused.has(i.id))
    if (!plan(link.items, wanted, link.trashed).length) break
    try {
      const { written, lost } = await carryOut(disk, link, wanted, readKept)
      await remember(link)
      await dropKept(written)
      await refresh(link.items)
      await forget(lost)
    } catch (e) {
      await remember(link)
      // Back to what is true. A name that was taken in the meantime is no reason to give up.
      const { wanted, waiting } = await lookAround(disk, link, mineNow)
      if (nameOf(e) === TAKEN && tries < 2) await setList(wanted)
      else {
        const there = new Set(link.items.map((i) => i.id))
        await setList([...link.items, ...wanted.filter((i) => waiting.has(i.id)).map((i) => (there.has(i.folder) ? i : { ...i, folder: '' }))])
        host.tell((e as { said?: string }).said ?? reason(e))
      }
    }
  }
  await remember(link)
  await dropKept(sure)
}
async function forget(lost: Item[]) {
  if (!lost.length) return
  const ids = new Set(lost.map((i) => i.id))
  await host!.update((s) => ({ ...s, files: s.files.filter((f) => !ids.has(f.id)) }))
  host!.tell(`“${lost[0].name}”${lost.length > 1 ? ` and ${lost.length - 1} more` : ''} could not be found, and is off the list.`)
}

// Keeping up

function trouble(e: unknown) {
  if (nameOf(e) === 'NotAllowedError' && !inApp) return show({ at: 'locked', unsaved: true })
  show({ at: 'stuck', unsaved: true, why: nameOf(e) === 'NotFoundError' ? `“${view.name}” cannot be found. It may have been moved, renamed or unplugged.` : `“${view.name}” cannot be used. ${reason(e)}` })
}
function settled(): void {
  const [first, ...more] = refused
  if (!first) return show({ at: 'on', why: '', unsaved: false })
  const name = load().state.files.find((f) => f.id === first[0])?.name
  if (!name) { // deleted since
    refused.delete(first[0])
    return settled()
  }
  show({ at: 'stuck', unsaved: true, why: `“${name}”${more.length ? ` and ${more.length} more` : ''} could not be saved in “${view.name}”. ${reason(first[1])}` })
}

/** Brings the folder and this browser together. `look` also finds what was changed in the folder itself. */
async function run(look = false, answer?: Answer): Promise<void> {
  if (!disk) return
  const { name } = disk
  try {
    await saved()
    if (!sound) return
    const conflict = await inLock(async () => {
      const link = await readLink()
      if (!link) throw new DOMException('', 'NotFoundError')
      for (const doc of docs.values()) {
        const conflict = await settleDoc(disk!, link, doc, answer)
        if (conflict) return conflict
        await remember(link)
      }
      await settleFiles(link, look)
      await settleOwn(disk!)
      return null
    })
    if (!conflict) return settled()
    show({ at: 'asking', unsaved: true })
    const given = await askWhich(name, conflict)
    if (given) await run(true, given)
  } catch (e) {
    trouble(e)
  }
}

/** Whether something here is not in the folder yet, while that cannot be reached. */
async function measure() {
  const link = await readLink().catch(() => null)
  if (!link || view.at === 'on') return
  const texts = await Promise.all([...docs].map(async ([path, doc]) => (await doc.read()) !== link.known[path]))
  show({ unsaved: texts.includes(true) || (!!host && plan(link.items, itemsOf(load().state), link.trashed).length > 0) })
}

let timer = 0
function soon(wait = document.visibilityState === 'hidden' ? 0 : 400) {
  if (view.at === 'locked' || view.at === 'asking') return void measure()
  if (disk) timer ||= window.setTimeout(() => {
    timer = 0
    void run()
  }, wait)
}
/** Call this after every change. `saved` is whether this browser could save it. */
export function changed(saved = true) {
  sound = saved
  if (saved) soon() // a run tries to save again, so otherwise this would never end
}
addEventListener('visibilitychange', () => {
  if (!timer || document.visibilityState === 'visible') return
  clearTimeout(timer)
  timer = 0
  void run()
})

let started: Promise<void> | null = null
async function open() {
  if (!canUseFolders()) return
  try {
    const link = await readLink()
    if (!link) {
      localStorage.removeItem(FOLDER_KEY)
      disk = null
      if (inApp) return host ? await useData() : undefined // a tool waits until the app itself has done this
      return show({ at: 'off', name: '' })
    }
    seen = new Map(link.items.map((i) => [i.id, i]))
    disk = openDisk(link.where)
    show({ name: disk.name })
    if (await disk.allowed()) return await run(true)
    show({ at: 'locked' })
    await measure()
  } catch (e) {
    if (disk) trouble(e)
  }
}
/** The Windows app has a folder from the start, which may have been filled before. */
async function useData(answer?: Answer): Promise<void> {
  const data = openDisk('')
  try {
    const conflict = await inLock(() => moveInto(data, null, false, answer)).finally(() => show({ busy: '' }))
    if (!conflict) return settled()
    show({ at: 'asking', unsaved: true })
    const given = await askWhich(data.name, conflict)
    if (given) await useData(given)
  } catch (e) {
    trouble(e)
  }
}
const start = () => void (started ??= open())
addEventListener('storage', (e) => {
  if (e.key === FOLDER_KEY && started) started = started.then(open) // another tab chose a folder
})

/**
 * Keeps some data in a file of its own in the folder. Works in any tab, also without the app around it.
 * Save in this browser first, then call changed(). Gives back a way to stop.
 */
export function keepInFolder(doc: Doc) {
  docs.set(doc.path.join('/'), doc)
  if (started) soon(0)
  start()
  return () => void docs.delete(doc.path.join('/'))
}
/** When the data here was lost. Otherwise it would seem as if everything had been deleted. */
export const forgetFile = (path: string[]) => inLock(async () => {
  const link = await readLink()
  if (!link) return
  delete link.known[path.join('/')]
  await remember(link)
})
/** For the app itself, which also has the files. */
export function hostFiles(mine: Host) {
  host = mine
  start()
}

/** Looks whether something was changed in the folder itself, or whether it is there again. */
export const lookAgain = (files: boolean) => {
  if (view.at === 'on' || view.at === 'stuck') void run(files)
}

/** Call this from a click, as the browser may have to ask. */
export async function reconnect() {
  if (!disk) return inApp ? open() : undefined
  if (!(await disk.allowed(true).catch(() => false))) return
  refused.clear()
  await run(true)
}

/** Call this from a click. */
export async function chooseFolder() {
  const had = marker() !== null
  const before = { at: view.at, name: view.name, why: view.why, unsaved: view.unsaved }
  try {
    const next = await pickDisk()
    if (!next) return
    if (disk && (await next.same(disk).catch(() => false))) return await reconnect()
    if (await next.has(['.git']) && !(await ask({
      title: 'This folder holds a code project',
      text: 'Your data could be published together with the code. A folder of its own is safer.',
      choices: [{ id: 'yes', name: 'Use it anyway' }],
    }))) return
    const old = view.at === 'on' ? disk : null
    if (had && !(await ask({
      title: `Change to “${next.name}”?`,
      text: old ? `Everything is copied there. “${old.name}” stays as it is.` : `“${view.name}” is not connected, so the files in it stay there and are no longer shown here.`,
      choices: [{ id: 'yes', name: 'Change' }],
    }))) return
    if (old) await run()
    let answer: Answer | undefined
    for (;;) {
      show({ busy: `Moving into “${next.name}”` })
      const conflict = await inLock(() => moveInto(next, old, had, answer))
      show({ busy: '' })
      if (!conflict) return settled()
      answer = (await askWhich(next.name, conflict)) ?? undefined
      if (!answer) return
    }
  } catch (e) {
    show({ ...before, busy: '' })
    host?.tell(`${(e as { said?: string }).said ?? `The folder could not be used. ${reason(e)}`} Nothing here was changed.`)
  }
}

/** The folder counts as chosen only at the very end, once everything is in it. */
async function moveInto(next: Disk, old: Disk | null, had: boolean, answer?: Answer): Promise<Conflict | null> {
  const link: Link = { id: crypto.randomUUID(), where: next.where, known: {}, items: [], trashed: {} }
  await saveFirst()
  await saved()
  for (const doc of docs.values()) {
    const conflict = await settleDoc(next, link, doc, answer, true)
    if (conflict) return conflict
  }
  const mine = mineNow()
  const last = old && (await readLink())
  const were = new Map(last?.items.map((i) => [i.id, i]))
  const contentsOf = async (id: string) => (await readKept(id)) ?? (were.has(id) ? old!.read([FILES, ...placeOf(were, were.get(id)!)]) : null)
  let { wanted, waiting, sure } = await lookAround(next, link, () => mine, new Set(were.keys()))
  if (had && !old) {
    // The folders of the one that is out of reach are of no use without what was in them.
    const now = new Map(wanted.map((i) => [i.id, i]))
    const used = new Set(link.items.map((i) => i.id))
    for (const i of wanted) if (waiting.has(i.id)) for (let up: Item | undefined = i; up; up = now.get(up.folder)) used.add(up.id)
    wanted = wanted.filter((i) => used.has(i.id))
  }
  refused.clear()
  const { written, lost } = await carryOut(next, link, wanted, contentsOf, (done, all) => show({ busy: `Moving into “${next.name}”, ${done} of ${all}` }))
  if (old && (refused.size || lost.length)) {
    const [id, e] = refused.entries().next().value ?? [lost[0].id, new DOMException('', 'NotFoundError')]
    refused.clear()
    throw Object.assign(new Error(), { said: `“${mine.find((i) => i.id === id)?.name}” could not be copied. ${reason(e)}` })
  }
  await copyOwn(next, old)
  for (const doc of docs.values()) {
    const conflict = await settleDoc(next, link, doc, answer)
    if (conflict) return conflict
  }
  // First the list, then the folder: the other way around, stopping in between would look as if everything had been deleted.
  const handled = new Set([...mine, ...link.items].map((i) => i.id))
  const now = mineNow()
  const rest = [...wanted.filter((i) => refused.has(i.id)), ...now.filter((i) => !handled.has(i.id))]
  await host!.update((s) => ({ ...s, ...listsOf(mergeItems(itemsOf(s), now, [...link.items, ...rest])) }))
  await remember(link)
  localStorage.setItem(FOLDER_KEY, JSON.stringify({ id: link.id, name: next.name }))
  disk = next
  show({ name: next.name })
  await dropKept([...written, ...sure])
  await forget(lost)
  return null
}

/** Stores files, some at a time. They are on the list only once they are safe. */
async function storeFiles(all: { file: File; entry: StoredFile }[], ready: (files: StoredFile[]) => Promise<void>, fail: (file: StoredFile, why: unknown) => void) {
  const rest = [...all]
  await saved()
  const some = async (atOnce: number, one: (next: (typeof all)[number]) => Promise<StoredFile>) => {
    const done: StoredFile[] = []
    const end = performance.now() + 300 // not one by one, as each time draws the list again
    await Promise.all(Array.from({ length: atOnce }, async () => {
      while (rest.length && performance.now() < end) {
        const next = rest.shift()!
        try {
          done.push(await one(next))
        } catch (e) {
          fail(next.entry, e)
        }
      }
    }))
    if (done.length) await ready(done) // before the folder is free, or another tab would find them there first
  }
  while (rest.length) {
    if (view.at !== 'on' || !sound) {
      await some(1, async ({ file, entry }) => { // a photo takes a lot of memory here
        await keep(entry.id, file)
        return entry
      })
      continue
    }
    try {
      await inLock(async () => {
        const link = (await readLink())!
        await settleFiles(link, false) // a folder it goes into may be new
        const now = new Map(link.items.map((i) => [i.id, i]))
        const listed = mineNow()
        /** The names in each folder. Shared, so that no two files on their way get the same one. */
        const taken = new Map<string, Set<string>>()
        moving = true
        await some(4, async ({ file, entry }) => { // most of it is waiting for the disk
          const into = now.has(entry.folder) ? entry.folder : ''
          if (!taken.has(into)) taken.set(into, new Set([...now.values(), ...listed].filter((i) => i.folder === into).map((i) => i.name.toLowerCase())))
          const names = taken.get(into)!
          const item = { ...entry, folder: into, name: freeName(names, safeName(entry.name)) }
          const at = () => [FILES, ...placeOf(now, item)]
          while (await disk!.has(at())) item.name = freeName(names, safeName(entry.name))
          const { size, lastModified } = await disk!.write(at(), file)
          Object.assign(item, { size, changed: lastModified, day: dayKey(new Date(lastModified)) })
          now.set(item.id, item)
          return item
        })
        link.items = [...now.values()]
        await remember(link)
      })
    } catch (e) {
      trouble(e) // the rest stays in this browser for now
    } finally {
      moving = false
    }
  }
}

let adding: Promise<unknown> = Promise.resolve()
export function addFiles(...what: Parameters<typeof storeFiles>) {
  const done = storeFiles(...what)
  adding = Promise.allSettled([adding, done])
  return done
}

app?.onClose(async () => {
  document.dispatchEvent(new Event('visibilitychange')) // what is being typed is saved then
  await adding
  await saved()
  await Promise.allSettled([...docs.values()].map((doc) => doc.read())) // the notes and the whiteboard save on reading
  if (view.at === 'on') await run()
})

/** How much is in the trash. */
export async function trashSize() {
  let [count, size] = [0, 0]
  const add = async (path: string[], top: boolean): Promise<void> => {
    for (const s of await disk!.list(path)) {
      if (top) count++
      if (s.size === undefined) await add([...path, s.name], false)
      else size += s.size
    }
  }
  for (const { name } of await disk!.list([TRASH])) if (isTrash(name)) await add([TRASH, name], true)
  return { count, size }
}
export const emptyTrash = () => inLock(async () => {
  await host?.update((s) => s) // nothing can be brought back now
  const link = (await readLink())!
  await settleFiles(link, false) // what was brought back just before has to be out of it first
  for (const { name } of await disk!.list([TRASH])) if (isTrash(name)) await disk!.remove([TRASH, name])
  await remember({ ...link, trashed: {} })
}).catch((e) => host?.tell(`The trash could not be emptied. ${reason(e)}`))
