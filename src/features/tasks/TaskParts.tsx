import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { addDays, dayKey } from '../../core/dates.ts'
import type { State } from '../../core/state.ts'
import { Panel } from '../../ui/Panel.tsx'
import { clock, format } from '../../ui/format.ts'
import { CLOSE, Icon } from '../../ui/icons.tsx'
import { Moves, calm } from '../../ui/moves.ts'
import { askForNotices, noNotices } from './notify.ts'
import { LONGEST, REMINDERS, areaOf, cancelled, isImportant, isUrgent, lengthText, remindAt, remindFrom, remindsOf, repeatFrom, repeating, toggled, toldOf, type Area, type Repeat, type Task } from './rules.ts'

/** What the lists and the matrix are both made of. */
export const DAY = 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4'
export const BOOK = 'M5 4h12a2 2 0 012 2v14H7a2 2 0 01-2-2zM5 18a2 2 0 012-2h12'
export const GRIP = 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01'
export const STAR = 'M12 4l2.500 5.100 5.500.8-4 3.900 1 5.600-5-2.700-5 2.700 1-5.600-4-3.900 5.500-.8z'
export const BOLT = 'M13.500 3L5.500 13.500H11L10 21l8.500-11H13z'
export const BELL = 'M6 16.500V11a6 6 0 0112 0v5.500l1.500 1.500h-15zM10.500 21h3'
export const REPEAT = 'M4.500 12v-1.500a3.500 3.500 0 013.500-3.500h11M16 4l3 3-3 3M19.500 12v1.500a3.500 3.500 0 01-3.500 3.500H5M8 20l-3-3 3-3'
export const NOTES = 'M5 6h14M5 12h14M5 18h8'
export const CLOCK = 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 8v4.500l3 1.500'

export const bookName = (state: State, task: Task) => state.books.find((b) => b.id === task.book)!.name

export function dayText(day: string, today: string) {
  if (day === today) return 'Today'
  if (day === addDays(today, 1)) return 'Tomorrow'
  const far = day > addDays(today, 300) || day < addDays(today, -300)
  return format(day, { weekday: 'short', day: 'numeric', month: 'short', ...(far && { year: 'numeric' }) })
}

export type TitleProps = {
  save: (id: string, text: string) => void
  cancel: (id: string) => void
  /** Saves, and starts the next task. */
  next: (id: string, text: string) => void
  nest?: (id: string, step: 'in' | 'out') => void
}

export function TitleField({ id, title, save, cancel, next, nest }: TitleProps & { id: string; title: string }) {
  return (
    <textarea
      className="task"
      id={`task-${id}`}
      rows={1}
      autoFocus
      defaultValue={title}
      maxLength={200}
      placeholder="New task"
      aria-label={title ? `Title of ${title}` : 'New task'}
      onFocus={(e) => e.target.setSelectionRange(e.target.value.length, e.target.value.length)}
      onBlur={(e) => save(id, oneLine(e.target.value))}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        const text = oneLine(e.currentTarget.value)
        if (e.key === 'Escape') cancel(id)
        else if (e.key === 'Enter') {
          e.preventDefault()
          if (!e.repeat) next(id, text)
        } else if (e.key === 'Tab' && nest) {
          e.preventDefault()
          nest(id, e.shiftKey ? 'out' : 'in')
        }
      }}
    />
  )
}
const oneLine = (text: string) => text.replace(/\s+/g, ' ')

/** One of a few, or of many. The browser draws the list, in our colours where it can. */
export function Choice<T extends string | number>({ icon, label, value, options, set }: { icon: string; label: string; value: T; options: (readonly [T, string])[]; set: (value: T) => void }) {
  return (
    <label className="choose" data-glide>
      <Icon path={icon} />
      <select
        aria-label={label}
        value={value}
        onChange={(e) => set(options.find(([o]) => String(o) === e.target.value)![0])}
        // A letter or a number looks for an option, and Escape closes the list first.
        onKeyDown={(e) => (e.key !== 'Escape' || e.target instanceof HTMLOptionElement) && e.stopPropagation()}
      >
        {options.map(([o, name]) => <option key={o} value={o}>{name}</option>)}
      </select>
    </label>
  )
}

/** Two switches, for the area of a task. */
export function Switches({ area, set }: { area: Area; set: (area: Area) => void }) {
  const [important, urgent] = [isImportant(area), isUrgent(area)]
  return (
    <div className="switches" data-glide>
      <button type="button" role="switch" aria-checked={important} onClick={() => set(areaOf(!important, urgent))}><Icon path={STAR} />Important</button>
      <button type="button" role="switch" aria-checked={urgent} onClick={() => set(areaOf(important, !urgent))}><Icon path={BOLT} />Urgent</button>
    </div>
  )
}

