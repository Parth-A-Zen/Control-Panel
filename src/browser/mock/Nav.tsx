// Throwaway: navigation styles on empty pages.
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import './nav.css'

const PAGES: [string, string][] = [
  ['Home', 'M4 11l8-7 8 7v9h-5v-6H9v6H4z'],
  ['Goals', 'M5 21V4h13l-3 4 3 4H5'],
  ['Learning', 'M12 5l10 5-10 5L2 10zM6 12.500v5c3 2.500 9 2.500 12 0v-5'],
  ['Career', 'M3 8h18v12H3zM9 8V4h6v4M3 13h18'],
  ['Tasks', 'M4 12l5 5L20 6'],
  ['Calendar', 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4'],
  ['Meetings', 'M4 5h16v11h-9l-5 4v-4H4z'],
  ['Finance', 'M4 20V10M10 20V4M16 20v-7M21 20H3'],
  ['Knowledge', 'M6 3h9l4 4v14H6zM9 11h7M9 15h7'],
  ['Library', 'M4 4h4v16H4zM10 4h4v16h-4zM16 5l4-1 2 15-4 1z'],
  ['Agent', 'M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z'],
]
type Props = { page: number; go: (page: number) => void }
const STYLES = [
  { name: 'Island', view: Island },
  { name: 'Dock', view: DockBar },
  { name: 'Fan', view: Fan },
  { name: 'Edge', view: Edge },
  { name: 'Curtain', view: Curtain },
  { name: 'Zoom', view: Zoom },
]

const Icon = ({ page }: { page: number }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={PAGES[page][1]} /></svg>
const items = ({ page, go }: Props, after?: () => void) =>
  PAGES.map(([name], i) => (
    <button key={name} style={{ '--i': i } as CSSProperties} aria-current={i === page ? 'page' : undefined} onClick={() => { go(i); after?.() }}>
      <Icon page={i} /><span>{name}</span>
    </button>
  ))

/** Escape or a press anywhere outside closes it. */
function useOpen() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    addEventListener('keydown', onKey)
    addEventListener('pointerdown', onDown)
    return () => {
      removeEventListener('keydown', onKey)
      removeEventListener('pointerdown', onDown)
    }
  }, [open])
  return { open, setOpen, ref }
}

export function Nav() {
  const read = () => Math.min(Math.max(Number(location.hash.slice(1)) || 1, 1), STYLES.length) - 1
  const [style, setStyle] = useState(read)
  const [page, setPage] = useState(0)
  useEffect(() => {
    const onHash = () => setStyle(read())
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey && !e.metaKey && !e.altKey && STYLES[Number(e.key) - 1]) location.hash = e.key
    }
    addEventListener('hashchange', onHash)
    addEventListener('keydown', onKey)
    return () => {
      removeEventListener('hashchange', onHash)
      removeEventListener('keydown', onKey)
    }
  }, [])
  const View = STYLES[style].view
  return (
    <div className="n-app">
      <nav className="n-pick" aria-label="Navigation styles">
        {STYLES.map((s, i) => <a key={s.name} href={`#${i + 1}`} aria-current={i === style ? 'page' : undefined}>{s.name}</a>)}
      </nav>
      {STYLES[style].name !== 'Zoom' && <main key={page} className="n-page"><h1>{page ? PAGES[page][0] : <span className="sr-only">Home</span>}</h1></main>}
      <View page={page} go={setPage} />
    </div>
  )
}

function Island(p: Props) {
  const { open, setOpen, ref } = useOpen()
  return (
    <div ref={ref} className="n-island" data-open={open}>
      <button className="n-pill" aria-expanded={open} onClick={() => setOpen(!open)}><Icon page={p.page} /><span>{PAGES[p.page][0]}</span></button>
      <nav aria-label="Pages">{items(p, () => setOpen(false))}</nav>
    </div>
  )
}

function DockBar(p: Props) {
  return <nav className="n-dock" aria-label="Pages">{items(p)}</nav>
}

function Fan(p: Props) {
  const { open, setOpen, ref } = useOpen()
  return (
    <div ref={ref} className="n-fan" data-open={open}>
      <nav aria-label="Pages">{items(p, () => setOpen(false))}</nav>
      <button className="n-knob" aria-expanded={open} aria-label="Pages" onClick={() => setOpen(!open)} />
    </div>
  )
}

function Edge(p: Props) {
  const { open, setOpen, ref } = useOpen()
  return (
    <div
      ref={ref} className="n-edge" data-open={open}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setOpen(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setOpen(false)}
    >
      <button className="n-handle" aria-expanded={open} aria-label="Pages" onClick={(e) => setOpen((e.nativeEvent as globalThis.PointerEvent).pointerType === 'mouse' || !open)} />
      <nav aria-label="Pages">{items(p, () => setOpen(false))}</nav>
    </div>
  )
}

function Curtain(p: Props) {
  const { open, setOpen, ref } = useOpen()
  return (
    <div ref={ref} className="n-curtain" data-open={open}>
      <nav aria-label="Pages">{items(p, () => setOpen(false))}</nav>
      <button className="n-pull" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Menu'}</button>
    </div>
  )
}

function Zoom({ page, go }: Props) {
  const [out, setOut] = useState(false)
  const col = page % 4, row = Math.floor(page / 4)
  return (
    <div className="n-zoom" data-out={out} style={{ '--c': col, '--r': row } as CSSProperties}>
      <main className="n-world">
        {PAGES.map(([name], i) => (
          <section key={name} data-here={i === page} inert={!out && i !== page}>
            {out
              ? <button onClick={() => { go(i); setOut(false) }}>{name}</button>
              : <h1>{i === 0 ? <span className="sr-only">Home</span> : name}</h1>}
          </section>
        ))}
      </main>
      <button className="n-pull" aria-expanded={out} onClick={() => setOut(!out)}>{out ? 'Back' : 'Zoom out'}</button>
    </div>
  )
}
