import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import type { State } from '../../core/state.ts'
import { keepOwn } from '../../storage/ownFiles.ts'
import { latest } from '../../storage/stateStore.ts'
import { useStorage } from '../../storage/sync.ts'
import { BIN, TileMenu } from '../../ui/TileMenu.tsx'
import { follow } from '../../ui/followPointer.ts'
import { Icon, PLUS } from '../../ui/icons.tsx'
import { Moves, calm } from '../../ui/moves.ts'
import { Drop } from './Drop.tsx'
import { Large, Picture } from './Picture.tsx'
import { sizeOf } from './pictures.ts'
import { arrange, boxOf, grow, hang, move, pictureName, raise, resize, takeDown, titleOf, typeOf, type Corner, type Poster, type Spot } from './rules.ts'
import './store.ts'
import './wall.css'

type Edit = (state: State) => State
type Props = {
  state: State
  today: string
  /** Makes a change and offers to undo it. */
  change: (what: string, change: Edit) => void
  /** For what finishes by itself. Still works after leaving this page. */
  arrive: (change: Edit) => Promise<void>
  /** Shows a problem at the top of the page. */
  tell: (problem: string) => void
}
type Point = { x: number; y: number }

const NONE: Poster[] = []
const NOTHING = { current: null }
const CORNERS: Corner[] = ['nw', 'ne', 'sw', 'se']
const GLIDE = { duration: 500, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
/** A mouse takes hold at once. A finger has to rest first, so that it can still scroll. */
const REST = 350
const SLIP = 10
const STEP = 0.02
const GROW = 1.1
const KEYS: Record<string, (p: Poster) => Poster> = {
  ArrowLeft: (p) => move(p, -STEP, 0),
  ArrowRight: (p) => move(p, STEP, 0),
  ArrowUp: (p) => move(p, 0, -STEP),
  ArrowDown: (p) => move(p, 0, STEP),
  '+': (p) => grow(p, GROW),
  '=': (p) => grow(p, GROW),
  '-': (p) => grow(p, 1 / GROW),
}

const bottomOf = (p: Spot) => p.y + boxOf(p).h
const styleOf = (p: Poster) => ({ '--across': p.x, '--down': p.y, '--wide': p.w, '--shape': p.shape, zIndex: p.z })

const whyNot = (e: unknown) => ((e as Error | null)?.name === 'QuotaExceededError' ? 'Storage is full.' : 'This browser could not store it.')

/** A wall to hang pictures on. Where each hangs is in the data, and the pictures themselves are files of its own. */
export function Wall({ state, today, change, arrive, tell }: Props) {
  const { wall = NONE } = state
  const folder = useStorage()
  /** The shape of each picture as it was loaded, by its file, as that can be changed in the folder. */
  const [shapes, setShapes] = useState(new Map<string, number>())
  /** The one that has its menu open, and the one shown large. */
  const [active, setActive] = useState('')
  const [large, setLarge] = useState('')
  const [adding, setAdding] = useState(0)
  const face = useRef<HTMLUListElement>(null)
  const chooser = useRef<HTMLInputElement>(null)

  /** Pictures can come and change in the folder while the page is out of sight. */
  const [looked, setLooked] = useState(0)
  useEffect(() => {
    const onFocus = () => setLooked((n) => n + 1)
    addEventListener('focus', onFocus)
    return () => removeEventListener('focus', onFocus)
  }, [])

  const hung = wall.map((p) => move({ ...p, shape: shapes.get(p.file) ?? p.shape }, 0, 0))
  const deep = Math.max(0, ...hung.map(bottomOf))

  /** What gets the focus, and what has to be in sight, once the page has changed. */
  const focusNext = useRef('')
  const showNext = useRef('')
  useLayoutEffect(() => {
    face.current!.style.setProperty('--deep', `${deep}`) // a drag may have changed it
    document.getElementById(focusNext.current)?.focus({ preventScroll: true })
    focusNext.current = ''
    const el = document.getElementById(showNext.current)?.parentElement
    if (!el) return
    showNext.current = ''
    // To where it will be, as it can still be on its way.
    const top = face.current!.getBoundingClientRect().top + el.offsetTop
    const above = top - 96
    const by = above < 0 ? above : Math.min(above, Math.max(0, top + el.offsetHeight + 40 - innerHeight))
    if (by) scrollBy({ top: by, behavior: calm() ? 'instant' : 'smooth' })
  })

  const edit = (what: string, p: Poster, next: Poster) => {
    const { x, y, w, shape } = next
    change(`${what} “${titleOf(p)}”`, (s) => ({ ...s, wall: raise(s.wall ?? [], p.id, (old) => ({ ...old, x, y, w, shape })) }))
  }
  const remove = (p: Poster) => {
    const at = hung.indexOf(p)
    const next = hung[at + 1] ?? hung[at - 1]
    focusNext.current = next ? `poster-${next.id}` : 'add-poster'
    setActive('')
    change(`Deleted “${titleOf(p)}”`, (s) => takeDown(s, p.id, today))
  }

  /** Without a point, they go where nothing hangs yet. */
  const add = async (all: File[], point?: Point) => {
    if (!all.length) return
    tell('')
    const box = face.current!.getBoundingClientRect()
    const at = point ? { x: (point.x - box.left) / box.width, y: (point.y - box.top) / box.width } : null
    setAdding((n) => n + 1)
    /** The names of those that do not hang, by the reason. */
    const failed = new Map<string, string[]>()
    const fail = (why: string, { name }: File) => failed.set(why, [...(failed.get(why) ?? []), name])
    const pictures: { file: File; shape: number; long: number }[] = []
    for (const file of all) {
      if (!typeOf(file.name)) fail('Only pictures can hang here.', file)
      else await sizeOf(file, file.name).then(({ w, h }) => {
        pictures.push({ file, shape: h / w, long: typeOf(file.name) === 'image/svg+xml' ? Infinity : Math.max(w, h) }) // an SVG is sharp at any size
      }, () => fail('It cannot be shown.', file))
    }
    const spots = arrange(pictures, at, (latest().wall ?? []).map(boxOf))
    for (const [i, { file }] of pictures.entries()) {
      const id = crypto.randomUUID()
      const name = pictureName(file.name, id)
      try {
        await keepOwn(name, file)
      } catch (e) {
        fail(whyNot(e), file)
        continue
      }
      if (!at && !i) showNext.current = `poster-${id}`
      void arrive((s) => hang(s, [{ id, file: name, ...spots[i], z: 0 }]))
    }
    setAdding((n) => n - 1)
    if (failed.size) tell([...failed].map(([why, [first, ...more]]) => `“${first}”${more.length ? ` and ${more.length} more` : ''} not added. ${why}`).join(' '))
  }

  const at = useRef('')
  /** The click that ends a drag is not a click. */
  const dragged = useRef(false)
  /** A finger holds one, so the page must not scroll. This has to be there before the finger lands. */
  const held = useRef(false)
  useEffect(() => {
    const hold = (e: TouchEvent) => held.current && e.cancelable && e.preventDefault()
    document.addEventListener('touchmove', hold, { passive: false })
    return () => document.removeEventListener('touchmove', hold)
  }, [])

  const grab = (e: ReactPointerEvent<HTMLElement>, p: Poster, corner?: Corner) => {
    dragged.current = false
    if (e.button || !e.isPrimary) return
    const { currentTarget, pointerId, clientX, clientY } = e
    const el = currentTarget.closest<HTMLElement>('.poster')!
    // Drawn without React, which hears of it only at the end.
    const lay = (next: Poster) => {
      for (const [name, value] of Object.entries(styleOf(next))) if (name !== 'zIndex') el.style.setProperty(name, `${value}`)
      face.current!.style.setProperty('--deep', `${Math.max(deep, bottomOf(next))}`)
    }
    const begin = () => {
      const [width, from] = [face.current!.clientWidth, scrollY]
      let next = p
      let kept = false
      el.dataset.held = ''
      el.style.zIndex = `${raise(wall, p.id, (q) => q).find((q) => q.id === p.id)!.z}`
      follow({ button: 0, currentTarget, pointerId, clientX, clientY } as ReactPointerEvent<HTMLElement>, NOTHING, at, ({ x, y }) => {
        dragged.current = true
        const [dx, dy] = [(x - clientX) / width, (y - clientY + scrollY - from) / width]
        next = corner ? resize(p, corner, dx, dy) : move(p, dx, dy)
        lay(next)
      }, () => {
        held.current = false
        delete el.dataset.held
        // If it is dropped, that comes right after this.
        queueMicrotask(() => {
          if (kept) return
          const was = el.getBoundingClientRect()
          lay(p)
          el.style.zIndex = `${p.z}`
          const is = el.getBoundingClientRect()
          if (dragged.current && !calm()) el.animate([{ translate: `${was.left - is.left}px ${was.top - is.top}px`, scale: was.width / is.width, transformOrigin: '0 0' }, { translate: '0px', scale: 1, transformOrigin: '0 0' }], GLIDE)
        })
      }, () => {
        if (next.x === p.x && next.y === p.y && next.w === p.w) return
        kept = true
        edit(corner ? 'Resized' : 'Moved', p, next)
      })
    }
    if (e.pointerType === 'mouse' || corner) return begin()
    const quit = new AbortController()
    const timer = setTimeout(() => {
      quit.abort()
      held.current = dragged.current = true
      currentTarget.focus({ preventScroll: true })
      begin()
    }, REST)
    const stop = () => {
      clearTimeout(timer)
      quit.abort()
    }
    for (const type of ['pointerup', 'pointercancel'] as const) addEventListener(type, stop, { signal: quit.signal })
    addEventListener('pointermove', (m) => Math.hypot(m.clientX - clientX, m.clientY - clientY) > SLIP && stop(), { signal: quit.signal })
  }

  const onKey = (e: KeyboardEvent, p: Poster) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'Delete') return remove(p)
    const next = KEYS[e.key]?.(p)
    if (!next) return
    e.preventDefault()
    if (next.x === p.x && next.y === p.y && next.w === p.w) return
    showNext.current = `poster-${p.id}`
    edit(e.key.startsWith('Arrow') ? 'Moved' : 'Resized', p, next)
  }

  return (
    <main className="wall-page">
      <Moves when={`${active} ${adding > 0} ${shapes.size}`} />
      <header>
        <h1>Achievements</h1>
        <button id="add-poster" onClick={() => chooser.current!.click()}><Icon path={PLUS} />Add poster</button>
        <input ref={chooser} id="poster-files" type="file" accept="image/*" multiple hidden onChange={(e) => {
          void add([...e.target.files!])
          e.target.value = '' // so that the same file can be chosen again
        }} />
        <span role="status">{adding > 0 && <span data-glide>Adding</span>}</span>
      </header>
      <div className="wall">
        <ul ref={face} aria-label="Posters">
          {!hung.length && !adding && <li key="start" className="wall-empty" data-glide><label className="start" htmlFor="poster-files">Hang your first achievement</label></li>}
          {hung.map((p) => (
            <li key={p.id} className="poster tile" data-glide style={styleOf(p) as CSSProperties}>
              <button
                id={`poster-${p.id}`}
                className="poster-frame"
                aria-label={titleOf(p)}
                aria-describedby={`gone-${p.id}`}
                aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Plus - Delete"
                onPointerDown={(e) => grab(e, p)}
                onClick={(e) => (e.detail && dragged.current) || setLarge(p.id)}
                onContextMenu={(e) => dragged.current && e.preventDefault()}
                onKeyDown={(e) => onKey(e, p)}
              >
                <Picture id={`gone-${p.id}`} file={p.file} again={`${folder.at} ${folder.name} ${looked}`} loaded={(shape) => {
                  // Made smaller, it is never quite the same.
                  if (Math.abs(shape / p.shape - 1) > 0.02) setShapes((all) => new Map(all).set(p.file, shape))
                }} />
              </button>
              {CORNERS.map((corner) => <i key={corner} className="poster-corner" data-corner={corner} onPointerDown={(e) => grab(e, p, corner)} />)}
              <TileMenu name={titleOf(p)} open={active === p.id} setOpen={(on) => setActive(on ? p.id : '')}>
                <button onClick={() => remove(p)}><Icon path={BIN} />Delete</button>
              </TileMenu>
            </li>
          ))}
        </ul>
      </div>
      <Drop add={add} />
      <Large poster={hung.find((p) => p.id === large) ?? null} close={() => setLarge('')} />
    </main>
  )
}