const LIST = new Intl.ListFormat('en-GB')
const UNITS = [[1, 'minute'], [60, 'hour'], [1440, 'day']] as const
/** Such as "10 minutes before". */
function remindText(minutes: number): string {
  if (!minutes) return 'At the time'
  const [size, name] = UNITS.findLast(([size]) => minutes % size === 0)!
  return `${minutes / size} ${name}${minutes === size ? '' : 's'} before`
}
export const remindersText = (all: number[]) => LIST.format(all.map((r, i) => (i ? remindText(r).toLowerCase() : remindText(r))))

export type When = Pick<Task, 'day' | 'time' | 'remind'>
/** As many as wanted: the choice adds one, and each is a line below it. Adding one without a day means today. `told` are those that came already. */
export function ReminderField({ when, told, today, set }: { when: When; told?: number[]; today: string; set: (when: When) => void }) {
  const [, look] = useState(0)
  /** An amount that is being typed, and the reminders there were before it. */
  const [typed, setTyped] = useState<{ count: number; unit: number; rest: number[] } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const { day } = when
  const all = remindsOf(when)
  const own = typed && (!typed.count || all.includes(typed.count * typed.unit)) ? typed : null
  const save = (all: number[]) => set({ ...when, day: day || (all.length ? today : ''), remind: remindFrom(all) })
  const write = (own: NonNullable<typeof typed>) => {
    const most = (LONGEST * 1440) / own.unit
    const count = Math.max(0, Math.min(Math.round(own.count), most))
    setTyped({ ...own, count })
    save(count ? [...own.rest, count * own.unit] : own.rest)
  }
  // What is added comes into sight, where the form around it scrolls.
  const was = useRef(all.length)
  useLayoutEffect(() => {
    if (own || all.length > was.current) box.current!.querySelector(own ? '.remind-own' : ':scope > p')!.scrollIntoView({ block: 'nearest', behavior: calm() ? 'instant' : 'smooth' })
    was.current = all.length
  }, [all.length, !!own])
  const moment = (r: number) => {
    const at = new Date(remindAt(when, r))
    return told?.includes(r) ? 'Has come' : +at > Date.now() ? `${dayText(dayKey(at), today)}, ${clock(at)}` : 'Already past, so it shows at once'
  }
  return (
    <div ref={box} className="reminds" data-glide>
      <Moves when={`${all} ${!!own}`} />
      <Choice<string | number>
        icon={BELL}
        label="Reminder"
        value=""
        options={[['', all.length ? 'Another reminder' : 'No reminder'], ...REMINDERS.filter((r) => !all.includes(r)).map((r) => [r, remindText(r)] as const), ['own', 'Own time']]}
        set={(r) => {
          if (r === '') return
          askForNotices(() => look((n) => n + 1))
          setTyped(r === 'own' ? { count: 0, unit: 1, rest: all } : null)
          if (r !== 'own') save([...all, Number(r)])
        }}
      />
      {own && (
        <div className="remind-own" data-glide role="group" aria-label="Own time before" onBlur={(e) => !own.count && !e.currentTarget.contains(e.relatedTarget) && setTyped(null)}>
          <input type="number" autoFocus value={own.count || ''} onChange={(e) => write({ ...own, count: +e.target.value })} min={1} aria-label="How long before" />
          <Choice icon={CLOCK} label="Minutes, hours or days" value={own.unit} options={UNITS.map(([size, name]) => [size, `${name}s`] as const)} set={(unit) => write({ ...own, unit })} />
        </div>
      )}
      {all.length > 0 && (
        <ul data-glide>
          {all.map((r) => (
            <li key={r} data-glide>
              <span>{remindText(r)}{day && <small key={moment(r)} data-glide>{moment(r)}</small>}</span>
              <button type="button" className="quiet" aria-label={`Remove the reminder ${remindText(r).toLowerCase()}`} title="Remove" onClick={() => {
                save(all.filter((one) => one !== r))
                setTyped(null)
                box.current!.querySelector('select')!.focus()
              }}><Icon path={CLOSE} /></button>
            </li>
          ))}
        </ul>
      )}
      {all.length > 0 && <p className="remind-note" data-glide>Only while the app is open.{noNotices() && ' Notifications are off.'}</p>}
    </div>
  )
}

