import type { PointerEvent, RefObject } from 'react'

/**
 * Follows a held task until it is let go, and scrolls near the edges of the screen. `look` finds what is under it, and says whether
 * something there still scrolls. `stop` ends the drag, and `drop` comes last, unless it was cancelled or never moved. `ghost` goes along with the pointer, and `held` keeps where that is.
 */
export function follow(e: PointerEvent<HTMLElement>, ghost: RefObject<HTMLElement | null>, held: RefObject<string>, look: (at: Point) => boolean | void, stop: () => void, drop: () => void) {
  if (e.button) return
  const start = { x: e.clientX, y: e.clientY }
  let at = start
  let frame = 0
  e.currentTarget.setPointerCapture(e.pointerId)

  const tick = () => {
    frame = 0
    held.current = `${at.x}px ${at.y}px`
    ghost.current?.style.setProperty('translate', held.current)
    const edge = at.y < 72 ? at.y - 72 : Math.max(0, at.y - innerHeight + 72)
    const before = scrollY
    if (edge) scrollBy(0, edge / 5)
    if (look(at) || scrollY !== before) frame = requestAnimationFrame(tick)
  }
  const move = (e: globalThis.PointerEvent) => {
    if (at === start && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5) return
    at = { x: e.clientX, y: e.clientY }
    frame ||= requestAnimationFrame(tick)
  }
  const end = (e: Event) => {
    cancelAnimationFrame(frame)
    quit.abort()
    const dropped = e.type === 'pointerup' && at !== start
    if (dropped) look(at)
    stop()
    if (dropped) drop()
  }
  const quit = new AbortController()
  const { signal } = quit
  addEventListener('pointermove', move, { signal })
  addEventListener('pointerup', end, { signal })
  addEventListener('pointercancel', end, { signal })
  addEventListener('keydown', (e) => e.key === 'Escape' && end(e), { signal })
}
type Point = { x: number; y: number }
