import { useRef, type CSSProperties, type MouseEvent } from 'react'
import { Icon } from '../ui/icons.tsx'
import { PAGES, PageLink, go, leaveCalendar } from '../ui/nav.tsx'

type Props = {
  page: string
  time: string
  next: string
  behind: number
  /** Share of today's tasks that are finished, or null when there are none. */
  finished: number | null
  open: boolean
  setOpen: (open: boolean) => void
}

/** With a mouse, hovering alone opens and closes the dock. */
const byMouse = (e: MouseEvent) => (e.nativeEvent as PointerEvent).pointerType === 'mouse'

/** Rests as a small pill showing the time and what is next, and extends downwards. The time opens and closes the calendar; the handle beside it opens the dock without a mouse. Wide screens show only Settings in it; narrow ones show every page, as they have no side panel. */
export function Dock({ page, time, next, behind, finished, open, setOpen }: Props) {
  const handle = useRef<HTMLButtonElement>(null)
  const leaving = useRef(0)
  /** After a click on the time the dock stays shut, though the mouse is still on it. */
  const shutUntil = useRef(0)
  const inCalendar = page === '/calendar'

  return (
    <div
      className="dock"
      data-open={open}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'mouse') return
        clearTimeout(leaving.current)
        if (e.timeStamp > shutUntil.current) setOpen(true)
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'mouse') return
        clearTimeout(leaving.current)
        // The mouse cannot be felt while pages change, so wait before believing that it left.
        if (document.documentElement.dataset.change) leaving.current = window.setTimeout(setOpen, 1000, false)
        else setOpen(false)
      }}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return
        handle.current?.focus()
        setOpen(false)
      }}
    >
      <div className="dock-pill">
        <button
          className="dock-time"
          onKeyDown={(e) => e.repeat && e.preventDefault()} // or holding Enter would flap the calendar
          onClick={(e) => {
            if (e.detail > 1) return // the rest of a double-click
            clearTimeout(leaving.current)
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
        <button ref={handle} className="dock-handle" aria-label="Dock" aria-expanded={open} aria-controls="dock-more" onClick={(e) => setOpen(byMouse(e) || !open)}>
          <Icon path="M7 10l5 5 5-5" />
        </button>
      </div>
      <div id="dock-more">
        <nav aria-label="Dock">
          {PAGES.map((p) => (
            <PageLink key={p.path} href={p.path} title={p.name} data-alert={p.path === '/goals' && behind > 0} aria-current={p.path === page ? 'page' : undefined} onClick={(e) => !byMouse(e) && setOpen(false)}>
              <Icon path={p.icon} />
              <span>{p.name}</span>
            </PageLink>
          ))}
        </nav>
      </div>
    </div>
  )
}