const WEEK = [1, 2, 3, 4, 5, 6, 7]
const weekdayName = (weekday: number, weekdayStyle: 'long' | 'narrow') => format(`2026-06-0${weekday}`, { weekday: weekdayStyle }) // that month began on a Monday
const ORDER = new Intl.PluralRules('en', { type: 'ordinal' })
const onDay = (on: number) => (on === 31 ? 'on the last day' : `on the ${on}${{ one: 'st', two: 'nd', few: 'rd', other: 'th', zero: '', many: '' }[ORDER.select(on)]}`)
const daysText = (count: number) => (count === 1 ? 'day' : 'days')
/** Such as "Every Monday and Thursday". */
export function repeatText(repeat: Repeat): string {
  if (repeat.kind === 'month') return `Every month ${onDay(repeat.on)}`
  if (repeat.kind === 'after') return `${repeat.after} ${daysText(repeat.after)} after finishing`
  return repeat.kind === 'day' || repeat.days.length === 7 ? 'Every day' : `Every ${LIST.format(repeat.days.map((d) => weekdayName(d, 'long')))}`
}

const REPEATS: [Repeat['kind'] | '', string][] = [['', 'No repeat'], ['day', 'Every day'], ['week', 'Every week'], ['month', 'Every month'], ['after', 'After finishing']]
/** Only for something that has a day. That is what a kind of repeating starts `from`. */
function RepeatField({ from, repeat, set }: { from: string; repeat?: Repeat; set: (repeat?: Repeat) => void }) {
  return (
    <>
      <div className="new-when" data-glide>
        <Choice icon={REPEAT} label="Repeat" value={repeat?.kind ?? ''} options={REPEATS} set={(kind) => set(kind ? repeatFrom(kind, from) : undefined)} />
        {repeat?.kind === 'month' && (
          <Choice icon={DAY} label="Day of the month" value={repeat.on} options={Array.from({ length: 31 }, (_, i) => [i + 1, onDay(i + 1).replace('on', 'On')] as const)} set={(on) => set({ ...repeat, on })} />
        )}
        {repeat?.kind === 'after' && (
          <label className="own-length" data-glide>
            <input type="number" required value={repeat.after || ''} onChange={(e) => set({ ...repeat, after: Math.min(Math.round(+e.target.value), LONGEST) })} min={1} max={LONGEST} aria-label="Days after finishing" />
            <span aria-hidden="true">{daysText(repeat.after)}</span>
          </label>
        )}
      </div>
      {repeat?.kind === 'week' && (
        <div className="new-day new-week" data-glide role="group" aria-label="Weekdays">
          {WEEK.map((d) => {
            const on = repeat.days.includes(d)
            const days = WEEK.filter((w) => (w === d ? !on : repeat.days.includes(w)))
            // The last one stays, as a week needs a day.
            return <button key={d} type="button" aria-pressed={on} aria-label={weekdayName(d, 'long')} title={weekdayName(d, 'long')} onClick={() => days.length && set({ ...repeat, days })}>{weekdayName(d, 'narrow')}</button>
          })}
        </div>
      )}
      {repeat?.kind === 'week' && <p key={repeatText(repeat)} className="remind-note" data-glide>{repeatText(repeat)}</p>}
    </>
  )
}

const LENGTHS = [15, 30, 45, 60, 120]
/** `other` and `own` are whether a field is open for a day or a length that is not among the usual ones. */
export type Plan = When & Pick<Task, 'length' | 'repeat'> & { other: boolean; own: boolean }
/** When something is to be done and how long it takes. `min` is the first day it can get. */
export function PlanFields({ plan, told, today, min, set }: { plan: Plan; told?: number[]; today: string; min: string; set: (edit: Partial<Plan>) => void }) {
  const { day, time, length } = plan
  const tomorrow = addDays(today, 1)
  const other = plan.other || (!!day && day !== today && day !== tomorrow)
  const own = plan.own || (length !== undefined && !LENGTHS.includes(length))
  return (
    <>
      <div className="new-day" data-glide role="group" aria-label="Day">
        <button type="button" aria-pressed={day === today && !other} onClick={() => set({ day: today, other: false })}>Today</button>
        <button type="button" aria-pressed={day === tomorrow && !other} onClick={() => set({ day: tomorrow, other: false })}>Tomorrow</button>
        <button type="button" aria-pressed={!day && !other} onClick={() => set({ day: '', time: '', remind: undefined, repeat: undefined, other: false })}>None</button>
        <button type="button" aria-pressed={other} aria-label="Another day" title="Another day" onClick={() => set({ day: day || today, other: true })}><Icon path={DAY} /></button>
      </div>
      {(day || other) && (
        <div className="new-when" data-glide>
          {/* min also refuses a half-typed year, which could not be read back once saved. */}
          {other && <input type="date" data-glide autoFocus={plan.other} value={day} onChange={(e) => set({ day: e.target.value, other: true })} min={min} max="9999-12-31" required aria-label="Another day" />}
          <input type="time" data-glide value={time} onChange={(e) => set({ time: e.target.value })} aria-label="Time, optional" />
        </div>
      )}
      {(day || plan.repeat) && <RepeatField from={day || today} repeat={plan.repeat} set={(repeat) => set({ repeat, day })} />}
      <div className="new-when" data-glide>
        <Choice
          icon={CLOCK}
          label="Length"
          value={own ? 'own' : length ?? ''}
          options={[['', 'No length'], ...LENGTHS.map((l) => [l, lengthText(l)] as const), ['own', 'Own length']]}
          set={(l) => set(l === 'own' ? { own: true } : { length: l === '' ? undefined : Number(l), own: false })}
        />
        {own && (
          <label className="own-length" data-glide>
            <input type="number" autoFocus={plan.own} value={length ?? ''} onChange={(e) => set({ length: Math.min(Math.round(+e.target.value), 1440) || undefined, own: true })} min={1} max={1440} aria-label="Length in minutes" />
            <span aria-hidden="true">min</span>
          </label>
        )}
      </div>
      <ReminderField when={plan} told={told} today={today} set={set} />
    </>
  )
}

