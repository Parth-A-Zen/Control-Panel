import { Fragment, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { State } from '../core/panel.ts'
import { addressOf, deleteTool, levelsOf, moveTool, pinTool, saveTool, type OwnTool, type Tool } from '../core/tools.ts'
import { Moves } from './moves.ts'
import { Icon, calm } from './pages.tsx'
import { PLUS } from './TaskParts.tsx'
import { BIN, PEN, TileMenu } from './TileMenu.tsx'
import './tools.css'

type Props = {
  state: State
  /** Makes a change and offers to undo it. */
  change: (what: string, change: (state: State) => State) => void
}

const letters = new Intl.Segmenter()
/** The first one, also when it is a flag or another sign made of several. */
const initial = (name: string) => [...letters.segment(name)][0].segment.toUpperCase()

const PIN = 'M9 4h6M10 4v5l-3.500 4h11L14 9V4M12 13v7'

/** The picture of each tool of the app. Websites have a letter. */
const PICTURES: Record<OwnTool['id'], ReactNode> = {
  whiteboard: (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <rect className="art-low" x="7" y="15" width="50" height="38" rx="9" />
      <rect className="art-board" x="7" y="10" width="50" height="38" rx="9" />
      <path className="art-line" d="M16 36c3-13 8-15 9.500-9.500S26 38 31 34s5-9 9-8 2.500 6 8 5" />
    </svg>
  ),
  notes: (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <rect className="art-low" x="12" y="10" width="40" height="49" rx="9" />
      <rect className="art-board" x="12" y="5" width="40" height="49" rx="9" />
      <path className="art-line" d="M21 18h13M21 29h22M21 40h18" />
    </svg>
  ),
}

/** The tools of the app and shortcuts to websites, with the pinned ones on top. */
export function Tools({ state, change }: Props) {
  const levels = levelsOf(state)
  /** The one that has its menu open, or is being changed. The id is '' for a new one. */
  const [active, setActive] = useState<{ id: string; as: 'more' | 'edit' } | null>(null)
  const adding = active?.id === ''
  /** What gets the focus once the page has changed. */
  const focusNext = useRef('')
  useLayoutEffect(() => {
    if (focusNext.current) document.getElementById(focusNext.current)?.focus()
    focusNext.current = ''
  })

  const form = (tool?: Tool) => (
    <li className="tool-form" data-glide>
      <ToolForm
        tool={tool}
        close={(id) => {
          focusNext.current = id ? `tool-${id}` : 'add-tool'
          setActive(null)
        }}
        save={(name, url) => {
          const id = tool?.id ?? crypto.randomUUID()
          change(`${tool ? 'Changed' : 'Added'} “${name}”`, (s) => saveTool(s, { id, name, url }))
          return id
        }}
      />
    </li>
  )
  const remove = (tool: Tool, level: (Tool | OwnTool)[]) => {
    const at = level.indexOf(tool)
    const next = level[at + 1] ?? level[at - 1]
    focusNext.current = next ? `tool-${next.id}` : 'add-tool'
    setActive(null)
    change(`Deleted “${tool.name}”`, (s) => deleteTool(s, tool.id))
  }

  const tile = (t: Tool | OwnTool, i: number, level: (Tool | OwnTool)[]) => {
    const site = 'url' in t ? t : null
    const pinned = level === levels.pinned
    const as = active?.id === t.id ? active.as : ''
    const step = (by: -1 | 1, name: string, icon: string, end: boolean) => (
      <button aria-label={name} title={name} aria-disabled={end} onClick={() => end || change(`Moved “${t.name}”`, (s) => moveTool(s, t.id, by))}><Icon path={icon} /></button>
    )
    const pin = () => {
      focusNext.current = `pin-${t.id}`
      setActive(null)
      change(`${pinned ? 'Unpinned' : 'Pinned'} “${t.name}”`, (s) => pinTool(s, t.id))
    }
    return (
      <Fragment key={t.id}>
        {/* On another level it is a new element. Its name lets it glide there. */}
        <li className="tile tool" data-glide data-name={`tool ${t.id}`} data-own={!site} data-column={i % (pinned ? 2 : 3)}>
          <a id={`tool-${t.id}`} href={site?.url ?? `/tools/${t.id}`} target="_blank" rel="noreferrer" title={site ? new URL(site.url).host : undefined}>
            <b key={site ? initial(t.name) : ''} data-glide aria-hidden="true">{site ? initial(t.name) : PICTURES[t.id as OwnTool['id']]}</b>
            <span key={t.name} data-glide>{t.name}</span>
            <span className="sr-only">, opens a new tab</span>
          </a>
          <button id={`pin-${t.id}`} className="quiet tile-more tile-pin" aria-label={`${pinned ? 'Unpin' : 'Pin'} ${t.name}`} title={pinned ? 'Unpin' : 'Pin'} data-on={pinned} onClick={pin}><Icon path={PIN} /></button>
          <TileMenu name={t.name} open={as === 'more'} setOpen={(on) => setActive(on ? { id: t.id, as: 'more' } : null)}>
            {(pinned || site) && (
              <div className="steps">
                {step(-1, 'Move earlier', 'M19 12H5M11 6l-6 6 6 6', i === 0)}
                {step(1, 'Move later', 'M5 12h14M13 6l6 6-6 6', i === level.length - 1)}
              </div>
            )}
            <button onClick={pin}><Icon path={PIN} />{pinned ? 'Unpin' : 'Pin'}</button>
            {site && <button onClick={() => setActive({ id: t.id, as: 'edit' })}><Icon path={PEN} />Edit</button>}
            {site && <button onClick={() => remove(site, level)}><Icon path={BIN} />Delete</button>}
          </TileMenu>
        </li>
        {as === 'edit' && site && form(site)}
      </Fragment>
    )
  }

  /** An empty one stays, without its name. A tool can only glide to a level that was there before. */
  const level = (name: string, id: keyof typeof levels, more?: ReactNode) => {
    const shown = !!levels[id].length || !!more
    return (
      <div className="tool-level" data-level={id} role={shown ? 'group' : undefined} aria-label={shown ? name : undefined}>
        {shown && <h2 data-glide>{name}</h2>}
        <ul>
          {levels[id].map(tile)}
          {more}
        </ul>
      </div>
    )
  }

  return (
    <main className="tools">
      <Moves />
      <h1>Tools</h1>
      {level('Pinned', 'pinned')}
      {level('Internal', 'internal')}
      {level('External', 'external', (
        <>
          <li className="tool tool-add" data-glide data-first={!state.tools.length}>
            <button id="add-tool" aria-expanded={adding} onClick={() => setActive(adding ? null : { id: '', as: 'edit' })}><b><Icon path={PLUS} /></b><span>Add a website</span></button>
          </li>
          {adding && form()}
        </>
      ))}
    </main>
  )
}

function ToolForm({ tool, close, save }: {
  tool?: Tool
  /** Goes back to the tile with this id, or to the one for adding. */
  close: (id?: string) => void
  /** Gives back the id. */
  save: (name: string, url: string) => string
}) {
  const name = useRef<HTMLInputElement>(null)
  const url = useRef<HTMLInputElement>(null)
  // By itself, the focus would make the page jump to the form.
  useEffect(() => {
    name.current!.focus({ preventScroll: true })
    name.current!.closest('li')!.scrollIntoView({ block: 'nearest', behavior: calm() ? 'instant' : 'smooth' })
  }, [])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    url.current!.setCustomValidity(addressOf(url.current!.value) ? '' : 'Try something like example.com')
    name.current!.setCustomValidity(name.current!.value.trim() ? '' : 'Give it a name')
    if (!(e.currentTarget as HTMLFormElement).reportValidity()) return
    close(save(name.current!.value.trim(), url.current!.value))
  }
  return (
    <form className="add" noValidate onSubmit={submit} onKeyDown={(e) => e.key === 'Escape' && close(tool?.id)} onInput={(e) => (e.target as HTMLInputElement).setCustomValidity('')}>
      <input ref={name} onFocus={(e) => e.target.select()} defaultValue={tool?.name} maxLength={60} placeholder="Name" aria-label="Name" />
      <input ref={url} defaultValue={tool?.url} maxLength={2000} placeholder="example.com" aria-label="Address" inputMode="url" autoCapitalize="off" spellCheck={false} />
      <button>{tool ? 'Save' : 'Add'}</button>
    </form>
  )
}
