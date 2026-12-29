import { useRef, useState, type ComponentProps } from 'react'
import type { State } from '../../core/state.ts'
import { Icon, MORE, PLUS } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { Panel } from '../../ui/Panel.tsx'
import { SmallMonth } from '../../ui/SmallMonth.tsx'
import { Mark } from './items/ItemMark.tsx'
import { COLOURS, addType, changeType, deleteType, eventsOf, show, typeOf, typesOf, type EventType } from './rules.ts'

type Props = {
  state: State
  change: (what: string, change: (state: State) => State) => void
  update: (change: (state: State) => State) => void
}

/** The small calendar, where the page has none of its own size, over what can be shown and hidden. */
export function CalendarSide({ month, ...rest }: Props & { month: Omit<ComponentProps<typeof SmallMonth>, 'what'> | false }) {
  return (
    <>
      {month && <div className="cal-small"><SmallMonth {...month} what="something on it" /></div>}
      <TypeList {...rest} />
    </>
  )
}

function TypeList({ state, change, update }: Props) {
  const { list, hidden } = typesOf(state)
  const [open, setOpen] = useState('')
  const [adding, setAdding] = useState(false)
  /** Whether the button gets the focus when it comes back in place of the field. */
  const back = useRef(false)

  const add = (name: string, typing: boolean) => {
    back.current = typing
    setAdding(false)
    const id = crypto.randomUUID()
    if (name.trim()) update((s) => addType(s, { id, name }))
  }
  const remove = (type: EventType) => {
    const count = eventsOf(state, type.id).length
    const to = typeOf(list.filter((t) => t !== type)).name
    change(`Deleted “${type.name}”` + (count ? `, ${count} ${count === 1 ? 'event' : 'events'} moved to ${to}` : ''), (s) => deleteType(s, type.id))
    setOpen('')
    newType.current?.focus()
  }
  const newType = useRef<HTMLButtonElement>(null)
  const tick = (key: string, name: string, colour?: string) => (
    <label>
      <input type="checkbox" data-colour={colour} checked={!hidden.includes(key)} onChange={(e) => { const { checked } = e.target; update((s) => show(s, key, checked)) }} />
      <span title={name}>{name}</span>
    </label>
  )

  return (
    <section className="types" aria-label="Shown in the calendar">
      <Moves when={`${open} ${adding}`} />
      <ul>
        {list.map((t) => (
          // Escape closes only the panel on it, and not also the one that all of this can be in.
          <li key={t.id} data-glide onKeyDown={(e) => open === t.id && e.key === 'Escape' && e.stopPropagation()}>
            {tick(t.id, t.name, t.colour)}
            <button className="quiet type-more" aria-label={`More for ${t.name}`} aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? '' : t.id)}><Icon path={MORE} /></button>
            {open === t.id && <TypePanel type={t} update={update} close={() => setOpen('')} remove={list.length > 1 ? () => remove(t) : undefined} />}
          </li>
        ))}
        <li key="new" data-glide>
          {adding ? (
            <input
              data-glide
              autoFocus
              maxLength={40}
              placeholder="Type name"
              aria-label="New type"
              onBlur={(e) => add(e.target.value, false)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return
                e.stopPropagation() // Escape closes only this
                e.preventDefault()
                add(e.key === 'Enter' ? e.currentTarget.value : '', true)
              }}
            />
          ) : <button ref={newType} data-glide className="quiet type-new" autoFocus={back.current} onClick={() => setAdding(true)}><Icon path={PLUS} />New type</button>}
        </li>
        <li key="task" data-glide>{tick('task', 'Tasks')}<Mark kind="task" /></li>
        <li key="goal" data-glide>{tick('goal', 'Goals')}<Mark kind="goal" /></li>
      </ul>
    </section>
  )
}

function TypePanel({ type, update, close, remove }: { type: EventType; update: Props['update']; close: () => void; remove?: () => void }) {
  const [name, setName] = useState(type.name)
  const save = () => {
    if (name.trim() && name.trim() !== type.name) update((s) => changeType(s, type.id, { name }))
    close()
  }
  return (
    <Panel label={`More for ${type.name}`} close={close} leave={save}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          e.currentTarget.closest('li')!.querySelector<HTMLElement>('.type-more')!.focus()
          save()
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label="Name" />
        <div className="swatches" role="radiogroup" aria-label="Colour">
          {COLOURS.map((c) => <input key={c} type="radio" name="colour" data-colour={c} title={c} aria-label={c} checked={c === type.colour} onChange={() => update((s) => changeType(s, type.id, { colour: c }))} />)}
        </div>
        {remove && <button type="button" className="quiet" onClick={remove}>Delete</button>}
      </form>
    </Panel>
  )
}
