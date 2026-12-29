import { Fragment, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import type { State } from '../core/panel.ts'
import { addressOf, moveTool, saveTool, type Tool } from '../core/tools.ts'
import { Moves } from './moves.ts'
import { Icon, calm } from './pages.tsx'
import { PLUS } from './TaskParts.tsx'
import { BIN, PEN, TileMenu } from './TileMenu.tsx'
import './tools.css'

type Props = {
  tools: Tool[]
  /** Makes a change and offers to undo it. */
  change: (what: string, change: (state: State) => State) => void
}

const letters = new Intl.Segmenter()
/** The first one, also when it is a flag or another sign made of several. */
const initial = (name: string) => [...letters.segment(name)][0].segment.toUpperCase()

/** Shortcuts to websites. */
export function Tools({ tools, change }: Props) {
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
  const remove = (tool: Tool) => {
    const at = tools.indexOf(tool)
    const next = tools[at + 1] ?? tools[at - 1]
    focusNext.current = next ? `tool-${next.id}` : 'add-tool'
    setActive(null)
    change(`Deleted “${tool.name}”`, (s) => ({ ...s, tools: s.tools.filter((t) => t.id !== tool.id) }))
  }

  return (
    <main className="tools" data-empty={!tools.length}>
      <Moves />
      <h1>Tools</h1>
      <ul>
        {tools.map((t, i) => {
          const as = active?.id === t.id ? active.as : ''
          const step = (by: -1 | 1, name: string, icon: string, end: boolean) => (
            <button aria-label={name} title={name} aria-disabled={end} onClick={() => end || change(`Moved “${t.name}”`, (s) => moveTool(s, t.id, by))}><Icon path={icon} /></button>
          )
          return (
            <Fragment key={t.id}>
              <li className="tile tool" data-glide data-column={i % 3}>
                <a id={`tool-${t.id}`} href={t.url} target="_blank" rel="noreferrer" title={new URL(t.url).host}>
                  <b key={initial(t.name)} data-glide aria-hidden="true">{initial(t.name)}</b>
                  <span key={t.name} data-glide>{t.name}</span>
                  <span className="sr-only">, opens a new tab</span>
                </a>
                <TileMenu name={t.name} open={as === 'more'} setOpen={(on) => setActive(on ? { id: t.id, as: 'more' } : null)}>
                  <div className="steps">
                    {step(-1, 'Move earlier', 'M19 12H5M11 6l-6 6 6 6', i === 0)}
                    {step(1, 'Move later', 'M5 12h14M13 6l6 6-6 6', i === tools.length - 1)}
                  </div>
                  <button onClick={() => setActive({ id: t.id, as: 'edit' })}><Icon path={PEN} />Edit</button>
                  <button onClick={() => remove(t)}><Icon path={BIN} />Delete</button>
                </TileMenu>
              </li>
              {as === 'edit' && form(t)}
            </Fragment>
          )
        })}
        <li key={`${!tools.length}`} className="tool tool-add" data-glide data-empty={!tools.length}>
          <button id="add-tool" aria-expanded={adding} onClick={() => setActive(adding ? null : { id: '', as: 'edit' })}><b><Icon path={PLUS} /></b><span>Add a website</span></button>
        </li>
        {adding && form()}
      </ul>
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
