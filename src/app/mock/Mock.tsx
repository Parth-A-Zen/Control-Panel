// Throwaway layout mockups with sample data. Nothing here is saved.
import { useEffect, useState, type CSSProperties } from 'react'
import { Direct } from './Direct.tsx'
import './mock.css'
import { EVENTS, HABITS, MODULES, SKILLS, TASKS, at } from './sample.ts'

const LAYOUTS = [
  { name: 'Wall', idea: 'Everything at a glance', view: Wall },
  { name: 'Day', idea: 'Your schedule is the page', view: Day },
  { name: 'Map', idea: 'How everything connects', view: Map },
  { name: 'Focus', idea: 'One thing at a time', view: Focus },
  { name: 'Workbench', idea: 'Browse and work in one place', view: Workbench },
  { name: 'Direct', idea: 'Anything in one step', view: Direct },
  { name: 'Compass', idea: 'Where I’m going, then today, then tools', view: () => <Direct compass /> },
]

const fromHash = () => Math.min(Math.max(Number(location.hash.slice(1)) || 1, 1), LAYOUTS.length) - 1

export function Mock() {
  const [index, setIndex] = useState(fromHash)
  const [night, setNight] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)

  useEffect(() => {
    document.documentElement.style.colorScheme = night ? 'dark' : 'light'
  }, [night])
  useEffect(() => {
    const onHash = () => {
      setIndex(fromHash())
      scrollTo(0, 0)
    }
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element).matches('input:not([type=checkbox])')) return
      if (!e.ctrlKey && !e.metaKey && !e.altKey && LAYOUTS[Number(e.key) - 1]) location.hash = e.key
    }
    addEventListener('hashchange', onHash)
    addEventListener('keydown', onKey)
    return () => {
      removeEventListener('hashchange', onHash)
      removeEventListener('keydown', onKey)
    }
  }, [])

  const View = LAYOUTS[index].view
  return (
    <div className="mock">
      <View />
      <nav className="m-switch" aria-label="Layouts">
        {LAYOUTS.map((l, i) => (
          <a key={l.name} href={`#${i + 1}`} title={l.idea} aria-label={`${i + 1}, ${l.name}: ${l.idea}`} aria-current={i === index ? 'page' : undefined}>
            <b>{i + 1}</b> <span>{l.name}</span>
          </a>
        ))}
        <button onClick={() => setNight(!night)}>{night ? 'Day' : 'Night'}</button>
      </nav>
    </div>
  )
}

function Checks({ items }: { items: string[] }) {
  return (
    <ul className="tasks">
      {items.map((t) => (
        <li key={t}>
          <label>
            <input type="checkbox" />
            <span className="title">{t}</span>
          </label>
        </li>
      ))}
    </ul>
  )
}

function Cells({ on, of, label }: { on: number; of: number; label: string }) {
  return (
    <span className="m-cells" role="img" aria-label={label}>
      {Array.from({ length: of }, (_, i) => <i key={i} data-on={i < on} />)}
    </span>
  )
}

function Habits() {
  return (
    <ul className="m-habits">
      {HABITS.map(([name, days]) => (
        <li key={name}>
          {name}
          <span role="img" aria-label={`${[...days].filter((d) => d === '1').length} of the last 7 days`}>
            {[...days].map((d, i) => <i key={i} data-on={d === '1'} />)}
          </span>
        </li>
      ))}
    </ul>
  )
}

