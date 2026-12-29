import { startTransition, useEffect, useOptimistic, useRef, useState } from 'react'
import { Icon, CLOSE, SEARCH } from '../../ui/icons.tsx'
import { Moves, calm } from '../../ui/moves.ts'
import { BOOK, Choice, DAY } from './TaskParts.tsx'
import { NO_FILTER, isFilter, type Book, type Filter } from './rules.ts'

const CLOCK = 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 8v4.500l3 2'
const FILTERS = 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.500v5M8 14.500v5'
const DAYS: [Filter['day'], string][] = [['', 'Any day'], ['left', 'Left over'], ['today', 'Today'], ['week', 'Next 7 days'], ['none', 'No day']]
const LENGTHS: [Filter['length'], string][] = [['', 'Any length'], [15, 'Up to 15 minutes'], [30, 'Up to 30 minutes'], [60, 'Up to 1 hour'], ['more', 'Longer'], ['none', 'No length']]

/** The field above the list, with filters that unfold below it. */
export function Find({ filter, found, books, set }: {
  filter: Filter
  /** How many there are, when something is looked for. */
  found?: number
  books: Book[]
  set: (filter: Filter) => void
}) {
  // What is typed shows at once, and the list follows when it is ready, as a long one takes a while to make way.
  const [shown, show] = useOptimistic(filter)
  const [open, setOpen] = useState(false)
  const [said, setSaid] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const search = (next: Filter) => startTransition(() => {
    show(next)
    set(next)
  })
  const clear = () => {
    search(NO_FILTER)
    setOpen(false)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || (e.target as Element).matches('input:not([type=checkbox], [type=radio]), textarea')) return
      e.preventDefault()
      field.current!.focus({ preventScroll: true })
      field.current!.select()
      field.current!.scrollIntoView({ block: 'nearest', behavior: calm() ? 'instant' : 'smooth' })
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  // Only once the typing pauses, or every letter would be answered aloud.
  useEffect(() => {
    const timer = setTimeout(() => setSaid(found === undefined ? '' : found ? `${found} found` : 'Nothing found'), 800)
    return () => clearTimeout(timer)
  }, [found, shown])

  const on = [filter.book, filter.day, filter.length].filter(Boolean).length
  return (
    <search
      className="task-find"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
        e.preventDefault()
        const typing = e.target === field.current
        clear()
        if (isFilter(shown)) field.current!.focus()
        else if (typing) field.current!.blur()
        else button.current!.focus()
      }}
    >
      <Moves when={open} />
      <div className="find">
        <Icon path={SEARCH} />
        <input ref={field} type="search" value={shown.words} onChange={(e) => search({ ...shown, words: e.target.value })} placeholder="Search" aria-label="Search tasks" title="Search (/)" />
        <span>
          {isFilter(filter) && (
            <button className="quiet" data-glide aria-label="Clear" title="Clear" onClick={(e) => {
              if (!e.detail || shown.words) field.current!.focus() // not for filters alone, which would bring up the keyboard of a phone
              clear()
            }}><Icon path={CLOSE} /></button>
          )}
          <button ref={button} className="quiet" aria-label={on ? `Filters, ${on} on` : 'Filters'} title="Filters" aria-expanded={open} data-on={on > 0} onClick={() => setOpen(!open)}><Icon path={FILTERS} /></button>
        </span>
      </div>
      {open && (
        <div className="find-by" data-glide>
          {books.length > 1 && <Choice icon={BOOK} label="Book" value={shown.book} options={[['', 'Any book'], ...books.map((b) => [b.id, b.name] as const)]} set={(book) => search({ ...shown, book })} />}
          <Choice icon={DAY} label="Day" value={shown.day} options={DAYS} set={(day) => search({ ...shown, day })} />
          <Choice icon={CLOCK} label="Length" value={shown.length} options={LENGTHS} set={(length) => search({ ...shown, length })} />
        </div>
      )}
      <span className="sr-only" role="status">{said}</span>
    </search>
  )
}
