import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { LAMPS } from '../../core/state.ts'
import { Ask, StorageNotice } from '../../storage/StorageParts.tsx'
import { Panel } from '../../ui/Panel.tsx'
import { BIN, PEN } from '../../ui/TileMenu.tsx'
import { Icon, MORE, PLUS } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { PAINT, openBoard, type Look, type Tool } from './canvas.ts'
import { INKS, type Item } from './rules.ts'
import { saveBoard, takeBoard } from './store.ts'
import './whiteboard.css'

const TOOLS: { tool: Tool; name: string; key: string; icon: string }[] = [
  { tool: 'select', name: 'Select', key: 'V', icon: 'M6 4l13 6.500-5.500 2L11 18.500z' },
  { tool: 'pen', name: 'Pen', key: 'P', icon: PEN },
  { tool: 'eraser', name: 'Eraser', key: 'E', icon: 'M9 19l-4.300-4.300a2 2 0 010-2.800l7.200-7.200a2 2 0 012.800 0l4.300 4.300a2 2 0 010 2.800L11.800 19zM8.500 8.500l7 7M9 19h11' },
  { tool: 'line', name: 'Line', key: 'L', icon: 'M5 19L19 5' },
  { tool: 'arrow', name: 'Arrow', key: 'A', icon: 'M5 19L19 5M10 5h9v9' },
  { tool: 'box', name: 'Rectangle', key: 'R', icon: 'M7 6h10a3 3 0 013 3v6a3 3 0 01-3 3H7a3 3 0 01-3-3V9a3 3 0 013-3z' },
  { tool: 'oval', name: 'Ellipse', key: 'O', icon: 'M12 5a8.500 7 0 100 14 8.500 7 0 000-14z' },
  { tool: 'text', name: 'Text', key: 'T', icon: 'M5.500 8V5.500h13V8M12 5.500v13M9.500 18.500h5' },
  { tool: 'note', name: 'Sticky note', key: 'N', icon: 'M7 4.500h10A2.500 2.500 0 0119.500 7v6.500l-6 6H7A2.500 2.500 0 014.500 17V7A2.500 2.500 0 017 4.500zM19.500 13.500h-4a2 2 0 00-2 2v4' },
]
const NAMES: Record<Item['ink'], string> = { ink: 'Ink', red: 'Red', amber: 'Amber', green: 'Green', blue: 'Blue', violet: 'Violet' }
const SIZES = ['Thin', 'Medium', 'Thick']
const UNDO = 'M8 5L4 9l4 4M4 9h10a5 5 0 010 10h-3'
const REDO = 'M16 5l4 4-4 4M20 9H10a5 5 0 000 10h3'
const ALL = 'M4 9V6.500A2.500 2.500 0 016.500 4H9M15 4h2.500A2.500 2.500 0 0120 6.500V9M20 15v2.500a2.500 2.500 0 01-2.500 2.500H15M9 20H6.500A2.500 2.500 0 014 17.500V15'
const PICTURE = 'M12 4v11M7 10.500l5 5 5-5M5 20h14'

const paint = (ink: Item['ink']) => ({ '--ink-day': PAINT[ink][0], '--ink-night': PAINT[ink][1] }) as CSSProperties

/** The theme and glow last chosen in the app, which App.tsx leaves here. */
function dress() {
  let [theme, lamp] = ['night', LAMPS[0] as string]
  try {
    ;[theme, lamp] = JSON.parse(localStorage.getItem('control-panel-look')!) ?? [theme, lamp]
  } catch {} // storage is blocked
  document.documentElement.style.colorScheme = theme === 'day' ? 'light' : 'dark'
  document.documentElement.dataset.lamp = lamp
}
dress()

/** A tool that has a tab to itself. store.ts keeps what is drawn, and lets only one tab have the board. */
export function Whiteboard() {
  const [board, setBoard] = useState<Item[] | null>(null)
  const [away, setAway] = useState(false)
  const [risky, setRisky] = useState(false)
  const [problem, setProblem] = useState('')
  const letGo = useRef(() => {})
  const take = () => {
    letGo.current()
    letGo.current = takeBoard({
      here: (items) => {
        setBoard(items)
        setAway(false)
      },
      away: () => setAway(true),
      unsaved: setRisky,
      problem: setProblem,
    })
  }
  useEffect(() => {
    document.title = 'Whiteboard'
    take()
    return () => letGo.current()
  }, [])
  useEffect(() => {
    if (!risky) return
    const ask = (e: Event) => e.preventDefault()
    addEventListener('beforeunload', ask)
    return () => removeEventListener('beforeunload', ask)
  }, [risky])

  return (
    <>
      <div inert={away}>{board && <Board items={board} />}</div>
      <div className="wb-notice">
        <Moves when={`${problem} ${away}`} />
        {problem && <p className="problem" role="alert">{problem}</p>}
        <StorageNotice alone />
      </div>
      {away && (
        <div className="wb-away" data-glide role="status">
          <p>The whiteboard is open in another tab.</p>
          <button autoFocus onClick={take}>Use it here</button>
        </div>
      )}
      <Ask />
    </>
  )
}