/* 1. Wall */
function Wall() {
  return (
    <main className="m-wall">
      <section className="m-dark"><h1>11:40 AM</h1><p>Monday, 28 December</p></section>
      <section className="m-lit"><h2>Server quote call</h2><p>In progress until 12:00 PM. Two questions are ready in your notes.</p></section>
      <section><h2>Agent</h2><p>You have a free hour at 4 PM. Want to move the expenses there?</p></section>
      <section className="m-tall"><h2>Tasks</h2><Checks items={TASKS} /></section>
      <section className="m-tall">
        <h2>Skills</h2>
        <ul className="m-bars">{SKILLS.map(([s, n]) => <li key={s}>{s}<Cells on={n} of={5} label={`Level ${n} of 5`} /></li>)}</ul>
        <p className="empty">JavaScript has enough evidence for level 4.</p>
      </section>
      <section><h2>Habits</h2><Habits /></section>
      <section><h2>Money</h2><p><b>₹18,400</b> of ₹30,000 spent in December</p><Cells on={6} of={10} label="61 percent of budget spent" /></section>
      <section><h2>Goal</h2><p><b>Front-end job by June</b></p><Cells on={4} of={10} label="4 of 10 steps done" /><p>4 of 10 steps done</p></section>
      <section><h2>Library</h2><p><b>Deep Work</b></p><p>Page 96 of 296. Chapter 4 is planned for tonight.</p></section>
      <section><h2>Knowledge base</h2><p><b>Promises, explained simply</b></p><p>Edited this morning, linked to JavaScript.</p></section>
    </main>
  )
}

/* 2. Day */
function Day() {
  const [picked, setPicked] = useState(2)
  const e = EVENTS[picked]
  const start = 6, hours = 16
  const place = (from: number, to: number): CSSProperties => ({ top: `${((from - start) / hours) * 100}%`, height: `${((to - from) / hours) * 100}%` })
  return (
    <main className="m-day">
      <section className="m-spine" aria-label="Schedule">
        <h1>Monday, 28 December</h1>
        <div className="m-track">
          {Array.from({ length: hours + 1 }, (_, i) => <span key={i} className="m-hour" style={{ top: `${(i / hours) * 100}%` }}>{at(start + i).replace(':00', '')}</span>)}
          {EVENTS.map((x, i) => (
            <button key={x.title} style={place(x.from, x.to)} data-past={x.to < 11.67} aria-pressed={i === picked} onClick={() => setPicked(i)}>
              <b>{x.title}</b> <span>{at(x.from)}</span>
            </button>
          ))}
          <i className="m-now" style={{ top: `${((11.67 - start) / hours) * 100}%` }} />
        </div>
      </section>
      <aside>
        <section className="m-lit">
          <p>{e.kind}, {at(e.from)} to {at(e.to)}</p>
          <h2>{e.title}</h2>
          <p>{picked === 2 ? 'Ask about backup storage. Ask what happens if we outgrow the plan.' : 'Linked notes, files and people for this block would open here.'}</p>
        </section>
        <section><h2>No time set</h2><Checks items={TASKS.slice(1)} /></section>
        <section><h2>Habits</h2><Habits /></section>
      </aside>
    </main>
  )
}

/* 3. Map */
const NODES = {
  goal: { x: 50, y: 46, kind: 'Goal', name: 'Front-end job by June', note: '4 of 10 steps done. The weather app is the next one.' },
  js: { x: 28, y: 28, kind: 'Skill', name: 'JavaScript', note: 'Level 3 of 5. One finished project away from level 4.' },
  react: { x: 27, y: 66, kind: 'Skill', name: 'React', note: 'Level 1 of 5. Started last week.' },
  folio: { x: 72, y: 26, kind: 'Portfolio', name: 'Three projects', note: 'The weather app will be the fourth.' },
  career: { x: 74, y: 64, kind: 'Career', name: 'Two applications', note: 'One reply is due this week.' },
  lesson: { x: 9, y: 14, kind: 'Lesson', name: 'Async and promises', note: 'Finished this morning, with an 85% quiz.' },
  note: { x: 9, y: 46, kind: 'Note', name: 'Promises, simply', note: 'Edited this morning.' },
  app: { x: 50, y: 12, kind: 'Project', name: 'Weather app', note: 'Planned for 2 PM today. Forecast screen is left.' },
  book: { x: 10, y: 84, kind: 'Library', name: 'Learning React', note: 'Page 40 of 310.' },
  fund: { x: 48, y: 84, kind: 'Money', name: 'Course fund', note: '₹6,000 of ₹10,000 saved.' },
  call: { x: 91, y: 84, kind: 'Meeting', name: 'Mock interview', note: 'Thursday at 5 PM.' },
}
type NodeId = keyof typeof NODES
const LINKS: [NodeId, NodeId][] = [['goal', 'js'], ['goal', 'react'], ['goal', 'folio'], ['goal', 'career'], ['js', 'lesson'], ['js', 'note'], ['js', 'app'], ['app', 'folio'], ['react', 'book'], ['react', 'fund'], ['career', 'call']]

