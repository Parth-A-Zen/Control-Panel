import { memo, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore, type KeyboardEvent as Key, type ReactNode, type RefObject, type UIEvent } from 'react'
import { dayKey } from '../../core/dates.ts'
import { LAMPS } from '../../core/state.ts'
import { Ask, StorageNotice } from '../../storage/StorageParts.tsx'
import { BIN, PEN } from '../../ui/TileMenu.tsx'
import { clock, format, sameYear } from '../../ui/format.ts'
import { Icon, PLUS } from '../../ui/icons.tsx'
import { Moves, calm } from '../../ui/moves.ts'
import { brief, findNotes, isBlank, type Note } from './rules.ts'
import { saveNotes, takeNotes } from './store.ts'
import './notes.css'

const PIN = 'M9 4h6M10 4v5l-3.500 4h11L14 9V4M12 13v7' // as in Tools.tsx, which would be loaded with it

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

/** Here the list and the note take turns. Also in notes.css. */
const NARROW = matchMedia('(max-width: 52rem)')
const watchNarrow = (tell: () => void) => {
  NARROW.addEventListener('change', tell)
  return () => NARROW.removeEventListener('change', tell)
}
const asked = () => location.hash.slice(1)
const SOME = 40
const TEXT = '.notes-text:not([inert])'
const rowOf = (id: string) => `.notes-list li:not([inert]) > [href='#${id}']`

