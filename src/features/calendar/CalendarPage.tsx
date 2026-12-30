import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { addDays, dateOf, dayKey } from '../../core/dates.ts'
import type { State } from '../../core/state.ts'
import { format, sameYear } from '../../ui/format.ts'
import { Moves } from '../../ui/moves.ts'
import type { CalendarView } from '../../ui/nav.tsx'
import { Panel } from '../../ui/Panel.tsx'
import { addTask, deleteTask, editTask, toggleTask, deleted, type Task } from '../tasks/rules.ts'
import { toggleText } from '../tasks/TaskParts.tsx'
import { CalendarHead } from './CalendarHead.tsx'
import { CalendarSide } from './CalendarSide.tsx'
import { blank, timesOf, type Values } from './items/EntryForm.tsx'
import { ItemCard, type Card } from './items/ItemCard.tsx'
import { Mark, keyOf } from './items/ItemMark.tsx'
import { addEvent, busyDays, changeEvent, itemsOn, show, toMinutes, toTime, typeOf, typesOf, type EventType, type Item } from './rules.ts'
import { useDrag, type Drag } from './useItemDrag.ts'
import { Day } from './views/Day.tsx'
import { Month, inMonth } from './views/Month.tsx'
import { Week, nameOf } from './views/Week.tsx'
import './calendar.css'

type Props = {
  view: CalendarView
  state: State
  now: Date
  /** The day picked here or in the dock. Null follows today, also past midnight. */
  chosen: string | null
  setChosen: (day: string | null) => void
  /** Makes a change and offers to undo it. */
  change: (what: string, change: (state: State) => State) => void
  update: (change: (state: State) => State) => void
  /** Opens a day in Today. */
  openDay: (day: string) => void
}

/** Always the same functions, so that parts which get them can skip being drawn again. */
export type Acts = {
  pick: (day: string) => void
  open: (item: Item, from: HTMLElement) => void
  /** Opens a card for something new, beside the hours it will take. */
  draftAt: (day: string, start: string, end: string) => void
  toggle: (task: Task) => void
}

/** What the three pages share: the chosen day, what is on each day, and what can be done with it. */
export type Cal = Acts & {
  acts: Acts
  day: string
  today: string
  now: Date
  /** The Monday to Sunday around the chosen day. */
  week: string[]
  tasks: Task[]
  itemsOn: (day: string) => Item[]
  types: EventType[]
  /** The type of something new. */
  usual: EventType
  drag: Drag | null
  /** Being added, to show where it will go. */
  draft: Item | null
  add: (values: Values) => void
  /** Changes when the present hour should come back into view. */
  jump: number
  /** The field in the panel. */
  titleInput: RefObject<HTMLInputElement | null>
  openDay: (day: string) => void
}

/** Too narrow for the small calendar beside the hours. Not in the styles, or moves.ts could not see the change coming. */
const NARROW = matchMedia('(max-width: 70rem)')
const watchNarrow = (tell: () => void) => {
  NARROW.addEventListener('change', tell)
  return () => NARROW.removeEventListener('change', tell)
}

const PAGE = { month: Month, week: Week, day: Day }

