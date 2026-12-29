import { useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react'
import { Moves } from '../../../ui/moves.ts'
import { DAY, toMinutes, toTime, typeOf, type EventType } from '../rules.ts'
import { Mark } from './ItemMark.tsx'

/** An event or a task being written. The times are kept while `allDay` is ticked, so that unticking brings them back. A `type` of '' is the usual one. */
export type Values = { kind: 'event' | 'task'; title: string; day: string; allDay: boolean; start: string; end: string; type: string }

export const blank = (day: string): Values => ({ kind: 'event', title: '', day, allDay: true, start: '09:00', end: '10:00', type: '' })

/** What is saved: no times when it lasts all day, no end for a task, and midnight at the end of a day is 24:00. */
export const timesOf = ({ kind, allDay, start, end }: Values) =>
  allDay ? { start: '', end: '' } : { start, end: kind === 'task' ? '' : end === '00:00' ? '24:00' : end }

type Props = {
  values: Values
  onChange: (values: Values) => void
  onSubmit: () => void
  /** Editing keeps the kind; adding offers both. */
  adding: boolean
  types: EventType[]
  /** The type of something new. */
  usual: EventType
  /** Without, it is in the panel, where the rest only unfolds once there is something to add. */
  withDay: boolean
  titleInput: RefObject<HTMLInputElement | null>
  children: ReactNode
}

export function EntryForm({ values, onChange, onSubmit, adding, types, usual, withDay, titleInput, children }: Props) {
  const { kind, title, day, allDay, start, end } = values
  const type = typeOf(types, values.type, usual.id)
  const set = (edit: Partial<Values>) => onChange({ ...values, ...edit })
  const event = kind === 'event'
  const form = useRef<HTMLFormElement>(null)
  const [busy, setBusy] = useState(false)
  const more = withDay || busy || !!title
  /** Pressing on something in it takes the focus away for a moment, so look again once that is over. */
  const settle = () => setTimeout(() => {
    const pressed = !!form.current?.matches(':active')
    if (pressed) addEventListener('pointerup', settle, { once: true })
    setBusy(pressed || !!form.current?.matches(':focus-within'))
  })

  /** Keeps the length, as far as midnight. */
  const setStart = (next: string) => {
    if (!next || !start || !end) return set({ start: next })
    const length = toMinutes(timesOf({ ...values, kind: 'event', allDay: false }).end) - toMinutes(start)
    set({ start: next, end: toTime(Math.min(toMinutes(next) + (length > 0 ? length : 60), DAY) % DAY) })
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (title.trim()) onSubmit()
  }

  return (
    <form ref={form} className="entry" onSubmit={submit} onFocus={() => setBusy(true)} onBlur={settle}>
      <Moves when={[more, kind, allDay].join()} />
      <input ref={titleInput} value={title} onChange={(e) => set({ title: e.target.value })} maxLength={200} required placeholder="Add something" aria-label="Title" />
      {more && <div className="entry-more">
        {adding && (
          <div className="segments" role="radiogroup" aria-label="Kind">
            {(['event', 'task'] as const).map((k) => (
              <label key={k}>
                <input type="radio" name={`kind-${withDay}`} checked={k === kind} onChange={() => set({ kind: k })} />
                <Mark kind={k} colour={type.colour} />{k === 'event' ? 'Event' : 'Task'}
              </label>
            ))}
          </div>
        )}
        {/* The limits also refuse a half-typed year, which could not be read back once saved. */}
        {withDay && <input type="date" value={day} onChange={(e) => set({ day: e.target.value })} min="1900-01-01" max="9999-12-31" required aria-label="Day" />}
        <div className="entry-time">
          <label><input type="checkbox" checked={allDay} onChange={() => set({ allDay: !allDay })} /><span key={kind} data-glide>{event ? 'All day' : 'Any time'}</span></label>
          {!allDay && (
            <span>
              <input type="time" value={start} onChange={(e) => setStart(e.target.value)} required aria-label={event ? 'Starts' : 'Time'} />
              {event && (
                <>
                  –
                  <input
                    ref={(el) => el?.setCustomValidity(start && end && timesOf(values).end <= start ? 'The end has to be after the start.' : '')}
                    type="time"
                    value={end}
                    onChange={(e) => set({ end: e.target.value })}
                    required
                    aria-label="Ends"
                  />
                </>
              )}
            </span>
          )}
        </div>
        {event && (
          <label className="choose" data-glide>
            <Mark kind="event" colour={type.colour} />
            <select aria-label="Type" value={type.id} onChange={(e) => set({ type: e.target.value })} onKeyDown={(e) => e.key.length === 1 && e.stopPropagation() /* a letter chooses here, and is no shortcut */}>
              {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
        )}
        <div className="entry-foot">
          <button><span key={kind} data-glide>{!adding ? 'Save' : event ? 'Add event' : 'Add task'}</span></button>
          {children}
        </div>
      </div>}
    </form>
  )
}
