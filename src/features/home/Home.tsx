import type { ReactNode } from 'react'
import type { State } from '../../core/state.ts'
import { Invite } from '../../storage/StorageParts.tsx'
import { clockAt } from '../../ui/format.ts'
import { Icon } from '../../ui/icons.tsx'
import { PageLink } from '../../ui/nav.tsx'
import { Path } from '../goals/GoalPath.tsx'
import { byNeed, changeGoal, toggleMilestone, type Goal } from '../goals/rules.ts'
import { tasksFor, toggleTask, toggled } from '../tasks/rules.ts'

type Props = { state: State; today: string; change: (what: string, change: (state: State) => State) => void; onAddTask: () => void; week: ReactNode }

export function Home({ state, today, change, onAddTask, week }: Props) {
  const open = byNeed(state.goals, today)
  const goals = [...open, ...state.goals.filter((g) => !open.includes(g))]
  const tasks = tasksFor(state.tasks, today, today)

  const flip = (goal: Goal, id: string) => {
    const m = goal.milestones.find((x) => x.id === id)!
    change(`${m.done ? 'Reopened' : 'Finished'} “${m.title}”`, (s) => ({ ...s, goals: changeGoal(s.goals, goal.id, (g) => toggleMilestone(g, id, today)) }))
  }

  return (
    <main className="home">
      <h1 className="sr-only">Home</h1>
      <Invite />

      {goals.length ? (
        <section className="paths first" aria-label="Goals">
          {goals.map((g) => (
            <article key={g.id} aria-label={g.title}>
              <h2><PageLink href="/goals">{g.title}</PageLink></h2>
              <Path goal={g} today={today} onToggle={(id) => flip(g, id)} />
            </article>
          ))}
        </section>
      ) : (
        <PageLink className="start first" href="/goals">
          <span className="start-line" aria-hidden="true"><i /><i /><i /><b><Icon path="M12 5v14M5 12h14" /></b></span>
          Where do you want to go?
        </PageLink>
      )}

      <section aria-label="Today">
        <h2><PageLink href="/today">Today</PageLink></h2>
        <ul className="tiles">
          {tasks.map((t) => (
            <li key={t.id}>
              <button aria-pressed={!!t.done} aria-label={t.title} onClick={() => change(toggled(t, state.tasks), (s) => toggleTask(s, t.id, today))}>
                {t.time && <span data-shown={!t.done}>{clockAt(t.time)}</span>}
                <Icon path="M5 12.500l4.500 4.500L19 7.500" shown={!!t.done || !t.time} />
              </button>
              <span aria-hidden="true">{t.title}</span>
            </li>
          ))}
          <li><button className="tile-add" aria-label="Add a task" onClick={onAddTask}><Icon path="M12 5v14M5 12h14" /></button><span aria-hidden="true">Add</span></li>
        </ul>
      </section>

      <section className="plate" aria-label="Next seven days">{week}</section>
    </main>
  )
}
