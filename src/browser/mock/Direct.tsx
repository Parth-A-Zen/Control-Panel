// Layouts 6 and 7: anything in one step. Layout 7 swaps in the Compass home and groups the menu by purpose. Sample data, kept only until the page reloads.
import { Fragment, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Compass } from './Compass.tsx'
import { EVENTS, HABITS, MODULES, at } from './sample.ts'

const START: typeof MODULES = {
  ...MODULES,
  Goals: [['Front-end job', 'On pace', '4 of 10 steps done. Target 30 June 2027.'], ['Emergency fund', 'Behind', '₹90,000 of ₹2,00,000 saved. Target 31 May 2027.'], ['Run 10 km', 'Ahead', '5.5 of 10 km. Target 31 March 2027.']],
  Agent: [['JavaScript is ready for level 4', 'Suggestion', 'You finished the async lesson and scored 85% on the quiz.'], ['Move expenses to 4 PM?', 'Suggestion', 'That hour is free today.']],
}
const FEATURES = Object.keys(START)
const FLAT: [string, string[]][] = [['', ['Home', ...FEATURES.filter((f) => f !== 'Goals')]]]
const GROUPED: typeof FLAT = [
  ['', ['Home']],
  ['Where I’m going', ['Goals', 'Learning', 'Career']],
  ['Day to day', ['Tasks', 'Calendar', 'Meetings', 'Finance']],
  ['Tools', ['Knowledge', 'Library', 'Portfolio', 'Agent']],
]
const ADD = [['Tasks', 'Add task'], ['Knowledge', 'Add note'], ['Finance', 'Add expense'], ['Agent', 'Ask the agent']]

export function Direct({ compass = false }) {
  const [data, setData] = useState(START)
  const [place, setPlace] = useState('Home')
  const [row, setRow] = useState(0)
  const [all, setAll] = useState(false)
  const [done, setDone] = useState<string[]>([])
  const [added, setAdded] = useState('')

  const go = (to: string, item = 0) => {
    setPlace(to)
    setRow(item)
    setAll(false)
  }
  const add = (to: string, title: string) => {
    const body = to === 'Agent' ? 'The agent is not built yet. Its answer would appear here.' : 'Just added. Details would go here.'
    setData({ ...data, [to]: [[title, 'New', body], ...data[to]] })
    setRow(0)
    setAdded(`Added to ${to}: ${title}`)
    if (to === 'Agent') go('Agent')
  }
  const flip = (id: string) => setDone(done.includes(id) ? done.filter((d) => d !== id) : [...done, id])
  const check = (id: string, label: string, meta: string) => (
    <li key={id}>
      <label>
        <input type="checkbox" checked={done.includes(id)} onChange={() => flip(id)} />
        <span className="title">{label}</span>
      </label>
      <span className="when">{meta}</span>
    </li>
  )
  const item = data[place]?.[row]

  return (
    <main className="m-direct">
      <nav aria-label="Features" data-all={all}>
        {(compass ? GROUPED : FLAT).map(([group, features]) => (
          <Fragment key={group}>
            {group && <h2>{group}</h2>}
            {features.map((f) => (
              <button key={f} data-pin={['Home', compass ? 'Goals' : 'Calendar', 'Tasks'].includes(f)} aria-current={f === place ? 'page' : undefined} onClick={() => go(f)}>{f}</button>
            ))}
          </Fragment>
        ))}
        <button className="m-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Close' : 'All'}</button>
      </nav>

      <div className="m-page">
        <Bar data={data} go={go} add={add} />
        <p className="m-added" role="status">{added}</p>

        {place === 'Home' && compass ? <Compass go={go} data={data} /> : place === 'Home' ? (
          <div className="m-home">
            <section>
              <h1>Monday, 28 December</h1>
              <ul className="tasks">
                {EVENTS.filter((e) => e.to > 11.67).map((e) => check(e.title, e.title, e.from < 11.67 ? 'Now' : at(e.from)))}
              </ul>
              <h2>No time set</h2>
              <ul className="tasks">{data.Tasks.slice(0, 5).map(([t, when], i) => check(`task ${t} ${data.Tasks.length - i}`, t, when))}</ul>
            </section>
            <div>
              <section className="m-tap">
                <h2>Habits today</h2>
                {HABITS.map(([h]) => <button key={h} aria-pressed={done.includes(h)} onClick={() => flip(h)}>{h}</button>)}
              </section>
              <ul className="m-tiles">
                {FEATURES.filter((f) => !['Tasks', 'Calendar', 'Goals'].includes(f)).map((f) => (
                  <li key={f}>
                    <button onClick={() => go(f)}><b>{f}</b><span>{data[f][0][0]}</span><span>{data[f][0][1]}</span></button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <div className="m-feature">
            <section className="m-list" aria-label={place}>
              <h1>{place}</h1>
              {data[place].map(([t, when], i) => (
                <button key={i} aria-pressed={i === row} onClick={() => setRow(i)}><b>{t}</b><span>{when}</span></button>
              ))}
            </section>
            {item && <article aria-live="polite"><p>{item[1]}</p><h2>{item[0]}</h2><p>{item[2]}</p></article>}
          </div>
        )}
      </div>
    </main>
  )
}

function Bar({ data, go, add }: { data: typeof MODULES; go: (to: string, item?: number) => void; add: (to: string, title: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        input.current?.focus()
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  const query = text.trim().toLowerCase()
  const places = FEATURES.filter((f) => f.toLowerCase().includes(query)).map((f) => ({ label: f, hint: 'Open', run: () => go(f) }))
  const items = query ? FEATURES.flatMap((f) => data[f].map((r, i) => ({ r, i, f }))).filter(({ r }) => r.join(' ').toLowerCase().includes(query)).slice(0, 5).map(({ r, i, f }) => ({ label: r[0], hint: f, run: () => go(f, i) })) : []
  const adds = query ? ADD.map(([to, verb]) => ({ label: text.trim(), hint: verb, run: () => add(to, text.trim()) })) : []
  const options = [...places, ...items, ...adds]

  const choose = (i: number) => {
    options[i]?.run()
    setText('')
    setActive(0)
    setOpen(false)
    input.current?.blur()
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((active + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length)
    } else if (e.key === 'Enter') choose(active)
    else if (e.key === 'Escape') input.current?.blur()
  }

  return (
    <div className="m-bar">
      <input
        ref={input} role="combobox" aria-expanded={open} aria-controls="m-options" aria-autocomplete="list"
        aria-activedescendant={open ? `m-option-${active}` : undefined}
        aria-label="Find, add or ask anything" placeholder="Find, add or ask anything" autoComplete="off"
        value={text} onKeyDown={onKeyDown} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
        onChange={(e) => { setText(e.target.value); setActive(0); setOpen(true) }}
      />
      <kbd>Ctrl K</kbd>
      {open && (
        <ul id="m-options" role="listbox" aria-label="Results">
          {options.map((o, i) => (
            // mousedown would blur the field and close the list before the click lands
            <li key={i} id={`m-option-${i}`} role="option" aria-selected={i === active} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(i)}>
              <b>{o.label}</b><span>{o.hint}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
