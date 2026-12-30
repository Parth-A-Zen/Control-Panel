import { useEffect, useInsertionEffect, useRef, useState, type AnchorHTMLAttributes } from 'react'
import { flushSync } from 'react-dom'
import { atOnce, calm } from './moves.ts'

export const PAGES = [
  { path: '/home', name: 'Home', icon: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z' },
  { path: '/today', name: 'Today', icon: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400' },
  { path: '/tasks', name: 'Tasks', icon: 'M7 4h10a3 3 0 013 3v10a3 3 0 01-3 3H7a3 3 0 01-3-3V7a3 3 0 013-3zM8 12.500l3 3 5-6' },
  { path: '/habits', name: 'Habits', icon: 'M12 3c.8 3.600 5.500 5.600 5.500 11a5.500 5.500 0 01-11 0c0-2 .9-3.700 2.200-4.800.2 1.500.8 2.400 1.800 2.700C10.200 8.500 10.500 5.400 12 3z' },
  { path: '/finance', name: 'Finance', icon: 'M4 7.500V17a3 3 0 003 3h10a3 3 0 003-3v-6.500a3 3 0 00-3-3H5.700A1.750 1.750 0 015.700 4H16.500M15.500 13.750h.01', keyless: true },
  { path: '/calendar', name: 'Calendar', icon: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4' },
  { path: '/files', name: 'Files', icon: 'M4 5.500h5.500l2.500 3h8v10.500H4z' },
  { path: '/tools', name: 'Tools', icon: 'M14.700 6.300a1 1 0 000 1.400l1.600 1.600a1 1 0 001.400 0l3.770-3.770a6 6 0 01-7.940 7.940l-6.910 6.910a2.120 2.120 0 01-3-3l6.910-6.910a6 6 0 017.940-7.940l-3.760 3.760z' },
  { path: '/analytics', name: 'Analytics', icon: 'M4 20h16M7 16v-4M12 16V5M17 16V9', keyless: true }, // no number key, as they are all taken
  { path: '/achievements', name: 'Achievements', icon: 'M8.500 7.500L12 3.500l3.500 4M4 7.500h16v13H4zM7.500 17l3-4.500 2.500 3 1.500-1.500 2 3', keyless: true },
  { path: '/lms', name: 'LMS', icon: 'M12 5L2.500 9.500 12 14l9.500-4.500zM6.500 11.500V16c1.500 1.500 3.500 2.200 5.500 2.200s4-.7 5.500-2.200v-4.500M21.500 9.500v5' },
  { path: '/tree', name: 'Tree', icon: 'M12 21V8M12 18l-6-5v-2M12 15l6-5V8M12 3.500a2 2 0 100 4 2 2 0 000-4zM6 7a2 2 0 100 4 2 2 0 000-4zM18 4a2 2 0 100 4 2 2 0 000-4z' },
  { path: '/settings', name: 'Settings', icon: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5' },
]

/** The calendar is one entry in the lists above, with a page for each view. */
export const VIEWS = ['month', 'week', 'day'] as const
export type CalendarView = (typeof VIEWS)[number]
const inCalendar = (path: string) => /^\/calendar(\/|$)/.test(path)
const viewOf = (path: string) => VIEWS.find((v) => path === `/calendar/${v}`)
let lastView: CalendarView | undefined
try {
  lastView = VIEWS.find((v) => v === localStorage.getItem('control-panel-view'))
} catch {} // storage is blocked

/** Where an address leads: /calendar to the view last used, and unknown ones to the nearest page. */
const settle = (path: string) =>
  viewOf(path) ? path : inCalendar(path) ? `/calendar/${lastView ?? 'month'}` : (PAGES.find((p) => p.path === path) ?? PAGES[0]).path

const current = () => {
  const path = settle(location.pathname)
  return { ...PAGES.find((p) => p.path === path || (inCalendar(path) && inCalendar(p.path)))!, view: viewOf(path) }
}
/** The page on screen, which is behind the address while a change is on its way. */
let here = settle(location.pathname)
let address = location.href
/** Where closing the calendar leads: the last address outside it, with the part after the #. */
let outside = '/home'
export const leaveCalendar = () => go(outside)

export function usePage() {
  const [page, setPage] = useState(current)
  /** Where scrolling had the backdrop when the last page was left. */
  const drifted = useRef<[Element, string][]>(null)
  useEffect(() => {
    const onMove = (e: PopStateEvent) => {
      const path = settle(location.pathname)
      if (e.isTrusted && !e.hasUAVisualTransition && path !== here) {
        e.stopImmediatePropagation() // the old page stays as it is until it has gone
        return go(path, true)
      }
      const again = location.href === address
      if (inCalendar(path) && !inCalendar(here)) outside = address
      address = location.href
      if (path === here && again) return scrollTo({ top: 0, behavior: calm() ? 'instant' : 'smooth' })
      here = path
      drifted.current = [...document.querySelectorAll('.scene')].map((layer) => [layer, getComputedStyle(layer).transform])
      setPage(current())
    }
    const path = settle(location.pathname)
    if (location.pathname !== path) history.replaceState(null, '', path)
    addEventListener('popstate', onMove, true)
    return () => removeEventListener('popstate', onMove, true)
  }, [])
  // A new page starts at its top, before moves.ts measures where things are. The backdrop glides back from where scrolling had it, rather than jumping.
  useInsertionEffect(() => {
    if (!drifted.current) return
    if (scrollY && !calm()) for (const [layer, transform] of drifted.current) layer.animate([{ transform, offset: 0 }], { duration: 900, easing: 'cubic-bezier(0.6, 0, 0.2, 1)' })
    drifted.current = null
    scrollTo(0, 0)
  }, [page])
  useEffect(() => {
    document.title = `${page.view ? `${page.view[0].toUpperCase()}${page.view.slice(1)}, ` : ''}${page.name}, Control Panel`
    if (!page.view) return
    lastView = page.view
    try {
      localStorage.setItem('control-panel-view', lastView)
    } catch {} // storage is blocked
  }, [page])
  return page
}

/** The page change on its way, if any. Until it has moved, the old page is still the one on screen. */
type Place = Partial<Record<'transform' | 'transformOrigin' | 'clipPath' | 'opacity', string>>
type Change = { change: ViewTransition; from: string; moved: boolean; places: Record<string, Place> }
let latest: Change | null = null

/** Where one of the two pages of a change is on screen right now. */
function placeOf(side: 'old' | 'new'): Place {
  const { transform, transformOrigin, clipPath, opacity } = getComputedStyle(document.documentElement, `::view-transition-${side}(page)`)
  return { transform, clipPath, opacity, ...(transform !== 'none' && { transformOrigin }) }
}

/** `back` is for the browser's own back and forward, which have changed the address already. */
export function go(to: string, back = false) {
  const { pathname, hash } = new URL(to, location.href)
  const path = settle(pathname)
  const from = here
  const move = () => {
    if (!back) history.pushState(null, '', path + hash)
    dispatchEvent(new PopStateEvent('popstate'))
  }
  const root = document.documentElement
  const shown = document.querySelector<HTMLElement>('.page')!
  // Cut short halfway, the pages carry on from where they are.
  const places = latest?.moved ? { [latest.from]: placeOf('old'), [from]: placeOf('new') } : latest?.places ?? {}
  // A page asked for so recently that it has not shown yet gives way to this one.
  if (latest && !latest.moved) {
    latest.change.skipTransition()
    latest = null
  }
  // The tree pushes the page aside on its way in, and lets it back on its way out.
  const pushes = [path, from].includes('/tree')
  // The calendar opens like a window out of the clock, and closes back into it.
  const closes = inCalendar(from)
  const opens = !pushes && inCalendar(path) !== closes
  // Any other page takes its place in the list, from below or above (moves.ts).
  if (path === from || !(pushes || opens) || !document.startViewTransition || calm()) return move()
  root.style.setProperty('--scrolled', `${-scrollY}px`)
  root.dataset.change = pushes ? 'push' : closes ? 'closing' : 'opening'
  if (opens) {
    const clock = document.querySelector('.dock-pill')!.getBoundingClientRect()
    const page = shown.getBoundingClientRect()
    const top = page.top + (closes ? 0 : scrollY) // a page always opens at its top
    root.style.setProperty('--clock', `rect(${clock.top - top}px ${clock.right - page.left}px ${clock.bottom - top}px ${clock.left - page.left}px round 1.375rem)`)
  }
  // The browser shows the real page for a moment before it takes over, so that has to be in the same place. Its opacity ends up in the picture it takes.
  Object.assign(shown.style, places[from])
  const starts: Record<string, Place | undefined> = { '::view-transition-old(page)': places[from] && { ...places[from], opacity: '1' }, '::view-transition-new(page)': places[path] }
  const change = document.startViewTransition(() => {
    shown.removeAttribute('style')
    if (latest !== mine) return
    mine.moved = true
    atOnce(() => flushSync(move))
  })
  const mine: Change = { change, from, moved: false, places }
  latest = mine
  change.ready.then(() => {
    for (const { effect } of document.getAnimations() as (Animation & { effect: KeyframeEffect })[]) {
      const start = starts[effect.pseudoElement!]
      if (!start) continue
      const frames = effect.getKeyframes().map((frame) => ({ ...start, ...frame }))
      Object.assign(frames.at(effect.getTiming().direction === 'reverse' ? -1 : 0)!, start)
      effect.setKeyframes(frames)
    }
  }).catch(() => {}) // skipped
  change.finished.finally(() => {
    if (latest && latest !== mine) return
    latest = null
    delete root.dataset.change
  })
}

/** A link between pages that does not reload the app. Ctrl+click and friends still open a new tab. */
export function PageLink({ href, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return (
    <a
      {...rest}
      href={href}
      onClick={(e) => {
        onClick?.(e)
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        go(href)
      }}
    />
  )
}