/** The board itself is in canvas.ts, and this is what is around it. */
function Board({ items }: { items: Item[] }) {
  const stage = useRef<HTMLDivElement>(null)
  const board = useRef<ReturnType<typeof openBoard>>(null)
  const [look, setLook] = useState<Look>({ tool: 'pen', ink: 'ink', size: 0, undo: false, redo: false, empty: true, chosen: 0, zoom: 100 })
  const [open, setOpen] = useState<'' | 'style' | 'more'>('')
  const close = () => setOpen('')

  useEffect(() => {
    board.current = openBoard(stage.current!, items, saveBoard, setLook)
    const onLook = (e: StorageEvent) => e.key === 'control-panel-look' && dress()
    addEventListener('storage', onLook)
    return () => {
      removeEventListener('storage', onLook)
      board.current!.close()
    }
  }, [])

  // From another tab, or out of the folder.
  useEffect(() => board.current!.load(items), [items])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const b = board.current!
      if (document.querySelector('dialog[open], .wb-away:not([inert])') || e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).matches('textarea')) return
      const tool = TOOLS.find((t) => t.key === e.key.toUpperCase())
      const ink = INKS['123456'.indexOf(e.key)]
      if (tool) b.take(tool.tool)
      else if (ink) b.dress({ ink })
      else if (e.key === 'Escape') {
        if (!(e.target as Element).closest('.panel')) b.take('select')
      } else if (e.key === 'Delete' || e.key === 'Backspace') b.remove()
      else if (e.key === '+' || e.key === '=') b.zoom(1.25)
      else if (e.key === '-') b.zoom(0.8)
      else if (e.key === '0') b.showAll()
      else return
      e.preventDefault()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  const picture = async () => {
    close()
    const file = await board.current!.picture()
    if (!file) return
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = `Whiteboard ${new Date().toLocaleDateString('en-CA')}.png`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10000)
  }
  const button = (name: string, icon: string, act: () => void, key = '', off = false) => (
    <button aria-label={name} title={key ? `${name} (${key})` : name} aria-disabled={off} onClick={() => off || act()}><Icon path={icon} /></button>
  )

  return (
    <main className="wb">
      <Moves when={open} />
      <h1 className="sr-only">Whiteboard</h1>
      <div ref={stage} className="wb-stage" data-tool="pen">
        <canvas aria-hidden="true" />
        <canvas aria-hidden="true" />
        <div className="wb-frame" data-on="false" inert>
          {['nw', 'ne', 'sw', 'se'].map((c) => <i key={c} data-corner={c} />)}
          <button aria-label="Delete" title="Delete (Del)" onClick={() => board.current!.remove()}><Icon path={BIN} /></button>
        </div>
        <div className="wb-frame wb-net" data-on="false" />
        <textarea hidden aria-label="Text" spellCheck={false} />
      </div>
      {/* After a click the focus goes back to the board, so that Space moves it and does not press the button again. */}
      <div className="wb-bar" role="toolbar" aria-label="Tools" onClick={(e) => e.detail && (document.activeElement as HTMLElement | null)?.blur()}>
        <div className="wb-tools">
          {TOOLS.map((t) => (
            <button key={t.tool} aria-label={t.name} title={`${t.name} (${t.key})`} aria-pressed={look.tool === t.tool} onClick={() => board.current!.take(t.tool)}><Icon path={t.icon} /></button>
          ))}
        </div>
        <div className="wb-spot">
          <button className="book-more" aria-label={`Colour and thickness: ${NAMES[look.ink]}, ${SIZES[look.size]}`} title="Colour and thickness" aria-expanded={open === 'style'} onClick={() => setOpen(open === 'style' ? '' : 'style')}>
            <i className="wb-dot" data-size={look.size} style={paint(look.ink)} />
          </button>
          {open === 'style' && (
            <Panel label="Colour and thickness" close={close}>
              <div className="wb-inks">
                {INKS.map((ink, i) => (
                  <button key={ink} aria-label={NAMES[ink]} title={`${NAMES[ink]} (${i + 1})`} aria-pressed={look.ink === ink} onClick={() => board.current!.dress({ ink })}><i className="wb-dot" data-size="2" style={paint(ink)} /></button>
                ))}
              </div>
              <div className="wb-sizes">
                {SIZES.map((name, i) => (
                  <button key={name} aria-label={name} title={name} aria-pressed={look.size === i} onClick={() => board.current!.dress({ size: i as Item['size'] })}><i data-size={i} /></button>
                ))}
              </div>
            </Panel>
          )}
        </div>
        <div className="wb-steps">
          {button('Undo', UNDO, () => board.current!.undo(), 'Ctrl+Z', !look.undo)}
          {button('Redo', REDO, () => board.current!.redo(), 'Ctrl+Y', !look.redo)}
        </div>
        <div className="wb-zoom">
          {button('Zoom out', 'M5 12h14', () => board.current!.zoom(0.8), '−')}
          {button('Zoom in', PLUS, () => board.current!.zoom(1.25), '+')}
          {button('Show everything', ALL, () => board.current!.showAll(), '0')}
        </div>
        <div className="wb-spot">
          <button className="book-more" aria-label="More" title="More" aria-expanded={open === 'more'} onClick={() => setOpen(open === 'more' ? '' : 'more')}><Icon path={MORE} /></button>
          {open === 'more' && (
            <Panel label="More" close={close}>
              <button aria-disabled={look.empty} onClick={() => look.empty || picture()}><Icon path={PICTURE} />Save as picture</button>
              <button aria-disabled={look.empty} onClick={() => { board.current!.clear(); close() }}><Icon path={BIN} />Clear the board</button>
            </Panel>
          )}
        </div>
      </div>
    </main>
  )
}
