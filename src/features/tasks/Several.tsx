import { useEffect, useInsertionEffect, useLayoutEffect, useState, useSyncExternalStore, type ComponentProps, type MouseEvent } from 'react'
import { addDays } from '../../core/dates.ts'
import type { State } from '../../core/state.ts'
import { Panel } from '../../ui/Panel.tsx'
import { CLOSE, Icon } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { BOOK, DAY, dayText, nextText } from './TaskParts.tsx'
import { cancelTask, deleteTask, finishTasks, moveTasks, rescheduleTasks, severalDone, severalMoved, severalRescheduled } from './rules.ts'
import './several.css'

type Choice = ReturnType<typeof newChoice>
const NONE = new Set<string>()

/** The tasks chosen to do something with at once. Apart from the page, so that choosing one draws that row and the bar again, and not the whole list. */
export function newChoice() {
  const heard = new Set<() => void>()
  /** Where a range starts. */
  let anchor = ''
  const set = (ids: Set<string>, on = true) => {
    choice.ids = ids
    choice.on = on
    for (const tell of [...heard]) tell()
  }
  const choice = {
    on: false,
    ids: NONE,
    /** What can be chosen, from top to bottom. */
    shown: [] as string[],
    watch: (tell: () => void) => {
      heard.add(tell)
      return () => void heard.delete(tell)
    },
    start: () => set(NONE),
    stop: () => set(NONE, false),
    all: () => set(new Set(choice.shown)),
    none: () => set(NONE),
    /** Chooses one or lets it go, or with `to` adds everything from the last one up to it. */
    pick: (id: string, to: boolean) => {
      const ids = new Set(choice.ids)
      const from = to && choice.on ? choice.shown.indexOf(anchor) : -1
      if (from >= 0) {
        const [a, b] = [from, choice.shown.indexOf(id)].sort((a, b) => a - b)
        for (const one of choice.shown.slice(a, b + 1)) ids.add(one)
      } else {
        anchor = id
        if (!ids.delete(id)) ids.add(id)
      }
      set(ids)
    },
    /** What is no longer shown is no longer chosen. */
    show: (shown: string[]) => {
      choice.shown = shown
      const here = new Set(shown)
      if (![...choice.ids].every((id) => here.has(id))) set(new Set([...choice.ids].filter((id) => here.has(id))))
    },
  }
  return choice
}

/** With Ctrl, Cmd or Shift, a press on a row starts choosing with that one. `stop` ends what was being edited. */
export function startWith(choice: Choice, stop: () => void) {
  const rowOf = (e: MouseEvent) =>
    !choice.on && (e.ctrlKey || e.metaKey || e.shiftKey) && !(e.target as Element).closest('textarea, .panel') && (e.target as Element).closest<HTMLElement>('.row[data-id]')
  return {
    onMouseDownCapture: (e: MouseEvent) => {
      if (!e.shiftKey || !rowOf(e)) return
      e.preventDefault() // or it would select text, but then the field being typed in has to be left here
      ;(document.activeElement as HTMLElement | null)?.blur()
    },
    onClickCapture: (e: MouseEvent) => {
      const row = e.detail > 0 && rowOf(e) // not a key pressed on a button
      if (!row) return
      e.preventDefault()
      e.stopPropagation()
      stop()
      choice.pick(row.dataset.id!, false)
      row.querySelector('input')?.focus({ preventScroll: true })
    },
  }
}

/** The box in front of a task. It ticks the task off, or while choosing it chooses it, and then takes every press on the row. */
export function Box({ choice, selecting, id, title, ...done }: { choice: Choice; selecting: boolean; id: string; title: string } & ComponentProps<'input'>) {
  const chosen = useSyncExternalStore(choice.watch, () => choice.ids.has(id))
  return selecting
    ? <input type="checkbox" className="pick" checked={chosen} aria-label={`Select ${title}`} onChange={(e) => choice.pick(id, (e.nativeEvent as globalThis.MouseEvent).shiftKey)} />
    : <input type="checkbox" {...done} />
}

