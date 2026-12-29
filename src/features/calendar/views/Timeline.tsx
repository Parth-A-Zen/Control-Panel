import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { format, formatter, longDate } from '../../../ui/format.ts'
import { Moves, calm } from '../../../ui/moves.ts'
import { PageLink } from '../../../ui/nav.tsx'
import type { Cal } from '../CalendarPage.tsx'
import { Mark, keyOf, spoken, timeText } from '../items/ItemMark.tsx'
import { DAY, layOut, toMinutes, toTime, type Item } from '../rules.ts'
import type { Drag } from '../useItemDrag.ts'

type Props = {
  cal: Cal
  days: string[]
  /** Opens a day from its heading. One day alone has none. */
  onDay?: (day: string) => void
}

const part = (minutes: number) => `${(minutes / DAY) * 100}%`
const ofHour = (minutes: number) => `${Math.max(0, Math.min((minutes / 60) * 100, 100))}%`

/** One or more days as columns of hours. What has no time sits in a strip above them. */
export function Timeline({ cal, days, onDay }: Props) {
  const { day, today, now, itemsOn, drag, draft, jump } = cal
  const view = useRef<HTMLDivElement>(null)
  const [all, setAll] = useState(false)
  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  const week = !!onDay
  const room = week ? 3 : 8

  const arrived = useRef(false)
  /** Other days are a new view, which starts where the last one was. */
  const at = useRef({ left: 0, top: 0 })
  useLayoutEffect(() => {
    view.current!.scrollTo({ ...at.current, behavior: 'instant' })
  }, [days[0]])
  useLayoutEffect(() => {
    const el = view.current!
    el.scrollTo({ top: ((nowMinutes - 90) / DAY) * el.querySelector('.column')!.clientHeight, behavior: arrived.current && !calm() ? 'smooth' : 'instant' })
    arrived.current = true
  }, [jump])
  const shown = useRef(false)
  // A narrow screen shows part of the week, so bring the chosen day into it.
  useEffect(() => {
    const el = view.current!
    const column = el.querySelector<HTMLElement>(`.column[data-day="${day}"]`)!
    const left = column.offsetLeft - el.querySelector<HTMLElement>('.gutter')!.offsetWidth - 8 // the gap between them
    if (left < el.scrollLeft || column.offsetLeft + column.offsetWidth > el.scrollLeft + el.clientWidth) el.scrollTo({ left, behavior: shown.current && !calm() ? 'smooth' : 'instant' })
    shown.current = true
  }, [day, days.length])

  const click = (e: MouseEvent<HTMLElement>, d: string) => {
    if (e.target !== e.currentTarget) return
    const box = e.currentTarget.getBoundingClientRect()
    const start = Math.min(Math.floor(((e.clientY - box.top) / box.height) * 48) * 30, DAY - 60)
    cal.draftAt(d, toTime(start), toTime(start + 60))
  }

  const ghost = drag?.item && drag.over?.start ? { day: drag.over.day, item: { ...drag.item, start: drag.over.start, end: drag.over.end } } : null
  const range = drag?.mode === 'range' ? drag.over : null

  return (
    <div key={days[0]} className="timeline" data-order={`${week ? 1 : 2} ${days[0]}`} onScroll={(e) => (at.current = { left: e.currentTarget.scrollLeft, top: e.currentTarget.scrollTop })} ref={view} data-week={week} style={{ '--days': days.length } as CSSProperties}>
      <Moves when={all} />
      <div className="timeline-head">
        <span className="gutter" />
        {days.map((d) => {
          const loose = itemsOn(d).filter((i) => !i.start)
          const shown = all || loose.length <= room ? loose : loose.slice(0, room - 1)
          return (
            <div key={d} className="strip" data-drop="strip" data-day={d} data-over={drag?.mode === 'move' && drag.over?.day === d && drag.over.start === ''}>
              {week && (
                <button className="day-name" data-pick={d} tabIndex={d === day ? 0 : -1} aria-label={`${longDate(d)}, open day`} aria-current={d === today ? 'date' : undefined} data-chosen={d === day} onClick={() => onDay(d)}>
                  {format(d, { weekday: 'short' })} <b>{Number(d.slice(8))}</b>
                </button>
              )}
              {shown.map((i) => <Chip key={keyOf(i)} data-name={`chip ${d} ${keyOf(i)}`} item={i} lifted={isLifted(drag, i)} onOpen={cal.open} />)}
              {loose.length > room && <button className="more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Fewer' : `${loose.length - shown.length} more`}</button>}
            </div>
          )
        })}
      </div>
      <div className="timeline-body">
        <div className="gutter" aria-hidden="true">
          {Array.from({ length: 23 }, (_, h) => <span key={h} style={{ top: part((h + 1) * 60) }}>{formatter({ hour: 'numeric' }).format(new Date(2000, 0, 1, h + 1))}</span>)}
        </div>
        {days.map((d) => (
          <div key={d} className="column" role="group" aria-label={longDate(d)} data-drop="hours" data-day={d} data-chosen={week && d === day} onClick={(e) => click(e, d)}>
            <Hours spent={d === today ? nowMinutes : 0} />
            {d === today && <i className="now" style={{ top: part(nowMinutes) }} />}
            <Blocks items={itemsOn(d)} week={week} lifted={drag?.item && drag.from === d ? keyOf(drag.item) : ''} open={cal.acts.open} />
            {ghost?.day === d && <Ghost item={ghost.item} />}
            {range?.day === d && <Ghost item={{ kind: 'event', id: '', title: '', day: d, start: range.start!, end: range.end, done: false, type: cal.usual }} />}
            {draft?.day === d && draft.start && !drag && <Ghost item={draft} />}
          </div>
        ))}
      </div>
    </div>
  )
}

const Hours = memo(({ spent }: { spent: number }) => Array.from({ length: 24 }, (_, h) => <i key={h} className="hour" style={{ '--spent': ofHour(spent - h * 60) } as CSSProperties} />))

/** Everything with a time on one day. `lifted` is the key of what is being dragged away. */
const Blocks = memo(({ items, week, lifted, open }: { items: Item[]; week: boolean; lifted: string; open: Cal['open'] }) =>
  layOut(items.filter((i) => i.start)).map((p) => (
    <button
      key={keyOf(p)}
      className="block"
      data-name={nameOf(p)}
      data-item={keyOf(p)}
      data-kind={p.kind}
      data-colour={p.type?.colour}
      data-done={p.done}
      data-lifted={lifted === keyOf(p)}
      data-short={p.to - p.from < 50}
      data-slim={week && p.of > 2}
      aria-label={spoken(p)}
      aria-haspopup="dialog"
      title={p.title}
      style={{ top: part(p.from), height: part(p.to - p.from), left: `${(p.at / p.of) * 100}%`, width: `${100 / p.of}%` }}
      onClick={(e) => open(p, e.currentTarget)}
    >
      <Face item={p} />
      {p.end && <i data-end />}
    </button>
  )),
)

/** The same as for where it would land, so that letting go of it carries on from there. */
const nameOf = (item: Item) => `block ${item.id && keyOf(item)}`

const Face = ({ item }: { item: Item }) => (
  <>
    <Mark kind={item.kind} done={item.done} />
    <span className="block-text"><b>{item.title}</b><small>{timeText(item)}</small></span>
  </>
)

function Ghost({ item }: { item: Item }) {
  const from = Math.min(toMinutes(item.start), DAY - 15)
  const length = item.end ? toMinutes(item.end) - from : 30
  return (
    <div className="block" data-name={nameOf(item)} data-ghost data-kind={item.kind} data-colour={item.type?.colour} data-short={length < 50} style={{ top: part(from), height: part(length), left: 0, width: '100%' }}>
      <Face item={item} />
    </div>
  )
}

export const isLifted = (drag: Drag | null, item: Item) => !!drag?.item && keyOf(drag.item) === keyOf(item)

/** Something in the month or in the strip above the hours. */
export function Chip({ item, lifted, onOpen, ...rest }: { item: Item; lifted: boolean; onOpen: Cal['open']; tabIndex?: number; 'data-name'?: string }) {
  const face = <><Mark kind={item.kind} done={item.done} /><span>{item.title}</span></>
  return item.kind === 'goal' ? (
    <PageLink {...rest} className="chip" data-kind="goal" href="/goals" title={item.title} aria-label={spoken(item)}>{face}</PageLink>
  ) : (
    <button {...rest} className="chip" data-item={keyOf(item)} data-kind={item.kind} data-colour={item.type?.colour} data-done={item.done} data-lifted={lifted} title={item.title} aria-label={spoken(item)} aria-haspopup="dialog" onClick={(e) => onOpen(item, e.currentTarget)}>{face}</button>
  )
}
