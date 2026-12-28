// Layout 7: the long view and today on one screen, linked. Pace is worked out from the sample goals below.
import { useState } from 'react'
import { HABITS, MODULES } from './sample.ts'

const DAY = 86400000
const NOW = Date.UTC(2026, 11, 28)
const FROM = Date.UTC(2026, 6, 1)
const TO = Date.UTC(2027, 8, 1)
const MONTHS = Array.from({ length: 14 }, (_, i) => Date.UTC(2026, 6 + i, 1))
const x = (t: number) => `${((t - FROM) / (TO - FROM)) * 100}%`
const date = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

const GOALS = [
  { id: 'job', name: 'Front-end job', start: Date.UTC(2026, 8, 1), target: Date.UTC(2027, 5, 30), done: 0.4, progress: '4 of 10 steps', advice: 'Keep this speed. Finishing the weather app today completes step 5.', step: 'Send one application' },
  { id: 'fund', name: 'Emergency fund', start: FROM, target: Date.UTC(2027, 4, 31), done: 0.45, progress: '₹90,000 of ₹2,00,000', advice: 'Save about ₹21,700 a month instead of ₹15,000, or move the target to August.', step: 'Transfer ₹5,000 to savings' },
  { id: 'run', name: 'Run 10 km', start: Date.UTC(2026, 10, 1), target: Date.UTC(2027, 2, 31), done: 0.55, progress: '5.5 of 10 km', advice: 'You are well ahead. Hold here, and give any spare time to another goal.', step: 'Easy 3 km run' },
]

/** Finish date if progress continues at its average speed so far. */
function pace(g: (typeof GOALS)[number]) {
  const finish = g.start + (NOW - g.start) / g.done
  const weeks = Math.round((finish - g.target) / DAY / 7)
  const state = Math.abs(weeks) <= 2 ? 'on' : weeks > 0 ? 'behind' : 'ahead'
  return { finish, state, text: state === 'on' ? 'On pace' : `${Math.abs(weeks)} weeks ${state}` }
}

const TODAY = [
  { title: 'Server quote call', when: 'Now', goal: '' },
  { title: 'Finish the weather app forecast', when: '2:00 PM', goal: 'job' },
  { title: 'Log expenses', when: '5:00 PM', goal: '' },
  { title: 'Read Deep Work, chapter 4', when: '8:00 PM', goal: '' },
  { title: 'Send the server quote', when: 'Today', goal: '' },
]

export function Compass({ go, data }: { go: (to: string) => void; data: typeof MODULES }) {
  const [picked, setPicked] = useState('fund')
  const [today, setToday] = useState(TODAY)
  const [done, setDone] = useState<string[]>([])
  const flip = (id: string) => setDone(done.includes(id) ? done.filter((d) => d !== id) : [...done, id])

  const goal = GOALS.find((g) => g.id === picked)!
  const { finish, text } = pace(goal)
  const moving = today.filter((t) => t.goal)
  const planned = today.some((t) => t.title === goal.step)
  const covered = today.some((t) => t.goal === picked)
  const steady = GOALS.filter((g) => pace(g).state !== 'behind').length

  return (
    <div className="m-compass">
      <section className="m-course" aria-label="Where I’m going">
        <h1>{steady} of {GOALS.length} goals are on track</h1>
        <div className="m-lanes">
          {GOALS.map((g) => {
            const p = pace(g)
            return (
              <button key={g.id} aria-pressed={g.id === picked} onClick={() => setPicked(g.id)}>
                <span className="m-lane-name"><b>{g.name}</b><span>{p.text}</span></span>
                <span className="m-lane" aria-hidden="true">
                  <i className="m-span" style={{ left: x(g.start), right: `calc(100% - ${x(g.target)})` }}><i style={{ width: `${g.done * 100}%` }} /></i>
                  <i className="m-finish" style={{ left: x(p.finish) }} />
                  <i className="m-today" style={{ left: x(NOW) }} />
                </span>
              </button>
            )
          })}
          <div className="m-months" aria-hidden="true">
            {MONTHS.map((m, i) => <span key={m} data-minor={i % 3 !== 0}>{new Date(m).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}</span>)}
          </div>
        </div>
        <p className="m-key">The line is today. A bar that reaches it is keeping up. The dot is when you would finish at your current speed.</p>
      </section>

      <div className="m-two">
        <section className="m-plate">
          <h2>Today</h2>
          <p>{moving.length} of {today.length} things {moving.length === 1 ? 'moves' : 'move'} a goal forward.</p>
          <ul className="tasks">
            {today.map((t) => (
              <li key={t.title} data-goal={t.goal === picked}>
                <label>
                  <input type="checkbox" checked={done.includes(t.title)} onChange={() => flip(t.title)} />
                  <span className="title">{t.title}</span>
                </label>
                {t.goal && <span className="m-tag">{GOALS.find((g) => g.id === t.goal)!.name}</span>}
                <span className="when">{t.when}</span>
              </li>
            ))}
          </ul>
        </section>

        <div className="m-side">
          <section className="m-plate" aria-live="polite">
            <h2>{goal.name}: {text.toLowerCase()}</h2>
            <p>{goal.progress}. Target {date(goal.target)}, heading for {date(finish)}.</p>
            <p><b>{goal.advice}</b></p>
            {planned ? <p>“{goal.step}” is on today’s list.</p> : (
              <>
                {!covered && <p>Nothing today moves this goal.</p>}
                <button onClick={() => setToday([...today, { title: goal.step, when: 'Today', goal: goal.id }])}>Add “{goal.step}” to today</button>
              </>
            )}
          </section>
          <section className="m-plate">
            <h2>Speed</h2>
            <p>10 of 11 planned hours went to goals last week. Your steadiest weeks are 10 to 12 hours, so don’t add more.</p>
          </section>
        </div>
      </div>

      <section className="m-tap">
        <h2>Habits today</h2>
        {HABITS.map(([h]) => <button key={h} aria-pressed={done.includes(h)} onClick={() => flip(h)}>{h}</button>)}
      </section>

      <section>
        <h2>Tools</h2>
        <ul className="m-tiles m-four">
          {['Knowledge', 'Library', 'Portfolio', 'Agent'].map((f) => (
            <li key={f}><button onClick={() => go(f)}><b>{f}</b><span>{data[f][0][0]}</span><span>{data[f][0][1]}</span></button></li>
          ))}
        </ul>
      </section>
    </div>
  )
}