/** A tool that has a tab to itself. store.ts keeps the notes, and lets only one tab have them. */
export function Notes() {
  const [notes, setNotes] = useState<Note[] | null>(null)
  const [open, setOpen] = useState(asked)
  const [query, setQuery] = useState('')
  /** How much of the list is there. The rest comes as it is scrolled, or hundreds of notes would make every move slow. */
  const [length, setLength] = useState(SOME)
  /** The one deleted last, which can be brought back. */
  const [gone, setGone] = useState<Note | null>(null)
  /** Goes up when the open note was changed from outside, so that it is shown anew. */
  const [edition, setEdition] = useState(0)
  const [away, setAway] = useState(false)
  const [risky, setRisky] = useState(false)
  const [problem, setProblem] = useState('')
  const narrow = useSyncExternalStore(watchNarrow, () => NARROW.matches)
  const latest = useRef<Note[]>([])
  const listScroll = useRef(0)
  const letGo = useRef(() => {})

  /** What gets the focus once the page has changed. */
  const focusNext = useRef('')
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  useLayoutEffect(() => {
    const next = focusNext.current && document.querySelector<HTMLElement>(focusNext.current)
    focusNext.current = ''
    if (!next) return
    next.focus({ preventScroll: true })
    if (!next.matches(TEXT)) next.scrollIntoView({ block: 'nearest', behavior: calm() ? 'instant' : 'smooth' })
  })

  const update = (next: Note[]) => {
    latest.current = next
    setNotes(next)
    saveNotes(next)
  }
  /** Opens a note, or none, and drops an empty one that is left. On a phone, Back then leads to the list. */
  const show = (id: string, focus = '') => {
    focusNext.current = focus
    if (latest.current.some((n) => n.id !== id && isBlank(n))) update(latest.current.filter((n) => n.id === id || !isBlank(n)))
    if (id !== asked()) {
      if (NARROW.matches && id && !asked()) history.pushState('from the list', '', `#${id}`)
      else history.replaceState(history.state, '', id ? `#${id}` : location.pathname)
    }
    setOpen(id)
    if (focus) redraw() // also when it was open already
  }
  const back = () => (history.state === 'from the list' ? history.back() : show('', rowOf(open)))

  const take = () => {
    letGo.current()
    letGo.current = takeNotes({
      here: (all) => {
        const [was, is] = [latest.current, all].map((some) => some.find((n) => n.id === asked()))
        if (was && is && was.text !== is.text) {
          setEdition((e) => e + 1)
          if (document.activeElement?.matches(TEXT)) focusNext.current = TEXT
        }
        latest.current = all
        setNotes(all)
        setAway(false)
        if (!is) show(NARROW.matches ? '' : findNotes(all)[0]?.id ?? '')
      },
      away: () => setAway(true),
      unsaved: setRisky,
      problem: setProblem,
    })
  }
  useEffect(() => {
    document.title = 'Notes'
    take()
    const onLook = (e: StorageEvent) => e.key === 'control-panel-look' && dress()
    addEventListener('storage', onLook)
    return () => {
      removeEventListener('storage', onLook)
      letGo.current()
    }
  }, [])
  useEffect(() => {
    if (!risky) return
    const ask = (e: Event) => e.preventDefault()
    addEventListener('beforeunload', ask)
    return () => removeEventListener('beforeunload', ask)
  }, [risky])

  const note = notes?.find((n) => n.id === open)
  const add = () => {
    setQuery('') // it would not be found
    setGone(null)
    const blank = latest.current.find(isBlank) ?? { id: crypto.randomUUID(), text: '', changed: Date.now(), pinned: false }
    if (!latest.current.includes(blank)) update([...latest.current, blank])
    show(blank.id, TEXT)
  }

  const keys = useRef((_: KeyboardEvent) => {})
  keys.current = (e) => {
    if (!notes || document.querySelector('dialog[open], .notes-away:not([inert])') || e.ctrlKey || e.metaKey || e.repeat) return
    const typing = (e.target as Element).matches('textarea, input')
    if (e.code === 'KeyN' && (e.altKey || !typing)) add()
    else if (e.key === '/' && !typing && !e.altKey) document.querySelector<HTMLElement>('.notes-find > input')?.focus()
    else return
    e.preventDefault()
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keys.current(e)
    // The browser's own Back and Forward, which have changed the address already.
    const onMove = () => {
      const id = asked()
      const known = latest.current.some((n) => n.id === id)
      const left = document.querySelector<HTMLElement>('.notes-page')?.dataset.id
      show(known ? id : '', !known && left ? rowOf(left) : '')
    }
    addEventListener('keydown', onKey)
    addEventListener('popstate', onMove)
    return () => {
      removeEventListener('keydown', onKey)
      removeEventListener('popstate', onMove)
    }
  }, [])

  // The open note stays where it is in the list while it is written in, and finds its place once another one is opened.
  const shape = notes?.map((n) => `${n.id} ${n.pinned} ${n.id === open || n.changed}`).join()
  const order = useMemo(() => findNotes(notes ?? [], query).map((n) => n.id), [shape, query])

  const pin = () => update(latest.current.map((n) => (n.id === open ? { ...n, pinned: !n.pinned } : n)))
  const remove = (old: Note) => {
    const at = order.indexOf(old.id)
    const next = order[at + 1] ?? order[at - 1] ?? ''
    setGone(isBlank(old) ? null : old)
    update(latest.current.filter((n) => n !== old))
    if (!narrow) show(next, next ? rowOf(next) : '.notes-new')
    else {
      focusNext.current = '.notes-new'
      back()
    }
  }
  const bringBack = (old: Note) => {
    setGone(null)
    if (!latest.current.some((n) => n.id === old.id)) update([...latest.current, old])
    if (narrow) focusNext.current = rowOf(old.id)
    else show(old.id, rowOf(old.id))
  }

  const onListKey = (e: Key<HTMLElement>) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('li:not([inert]) > a')]
    const at = rows.indexOf(document.activeElement as HTMLElement)
    if (step) (rows[at + step] ?? (at + step < 0 ? e.currentTarget.querySelector<HTMLElement>('input') : null))?.focus()
    else if (e.key === 'Enter' && at < 0 && (e.target as Element).matches('input') && order[0]) show(order[0], TEXT)
    else return
    e.preventDefault()
  }

  const byId = new Map(notes?.map((n) => [n.id, n]))
  const today = dayKey(new Date())
  const reachable = order.includes(open) ? open : order[0]
  return (
    <>
      <div className="notes-all" inert={away}>
        <Moves when={`${problem} ${away}`} />
        {problem && <p className="problem" role="alert">{problem}</p>}
        <StorageNotice alone />
        {notes && (
          <main className="notes">
            {(!narrow || !note) && (
              <section key="side" className="notes-side" data-order="0" aria-label="All notes" onKeyDown={onListKey}>
                <header>
                  <h1>Notes</h1>
                  <button className="notes-new" aria-label="New note" title="New note (Alt+N)" onClick={add}><Icon path={PLUS} /></button>
                </header>
                <label className="notes-find">
                  <Icon path="M10.500 4a6.500 6.500 0 100 13 6.500 6.500 0 000-13zM15.500 15.500L20 20" />
                  <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setLength(SOME) }} placeholder="Search" aria-label="Search notes" title="Search (/)" />
                </label>
                <span className="sr-only" role="status">{query.trim() && `${order.length} found`}</span>
                <List query={query} scroll={listScroll} more={() => length < order.length && setLength(length + SOME)}>
                  {!order.length && <p key={`${!!query.trim()}`} className="notes-none" data-glide>{query.trim() ? 'Nothing found' : 'No notes yet'}</p>}
                  <ul
                    onClick={(e) => {
                      const row = (e.target as Element).closest('a')
                      if (!row || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
                      e.preventDefault()
                      setGone(null)
                      show(row.hash.slice(1), e.detail ? '' : TEXT) // with the keyboard, on to the text
                    }}
                  >
                    {order.slice(0, Math.max(length, order.indexOf(open) + SOME)).map((id) => byId.has(id) && <Row key={id} note={byId.get(id)!} query={query} today={today} here={id === open} reachable={id === reachable} />)}
                  </ul>
                </List>
              </section>
            )}
            {(!narrow || note) && (
              <section key="page" className="notes-page" data-order="1" data-id={note?.id} aria-label="Open note">
                {note ? (
                  <>
                    <header key="acts" data-glide>
                      {narrow && <button className="quiet" aria-label="All notes" title="All notes" onClick={back}><Icon path="M19 12H5M11 6l-6 6 6 6" /></button>}
                      <span />
                      <button className="quiet notes-pin" aria-label="Pin" title={note.pinned ? 'Unpin' : 'Pin to the top'} aria-pressed={note.pinned} onClick={pin}><Icon path={PIN} /></button>
                      <button className="quiet" aria-label="Delete" title="Delete" onClick={() => remove(note)}><Icon path={BIN} /></button>
                    </header>
                    <Text
                      key={`${note.id} ${edition}`}
                      text={note.text}
                      write={(text) => update(latest.current.map((n) => (n.id === open ? { ...n, text, changed: Date.now() } : n)))}
                      leave={() => (narrow ? back() : document.querySelector<HTMLElement>(rowOf(open))?.focus())}
                    />
                  </>
                ) : (
                  <button key="start" className="notes-start" data-glide onClick={add}><b><Icon path={PEN} /></b>Start writing</button>
                )}
              </section>
            )}
            <div role="status">
              {gone && (
                <div key={gone.id} className="toast">
                  <span>Deleted “{brief(gone.text).title}”</span>
                  <button onClick={() => bringBack(gone)}>Undo</button>
                </div>
              )}
            </div>
            {/* Last, so that it finds the list where a new search has scrolled it. */}
            <Moves when={`${order} ${note?.id} ${query} ${edition} ${narrow} ${gone?.id}`} />
          </main>
        )}
      </div>
      {away && (
        <div className="notes-away" data-glide role="status">
          <p>Notes are open in another tab.</p>
          <button autoFocus onClick={take}>Use it here</button>
        </div>
      )}
      <Ask />
    </>
  )
}