/** For the undo message. */
export const rescheduled = (task: Task, { day }: When, today: string) => `Rescheduled “${task.title}”: ${day ? dayText(day, today) : 'No day'}`

/** What is said about the next one, when these are finished or cancelled. */
export function nextText(tasks: Task[], ids: string | Set<string>, today: string): string {
  const days = repeating(tasks, ids, today).map(([, day]) => day).sort()
  if (!days.length) return ''
  const next = `: ${dayText(days[0], today)}`
  return typeof ids === 'string' || ids.size === 1 ? `. Next${next}` : `. ${days.length} ${days.length === 1 ? 'repeats' : 'repeat'}, next${next}`
}
export const toggleText = (task: Task, tasks: Task[], today: string) => toggled(task, tasks) + nextText(tasks, task.id, today)
export const cancelText = (task: Task, tasks: Task[], today: string) => cancelled(task, tasks) + nextText(tasks, task.id, today)

/** What can become of a left over task, besides ticking it. */
export function LeftActs({ task, open, inert, reschedule, cancel, children }: { task: Task; open: boolean; inert?: boolean; reschedule: () => void; cancel: () => void; children?: ReactNode }) {
  return (
    <span className="left-acts" inert={inert} data-glide>
      <button aria-label={`Reschedule ${task.title}`} aria-expanded={open} onClick={reschedule}>Reschedule</button>
      <button aria-label={`Cancel ${task.title}`} onClick={cancel}>Cancel</button>
      {children}
    </span>
  )
}

export function DayPanel({ task, today, close, save, pick }: { task: Task; today: string; close: () => void; save: (when: When) => void; pick: (day: string) => void }) {
  const [when, setWhen] = useState<When>({ day: task.day, time: task.time, remind: task.remind })
  const fields = useRef<HTMLDivElement>(null)
  const done = (to?: string) => {
    if (to === undefined && [...fields.current!.querySelectorAll('input')].some((i) => !i.validity.valid)) return close()
    // A time on its own means today.
    const day = to ?? (when.day || (when.time && today))
    if (day !== task.day || when.time !== task.time || String(when.remind) !== String(task.remind)) save({ ...when, day })
    close()
  }
  const tomorrow = addDays(today, 1)
  return (
    <Panel label={`Day for ${task.title}`} close={close} leave={done}>
      <Moves when={`${when.day} ${when.time} ${when.remind}`} />
      <button aria-pressed={when.day === today} onClick={() => done(today)}>Today</button>
      <button aria-pressed={when.day === tomorrow} onClick={() => done(tomorrow)}>Tomorrow</button>
      <button aria-pressed={!when.day} onClick={() => done('')}>No day</button>
      <div ref={fields} className="panel-fields" onKeyDown={(e) => e.key === 'Enter' && done()}>
        {/* min refuses a half-typed year, which could not be read back once saved. */}
        <input type="date" value={when.day} onChange={(e) => setWhen({ ...when, day: e.target.value })} min="2000-01-01" max="9999-12-31" aria-label="Day" />
        <input type="time" value={when.time} onChange={(e) => setWhen({ ...when, time: e.target.value })} aria-label="Time, optional" />
      </div>
      <ReminderField when={when} told={when.day === task.day && when.time === task.time ? toldOf(task) : undefined} today={today} set={setWhen} />
      {task.day && <button data-glide onClick={() => pick(task.day)}><Icon path={DAY} />See this day</button>}
    </Panel>
  )
}
