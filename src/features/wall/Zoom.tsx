import { useEffect, useRef, useState, type RefObject } from 'react'
import { Icon, PLUS } from '../../ui/icons.tsx'
import { calm } from '../../ui/moves.ts'

type Point = { x: number; y: number }

const [NEAREST, FURTHEST] = [4, 0.25]
const STEP = 1.25
/** So long after the last step the same place is held on to. Looking it up again each time would let the wall wander off, as it scrolls in whole pixels. */
const SAME = 400

/**
 * Makes the wall larger and smaller around a point, by its --zoom in wall.css. React only hears how large it is.
 * Everything on the wall is measured in its width, so whatever asks how wide it is stays right.
 */
export function Zoom({ face }: { face: RefObject<HTMLUListElement | null> }) {
  const [size, setSize] = useState(100)
  const zoom = useRef<(by?: number) => void>(() => {})

  useEffect(() => {
    const wall = face.current!
    const side = wall.parentElement! // it scrolls sideways, and the page up and down
    let [now, goal, frame, last, asked] = [1, 1, 0, 0, -SAME]
    /** The place on the wall that stays under a point of the screen. */
    let held = { at: { x: 0, y: 0 }, x: 0, y: 0 }

    const hold = (at: Point) => {
      const box = wall.getBoundingClientRect()
      held = { at, x: (at.x - box.left) / box.width, y: (at.y - box.top) / box.width }
    }
    const draw = (next: number) => {
      now = next
      wall.style.setProperty('--zoom', `${now}`)
      side.dataset.wide = `${now > 1}`
      const box = wall.getBoundingClientRect()
      side.scrollLeft += box.left + held.x * box.width - held.at.x
      scrollBy({ top: box.top + held.y * box.width - held.at.y, behavior: 'instant' })
    }
    const step = (time: number) => {
      const soon = 1 - Math.exp(-Math.min(Math.max(time - last, 4), 50) / 60)
      last = time
      draw(Math.abs(now / goal - 1) < 0.0005 ? goal : now + (goal - now) * soon)
      frame = now === goal ? 0 : requestAnimationFrame(step)
    }
    const go = (next: number, at: Point, slowly: boolean) => {
      if (wall.querySelector('[data-held]')) return
      const time = performance.now()
      if (time - asked > SAME || Math.hypot(at.x - held.at.x, at.y - held.at.y) > 2) hold(at)
      asked = time
      goal = Math.min(Math.max(next, FURTHEST), NEAREST)
      setSize(Math.round(goal * 100))
      if (slowly && !calm()) {
        if (!frame) last = time
        frame ||= requestAnimationFrame(step)
        return
      }
      cancelAnimationFrame(frame)
      frame = 0
      draw(goal)
    }
    /** Around the middle of the screen. Without `by`, back to normal. */
    zoom.current = (by) => {
      const box = side.getBoundingClientRect()
      const next = by ? goal * by : 1
      go(Math.abs(next - 1) < 0.06 ? 1 : next, { x: box.left + box.width / 2, y: innerHeight / 2 }, true)
    }

    const busy = () => !!document.querySelector('dialog[open]')
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey) || busy()) return
      e.preventDefault()
      const by = e.deltaY * (e.deltaMode ? 33 : 1)
      // As on the whiteboard: the notches of a mouse wheel are far apart, so those are smoothed. A touchpad is smooth by itself.
      const slowly = Math.abs(by) >= 50
      go(goal * Math.exp(-Math.min(Math.max(by, -40), 40) * (slowly ? 0.006 : 0.01)), { x: e.clientX, y: e.clientY }, slowly)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || busy() || (e.target as Element).matches('input, textarea')) return // on a poster these keys are for that
      if (e.key === '+' || e.key === '=') zoom.current(STEP)
      else if (e.key === '-') zoom.current(1 / STEP)
      else return
      e.preventDefault()
    }

    let pinch: { wide: number; from: number } | null = null
    const fingers = ({ touches: [a, b] }: TouchEvent) => ({ at: { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }, wide: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1 })
    const onTouch = (e: TouchEvent) => {
      if (e.touches.length !== 2 || wall.querySelector('[data-held]')) return void (pinch = null)
      if (e.cancelable) e.preventDefault()
      const { at, wide } = fingers(e)
      if (!pinch) {
        cancelAnimationFrame(frame)
        frame = 0
        goal = now
        hold(at)
        pinch = { wide, from: now }
        return
      }
      held.at = at // the fingers can also take the wall along
      asked = performance.now()
      go((pinch.from * wide) / pinch.wide, at, false)
    }

    /** A mouse moves a large wall by a place where nothing hangs. A finger scrolls it anyway. */
    const onDown = (e: PointerEvent) => {
      if (e.target !== wall || e.button || e.pointerType !== 'mouse' || now <= 1) return
      let [x, y] = [e.clientX, e.clientY]
      const quit = new AbortController()
      const { signal } = quit
      wall.setPointerCapture(e.pointerId)
      side.dataset.panned = ''
      wall.addEventListener('pointermove', (m) => {
        side.scrollLeft -= m.clientX - x
        scrollBy({ top: y - m.clientY, behavior: 'instant' })
        ;[x, y] = [m.clientX, m.clientY]
      }, { signal })
      wall.addEventListener('lostpointercapture', () => {
        delete side.dataset.panned
        quit.abort()
      }, { signal })
    }

    const off = new AbortController()
    const { signal } = off
    addEventListener('wheel', onWheel, { signal, passive: false })
    addEventListener('keydown', onKey, { signal })
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) side.addEventListener(type, onTouch, { signal, passive: false })
    wall.addEventListener('pointerdown', onDown, { signal })
    return () => {
      cancelAnimationFrame(frame)
      off.abort()
    }
  }, [])

  const button = (name: string, key: string, icon: string, by: number, off: boolean) => (
    <button aria-label={name} title={`${name} (${key})`} aria-disabled={off} onClick={() => off || zoom.current(by)}><Icon path={icon} /></button>
  )
  return (
    <div className="wall-zoom" role="group" aria-label="Zoom">
      {button('Zoom out', '−', 'M5 12h14', 1 / STEP, size <= FURTHEST * 100)}
      <button aria-label="Normal size" title="Normal size" aria-disabled={size === 100} onClick={() => zoom.current()}>{size}%</button>
      {button('Zoom in', '+', PLUS, STEP, size >= NEAREST * 100)}
      <span className="sr-only" role="status">{size}%</span>
    </div>
  )
}
