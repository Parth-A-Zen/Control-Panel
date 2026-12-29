import { memo, useMemo, useState, type ReactNode, type RefObject } from 'react'
import { format, longDate } from '../../../ui/format.ts'
import { PageLink } from '../../../ui/nav.tsx'
import type { Task } from '../../tasks/rules.ts'
import type { Acts, Cal } from '../CalendarPage.tsx'
import { EntryForm, blank } from '../items/EntryForm.tsx'
import { Mark, keyOf, spoken, timeText } from '../items/ItemMark.tsx'
import type { Item } from '../rules.ts'
import { isLifted } from './Timeline.tsx'

/** Things on the chosen day as a list, with a field to add more. Things can be dragged out of it, and in where it is a place to drop. */
export function DayPanel({ cal, items, drop, titleInput, children }: { cal: Cal; items: Item[]; drop?: 'strip'; titleInput: RefObject<HTMLInputElement | null>; children: ReactNode }) {
  const { day, drag, tasks, types, usual } = cal
  const [values, setValues] = useState(() => blank(day))
  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks])

  return (
    <section
      className="day-panel"
      aria-label={longDate(day)}
      data-day={day}
      data-drop={drop}
      data-over={!!drop && drag?.mode === 'move' && drag.over?.start === ''}
      onKeyDown={(e) => {
        if (e.key === 'Escape') document.querySelector<HTMLElement>(`[data-pick="${day}"]:not([inert] *)`)?.focus()
      }}
    >
      <header>{children}</header>
      <ul key={day} data-order={day}>
        {items.map((i) => <Row key={keyOf(i)} item={i} day={day} task={i.kind === 'task' ? byId.get(i.id) : undefined} lifted={isLifted(drag, i)} acts={cal.acts} />)}
        {!items.length && <li key="free" className="empty">Free</li>}
      </ul>
      <EntryForm
        values={values}
        onChange={setValues}
        onSubmit={() => {
          cal.add({ ...values, day })
          setValues({ ...blank(day), kind: values.kind })
        }}
        adding
        types={types}
        usual={usual}
        withDay={false}
        titleInput={titleInput}
        children={null}
      />
    </section>
  )
}

const Row = memo(function Row({ item, day, task, lifted, acts }: { item: Item; day: string; task?: Task; lifted: boolean; acts: Acts }) {
  const text = [timeText(item), item.type?.name, item.kind === 'goal' && 'Goal', item.day !== day && `from ${format(item.day, { day: 'numeric', month: 'short' })}`].filter(Boolean).join(', ')
  const face = <><span>{item.title}</span>{text && <small>{text}</small>}</>
  return (
    <li data-done={item.done} data-lifted={lifted}>
      {task ? <input type="checkbox" checked={item.done} aria-label={`Done: ${item.title}`} onChange={() => acts.toggle(task)} /> : <Mark kind={item.kind} colour={item.type?.colour} />}
      {item.kind === 'goal' ? <PageLink href="/goals" aria-label={spoken(item)}>{face}</PageLink> : <button data-item={keyOf(item)} aria-label={spoken(item)} aria-haspopup="dialog" onClick={(e) => acts.open(item, e.currentTarget)}>{face}</button>}
    </li>
  )
})
