import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import type { State } from '../core/state.ts'
import { busyDays } from '../features/calendar/rules.ts'
import { SmallMonth } from '../ui/SmallMonth.tsx'
import { Icon, PLUS } from '../ui/icons.tsx'
import { PAGES, PageLink, go, leaveCalendar } from '../ui/nav.tsx'

type Props = {
  page: string
  time: string
  next: string
  /** Share of today's tasks that are finished, or null when there are none. */
  finished: number | null
  state: State
  today: string
  /** The chosen one in the calendar. */
  day: string
  pick: (day: string) => void
  /** Opens the box for a new task. */
  capture: () => void
  open: boolean
  setOpen: (open: boolean) => void
}

/** With a mouse, hovering alone opens and closes the dock. */
const byMouse = (e: MouseEvent) => (e.nativeEvent as PointerEvent).pointerType === 'mouse'

/** Rests as a small pill showing the time and what is next, and extends downwards. The time opens and closes the calendar; the handle beside it opens the dock without a mouse, and the plus is for a new task. It holds a small calendar, and below that only Settings on wide screens; narrow ones show every page, as they have no side panel. */
export function Dock({ page, time, next, finished, state, today, day, pick, capture, open, setOpen }: Props) {
  const handle = useRef<HTMLButtonElement>(null)
  /** Until the mouse has stayed on it, or is believed to have left. */
  const waiting = useRef(0)
  /** After a click on the time the dock stays shut, though the mouse is still on it. */
  const shutUntil = useRef(0)
  const inCalendar = page === '/calendar'
  // The calendar is only there while it can be seen, so that a closed dock costs nothing. Drawing it takes a moment on a full page, so the dock
  // grows one frame later, or it would skip its first steps. The calendar stays until the dock has shut (style.css).
  const [drawn, setDrawn] = useState(false)
  useEffect(() => {
    if (open) {
      const frame = requestAnimationFrame(() => setDrawn(true))
      return () => cancelAnimationFrame(frame)
    }
    const timer = setTimeout(setDrawn, 400, false)
    return () => clearTimeout(timer)
  }, [open])
  const shown = open || drawn
  const month = useMemo(() => {
    if (!shown) return null
    return <SmallMonth day={day} today={today} pick={pick} busy={busyDays(state, today)} what="something on it" />
  }, [shown, day, today, state.events, state.tasks, state.eventTypes])

  return (
    <div
      className="dock"
      data-open={open && drawn}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'mouse') return
        clearTimeout(waiting.current)
        // Not for a mouse that only passes by.
        if (e.timeStamp > shutUntil.current) waiting.current = window.setTimeout(setOpen, 100, true)
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'mouse') return
        clearTimeout(waiting.current)
        // The mouse cannot be felt while pages change, so wait before believing that it left.
        if (document.documentElement.dataset.change) waiting.current = window.setTimeout(setOpen, 1000, false)
        else setOpen(false)
      }}
      // A click between the days takes the focus away too, but the mouse is still here.
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && !e.currentTarget.matches(':hover') && setOpen(false)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.repeat) e.preventDefault() // or holding it would flap the calendar or the dock
        if (e.key !== 'Escape' || !open) return
        handle.current?.focus()
        setOpen(false)
      }}
    >
      <div className="dock-pill">
        <button
          className="dock-time"
          onClick={(e) => {
            if (e.detail > 1) return // the rest of a double-click
            clearTimeout(waiting.current)
            setOpen(false)
            shutUntil.current = e.timeStamp + 1000
            if (inCalendar) leaveCalendar()
            else go('/calendar')
          }}
        >
          {finished !== null && <i className="ring" role="img" aria-label={`${Math.round(finished * 100)}% of today done`} style={{ '--part': finished } as CSSProperties} />}
          <time key={time} data-glide>{time}</time>
          {next && <span key={next} className="dock-next">{next}</span>}
          <span className="sr-only">, {inCalendar ? 'close' : 'open'} calendar</span>
        </button>
        {/* A mouse has already opened the dock by hovering, so a click must not close it again. */}
        <button ref={handle} className="dock-handle" data-glide aria-label="Dock" aria-expanded={open} aria-controls="dock-more" onClick={(e) => setOpen(byMouse(e) || !open)}>
          <Icon path="M7 10l5 5 5-5" />
        </button>
        <button
          className="dock-add"
          data-glide
          aria-label="New task"
          aria-keyshortcuts="n"
          title="New task (N)"
          onClick={(e) => {
            clearTimeout(waiting.current)
            shutUntil.current = e.timeStamp + 1000
            capture()
          }}
        >
          <Icon path={PLUS} />
        </button>
      </div>
      <div id="dock-more">
        {month && (
          <div
            className="dock-month"
            data-glide
            onClick={(e) => {
              if (byMouse(e) || !(e.target as Element).matches('.month button')) return
              handle.current?.focus()
              setOpen(false)
            }}
          >
            {month}
          </div>
        )}
        <nav aria-label="Dock">
          {PAGES.map((p) => (
            <PageLink key={p.path} href={p.path} title={p.name} aria-current={p.path === page ? 'page' : undefined} onClick={(e) => !byMouse(e) && setOpen(false)}>
              <Icon path={p.icon} />
              <span>{p.name}</span>
            </PageLink>
          ))}
        </nav>
      </div>
    </div>
  )
}
