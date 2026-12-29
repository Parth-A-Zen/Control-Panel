import { readNote, writeNote } from '../../storage/fileStore.ts'
import { stamp } from '../../storage/folder.ts'
import { changed, forgetFile, keepInFolder, lookAgain, type Doc } from '../../storage/sync.ts'
import { boardText, parseBoard, type Item } from './rules.ts'

/** Keeps the whiteboard in this browser, and in the folder if there is one. Only one tab at a time has the board, so that no two can overwrite each other. */

const NOTE = 'board'
const PATH = ['Whiteboard', 'board.json']
const BLANK = boardText([])

let now: Item[] = []
let saved = BLANK
let having = false
let timer = 0
/** What was changed and is not in this browser's storage yet. */
let unsaved = false
type On = {
  /** The board is in this tab now, or something else has come out of the folder. */
  here: (items: Item[]) => void
  /** Another tab has it. */
  away: () => void
  unsaved: (is: boolean) => void
  problem: (text: string) => void
}
let on: On

async function flush() {
  clearTimeout(timer)
  timer = 0
  if (!unsaved) return
  const items = now
  const text = boardText(items)
  try {
    await writeNote(text, NOTE)
  } catch (e) {
    on.problem('The board could not be saved. This browser’s storage may be full or blocked.')
    throw e
  }
  saved = text
  if (now === items) on.unsaved((unsaved = false))
  on.problem('')
  changed()
}

/** Quick, as it is called at the end of every stroke. The saving comes a moment later. */
export function saveBoard(items: Item[]) {
  if (!having) return
  now = items
  on.unsaved((unsaved = true))
  timer ||= window.setTimeout(() => void flush().catch(() => {}), 500)
}
addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && void flush().catch(() => {}))

const doc: Doc = {
  path: PATH,
  blank: BLANK,
  read: async () => {
    await flush()
    return saved
  },
  check: (text) => boardText(parseBoard(text)),
  take: (text, was) => {
    if (!having) throw new Error('Another tab has the board')
    if (unsaved || saved !== was) return false
    now = parseBoard(text)
    saved = text
    void writeNote(text, NOTE).catch(() => {})
    on.here(now)
    return true
  },
  about: (text) => {
    const { length } = parseBoard(text)
    return `Whiteboard with ${length} ${length === 1 ? 'thing' : 'things'}`
  },
}

async function load() {
  now = []
  saved = BLANK
  try {
    const text = await readNote<string>(NOTE)
    if (text === undefined) return
    try {
      now = parseBoard(text)
      saved = text
    } catch {
      await writeNote(text, `${NOTE} damaged ${stamp(new Date())}`)
      await forgetFile(PATH) // or this empty board would replace the one in the folder
      await writeNote(BLANK, NOTE)
      on.problem('The board in this browser was damaged. A copy of it is kept.')
    }
  } catch {
    on.problem('This browser is blocking storage, so the board will be lost when you close this tab.')
  }
}

const channel = new BroadcastChannel('control-panel-board')
/** Gets the board from whichever tab has it, after that one has saved. Gives back a way to let go of it. */
export function takeBoard(events: On): () => void {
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
    ;(document.activeElement as HTMLElement | null)?.blur() // finishes what is being typed
    events.away()
    await letGo()
  }
  channel.postMessage('mine')
  void navigator.locks.request('control-panel-board', async () => {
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
