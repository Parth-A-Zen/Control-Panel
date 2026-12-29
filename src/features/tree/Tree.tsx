import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { originAt, type State } from '../../core/state.ts'
import { Moves } from '../../ui/moves.ts'
import { layout, nameOf, parentOf, type Id } from './branches.ts'
import { painter } from './canvas.ts'

/** A tree to travel through: any branch can be entered, and then has the whole screen. The canvas shows it; the unseen buttons make it work with a keyboard and a screen reader. */
export function Tree({ leaves, growth, origin }: Pick<State, 'leaves' | 'growth' | 'origin'>) {
  const [focus, setFocus] = useState<Id>('')
  const [times, setTimes] = useState(0)
  const main = useRef<HTMLElement>(null)
  const tree = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const paint = useRef<ReturnType<typeof painter>>(null)
  const shown = useRef<Id | null>(null)
  const lastWheel = useRef(0)
  const from = originAt(origin)
  const branches = useMemo(() => layout(focus, origin), [focus, origin])

  // When the tree is wider than the screen, start where it is rooted.
  useLayoutEffect(() => {
    if (matchMedia('(min-width: 75rem)').matches) return // it always fits here, and measuring would hold up the zoom
    const el = main.current!
    el.scrollLeft = (el.scrollWidth - el.clientWidth) * from.x
  }, [from.x, focus])

  useLayoutEffect(() => {
    paint.current = painter(canvas.current!, tree.current!)
    shown.current = null
    return () => paint.current?.stop()
  }, [])
  useLayoutEffect(() => {
    if (shown.current === null) paint.current!.open(branches, { leaves, growth, origin })
    else if (shown.current !== focus) paint.current!.zoom(branches, focus)
    shown.current = focus
  }, [branches, focus, times, leaves, growth, origin])

  useEffect(() => {
    // Choosing the tree again while it is showing grows it afresh.
    const regrow = () => {
      shown.current = null
      setFocus('')
      setTimes((n) => n + 1)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFocus(parentOf)
    }
    addEventListener('popstate', regrow)
    addEventListener('keydown', onKey)
    return () => {
      removeEventListener('popstate', regrow)
      removeEventListener('keydown', onKey)
    }
  }, [])

  const pointed = useRef<Id | null>(null)
  const point = (id: Id | null) => {
    if (id === pointed.current) return
    pointed.current = id
    paint.current!.point(id)
    main.current!.style.cursor = id === null ? '' : 'pointer'
  }
  /** Goes into a branch. Choosing the one you are already in steps back out of it. */
  const go = (id: Id) => setFocus((now) => (id === now ? parentOf(id) : id))
  const out = () => setFocus(parentOf)

  /** The branch under the mouse. Close is enough. */
  const under = (e: MouseEvent): Id | null => {
    const box = tree.current!.getBoundingClientRect()
    const [x, y] = [((e.clientX - box.left) / box.width) * 1600, ((e.clientY - box.top) / box.height) * 900]
    let [best, reach]: [Id | null, number] = [null, 34]
    for (const b of branches) {
      for (const p of b.along) {
        const away = Math.hypot(p.x - x, p.y - y)
        if (away < reach) [best, reach] = [b.id, away]
      }
    }
    return best
  }

  const trail = focus ? ['', ...focus.split('.').map((_, i, all) => all.slice(0, i + 1).join('.'))] : []
  const here = branches.find((b) => b.id === focus)

  return (
    <main
      ref={main}
      className="skills"
      onPointerMove={(e) => e.pointerType === 'mouse' && point(under(e))}
      onPointerLeave={() => point(null)}
      onScroll={() => paint.current!.scrolled()}
      onWheel={(e) => {
        const quiet = e.timeStamp - lastWheel.current > 200 // one step for each flick, however long it coasts
        lastWheel.current = e.timeStamp
        if (!quiet || Math.abs(e.deltaY) < 4 || tree.current!.clientHeight > e.currentTarget.clientHeight) return
        const target = under(e)
        if (e.deltaY > 0) out()
        else if (target !== null && target !== focus) go(target)
      }}
    >
      <Moves />
      <h1 className="sr-only">Tree</h1>
      <canvas ref={canvas} aria-hidden="true" />
      <div
        ref={tree}
        className="tree"
        style={{ margin: `${from.y ? 'auto' : 0} ${from.x === 1 ? 0 : 'auto'} ${from.y === 1 ? 0 : 'auto'} ${from.x ? 'auto' : 0}` }}
        onClick={(e) => {
          const target = under(e)
          if (target === null) out()
          else go(target)
        }}
      >
        {branches.map((b) => (
          <button
            key={b.id}
            data-depth={b.depth}
            style={{ left: `${b.x / 16}%`, top: `${b.y / 9}%` }}
            // The faintest ones are reached by going into a branch first, or there would be too many stops.
            tabIndex={b.depth === 3 ? -1 : undefined}
            aria-label={b.id === focus ? `Back out of ${b.name}` : `${b.name}, ${b.skill ? `level ${b.skill} of 5` : 'not started'}`}
            onFocus={(e) => e.currentTarget.matches(':focus-visible') && point(b.id)}
            onClick={(e) => {
              e.stopPropagation()
              go(b.id)
            }}
          />
        ))}
      </div>
      <div role="status">
        {here && (
          <section
            className="skill-card"
            // Kept to the part of the screen the branches leave free.
            data-across={from.x === 0.5 ? (from.y ? 'left' : 'right') : (from.x === 1) === (from.y !== 0.5) ? 'left' : 'right'}
            data-down={from.y === 1 ? 'top' : 'bottom'}
          >
            <nav aria-label="Way back">
              {/* Deep down, only the start and the nearest steps fit. */}
              {trail.slice(0, -1).filter((_, i, all) => i === 0 || i > all.length - 3).map((id) => <button key={id} data-glide className="quiet" onClick={() => go(id)}>{nameOf(id)}</button>)}
            </nav>
            <h2><span key={here.id} data-glide>{here.name}</span></h2>
            <p className="pips" role="img" aria-label={`Level ${here.skill} of 5`}>{[1, 2, 3, 4, 5].map((n) => <i key={n} data-on={n <= here.skill} />)}</p>
          </section>
        )}
      </div>
    </main>
  )
}
