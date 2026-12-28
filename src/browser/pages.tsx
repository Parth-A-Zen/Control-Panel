import { useEffect, useState, type AnchorHTMLAttributes } from 'react'
import { flushSync } from 'react-dom'

export const PAGES = [
  { path: '/home', name: 'Home', icon: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z' },
  { path: '/goals', name: 'Goals', icon: 'M5 21V4h13l-3 4 3 4H5' },
  { path: '/today', name: 'Today', icon: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400' },
  { path: '/calendar', name: 'Calendar', icon: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4' },
  { path: '/tree', name: 'Tree', icon: 'M12 21V8M12 18l-6-5v-2M12 15l6-5V8M12 3.500a2 2 0 100 4 2 2 0 000-4zM6 7a2 2 0 100 4 2 2 0 000-4zM18 4a2 2 0 100 4 2 2 0 000-4z' },
  { path: '/settings', name: 'Settings', icon: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5' },
]

export const Icon = ({ path }: { path: string }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={path} /></svg>

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const current = () => PAGES.find((p) => p.path === location.pathname) ?? PAGES[0]

export function usePage() {
  const [page, setPage] = useState(current)
  useEffect(() => {
    const onMove = () => {
      setPage(current())
      // A new page starts at its top. The backdrop glides back from where scrolling had it, rather than jumping.
      if (scrollY && !calm()) for (const layer of document.querySelectorAll('.scene')) layer.animate([{ transform: getComputedStyle(layer).transform, offset: 0 }], { duration: 900, easing: 'cubic-bezier(0.6, 0, 0.2, 1)' })
      scrollTo(0, 0)
    }
    if (location.pathname !== current().path) history.replaceState(null, '', current().path)
    addEventListener('popstate', onMove)
    return () => removeEventListener('popstate', onMove)
  }, [])
  useEffect(() => {
    document.title = `${page.name}, Control Panel`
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

export function go(path: string) {
  const from = location.pathname
  const move = () => {
    history.pushState(null, '', path)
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
  const opens = !pushes && [path, from].includes('/calendar')
  if (path === from || !(pushes || opens) || !document.startViewTransition || calm()) return move()
  root.style.setProperty('--scrolled', `${-scrollY}px`)
  root.dataset.change = pushes ? 'push' : from === '/calendar' ? 'closing' : 'opening'
  if (opens) {
    const clock = document.querySelector('.dock-pill')!.getBoundingClientRect()
    const page = shown.getBoundingClientRect()
    const top = page.top + (from === '/calendar' ? 0 : scrollY) // a page always opens at its top
    root.style.setProperty('--clock', `rect(${clock.top - top}px ${clock.right - page.left}px ${clock.bottom - top}px ${clock.left - page.left}px round 1.375rem)`)
  }
  // The browser shows the real page for a moment before it takes over, so that has to be in the same place. Its opacity ends up in the picture it takes.
  Object.assign(shown.style, places[from])
  const starts: Record<string, Place | undefined> = { '::view-transition-old(page)': places[from] && { ...places[from], opacity: '1' }, '::view-transition-new(page)': places[path] }
  const change = document.startViewTransition(() => {
    shown.removeAttribute('style')
    if (latest !== mine) return
    mine.moved = true
    flushSync(move)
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
