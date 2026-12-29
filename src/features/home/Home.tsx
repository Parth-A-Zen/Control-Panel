import { memo, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { Invite } from '../../storage/StorageParts.tsx'
import { follow } from '../../ui/followPointer.ts'
import { CLOSE, Icon, PLUS } from '../../ui/icons.tsx'
import { Moves, calm } from '../../ui/moves.ts'
import { COLUMNS, addWidget, dock, layoutOf, moveTo, moveWidget, nextTo, pack, reading, removeWidget, resize, resizeWidget, same, shownOf, sizeNear, sizeStep, sized, step, type Item, type Layout, type Placed, type Size } from './rules.ts'
import type { App, Widget } from './widget.ts'
import './home.css'

const ARRANGE = 'M4 4h7v9H4zM15 4h5v5h-5zM15 13h5v7h-5zM4 17h7v3H4z'
const GRIP = 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01'
const UP = 'M12 19V5M6 11l6-6 6 6'
const DOWN = 'M12 5v14M6 13l6 6 6-6'
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
const GLIDE = { duration: 500, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
/** What is held is moved here, so `follow` has nothing to move. */
const NOTHING = { current: null }

const phone = matchMedia('(max-width: 40rem)')
const onPhone = (heard: () => void) => {
  phone.addEventListener('change', heard)
  return () => phone.removeEventListener('change', heard)
}

/** What it would be if let go now. Something held has a `box`; something being resized has a `size`. */
type Trial = { id: string; before: string | null; box?: { width: number; height: number }; size?: Size }

/** A grid of widgets. It knows nothing about any of them but what is in widget.ts. */
export function Home({ app, widgets }: { app: App; widgets: readonly Widget[] }) {
  const columns = useSyncExternalStore(onPhone, () => phone.matches) ? 1 : COLUMNS
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [trial, setTrial] = useState<Trial | null>(null)
  const [said, setSaid] = useState('')
  const grid = useRef<HTMLDivElement>(null)
  /** What gets the focus once the page has changed. */
  const focusNext = useRef('')
  /** How high each widget was before edit mode came or went. */
  const heights = useRef(new Map<string, number>())
  /** The click that ends a drag is not a click. */
  const dragged = useRef(false)
  const at = useRef('')

  const shown = shownOf(layoutOf(app.state.home, widgets), widgets, columns)
  const items = trial ? moveTo(trial.size ? sized(shown, trial.id, trial.size) : shown, trial.id, trial.before) : shown
  const placed = new Map(pack(items, columns).map((p) => [p.id, p]))
  // As it was until it is let go, or what is held would be taken out of the page and put back.
  const order = reading(pack(shown, columns))
  /** Nothing was arranged, or it is all back where it was. */
  const first = same(shown, layoutOf(undefined, widgets).items)
  const others = widgets.filter((w) => !placed.has(w.id))
  const held = trial?.box && placed.get(trial.id)
  const nameOf = (id: string) => widgets.find((w) => w.id === id)!.name
  const live = useRef(shown)
  live.current = shown

  useLayoutEffect(() => {
    for (const el of grid.current!.querySelectorAll<HTMLElement>('.widget-in')) el.inert = editing // by hand, as moves.ts has to see it a moment longer
    if (!focusNext.current) return
    const el = document.getElementById(focusNext.current)
    focusNext.current = ''
    el?.focus({ preventScroll: true })
    const widget = el?.closest<HTMLElement>('.widget')
    if (!widget) return
    // To where it will be. scrollIntoView goes to where it still is on its way, which can be past the end of the page.
    const [above, below] = [widget.offsetTop - scrollY, widget.offsetTop + widget.offsetHeight - scrollY - innerHeight]
    const by = above < 0 ? above : Math.min(above, Math.max(0, below))
    if (by) scrollBy({ top: by, behavior: calm() ? 'instant' : 'smooth' })
  })
  // In edit mode each is as high as its size says. What no longer fits is cut off along with the plate, not at once.
  useLayoutEffect(() => {
    for (const [id, was] of heights.current) {
      const el = document.getElementById(id)
      const by = el ? el.offsetHeight - was : 0
      if (by && !calm()) el!.querySelector('.widget-body')!.animate([{ clipPath: `inset(-3rem -3rem calc(${by}px - var(--inside)))` }, { clipPath: 'inset(-3rem -3rem calc(-1 * var(--inside)))' }], GLIDE)
    }
    heights.current.clear()
  }, [editing])
  // What was held stays on top until it has landed.
  const holding = trial?.box ? trial.id : ''
  useLayoutEffect(() => {
    if (!holding) return
    return () => void document.getElementById(`widget-${holding}`)?.animate(calm() ? [{ zIndex: 2 }, { zIndex: 2 }] : [{ zIndex: 2, scale: '1.02' }, { zIndex: 2, scale: '1' }], GLIDE)
  }, [holding])

  const edit = (on: boolean) => {
    for (const el of grid.current!.querySelectorAll<HTMLElement>('.widget')) {
      heights.current.set(el.id, parseFloat(getComputedStyle(el, '::before').height)) // the plate, which may still be on its way
      el.querySelector<HTMLElement>('.widget-in')!.inert = false
    }
    focusNext.current = on ? 'home-add' : 'home-arrange'
    setAdding(false)
    setEditing(on)
  }
  const gallery = (on: boolean) => {
    if (!on) focusNext.current = 'home-add'
    setAdding(on)
  }
  useEffect(() => {
    if (!editing) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || dragging.current || document.querySelector('dialog[open]')) return
      if (adding) gallery(false)
      else edit(false)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [editing, adding])

  const save = (what: string, how: (layout: Layout) => Layout) => app.change(what, (s) => ({ ...s, home: how(layoutOf(s.home, widgets)) }))
  const say = (id: string, next: Item[]) => {
    const { x, y } = pack(next, columns).find((p) => p.id === id)!
    const { w, h } = next.find((i) => i.id === id)!
    setSaid(`${nameOf(id)}, row ${y + 1}${columns > 1 ? `, column ${x + 1}, ${w} wide, ${h} high` : ''}`)
  }
  const move = (id: string, before: string | null) => {
    if (before === nextTo(live.current, id)) return
    say(id, moveTo(live.current, id, before))
    save(`Moved “${nameOf(id)}”`, (l) => moveWidget(l, widgets, id, before, columns))
  }
  const setSize = (id: string, size: Size, before: string | null) => {
    const now = live.current.find((i) => i.id === id)
    if (!now || (now.w === size[0] && now.h === size[1])) return
    say(id, moveTo(sized(live.current, id, size), id, before))
    save(`Resized “${nameOf(id)}”`, (l) => resizeWidget(l, id, size, before))
  }
  const moveBy = (id: string, dx: number, dy: number, from = `move-${id}`) => {
    const before = step(live.current, id, dx, dy, columns)
    if (before === undefined) return setSaid(`${nameOf(id)} is at the edge`)
    focusNext.current = from
    move(id, before)
  }
  const sizeTo = (id: string, size: Size | null) => {
    if (!size) return setSaid(`${nameOf(id)} has no other size that way`)
    focusNext.current = `size-${id}`
    setSize(id, size, resize(live.current, id, size, columns))
  }
  const onArrow = (how: (dx: number, dy: number) => void) => (e: KeyboardEvent) => {
    const by = ARROWS[e.key]
    if (!by) return
    e.preventDefault()
    how(...by)
  }

  /** How far one column and one row are from the next. */
  const pitch = () => {
    const { rowGap, gridTemplateColumns, gridAutoRows } = getComputedStyle(grid.current!)
    return [parseFloat(gridTemplateColumns) + parseFloat(rowGap), parseFloat(gridAutoRows) + parseFloat(rowGap)]
  }
  const dragging = useRef(false)
  /** Follows the pointer with whatever `look` makes of it, and keeps that when it is let go. */
  const track = (e: PointerEvent<HTMLElement>, look: (at: { x: number; y: number }, last: Trial | null) => Trial | null, keep: (last: Trial) => void) => {
    e.stopPropagation()
    dragged.current = false
    let last: Trial | null = null
    follow(e, NOTHING, at, (p) => {
      dragged.current = dragging.current = true
      const next = look(p, last)
      if (next !== last) setTrial((last = next))
    }, () => {
      setTimeout(() => (dragging.current = false)) // the Escape that ends it does not also end edit mode
      setTrial(null)
    }, () => last && keep(last))
  }
  const lift = (e: PointerEvent<HTMLElement>, id: string) => {
    const el = document.getElementById(`widget-${id}`)!
    const { left, top, width, height } = el.getBoundingClientRect()
    const from = { x: left - e.clientX, y: top - e.clientY }
    const [across, down] = pitch()
    track(e, (p, last) => {
      const items = live.current
      if (!grid.current || !items.some((i) => i.id === id)) return null // another tab took it away
      const [x, y] = [p.x + from.x, p.y + from.y]
      const home = grid.current.getBoundingClientRect()
      const before = dock(last ? moveTo(items, id, last.before) : items, id, (x - home.left) / across, (y - home.top) / down, columns)
      el.style.setProperty('--x', `${x}px`)
      el.style.setProperty('--y', `${y}px`)
      return last?.before === before ? last : { id, before, box: { width, height } }
    }, (last) => move(id, last.before))
  }
  const stretch = (e: PointerEvent<HTMLElement>, { id, w, h }: Item, dx: 0 | 1, dy: 0 | 1) => {
    const from = { x: e.clientX, y: e.clientY }
    const [across, down] = pitch()
    const { sizes } = widgets.find((one) => one.id === id)!
    track(e, (p, last) => {
      if (!live.current.some((i) => i.id === id)) return null
      const size = sizeNear(sizes, w + (dx * (p.x - from.x)) / across, h + (dy * (p.y - from.y)) / down)
      return last?.size === size ? last : { id, size, before: resize(live.current, id, size, columns) }
    }, (last) => setSize(id, last.size!, last.before))
  }

  const place = ({ x, y, across, down }: Placed): CSSProperties => ({ gridArea: `${y + 1} / ${x + 1} / span ${down} / span ${across}`, '--down': down }) as CSSProperties
  const widget = ({ id }: Item) => {
    const one = widgets.find((w) => w.id === id)!
    const p = placed.get(id)!
    const up = held === p
    const row = editing && columns === 1
    return (
      <section
        key={id}
        id={`widget-${id}`}
        className="plate widget"
        data-bare={!editing && !!one.bare && p.w === COLUMNS}
        data-w={p.w}
        data-held={up}
        aria-label={one.name}
        style={up ? trial!.box : place(p)}
        onPointerDown={editing && !row ? (e) => e.pointerType === 'mouse' && lift(e, id) : undefined}
      >
        <Body key={row ? 'row' : `${p.w} ${p.h}`} widget={one} app={app} w={p.w} h={p.h} row={row} />
        {editing && (
          <div className="widget-tools">
            {row && <button className="quiet" aria-label={`Move ${one.name} up`} id={`up-${id}`} onClick={() => moveBy(id, 0, -1, `up-${id}`)}><Icon path={UP} /></button>}
            {row && <button className="quiet" aria-label={`Move ${one.name} down`} id={`down-${id}`} onClick={() => moveBy(id, 0, 1, `down-${id}`)}><Icon path={DOWN} /></button>}
            <button id={`move-${id}`} className="quiet widget-grip" aria-label={`Move ${one.name}`} aria-describedby="arrange-help" onPointerDown={(e) => lift(e, id)} onKeyDown={onArrow((dx, dy) => moveBy(id, dx, dy))}><Icon path={GRIP} /></button>
            <button
              className="quiet"
              aria-label={`Remove ${one.name}`}
              title="Remove"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                const i = order.findIndex((o) => o.id === id)
                const next = order[i + 1] ?? order[i - 1]
                focusNext.current = next ? `move-${next.id}` : 'home-add'
                save(`Removed “${one.name}”`, (l) => removeWidget(l, id))
              }}
            >
              <Icon path={CLOSE} />
            </button>
          </div>
        )}
        {editing && !row && one.sizes.length > 1 && (
          <div className="widget-edges">
            <i data-edge="right" onPointerDown={(e) => stretch(e, p, 1, 0)} />
            <i data-edge="bottom" onPointerDown={(e) => stretch(e, p, 0, 1)} />
            <button
              id={`size-${id}`}
              data-glide
              aria-label={`Resize ${one.name}, ${p.w} wide, ${p.h} high`}
              aria-describedby="arrange-help"
              onPointerDown={(e) => stretch(e, p, 1, 1)}
              onKeyDown={onArrow((dx, dy) => sizeTo(id, sizeStep(one.sizes, p, dx, dy)))}
              onClick={(e) => {
                if (e.detail && dragged.current) return
                sizeTo(id, one.sizes[(one.sizes.findIndex(([w, h]) => w === p.w && h === p.h) + 1) % one.sizes.length])
              }}
            />
          </div>
        )}
      </section>
    )
  }

  return (
    <main className="home" data-editing={editing}>
      <Moves when={JSON.stringify([editing, adding, columns, trial?.id, [...placed.values()]])} />
      <h1 className="sr-only">Home</h1>
      <Invite />
      <div ref={grid} className="widgets" data-first={first} data-holding={!!held}>
        {order.map(widget)}
        {held && <i className="dock-here" data-glide style={place(held)} />}
        {!order.length && <p className="empty" data-glide>{editing ? 'Add a widget to begin.' : 'Nothing here yet.'}</p>}
      </div>
      <p id="arrange-help" hidden>Use the arrow keys. Escape when done.</p>
      <p className="sr-only" aria-live="polite">{said}</p>
      <div className="home-foot">
        {adding && (
          <Gallery
            widgets={others}
            app={app}
            columns={columns}
            add={(w) => {
              focusNext.current = `move-${w.id}`
              setAdding(false)
              save(`Added “${w.name}”`, (l) => addWidget(l, w))
            }}
          />
        )}
        <div className="plate home-bar">
          {editing ? (
            <>
              <button key="add" id="home-add" className="quiet" aria-expanded={adding} onClick={() => gallery(!adding)}><Icon path={PLUS} />Add</button>
              <button key="reset" className="quiet" disabled={!app.state.home} onClick={() => app.change('Reset Home', ({ home: _, ...rest }) => rest)}>Reset</button>
              <button key="done" onClick={() => edit(false)}>Done</button>
            </>
          ) : <button key="arrange" id="home-arrange" className="quiet" aria-label="Arrange Home" title="Arrange" onClick={() => edit(true)}><Icon path={ARRANGE} /></button>}
        </div>
      </div>
    </main>
  )
}