export function CalendarPage({ view, state, now, chosen, setChosen, change, update, openDay }: Props) {
  const today = dayKey(now)
  const day = chosen ?? today
  const pick = (d: string) => {
    const focus = document.activeElement
    hadFocus.current = focus?.closest('.days') ? 'days' : focus?.closest('.month') ? 'month' : ''
    setChosen(d === today ? null : d)
  }
  const [jump, setJump] = useState(0)
  const titleInput = useRef<HTMLInputElement>(null)
  const [card, setCard] = useState<Card | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const follow = useRef(false)
  /** Another month is a new grid, so the focus has to be put back in it. */
  const hadFocus = useRef<'days' | 'month' | ''>('')
  const narrow = useSyncExternalStore(watchNarrow, () => NARROW.matches)
  const [sideOpen, setSideOpen] = useState(false)

  /** Kept until something changes, so that days which stay the same need not be drawn again. */
  const on = useMemo(() => {
    const days = new Map<string, Item[]>()
    return (d: string) => {
      if (!days.has(d)) days.set(d, itemsOn(state, d, today))
      return days.get(d)!
    }
  }, [state.events, state.tasks, state.goals, state.eventTypes, today])
  const busy = useMemo(() => busyDays(state, today), [state.events, state.tasks, state.goals, state.eventTypes, today])
  const types = useMemo(() => typesOf(state).list, [state.eventTypes])
  const usual = typeOf(types, state.events.at(-1)?.type)
  const monday = addDays(day, -((dateOf(day).getDay() + 6) % 7))

  // Arrow keys move between days wherever the focus is, except in fields and outside the page.
  const onArrow = useRef((_: KeyboardEvent) => {})
  onArrow.current = (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ...(view === 'month' && { ArrowUp: -7, ArrowDown: 7 }) }[e.key]
    if (!step || drag || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || (e.target as Element).closest('input, textarea, select, dialog, .dock, .side')) return
    e.preventDefault()
    follow.current = true
    pick(addDays(day, step))
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => onArrow.current(e)
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => {
    if (follow.current || (hadFocus.current && document.activeElement === document.body)) root.current!.querySelector<HTMLElement>(hadFocus.current === 'month' ? '.month [aria-pressed="true"]:not([inert] *)' : `[data-pick="${day}"]:not([inert] *)`)?.focus()
    follow.current = false
    hadFocus.current = ''
  }, [day])
  // The browser's Back button can turn the page under an open card.
  useEffect(() => {
    setCard(null)
    setSideOpen(false)
  }, [view])

  const add = (values: Values) => {
    const { kind, title, day } = values
    const { start, end } = timesOf(values)
    const id = crypto.randomUUID()
    const type = typeOf(types, values.type, usual.id).id
    change(`Added “${title.trim()}”`, (s) => (kind === 'task' ? show(addTask(s, { id, title, day, time: start }), 'task', true) : show({ ...s, events: addEvent(s.events, { id, title, day, start, end, type }) }, type, true)))
  }
  const edited = (s: State, id: string, values: Values): State => {
    const { kind, title, day } = values
    const { start, end } = timesOf(values)
    if (kind === 'task') return editTask(s, id, { title, day, time: start })
    const type = typeOf(types, values.type).id
    // Written only once it is another, so that opening one from before there were types changes nothing.
    const other = typeOf(types, s.events.find((e) => e.id === id)?.type).id !== type
    return show({ ...s, events: changeEvent(s.events, id, { title, day, start, end, ...(other && { type }) }) }, type, true)
  }
  const save = ({ id, values }: Card) => {
    if (!id) return add(values)
    const next = edited(state, id, values)
    if (JSON.stringify(next) !== JSON.stringify(state)) change(`Changed “${values.title.trim()}”`, (s) => edited(s, id, values))
  }
  const toggle = (task: Task) => change(toggleText(task, state.tasks, today), (s) => toggleTask(s, task.id, today))

  const open = (item: Item, from: HTMLElement) => {
    const times = item.start ? { allDay: false, start: item.start, end: item.end === '24:00' ? '00:00' : item.end || '10:00' } : {}
    setCard({ id: item.id, values: { ...blank(item.day), kind: item.kind as Values['kind'], title: item.title, type: item.type?.id ?? '', ...times }, at: from.getBoundingClientRect() })
  }
  const draftAt = (d: string, start: string, end: string) => {
    const { left, right, top, height } = root.current!.querySelector(`.column[data-day="${d}"]:not([inert] *)`)!.getBoundingClientRect()
    const y = (time: string) => top + (toMinutes(time) / 1440) * height
    setCard({ id: null, values: { ...blank(d), allDay: false, start, end: end === '24:00' ? '00:00' : end }, at: { left, right, top: y(start), bottom: y(end) } })
  }

  const land = ({ mode, item, from, over }: Drag) => {
    if (!over) return
    const { day: d, start, end } = over
    if (mode === 'range') {
      // Barely moved, or a finger that only rested: the usual hour.
      const slip = toMinutes(end) - toMinutes(start!) <= 15
      return draftAt(d, start!, slip ? toTime(Math.min(toMinutes(start!) + 60, 1440)) : end)
    }
    if (!item || (d === from && (start === null || (start === item.start && end === item.end)))) return
    change(`${mode === 'end' ? 'Changed' : 'Moved'} “${item.title}”`, (s) =>
      item.kind === 'task'
        ? editTask(s, item.id, mode === 'end' ? { length: toMinutes(end) - toMinutes(item.start) } : { day: d, ...(start !== null && { time: start }) })
        : { ...s, events: changeEvent(s.events, item.id, { day: d, ...(start !== null && { start, end }) }) },
    )
  }
  const { drag, chipRef, handlers } = useDrag(root, (key, d) => on(d).find((i) => keyOf(i) === key), land)

  const task = card?.values.kind === 'task' && card.id ? state.tasks.find((t) => t.id === card.id) : undefined
  // It may be gone while its card is open, such as deleted in another tab.
  const alive = card && (!card.id || task || state.events.some((e) => e.id === card.id))

  const latest = useRef({ open, draftAt, toggle, pick })
  latest.current = { open, draftAt, toggle, pick }
  const [steady] = useState<Acts>(() => ({
    open: (...a) => latest.current.open(...a),
    draftAt: (...a) => latest.current.draftAt(...a),
    toggle: (...a) => latest.current.toggle(...a),
    pick: (...a) => latest.current.pick(...a),
  }))

  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i))
  const cal: Cal = {
    ...steady, day, today, now, drag, add, openDay, acts: steady, week, jump, titleInput,
    tasks: state.tasks,
    itemsOn: on, types, usual,
    draft: card && !card.id ? { ...card.values, ...timesOf(card.values), id: '', done: false, type: card.values.kind === 'event' ? typeOf(types, card.values.type, usual.id) : undefined } : null,
  }
  const Page = PAGE[view]
  const head = {
    month: { name: format(day, { month: 'long', year: 'numeric' }), order: `0 ${day.slice(0, 7)}`, turn: (step: number) => pick(inMonth(day, step)) },
    week: { name: nameOf(week[0], week[6], today), order: `1 ${week[0]}`, turn: (step: number) => pick(addDays(day, step * 7)) },
    day: {
      name: format(day, { weekday: 'short', day: 'numeric', month: 'long', ...(!sameYear(day, today) && { year: 'numeric' }) }),
      order: `2 ${day}`,
      turn: (step: number) => pick(addDays(day, step)),
    },
  }[view]

  const folded = narrow || view === 'month'
  /** Kept, as it does not have to be drawn again with every step of a drag. */
  const side = useMemo(() => {
    const picked = (d: string) => {
      if (folded) root.current!.querySelector<HTMLElement>('.cal-types')!.focus()
      steady.pick(d)
      setSideOpen(false)
    }
    return <CalendarSide state={state} change={change} update={update} month={view !== 'month' && { day, today, pick: picked, busy, week: view === 'week' }} />
  }, [state, view, folded, day, today, busy])

  return (
    <div className="calendar-root" ref={root} data-dragging={drag?.mode} {...handlers}>
      <main className={`calendar ${view}-page`} data-side={!folded}>
        <CalendarHead
          view={view}
          {...head}
          now={() => {
            pick(today)
            setJump(jump + 1)
          }}
          add={(from) => (view === 'month' ? titleInput.current?.focus() : setCard({ id: null, values: blank(day), at: from.getBoundingClientRect() }))}
          fold={folded ? { name: view === 'month' ? 'Event types' : 'Small calendar and event types', open: sideOpen, set: setSideOpen } : null}
        >
          {folded && sideOpen && (
            <Panel label="Event types" close={() => setSideOpen(false)}>
              {side}
            </Panel>
          )}
        </CalendarHead>
        {!folded && <aside className="cal-side" aria-label="Small calendar and event types">{side}</aside>}
        <Page cal={cal} />
      </main>

      {drag?.mode === 'move' && !drag.over?.start && (
        <div ref={chipRef} className="chip drag-chip" data-name={`chip ${drag.over?.day ?? drag.from} ${keyOf(drag.item!)}`} data-kind={drag.item!.kind} data-colour={drag.item!.type?.colour} data-done={drag.item!.done}>
          <Mark kind={drag.item!.kind} done={drag.item!.done} /><span>{drag.item!.title}</span>
        </div>
      )}

      {alive && (
        <ItemCard
          key={card.id}
          card={card}
          task={task}
          types={types}
          usual={usual}
          setValues={(values) => setCard({ ...card, values })}
          close={() => setCard(null)}
          save={() => save(card)}
          toggle={(valid) => {
            const typed = (s: State) => (valid ? edited(s, card.id!, card.values) : s)
            const { tasks } = typed(state)
            const now = tasks.find((t) => t.id === card.id)
            if (now) change(toggleText(now, tasks, today), (s) => toggleTask(typed(s), now.id, today))
          }}
          remove={() =>
            task
              ? change(deleted(task, state.tasks), (s) => deleteTask(s, task.id))
              : change(`Deleted “${state.events.find((e) => e.id === card.id)!.title}”`, (s) => ({ ...s, events: s.events.filter((e) => e.id !== card.id) }))
          }
        />
      )}
      {/* Last, so that the card is in its place. */}
      <Moves when={[day, jump, !!drag, sideOpen, narrow, card && Object.values({ ...card.values, title: '', id: card.id })].join()} />
    </div>
  )
}