/** What can be done with the chosen tasks, low on the page. */
export function SeveralBar({ choice, shown, state, today, act }: {
  choice: Choice
  shown: string[]
  state: State
  today: string
  act: (what: string, change: (state: State) => State) => void
}) {
  const ids = useSyncExternalStore(choice.watch, () => choice.ids)
  const [panel, setPanel] = useState<'day' | 'book' | null>(null)
  const [day, setDay] = useState('')
  useLayoutEffect(() => choice.show(shown))
  // Before anything is measured, so that the messages in the corner glide out of the way.
  useInsertionEffect(() => {
    document.documentElement.dataset.bar = ''
    return () => void delete document.documentElement.dataset.bar
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as Element
      if (e.defaultPrevented || !(target === document.body || target.closest('.rows, .select, .several')) || target.closest('.panel')) return
      if (e.key === 'Escape') choice.stop()
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        choice.all()
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  const { tasks } = state
  const chosen = tasks.filter((t) => ids.has(t.id))
  const open = chosen.some((t) => !t.done)
  const books = state.books.filter((b) => chosen.some((t) => t.book !== b.id))
  const all = ids.size > 0 && ids.size === shown.length
  const panelOf = (kind: 'day' | 'book') => ({ 'aria-expanded': panel === kind, onClick: () => setPanel(panel === kind ? null : kind) })
  const reschedule = (day: string) => act(severalRescheduled(tasks, ids, day, day ? dayText(day, today) : 'No day'), (s) => rescheduleTasks(s, ids, day))
  const tomorrow = addDays(today, 1)
  return (
    <div className="several" role="group" aria-label="Selected tasks">
      <Moves when={`${ids.size} ${panel} ${!day}`} />
      <div className="several-count">
        <button aria-label="Done selecting" title="Done selecting (Esc)" onClick={choice.stop}><Icon path={CLOSE} /></button>
        <p role="status"><span key={ids.size} data-glide>{ids.size} selected</span></p>
        <button aria-pressed={all} disabled={!shown.length} title="Select all (Ctrl+A)" onClick={all ? choice.none : choice.all}>All</button>
      </div>
      <div className="several-acts">
        <button disabled={!open} onClick={() => act(severalDone('Finished', tasks, ids) + nextText(tasks, ids, today), (s) => finishTasks(s, ids, today))}><Icon path="M5 12.500l4.500 4.500L19 7.500" />Done</button>
        <span>
          <button disabled={!open} {...panelOf('day')}><Icon path={DAY} />Reschedule</button>
          {panel === 'day' && (
            <Panel label="Reschedule" close={() => setPanel(null)}>
              <button onClick={() => reschedule(today)}>Today</button>
              <button onClick={() => reschedule(tomorrow)}>Tomorrow</button>
              <button onClick={() => reschedule('')}>No day</button>
              {/* Only with a press on Set, as this also closes with a press on a row. A form refuses a half-typed year. */}
              <form className="panel-fields" onSubmit={(e) => { e.preventDefault(); reschedule(day) }}>
                <input type="date" required value={day} onChange={(e) => setDay(e.target.value)} min="2000-01-01" max="9999-12-31" aria-label="Another day" />
                {day && <button data-glide>Set day</button>}
              </form>
            </Panel>
          )}
        </span>
        {state.books.length > 1 && (
          <span>
            <button disabled={!books.length} {...panelOf('book')}><Icon path={BOOK} />Move</button>
            {panel === 'book' && (
              <Panel label="Move" close={() => setPanel(null)}>
                {books.map((b) => <button key={b.id} onClick={() => act(severalMoved(tasks, ids, b), (s) => moveTasks(s, ids, b.id))}>{b.name}</button>)}
              </Panel>
            )}
          </span>
        )}
        <button disabled={!open} title="Cancel tasks" onClick={() => act(severalDone('Cancelled', tasks, ids) + nextText(tasks, ids, today), (s) => cancelTask(s, ids, today))}><Icon path="M12 4a8 8 0 100 16 8 8 0 000-16zM6.500 6.500l11 11" />Cancel</button>
        <button className="several-delete" disabled={!ids.size} onClick={() => act(severalDone('Deleted', tasks, ids), (s) => deleteTask(s, ids))}><Icon path="M5 7h14M10 4h4M7 7l1 13h8l1-13" />Delete</button>
      </div>
    </div>
  )
}
