import { app } from '../../storage/disk.ts'

/** Which reminders were told of already, so that a reload does not tell of them again. Only the tab that leads writes this. */
const TOLD = 'control-panel-told'

let asked = false
let failed = false
/** Whether the browser shows no notifications of this app, for good. */
export const noNotices = () => !app && (failed || !('Notification' in window) || Notification.permission === 'denied')

/** Asks once in a visit, and only if that was never answered. */
export function askForNotices(then: () => void) {
  if (app || asked || !('Notification' in window) || Notification.permission !== 'default') return
  asked = true
  void Notification.requestPermission().then(then)
}

/** Of all open tabs, one leads and tells for all. When it closes, the next one takes over. Gives back how to stop. */
export function lead(then: () => void): () => void {
  if (!navigator.locks) {
    then()
    return () => {}
  }
  const stop = new AbortController()
  let free = () => {}
  navigator.locks.request('control-panel-reminders', { signal: stop.signal }, () => new Promise<void>((done) => {
    free = done
    then()
  })).catch(() => {}) // stopped before its turn
  return () => {
    stop.abort()
    free()
  }
}

type Due = { key: string; title: string; text: string }
const shown = new Map<Pick<Notification, 'close'>, Due[]>()
addEventListener('pagehide', () => shown.forEach((_, note) => note.close())) // clicking one could no longer do anything

/** One notification for all that is new, and none any more for what has been dealt with. */
export function tell(due: Due[]) {
  for (const [note, about] of shown) {
    if (about.some(({ key }) => due.some((d) => d.key === key))) continue
    note.close()
    shown.delete(note)
  }
  let told: string[] = []
  try {
    told = JSON.parse(localStorage.getItem(TOLD) ?? '[]')
    if (due.length) localStorage.setItem(TOLD, JSON.stringify(due.map((d) => d.key)))
    else localStorage.removeItem(TOLD)
  } catch {} // storage is blocked
  const fresh = due.filter((d) => !told.includes(d.key))
  if (!fresh.length || noNotices() || (!app && Notification.permission !== 'granted')) return
  try {
    const [first] = fresh
    const Notice = app?.Notice ?? Notification
    const note = fresh.length === 1
      ? new Notice(first.title, { body: first.text, tag: first.key, silent: true })
      : new Notice(`${fresh.length} reminders`, { body: fresh.map((d) => d.title).join('\n'), tag: first.key, silent: true })
    note.onclick = () => {
      window.focus()
      note.close()
    }
    shown.set(note, fresh)
  } catch {
    failed = true // some phones only let them come from a service worker
  }
}
