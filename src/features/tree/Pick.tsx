import { useDeferredValue, useMemo, useRef, useState, type ReactNode } from 'react'
import { Icon, SEARCH } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'

/** How many are listed at a time. The rest is found by name. */
const SOME = 6

/** Finds things by name to link them, one after another. `find` gives those that are not linked yet. `more` goes beside Done. */
export function Pick({ label, find, pick, close, more }: { label: string; find: (words: string) => { id: string; name: string; about: string }[]; pick: (id: string, name: string) => void; close: () => void; more?: ReactNode }) {
  const [words, setWords] = useState('')
  const asked = useDeferredValue(words)
  const field = useRef<HTMLInputElement>(null)
  const found = useMemo(() => find(asked), [find, asked])
  return (
    <section className="skill-form" data-glide aria-label={label} onKeyDown={(e) => {
      if (e.key !== 'Escape') return
      e.stopPropagation() // or it would step out of this skill too
      if (words) setWords('')
      else close()
    }}>
      <Moves when={asked} />
      <label className="find">
        <Icon path={SEARCH} />
        <input ref={field} autoFocus type="search" value={words} onChange={(e) => setWords(e.target.value)} placeholder={label} aria-label={label} />
      </label>
      <ul className="skill-picks">
        {found.slice(0, SOME).map(({ id, name, about }) => (
          <li key={id} data-glide>
            <button className="skill-row" onClick={() => {
              field.current!.focus({ preventScroll: true })
              pick(id, name)
            }}><span>{name}</span>{about && <small>{about}</small>}</button>
          </li>
        ))}
      </ul>
      {found.length > SOME ? <p key="more" className="skill-hint" data-glide>{found.length - SOME} more, search to find them</p> : !found.length && <p key="none" className="skill-hint" data-glide>{asked ? 'Nothing found' : 'Nothing else to link'}</p>}
      <div className="skill-form-end">
        {more && <div>{more}</div>}
        <button onClick={close}>Done</button>
      </div>
    </section>
  )
}
