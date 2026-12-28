import { useRef, type CSSProperties, type MouseEvent } from 'react'
import { Icon, PAGES, PageLink, go } from './pages.tsx'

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

/** Rests as a small pill showing the time and what is next, and extends downwards. Wide screens show only Settings in it; narrow ones show every page, as they have no side panel. */
export function Dock({ page, time, next, behind, finished, open, setOpen }: Props) {
  const pill = useRef<HTMLButtonElement>(null)
  const leaving = useRef(0)
  /** After a double-click the dock stays shut, though the mouse is still on it. */
  const shutUntil = useRef(0)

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
        if (e.key !== 'Escape') return
        pill.current?.focus()
        setOpen(false)
      }}
    >
      <button
        ref={pill}
        className="dock-pill"
        aria-expanded={open}
        aria-controls="dock-more"
        // A mouse has already opened it by hovering, so a click must not close it again.
        onClick={(e) => setOpen(byMouse(e) || !open)}
        // A shortcut. The page list has the same page for keyboards and screen readers.
        onDoubleClick={(e) => {
          setOpen(false)
          shutUntil.current = e.timeStamp + 1000
          go('/calendar')
        }}
      >
        {finished !== null && <i className="ring" role="img" aria-label={`${Math.round(finished * 100)}% of today done`} style={{ '--part': finished } as CSSProperties} />}
        <time>{time}</time>
        {next && <span className="dock-next">{next}</span>}
        <span className="sr-only">, open dock</span>
      </button>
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