function Map() {
  const [picked, setPicked] = useState<NodeId>('goal')
  const near = LINKS.filter((l) => l.includes(picked)).map(([a, b]) => (a === picked ? b : a))
  const n = NODES[picked]
  return (
    <main className="m-map">
      <div className="m-scroll" tabIndex={0} role="group" aria-label="Map of goals, skills and work">
        <div className="m-canvas">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {LINKS.map(([a, b]) => <line key={a + b} x1={NODES[a].x} y1={NODES[a].y} x2={NODES[b].x} y2={NODES[b].y} data-on={a === picked || b === picked} />)}
          </svg>
          {(Object.keys(NODES) as NodeId[]).map((id) => (
            <button key={id} style={{ left: `${NODES[id].x}%`, top: `${NODES[id].y}%` }} data-kind={NODES[id].kind} data-near={near.includes(id)} aria-pressed={id === picked} onClick={() => setPicked(id)}>
              <span>{NODES[id].kind}</span>
              <b>{NODES[id].name}</b>
            </button>
          ))}
        </div>
      </div>
      <section className="m-detail" aria-live="polite">
        <div><p>{n.kind}</p><h1>{n.name}</h1></div>
        <p>{n.note}</p>
        <p>Connected to {near.map((id) => NODES[id].name).join(', ')}.</p>
      </section>
    </main>
  )
}

/* 4. Focus */
function Focus() {
  const [index, setIndex] = useState(0)
  const pick = (i: number) => TASKS[(index + i) % TASKS.length]
  return (
    <main className="m-focus">
      <p>Monday, 11:40 AM</p>
      <div>
        <h1>{pick(0)}</h1>
        <p>{index % TASKS.length === 0 ? 'About 2 hours. It moves JavaScript towards level 4 and finishes step 5 of your job goal.' : 'Nothing else needs you before this is done.'}</p>
        <button onClick={() => setIndex(index + 1)}>Done, show the next one</button>
      </div>
      <footer>
        <section><h2>After this</h2><p>{pick(1)}</p><p>{pick(2)}</p></section>
        <section><h2>Next on the calendar</h2><p>Log expenses at 5:00 PM</p><p>Mock interview on Thursday</p></section>
        <section><h2>On track</h2><p>2 of 3 habits done today</p><p>₹11,600 left for December</p></section>
      </footer>
    </main>
  )
}

/* 5. Workbench */
function Workbench() {
  const [name, setName] = useState('Tasks')
  const [row, setRow] = useState(0)
  const items = MODULES[name]
  const [title, meta, body] = items[row]
  return (
    <main className="m-bench">
      <nav aria-label="Features">
        {Object.keys(MODULES).map((m) => (
          <button key={m} aria-pressed={m === name} onClick={() => { setName(m); setRow(0) }}>{m} <span>{MODULES[m].length}</span></button>
        ))}
      </nav>
      <section className="m-list" aria-label={name}>
        <h1>{name}</h1>
        {items.map(([t, when], i) => (
          <button key={t} aria-pressed={i === row} onClick={() => setRow(i)}><b>{t}</b><span>{when}</span></button>
        ))}
      </section>
      <article aria-live="polite"><p>{meta}</p><h2>{title}</h2><p>{body}</p></article>
      <aside><h2>Agent</h2><p>You finished the async lesson and scored 85%. That is enough to suggest JavaScript level 4.</p><p>The 4 PM hour is free if you want to log expenses early.</p></aside>
    </main>
  )
}