/** Keeps how far something is scrolled for the next time, and also while it fades out, as being taken out makes it forget. */
function useScroll<T extends HTMLElement>(scroll?: RefObject<number>) {
  const box = useRef<T>(null)
  useLayoutEffect(() => {
    const el = box.current!
    if (scroll) el.scrollTop = scroll.current
    return () => {
      const { scrollTop } = el
      if (scroll) scroll.current = scrollTop
      queueMicrotask(() => (el.scrollTop = scrollTop))
    }
  }, [])
  return box
}

function List({ query, scroll, more, children }: { query: string; scroll: RefObject<number>; more: () => void; children: ReactNode }) {
  const near = ({ currentTarget: { scrollHeight, scrollTop, clientHeight } }: UIEvent) => scrollHeight - scrollTop - clientHeight < 1500 && more()
  const box = useScroll<HTMLDivElement>(scroll)
  const last = useRef(query)
  useLayoutEffect(() => {
    if (last.current !== query) box.current!.scrollTop = 0
    last.current = query
  }, [query])
  return <div ref={box} className="notes-list" onScroll={near}>{children}</div>
}

/** Only drawn again when something about its own note is new. */
const Row = memo(function Row({ note, query, today, here, reachable }: { note: Note; query: string; today: string; here: boolean; reachable: boolean }) {
  const { title, piece, at } = brief(note.text, query)
  const date = new Date(note.changed)
  const day = dayKey(date)
  return (
    <li data-glide>
      <a href={`#${note.id}`} aria-current={here || undefined} tabIndex={reachable ? 0 : -1}>
        <b>{title || 'New note'}</b>
        <time>{day === today ? clock(date) : format(day, { day: 'numeric', month: 'short', ...(!sameYear(day, today) && { year: 'numeric' }) })}</time>
        <small key={at} data-glide>{piece}</small>
        {note.pinned && <span className="sr-only">, pinned</span>}
        <Icon path={PIN} shown={note.pinned} />
      </a>
    </li>
  )
})

/** The text belongs to the field itself, so that a letter is there before anything else happens. */
function Text({ text, write, leave }: { text: string; write: (text: string) => void; leave: () => void }) {
  const box = useScroll<HTMLTextAreaElement>()
  const [first] = useState(text)
  useLayoutEffect(() => box.current!.setSelectionRange(first.length, first.length), [])
  return (
    <textarea
      ref={box}
      className="notes-text"
      data-glide
      defaultValue={first}
      placeholder="Write something"
      aria-label="Note"
      onChange={(e) => write(e.target.value)}
      onKeyDown={(e) => e.key === 'Escape' && !e.nativeEvent.isComposing && leave()}
    />
  )
}
