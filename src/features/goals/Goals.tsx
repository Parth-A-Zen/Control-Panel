import { useState, type FormEvent } from 'react'
import { addDays } from '../../core/dates.ts'
import type { State } from '../../core/state.ts'
import { Path } from './GoalPath.tsx'
import { addGoal, changeGoal, pace, setTarget, toggleMilestone, paceText, type Goal } from './rules.ts'

type Props = {
  goals: Goal[]
  today: string
  update: (change: (goals: Goal[]) => Goal[]) => void
  /** Like update, but offers an undo. */
  change: (what: string, change: (state: State) => State) => void
}

export function Goals({ goals, today, update, change }: Props) {
  const [title, setTitle] = useState('')
  const [target, setTargetText] = useState('')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    update((all) => addGoal(all, { id: crypto.randomUUID(), title, start: today, target }))
    setTitle('')
    setTargetText('')
  }

  return (
    <main className="goals">
      <h1>Goals</h1>
      <form className="add" onSubmit={submit}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required placeholder="What do you want to reach?" aria-label="New goal" />
        <input type="date" value={target} onChange={(e) => setTargetText(e.target.value)} min={addDays(today, 1)} max="9999-12-31" required aria-label="Target date" />
        <button>Add goal</button>
      </form>
      {goals.map((g) => (
        <GoalCard
          key={g.id}
          goal={g}
          today={today}
          update={(edit) => update((all) => changeGoal(all, g.id, edit))}
          remove={() => change(`Deleted “${g.title}”`, (s) => ({ ...s, goals: s.goals.filter((x) => x.id !== g.id) }))}
        />
      ))}
    </main>
  )
}

function GoalCard({ goal, today, update, remove }: { goal: Goal; today: string; update: (edit: (goal: Goal) => Goal) => void; remove: () => void }) {
  const [text, setText] = useState('')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const title = text.trim()
    if (!title) return
    update((g) => ({ ...g, milestones: [...g.milestones, { id: crypto.randomUUID(), title, done: null }] }))
    setText('')
  }

  return (
    <section className="plate" aria-label={goal.title}>
      <div className="goal-head">
        <h2>{goal.title}</h2>
        <span key={paceText(pace(goal, today))} className="when" data-glide>{paceText(pace(goal, today))}</span>
      </div>
      <Path goal={goal} today={today} onToggle={(id) => update((g) => toggleMilestone(g, id, today))} />
      {goal.milestones.length > 0 && (
        <ul className="tasks">
          {goal.milestones.map((m) => (
            <li key={m.id}>
              <label>
                <input type="checkbox" checked={!!m.done} onChange={() => update((g) => toggleMilestone(g, m.id, today))} />
                <span className="title">{m.title}</span>
              </label>
              <button className="quiet" aria-label={`Delete ${m.title}`} onClick={() => update((g) => ({ ...g, milestones: g.milestones.filter((x) => x.id !== m.id) }))}>×</button>
            </li>
          ))}
        </ul>
      )}
      <form className="add" onSubmit={submit}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="Add a milestone" aria-label={`New milestone for ${goal.title}`} />
        <button>Add</button>
      </form>
      <div className="goal-foot">
        <label>
          Target{' '}
          <input
            key={goal.target}
            type="date"
            defaultValue={goal.target}
            min={addDays(goal.start, 1)}
            max="9999-12-31"
            // Saved on leaving the field, because a half-typed year is already a valid date.
            onBlur={(e) => {
              const { value } = e.target
              if (setTarget(goal, value) === goal) e.target.value = goal.target
              else update((g) => setTarget(g, value))
            }}
          />
        </label>
        <button className="quiet" onClick={remove}>Delete goal</button>
      </div>
    </section>
  )
}
