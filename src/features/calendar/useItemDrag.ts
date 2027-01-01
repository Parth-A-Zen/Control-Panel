import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { DAY, STEP, snap, toMinutes, toTime, type Item } from './rules.ts'

/**
 * Where it would land. A `start` of null keeps its time, and '' takes the time away.
 * Things to drag have `data-item`; the end of what has one has `data-end`. Places to drop have `data-day`, and `data-drop` says
 * which kind: a day of the `month`, the `strip` for things with no time, or `hours`, a column as tall as the whole day.
 */
export type Over = { day: string; start: string | null; end: string }
export type Drag = { mode: 'move' | 'end' | 'range'; item: Item | null; from: string; over: Over | null }

/** A mouse drags at once. A finger has to rest first, so that it can still scroll. */
const REST = 350
const SLIP = 6
const EDGE = 44

export function useDrag(root: RefObject<HTMLElement | null>, find: (key: string, day: string) => Item | undefined, onDrop: (drag: Drag) => void) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const live = useRef<Drag | null>(null)
  /** The click that ends a drag is not a click. */
  const dragged = useRef(false)
  const stop = useRef(() => {})
  /** What follows the pointer. It is moved without drawing the page again. */
  const chip = useRef<HTMLElement | null>(null)
  const at = useRef('')
  const drop = useRef(onDrop)
  drop.current = onDrop

  useEffect(() => {
    // Has to be there before the finger lands, or the browser would scroll instead.
    const hold = (e: TouchEvent) => live.current && e.cancelable && e.preventDefault()
    document.addEventListener('touchmove', hold, { passive: false })
    return () => {
      document.removeEventListener('touchmove', hold)
      stop.current()
    }
  }, [])

  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button || !e.isPrimary) return
    stop.current()
    dragged.current = false
    const target = e.target as Element
    const grabbed = target.closest<HTMLElement>('[data-item]')
    const place = target.closest<HTMLElement>('[data-day]')
    if (!place || (!grabbed && place.dataset.drop !== 'hours')) return
    const from = place.dataset.day!
    const item = grabbed ? find(grabbed.dataset.item!, from) : undefined
    if (grabbed && !item) return
    const mode = !item ? 'range' : target.closest('[data-end]') ? 'end' : 'move'
    const touch = e.pointerType !== 'mouse'
    const minuteIn = (column: Element, y: number) => {
      const box = column.getBoundingClientRect()
      return ((y - box.top) / box.height) * DAY
    }
    let { clientX: x, clientY: y } = e
    const [firstX, firstY] = [x, y]
    const pressed = place.dataset.drop === 'hours' ? minuteIn(place, y) : 0
    const held = item?.start && place.dataset.drop === 'hours' ? pressed - toMinutes(item.start) : STEP
    const shown = item?.end ? toMinutes(item.end) - toMinutes(item.start) : item?.kind === 'event' ? 60 : item?.length ?? 0
    const length = item?.length ?? shown

    const over = (): Over | null => {
      if (mode === 'end') return { day: from, start: item!.start, end: toTime(Math.max(snap(minuteIn(place, y) - pressed + toMinutes(item!.end)), Math.min(toMinutes(item!.start) + STEP, DAY))) }
      if (mode === 'range') {
        const [a, b] = [pressed, Math.max(0, Math.min(minuteIn(place, y), DAY))].sort((p, q) => p - q)
        const start = Math.min(Math.floor(a / STEP) * STEP, DAY - STEP)
        return { day: from, start: toTime(start), end: toTime(Math.max(Math.ceil(b / STEP) * STEP, start + STEP)) }
      }
      const under = document.elementFromPoint(x, y)
      const spot = under?.closest<HTMLElement>('[data-drop]')
      if (!spot) return under?.closest('.days, .timeline-body') ? live.current?.over ?? null : null // in a gap between days
      const day = spot.dataset.day!
      if (spot.dataset.drop === 'month') return { day, start: null, end: '' }
      if (spot.dataset.drop === 'strip') return { day, start: '', end: '' }
      const start = snap(minuteIn(spot, y) - held, shown || STEP)
      return { day, start: toTime(start), end: length ? toTime(Math.min(start + length, DAY)) : '' }
    }
    const show = () => {
      at.current = `${x}px ${y}px`
      if (chip.current) chip.current.style.translate = at.current
      const next = over()
      const last = live.current
      // Nothing is drawn again until it would land elsewhere.
      if (last && next?.day === last.over?.day && next?.start === last.over?.start && next?.end === last.over?.end) return
      live.current = { mode, item: item ?? null, from, over: next }
      setDrag(live.current)
    }

    let frame = 0
    let lingered = 0
    /** Near an edge, scrolls on to what is beyond it. */
    const creep = () => {
      frame = requestAnimationFrame(creep)
      const view = root.current!.querySelector('.timeline')
      const box = view?.getBoundingClientRect() ?? { left: -Infinity, right: Infinity, top: 0, bottom: innerHeight }
      const head = view?.querySelector('.timeline-head')?.getBoundingClientRect().bottom ?? box.top
      const near = (at: number, low: number, high: number) => (at < low + EDGE ? -1 : at > high - EDGE ? 1 : 0)
      const down = mode === 'move' && view && y < head ? 0 : near(y, head, box.bottom)
      const across = mode === 'move' ? near(x, box.left, box.right) : 0
      lingered = down || across ? lingered + 1 : 0
      if (lingered < 15) return // only passing by
      ;(view ?? window).scrollBy(across * 8, down * 8)
      show()
    }
    const begin = () => {
      dragged.current = true
      frame = requestAnimationFrame(creep)
      show()
    }
    const end = (done: boolean) => {
      const last = live.current
      stop.current()
      if (!last) return
      setTimeout(() => (dragged.current = false))
      if (done && last.over) drop.current(last)
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      ;({ clientX: x, clientY: y } = e)
      if (live.current) return show()
      if (Math.hypot(x - firstX, y - firstY) < SLIP) return
      if (touch) stop.current()
      else begin()
    }
    const onUp = (e: PointerEvent) => e.pointerId === id && end(true)
    const onCancel = (e: PointerEvent) => e.pointerId === id && end(false)
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !live.current) return
      e.stopPropagation()
      end(false)
      dragged.current = true // until the button is let go
      addEventListener('pointerup', () => setTimeout(() => (dragged.current = false)), { once: true })
    }
    const id = e.pointerId
    const timer = touch ? setTimeout(begin, REST) : 0
    addEventListener('pointermove', onMove)
    addEventListener('pointerup', onUp)
    addEventListener('pointercancel', onCancel)
    addEventListener('keydown', onKey, true)
    stop.current = () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      removeEventListener('pointermove', onMove)
      removeEventListener('pointerup', onUp)
      removeEventListener('pointercancel', onCancel)
      removeEventListener('keydown', onKey, true)
      if (live.current) setDrag(null)
      live.current = null
      stop.current = () => {}
    }
  }

  return {
    drag,
    chipRef: (el: HTMLElement | null) => {
      chip.current = el
      if (el) el.style.translate = at.current
    },
    handlers: {
      onPointerDown,
      onClickCapture: (e: React.MouseEvent) => {
        if (!dragged.current) return
        e.stopPropagation()
        e.preventDefault()
      },
      onContextMenu: (e: React.MouseEvent) => live.current && e.preventDefault(),
    },
  }
}
