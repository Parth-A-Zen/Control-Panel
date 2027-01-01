import { app } from '../../storage/disk.ts'
import { noNotices } from '../tasks/notify.ts'

/** Apart from the reminders of tasks: another lock, another place for what was told, and another notification. So neither can close or replace the other. */
const LOCK = 'control-panel-habit-reminders'
const TOLD = 'control-panel-habits-told'
const DEALT = 'control-panel-habits-dealt'

/** Of all open tabs, one leads and tells for all. When it closes, the next one takes over. Gives back how to stop. */
export function lead(then: () => void): () => void {
  const stop = new AbortController()
  let free = () => {}
  if (!navigator.locks) then()
  else navigator.locks.request(LOCK, { signal: stop.signal }, () => new Promise<void>((done) => {
    free = done
    then()
  })).catch(() => {}) // stopped before its turn
  return () => {
    stop.abort()
    free()
  }
}

/** Up to which reminder each habit was dealt with, as “day time”. Kept in this browser only, as it is over by tomorrow. */
export type Dealt = Record<string, string>
export function readDealt(): Dealt {
  try {
    const dealt = JSON.parse(localStorage.getItem(DEALT) ?? '{}')
    return dealt && typeof dealt === 'object' ? dealt : {}
  } catch {
    return {} // it is damaged, or storage is blocked
  }
}
export function saveDealt(dealt: Dealt) {
  try {
    localStorage.setItem(DEALT, JSON.stringify(dealt))
  } catch {} // storage is blocked or full
}

let shown: { note: Pick<Notification, 'close'>; keys: string[] } | null = null
const close = () => {
  shown?.note.close()
  shown = null
}
addEventListener('pagehide', close) // clicking it could no longer do anything

/** One notification for all that are due, once for each, and none any more when what it told of is dealt with. */
export function tell(due: { key: string; name: string }[]) {
  if (!due.some((d) => shown?.keys.includes(d.key))) close()
  let told: string[] = []
  try {
    told = JSON.parse(localStorage.getItem(TOLD) ?? '[]')
    if (due.length) localStorage.setItem(TOLD, JSON.stringify(due.map((d) => d.key)))
    else localStorage.removeItem(TOLD)
  } catch {} // storage is blocked
  if (due.every((d) => told.includes(d.key)) || noNotices() || (!app && Notification.permission !== 'granted')) return
  close()
  try {
    const note = new (app?.Notice ?? Notification)(due.length === 1 ? due[0].name : `${due.length} habits`, { body: due.length === 1 ? 'Still open today' : due.map((d) => d.name).join('\n'), tag: 'control-panel-habits', silent: true })
    note.onclick = () => {
      window.focus()
      note.close()
    }
    shown = { note, keys: due.map((d) => d.key) }
  } catch {} // some phones only let them come from a service worker
}
