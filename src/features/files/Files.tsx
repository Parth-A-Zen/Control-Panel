import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { State } from '../../core/state.ts'
import { download, holdTrash } from '../../storage/fileStore.ts'
import { addFiles, reason, storage, useStorage } from '../../storage/sync.ts'
import { BIN, PEN } from '../../ui/TileMenu.tsx'
import { follow } from '../../ui/followPointer.ts'
import { countText, sizeText } from '../../ui/format.ts'
import { Icon, CLOSE, DOWN, FOLDER, MORE, PLUS } from '../../ui/icons.tsx'
import { Moves, calm } from '../../ui/moves.ts'
import { PageLink, go } from '../../ui/nav.tsx'
import { FileRow } from './FileRow.tsx'
import { Preview, SAVE, gone } from './Preview.tsx'
import {
  SORTS, addItems, deleteItems, filesIn, isFolder, kindOf, moveItems, pathOf, renameItem, sortItems, typeOf,
  type Folder, type Item, type Sort, type StoredFile,
} from './rules.ts'
import './files.css'

type Edit = (state: State) => State
type Props = {
  state: State
  today: string
  /** Makes a change and offers to undo it. */
  change: (what: string, change: Edit) => void
  update: (change: Edit) => void
  /** For what finishes by itself. Still works after leaving this page. */
  arrive: (change: Edit) => Promise<void>
  /** Shows a problem at the top of the page. */
  tell: (problem: string) => void
}
type Chosen = { ids: Set<string>; at: string; anchor: string }

const LEFT = 'M19 12H5M11 6l-6 6 6 6'
const RIGHT = 'M5 12h14M13 6l6 6-6 6'
const UP = 'M12 19V5M6 11l6-6 6 6'
const NEW = 'M4 5.500h5.500l2.500 3h8v10.500H4zM12 11.500v4.500M9.750 13.750h4.500'
const LIST = 'M9 6h11M9 12h11M9 18h11M4.500 6h.01M4.500 12h.01M4.500 18h.01'
const TILES = 'M4.500 4.500h6v6h-6zM13.500 4.500h6v6h-6zM4.500 13.500h6v6h-6zM13.500 13.500h6v6h-6z'
const CUT = 'M6.500 15a2.500 2.500 0 100 5 2.500 2.500 0 000-5zM17.500 15a2.500 2.500 0 100 5 2.500 2.500 0 000-5zM8 15.500L17 4M16 15.500L7 4'
const PASTE = 'M9 5H6v15h12V5h-3M9 3.500h6v3.500H9z'

const TITLES = { name: 'Name', day: 'Date', kind: 'Kind', size: 'Size' }
/** With more than this in a folder, it changes as a whole rather than piece by piece. */
const MANY = 80
const NONE: Chosen = { ids: new Set(), at: '', anchor: '' }

const toggled = (all: Set<string>, id: string) => new Set(all.has(id) ? [...all].filter((x) => x !== id) : [...all, id])
const hrefOf = (id: string) => (id ? `/files#${id}` : '/files')
/** Backwards or forwards, but not out of the files. */
const canGo = (by: -1 | 1) => {
  if (!('navigation' in window)) return true
  const { url } = navigation.entries()[navigation.currentEntry!.index + by] ?? {}
  return !!url && new URL(url).pathname === '/files'
}

/** How it is looked at, kept from visit to visit. */
type Look = { view: 'list' | 'tiles'; sort: Sort }
const LOOK = 'control-panel-files'
let look: Look = { view: 'list', sort: { by: 'name', down: false } }
try {
  const saved = JSON.parse(localStorage.getItem(LOOK) ?? 'null')
  if (['list', 'tiles'].includes(saved?.view) && SORTS.includes(saved.sort?.by)) look = { view: saved.view, sort: { by: saved.sort.by, down: saved.sort.down === true } }
} catch {} // storage is blocked, or it is damaged

/** Why a file could not be stored. */
export async function whyNot(error: unknown) {
  if (storage().at === 'on') return reason(error)
  const name = (error as Error | null)?.name ?? ''
  if (name === 'QuotaExceededError') {
    const { quota = 0, usage = 0 } = await navigator.storage.estimate().catch(() => ({ quota: 0, usage: 0 }))
    const left = Math.max(0, quota - usage)
    return left < 1e6 ? 'Storage is full.' : `Too large, only ${sizeText(left)} is left.`
  }
  return ['NotFoundError', 'NotReadableError'].includes(name) ? 'It could not be read.' : 'This browser is blocking file storage.'
}

