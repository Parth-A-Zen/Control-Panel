import { readNote, writeNote } from '../../storage/fileStore.ts'
import { stamp } from '../../storage/folder.ts'
import { changed, forgetFile, keepInFolder, lookAgain, type Doc } from '../../storage/sync.ts'
import { isBlank, notesText, parseNotes, type Note } from './rules.ts'

/** Keeps the notes in this browser, and in the folder if there is one. As with the whiteboard, only one tab at a time has them. */

const NAME = 'notes'
const PATH = ['Notes', 'notes.json']
const BLANK = notesText([])

let now: Note[] = []
let saved = BLANK
let having = false
let timer = 0
/** When the first change was made that is not in this browser's storage yet, or 0. */
let unsaved = 0
type On = {
  /** The notes are in this tab now, or others have come out of the folder. */
  here: (notes: Note[]) => void
  /** Another tab has them. */
  away: () => void
  unsaved: (is: boolean) => void
  problem: (text: string) => void
}
let on: On

async function flush() {
  clearTimeout(timer)
  if (!unsaved) return
  const notes = now
  const text = notesText(notes)
  try {
    if (text !== saved) await writeNote(text, NAME)
  } catch (e) {
    on.problem('The notes could not be saved. This browser’s storage may be full or blocked.')
    throw e
  }
  const same = text === saved
  saved = text
  if (now === notes) on.unsaved(!!(unsaved = 0))
  on.problem('')
  if (!same) changed()
}

/** Quick, as it is called for every letter. The saving comes just after the last one, or after 5 seconds of writing without a pause. */
export function saveNotes(notes: Note[]) {
  if (!having) return
  now = notes
  unsaved ||= Date.now()
  on.unsaved(true)
  clearTimeout(timer)
  timer = window.setTimeout(() => void flush().catch(() => {}), Math.min(500, Math.max(0, unsaved + 5000 - Date.now())))
}
addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && void flush().catch(() => {}))

const doc: Doc = {
  path: PATH,
  blank: BLANK,
  read: async () => {
    await flush()
    return saved
  },
  check: (text) => notesText(parseNotes(text)),
  take: (text, was) => {
    if (!having) throw new Error('Another tab has the notes')
    if (unsaved || saved !== was) return false
    now = [...now.filter(isBlank), ...parseNotes(text)] // one just begun stays
    saved = text
    void writeNote(text, NAME).catch(() => {})
    on.here(now)
    return true
  },
  about: (text) => {
    const { length } = parseNotes(text)
    return `${length} ${length === 1 ? 'note' : 'notes'}`
  },
}

async function load() {
  now = []
  saved = BLANK
  try {
    const text = await readNote<string>(NAME)
    if (text === undefined) return
    try {
      now = parseNotes(text)
      saved = text
    } catch {
      await writeNote(text, `${NAME} damaged ${stamp(new Date())}`)
      await forgetFile(PATH) // or this empty list would replace the one in the folder
      await writeNote(BLANK, NAME)
      on.problem('The notes in this browser were damaged. A copy of them is kept.')
    }
  } catch {
    on.problem('This browser is blocking storage, so the notes will be lost when you close this tab.')
  }
}

const channel = new BroadcastChannel('control-panel-notes')
/** Gets the notes from whichever tab has them, after that one has saved. Gives back a way to let go of them. */
export function takeNotes(events: On): () => void {
  on = events
  let over = false
  let release = () => {}
  const letGo = async () => {
    over = true
    if (having) await flush().catch(() => {})
    release()
  }
  const onFocus = () => lookAgain(false)
  addEventListener('focus', onFocus)
  channel.onmessage = async () => {
    events.away()
    await letGo()
  }
  channel.postMessage('mine')
  void navigator.locks.request('control-panel-notes', async () => {
    if (over) return
    await load()
    if (over) return
    having = true
    events.here(now)
    const stop = keepInFolder(doc)
    await new Promise<void>((ok) => (release = ok))
    stop()
    having = false
  })
  return () => {
    removeEventListener('focus', onFocus)
    void letGo()
  }
}