/** Drawn again only when what it shows changes, so that dragging does not wait for it. */
const Body = memo(({ widget, app, w, h, row }: { widget: Widget; app: App; w: number; h: number; row: boolean }) => (
  <div className="widget-body" data-w={w}>
    <div className="widget-in">{row ? <span className="widget-name"><Icon path={widget.icon} />{widget.name}</span> : widget.draw(app, { w, h })}</div>
  </div>
))

/** The widgets that are not on Home, each as it would look there. */
function Gallery({ widgets, app, columns, add }: { widgets: readonly Widget[]; app: App; columns: number; add: (widget: Widget) => void }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => (box.current!.querySelector<HTMLElement>('.gallery-tile > button') ?? box.current!).focus({ preventScroll: true }), [])
  return (
    <div ref={box} className="gallery" data-glide data-whole role="group" aria-label="Add a widget" tabIndex={-1}>
      {widgets.length ? (
        <ul>
          {widgets.map((widget) => {
            const [w, h] = widget.sizes[0]
            return (
              <li key={widget.id} className="gallery-tile" data-w={w} style={{ '--w': w, '--h': h, '--small': columns === 1 && w === COLUMNS ? 0.34 : 0.5 } as CSSProperties}>
                <div className="gallery-look" inert><div className="plate widget" data-w={w}><div className="widget-body" data-w={w}><div className="widget-in">{widget.draw(app, { w, h })}</div></div></div></div>
                <button className="quiet" aria-label={`Add ${widget.name}`} onClick={() => add(widget)}><Icon path={widget.icon} />{widget.name}</button>
              </li>
            )
          })}
        </ul>
      ) : <p>Everything is on Home.</p>}
    </div>
  )
}