export function Files({ state, today, change, update, arrive, tell }: Props) {
  const { files, folders } = state
  const { at: folderAt, name: folderName } = useStorage()
  const hash = location.hash.slice(1)
  const folder = folders.some((f) => f.id === hash) ? hash : ''
  const path = useMemo(() => pathOf(folders, folder), [folders, folder])

  const [{ view, sort }, setLook] = useState(look)
  const [chosen, setChosen] = useState(NONE)
  const [cut, setCut] = useState<Set<string>>(NONE.ids)
  const [editing, setEditing] = useState('')
  /** Files on their way into storage. */
  const [coming, setComing] = useState<StoredFile[]>([])
  const [preview, setPreview] = useState('')
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [dragging, setDragging] = useState(0)
  /** How often something was let go, also when it went nowhere. */
  const [drops, setDrops] = useState(0)

  // Another folder starts at its top, at the folder that was just left if that is in it.
  const [last, setLast] = useState(folder)
  if (last !== folder) {
    setLast(folder)
    setEditing('')
    const at = folders.some((f) => f.id === last && f.folder === folder) ? last : ''
    setChosen({ ids: new Set(at && [at]), at, anchor: at })
  }

  const counts = useMemo(() => {
    const all = new Map<string, number>()
    for (const i of [...folders, ...files]) all.set(i.folder, (all.get(i.folder) ?? 0) + 1)
    return all
  }, [files, folders])
  const waiting = useMemo(() => new Set(coming.map((f) => f.id)), [coming])
  const items = useMemo(() => {
    const listed = [...folders, ...files].filter((i) => i.folder === folder)
    const ids = new Set(listed.map((i) => i.id))
    return sortItems([...listed, ...coming.filter((f) => f.folder === folder && !ids.has(f.id))], sort)
  }, [files, folders, coming, folder, sort])
  const picked = items.filter((i) => chosen.ids.has(i.id))
  const here = items.find((i) => i.id === chosen.at)

  const pane = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const chooser = useRef<HTMLInputElement>(null)
  const menuBox = useRef<HTMLDivElement>(null)

  // moves.ts leaves long lists alone, so they fade by themselves.
  const long = items.length > MANY
  /** How far down it has been drawn. The first screen comes at once, and the rest of a long list right after. */
  const depth = useDeferredValue(useMemo(() => ({ folder, count: items.length }), [folder, items.length]), null)
  const drawnItems = items.slice(0, depth?.folder === folder ? Math.max(MANY, depth.count) : MANY)
  const drawn = useRef<unknown[]>([])
  useLayoutEffect(() => {
    const [oldFolder, oldView, oldItems, oldSort] = drawn.current
    drawn.current = [folder, view, items, sort]
    if (oldFolder === undefined) return
    if (oldFolder !== folder) pane.current!.scrollTop = 0
    const swapped = oldFolder !== folder || oldSort !== sort || (oldItems as Item[]).length !== items.length
    if ((oldView !== view || (long && swapped)) && !calm()) list.current?.animate([{ opacity: 0.3 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' })
  }, [folder, view, items, sort, long])
  useLayoutEffect(() => {
    if (chosen.at) document.getElementById(`item-${chosen.at}`)?.scrollIntoView({ block: 'nearest' })
  }, [chosen.at, folder, sort, view, depth])

  const show = (next: Partial<Look>) => {
    look = { view, sort, ...next }
    setLook(look)
    try {
      localStorage.setItem(LOOK, JSON.stringify(look))
    } catch {} // storage is blocked
  }
  const select = (id: string, how: { add?: boolean; to?: boolean } = {}) => {
    if (how.to) {
      const from = Math.max(0, items.findIndex((i) => i.id === chosen.anchor))
      const [a, b] = [from, items.findIndex((i) => i.id === id)].sort((x, y) => x - y)
      return setChosen({ ids: new Set([...(how.add ? chosen.ids : []), ...items.slice(a, b + 1).map((i) => i.id)]), at: id, anchor: items[from].id })
    }
    setChosen({ ids: how.add ? toggled(chosen.ids, id) : new Set([id]), at: id, anchor: id })
  }
  const clear = () => {
    if (chosen.ids.size) setChosen({ ...chosen, ids: NONE.ids })
    else setCut(NONE.ids)
  }
  const focusList = () => list.current?.focus({ preventScroll: true })

  const open = (item?: Item) => {
    if (!item || waiting.has(item.id)) return
    if (isFolder(item)) go(hrefOf(item.id))
    else if (kindOf(item.type) === 'other') void save([item])
    else setPreview(item.id)
  }
  const save = async (all: StoredFile[]) => {
    for (const file of all) if (!(await download(file))) tell(gone(file.name))
  }
  const said = (all: Item[]) => (all.length === 1 ? `“${all[0].name}”` : countText(all.length))
  const move = (ids: Set<string>, to: string) => {
    if (moveItems(state, ids, to) === state) return
    change(`Moved ${said([...folders, ...files].filter((i) => ids.has(i.id)))}`, (s) => moveItems(s, ids, to))
    setCut(NONE.ids)
    if (to === folder) setChosen({ ids, at: [...ids][0], anchor: [...ids][0] })
  }
  const remove = async () => {
    const all = picked.filter((i) => !waiting.has(i.id))
    if (!all.length) return
    const ids = new Set(all.map((i) => i.id))
    const rest = items.filter((i) => !ids.has(i.id))
    const next = items.slice(items.indexOf(all[0])).find((i) => !ids.has(i.id)) ?? rest.at(-1)
    await holdTrash()
    change(`Deleted ${said(all)}`, (s) => deleteItems(s, ids))
    setChosen({ ids: new Set(next && [next.id]), at: next?.id ?? '', anchor: next?.id ?? '' })
  }
  const startCut = () => {
    if (picked.length) setCut(new Set(picked.map((i) => i.id)))
  }
  const makeFolder = () => {
    const id = crypto.randomUUID()
    change('Added a folder', (s) => addItems(s, [{ id, name: 'New folder', folder, day: today }]))
    setChosen({ ids: new Set([id]), at: id, anchor: id })
    setEditing(id)
  }
  const add = async (found: Found) => {
    const made = found.folders.map((f) => ({ ...f, folder: f.folder || folder, day: today }))
    const all = found.files.map(({ file, folder: inside }) => ({ file, entry: { id: crypto.randomUUID(), name: file.name, type: typeOf(file.name), size: file.size, day: today, folder: inside || folder } }))
    if (!made.length && !all.length) return
    update((s) => addItems(s, made)) // also drops the undo, so that the room of a file just deleted can be used
    setComing((c) => [...c, ...all.map((a) => a.entry)])
    const arrived = (ready: StoredFile[]) => {
      const ids = new Set(ready.map((f) => f.id))
      setComing((c) => c.filter((x) => !ids.has(x.id)))
    }
    const errors: [string, unknown][] = []
    await addFiles(all, (ready) => {
      const done = arrive((s) => addItems(s, ready))
      arrived(ready)
      return done
    }, (entry, error) => {
      errors.push([entry.name, error])
      arrived([entry])
    })
    const failed = new Map<string, string[]>()
    for (const [name, error] of errors) {
      const why = await whyNot(error)
      failed.set(why, [...(failed.get(why) ?? []), name])
    }
    if (failed.size) tell([...failed].map(([why, [first, ...more]]) => `“${first}”${more.length ? ` and ${more.length} more` : ''} not added. ${why}`).join(' '))
  }

  const rename = (item: Item, name: string) => {
    setEditing('')
    focusList()
    if (renameItem(state, item.id, name) !== state) change(`Renamed “${item.name}”`, (s) => renameItem(s, item.id, name))
  }
  const renameNow = useRef(rename)
  renameNow.current = rename

  const showMenu = (x: number, y: number) => {
    setMenu({ x, y })
    menuBox.current!.showPopover()
  }
  const upTo = path.at(-1)?.folder
  const goUp = () => upTo !== undefined && go(hrefOf(upTo))

  // Keys work from the start, before anything is clicked.
  const keys = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement
    if ((target !== document.body && !pane.current!.contains(target)) || target.matches('input') || e.altKey) return
    const control = e.ctrlKey || e.metaKey
    const at = items.indexOf(here!)
    const step = (to: number) => {
      const next = items[Math.max(0, Math.min(at < 0 ? 0 : to, items.length - 1))]
      if (!next) return
      focusList()
      if (control && !e.shiftKey) setChosen({ ...chosen, at: next.id })
      else select(next.id, { to: e.shiftKey })
    }
    const across = view === 'list' || !list.current ? 1 : getComputedStyle(list.current).gridTemplateColumns.split(' ').length
    const does: Record<string, (() => void) | false | undefined> = control
      ? {
          a: () => setChosen({ ...chosen, ids: new Set(items.map((i) => i.id)) }),
          x: startCut,
          v: () => move(cut, folder),
          ' ': here && (() => select(here.id, { add: true })),
        }
      : {
          Enter: !target.closest('button') && (() => open(here)),
          Backspace: () => void goUp(),
          F2: here && (() => setEditing(here.id)),
          Delete: () => void remove(),
          Escape: clear,
          ' ': !target.closest('button') && here && (() => select(here.id)),
        }
    const walks: typeof does = {
      ArrowDown: () => (at < 0 || at + across < items.length ? step(at + across) : undefined),
      ArrowUp: () => (at >= across || at < 0 ? step(at - across) : undefined),
      ArrowRight: across > 1 && (() => step(at + 1)),
      ArrowLeft: across > 1 && (() => step(at - 1)),
      Home: () => step(0),
      End: () => (at < 0 && setChosen({ ...chosen, at: items[0]?.id ?? '' }), step(items.length - 1)),
    }
    const act = { ...does, ...walks }[e.key.length === 1 ? e.key.toLowerCase() : e.key]
    if (!act) return
    e.preventDefault()
    act()
  }
  const keysNow = useRef(keys)
  keysNow.current = keys
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      byKey.current = true
      if (!document.querySelector('dialog[open], .file-menu:popover-open')) keysNow.current(e)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  /** What was pressed. While the mouse is held its events all go to the pane, so a click cannot tell by itself. */
  const pressed = useRef({ id: '', touch: false, held: false, moved: false })
  const byKey = useRef(false)
  const resting = useRef(0)
  const ghost = useRef<HTMLDivElement>(null)
  const held = useRef('0px 0px')
  const over = useRef<HTMLElement | null>(null)

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    byKey.current = false
    const target = e.target as HTMLElement
    const id = target.closest<HTMLElement>('.file')?.dataset.id ?? ''
    const touch = e.pointerType !== 'mouse'
    pressed.current = { id, touch, held: false, moved: false }
    if (target.closest('.file-rename, .file-more, .files-add')) return
    if (touch) {
      clearTimeout(resting.current)
      const { clientX: x, clientY: y } = e
      const quit = new AbortController()
      const stop = () => {
        clearTimeout(resting.current)
        quit.abort()
      }
      for (const type of ['pointerup', 'pointercancel'] as const) addEventListener(type, stop, { signal: quit.signal })
      addEventListener('pointermove', (m) => Math.hypot(m.clientX - x, m.clientY - y) > 10 && stop(), { signal: quit.signal })
      if (id) resting.current = window.setTimeout(() => {
        pressed.current.held = true
        selectNow.current(id, { add: true })
      }, 450)
      return
    }
    if (e.button === 1) return
    if (!id) {
      if (!e.ctrlKey && !e.shiftKey && chosen.ids.size) setChosen({ ...chosen, ids: NONE.ids })
      return
    }
    const [add, to] = [e.ctrlKey || e.metaKey, e.shiftKey]
    const already = chosen.ids.has(id)
    if (add || to || !already) select(id, { add, to })
    if (e.button || add || to || waiting.has(id)) return
    // Dragging takes everything that is selected along.
    const ids = already ? chosen.ids : new Set([id])
    const onto = (el: HTMLElement | null) => {
      if (el === over.current) return
      if (over.current) delete over.current.dataset.over
      over.current = el && moveItems(state, ids, el.dataset.into!) !== state ? el : null
      if (over.current) over.current.dataset.over = ''
    }
    follow(e, ghost, held, ({ x, y }) => {
      if (!pressed.current.moved) setDragging(ids.size)
      pressed.current.moved = true
      onto(document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-into]') ?? null)
      const box = pane.current!.getBoundingClientRect()
      if (x > box.left && x < box.right) pane.current!.scrollBy(0, y < box.top + 60 ? -24 : y > box.bottom - 60 ? 24 : 0)
    }, () => {
      setDragging(0)
      setDrops((n) => n + 1)
      // The drop comes right after this, and then it is let go.
      queueMicrotask(() => onto(null))
    }, () => over.current && move(ids, over.current.dataset.into!))
  }
  const selectNow = useRef(select)
  selectNow.current = select

  const onClick = (e: React.MouseEvent) => {
    const { id, touch, held, moved } = pressed.current
    const more = (e.target as HTMLElement).closest<HTMLElement>('.file-more')
    if (more) {
      if (!chosen.ids.has(more.dataset.more!)) select(more.dataset.more!)
      const box = more.getBoundingClientRect()
      return showMenu(box.right, box.bottom)
    }
    if (!id || held || moved || (e.target as HTMLElement).closest('.file-rename')) return
    if (!touch) return !e.ctrlKey && !e.metaKey && !e.shiftKey && chosen.ids.size > 1 ? select(id) : undefined
    if (chosen.ids.size) select(id, { add: true })
    else open(items.find((i) => i.id === id))
  }

  const single = picked.length === 1 ? picked[0] : undefined
  const loadable = picked.filter((i): i is StoredFile => !isFolder(i))
  const pastes = cut.size > 0 && moveItems(state, cut, folder) !== state
  /** The menu goes away first, so that the focus is back before a name is edited. */
  const entry = (name: string, icon: string, act: () => void) => (
    <button key={name} role="menuitem" tabIndex={-1} onClick={() => {
      menuBox.current!.hidePopover()
      act()
    }}><Icon path={icon} />{name}</button>
  )
  const entries = picked.length
    ? [
        single && entry('Open', RIGHT, () => open(single)),
        single && entry('Rename', PEN, () => setEditing(single.id)),
        entry('Cut', CUT, startCut),
        loadable.length > 0 && entry('Download', SAVE, () => void save(loadable)),
        entry('Delete', BIN, () => void remove()),
      ].filter((x) => x !== false && x !== undefined)
    : [entry('New folder', NEW, makeFolder), entry('Add files', PLUS, () => chooser.current!.click()), ...(pastes ? [entry('Paste', PASTE, () => move(cut, folder))] : [])]
  // As it goes away it keeps what it had, though something else is selected by then.
  const rows = useRef(entries)
  if (menuBox.current?.matches(':popover-open')) rows.current = entries
  const size = useMemo(() => filesIn(state, chosen.ids).reduce((sum, f) => sum + f.size, 0), [files, folders, chosen.ids])
  const status = picked.length ? `${picked.length} selected${size ? `, ${sizeText(size)}` : ''}` : countText(items.length)

  const tool = (name: string, icon: string, act: () => void, more: object = {}) => (
    <button className="quiet" aria-label={name} title={name} onClick={act} {...more}><Icon path={icon} /></button>
  )

  return (
    <main className="files">
      <Moves when={`${editing} ${sort.by} ${sort.down} ${coming.length} ${cut.size} ${!picked.length} ${drops}`} />
      <h1 className="sr-only">Files</h1>
      <nav className="files-path" aria-label="Path">
        <ol>
          {[{ id: '', name: 'Files' }, ...path].map((f) => (
            <li key={f.id} data-glide>
              <PageLink href={hrefOf(f.id)} data-into={f.id} aria-current={f.id === folder ? 'location' : undefined}>{f.name}</PageLink>
            </li>
          ))}
        </ol>
      </nav>

      <div className="files-window">
        <div className="files-bar" role="toolbar" aria-label="Files">
          {tool('Back', LEFT, () => history.back(), { disabled: !canGo(-1) })}
          {tool('Forward', RIGHT, () => history.forward(), { disabled: !canGo(1) })}
          {tool('Up', UP, goUp, { disabled: !folder })}
          <span />
          {tool('List', LIST, () => show({ view: 'list' }), { 'aria-pressed': view === 'list' })}
          {tool('Tiles', TILES, () => show({ view: 'tiles' }), { 'aria-pressed': view === 'tiles' })}
          <button className="files-new" onClick={makeFolder} aria-label="New folder" title="New folder"><Icon path={NEW} /><span>New folder</span></button>
          <button className="files-plus" onClick={() => chooser.current!.click()} aria-label="Add files" title="Add files"><Icon path={PLUS} /><span>Add files</span></button>
          <input ref={chooser} type="file" multiple hidden onChange={(e) => {
            void add({ files: [...e.target.files!].map((file) => ({ file, folder: '' })), folders: [] })
            e.target.value = '' // so that the same file can be chosen again
          }} />
        </div>

        <nav className="files-tree" aria-label="Folders"><Tree folders={folders} open={folder} path={path} /></nav>

        <div className="files-heads" role="group" aria-label="Sort by">
          {SORTS.map((by) => {
            const on = sort.by === by
            return (
              <button key={by} className="quiet" aria-pressed={on} aria-label={`${TITLES[by]}${on ? (sort.down ? ', descending' : ', ascending') : ''}`} onClick={() => show({ sort: { by, down: on && !sort.down } })}>
                {TITLES[by]}<Icon path={DOWN} shown={on} />
              </button>
            )
          })}
        </div>

        <div
          ref={pane}
          className="files-pane"
          onPointerDown={onPointerDown}
          onClick={onClick}
          onDoubleClick={(e) => {
            const { id, touch } = pressed.current
            if (!touch && !e.ctrlKey && !e.shiftKey && !(e.target as Element).closest('.file-more, .file-rename')) open(items.find((i) => i.id === id))
          }}
          onContextMenu={(e) => {
            if ((e.target as Element).closest('.file-rename')) return
            e.preventDefault()
            if (pressed.current.touch && !byKey.current) return // holding selects
            const box = byKey.current && document.getElementById(`item-${chosen.at}`)?.getBoundingClientRect()
            if (box) showMenu(box.left + 60, Math.min(box.bottom, innerHeight - 60))
            else showMenu(e.clientX, e.clientY)
          }}
        >
          {items.length ? (
            <div
              ref={list}
              className="file-list"
              data-view={view}
              data-whole={long || undefined}
              role="listbox"
              aria-multiselectable="true"
              aria-label={path.at(-1)?.name ?? 'Files'}
              aria-activedescendant={here && `item-${here.id}`}
              tabIndex={0}
              onFocus={(e) => e.target === e.currentTarget && !here && setChosen({ ...chosen, at: items[0].id })}
            >
              {drawnItems.map((i) => (
                <FileRow
                  key={i.id}
                  item={i}
                  today={today}
                  count={counts.get(i.id) ?? 0}
                  on={chosen.ids.has(i.id)}
                  at={chosen.at === i.id}
                  cut={cut.has(i.id)}
                  coming={waiting.has(i.id)}
                  editing={editing === i.id}
                  rename={renameNow}
                />
              ))}
            </div>
          ) : (
            <button key={folder} className="files-add" data-glide onClick={() => chooser.current!.click()}>
              <span className="files-stack" aria-hidden="true"><i /><i /><b><Icon path={PLUS} /></b></span>
              Drop or choose files
            </button>
          )}
        </div>

        <div className="files-foot">
          <span role="status"><span key={status}>{status}</span></span>
          {picked.length > 0 && (
            <span className="files-acts" data-glide>
              {tool('More', MORE, () => {
                const box = document.querySelector('.files-acts')!.getBoundingClientRect()
                showMenu(box.left, box.top)
              }, { 'aria-haspopup': 'menu' })}
              {tool('Clear', CLOSE, clear)}
            </span>
          )}
          {cut.size > 0 && <button className="files-paste" data-glide disabled={!pastes} onClick={() => move(cut, folder)}><Icon path={PASTE} />Move {cut.size} here</button>}
          <small>{['none', 'off'].includes(folderAt) ? 'Files stay in this browser. Clearing its data deletes them.' : `In “${folderName}”`}</small>
        </div>
      </div>

      <div
        ref={menuBox}
        popover="auto"
        className="file-menu"
        role="menu"
        aria-label={picked.length ? said(picked) : 'Folder'}
        style={{ '--x': `${menu?.x ?? 0}px`, '--y': `${menu?.y ?? 0}px`, '--rows': rows.current.length } as React.CSSProperties}
        onToggle={(e) => e.newState === 'open' && e.currentTarget.querySelector('button')?.focus()}
        onKeyDown={(e) => {
          e.stopPropagation() // the number keys would change the page behind it
          const all = [...e.currentTarget.querySelectorAll('button')]
          const by = { ArrowDown: 1, ArrowUp: -1 }[e.key]
          if (e.key === 'Tab') menuBox.current!.hidePopover()
          if (!by) return
          e.preventDefault()
          all.at((all.indexOf(document.activeElement as HTMLButtonElement) + by) % all.length)!.focus()
        }}
      >
        {rows.current}
      </div>
      {dragging > 0 && <div ref={ghost} className="files-ghost" style={{ translate: held.current }}>{countText(dragging)}</div>}
      <Drop add={add} tell={tell} />
      <Preview file={files.find((f) => f.id === preview) ?? null} close={() => setPreview('')} save={(file) => void save([file])} />
    </main>
  )
}

/** All folders. The way to the open one is always unfolded. */
function Tree({ folders, open, path }: { folders: Folder[]; open: string; path: Folder[] }) {
  const [unfolded, setUnfolded] = useState<Set<string>>(NONE.ids)
  const [last, setLast] = useState('')
  if (last !== open) {
    setLast(open)
    setUnfolded(new Set([...unfolded, ...path.map((f) => f.folder)]))
  }
  const inside = useMemo(() => Map.groupBy(sortItems(folders, { by: 'name', down: false }) as Folder[], (f) => f.folder), [folders])
  const level = (id: string) => (
    <ul>
      {inside.get(id)?.map((f) => {
        const on = unfolded.has(f.id)
        return (
          <li key={f.id} data-glide>
            <div>
              {inside.has(f.id) && <button className="quiet" data-here={f.id === open} aria-label={`Folders in ${f.name}`} aria-expanded={on} onClick={() => setUnfolded(toggled(unfolded, f.id))}><Icon path={DOWN} /></button>}
              <PageLink href={hrefOf(f.id)} data-into={f.id} title={f.name} aria-current={f.id === open ? 'location' : undefined}><Icon path={FOLDER} /><span>{f.name}</span></PageLink>
            </div>
            {on && inside.has(f.id) && level(f.id)}
          </li>
        )
      })}
    </ul>
  )
  return (
    <>
      <Moves when={unfolded} />
      <PageLink href="/files" data-into="" aria-current={open ? undefined : 'location'}><Icon path={FOLDER} /><span>Files</span></PageLink>
      {inside.has('') && level('')}
    </>
  )
}

/** What was dropped. A folder is named by its id, and '' is the open one. */
type Found = { files: { file: File; folder: string }[]; folders: { id: string; name: string; folder: string }[] }

async function explore(entries: FileSystemEntry[]): Promise<Found> {
  const found: Found = { files: [], folders: [] }
  const visit = async (entry: FileSystemEntry, folder: string) => {
    if (entry.isFile) return void found.files.push({ file: await new Promise<File>((ok, fail) => (entry as FileSystemFileEntry).file(ok, fail)), folder })
    const id = crypto.randomUUID()
    found.folders.push({ id, name: entry.name, folder })
    const reader = (entry as FileSystemDirectoryEntry).createReader()
    for (;;) {
      const some = await new Promise<FileSystemEntry[]>((ok, fail) => reader.readEntries(ok, fail)) // about 100 at a time
      if (!some.length) return
      for (const one of some) await visit(one, id)
    }
  }
  for (const entry of entries) await visit(entry, '')
  return found
}

/** Files and folders can be dropped anywhere. */
function Drop({ add, tell }: { add: (found: Found) => Promise<void>; tell: Props['tell'] }) {
  const [over, setOver] = useState(false)
  const latest = useRef(add)
  latest.current = add
  useEffect(() => {
    const quit = new AbortController()
    const on = (type: 'dragover' | 'dragleave' | 'drop', what: (e: DragEvent) => void) => addEventListener(type, (e) => e.dataTransfer?.types.includes('Files') && what(e), { signal: quit.signal })
    on('dragover', (e) => {
      e.preventDefault()
      e.dataTransfer!.dropEffect = 'copy'
      setOver(true)
    })
    on('dragleave', (e) => e.relatedTarget || setOver(false))
    on('drop', (e) => {
      e.preventDefault()
      setOver(false)
      const add = latest.current // the folder that is open now, however long it takes to look through
      const entries = [...e.dataTransfer!.items].flatMap((i) => i.webkitGetAsEntry() ?? [])
      explore(entries).then(add, () => tell('What was dropped could not be read.'))
    })
    return () => quit.abort()
  }, [])
  return <div className="files-drop" data-shown={over} aria-hidden="true"><span>Drop to add</span></div>
}
