import { Icon, PLUS } from '../../ui/icons.tsx'
import { PageLink } from '../../ui/nav.tsx'
import type { App, Widget } from '../home/widget.ts'
import { Path } from './GoalPath.tsx'
import { byNeed, changeGoal, toggleMilestone, type Goal } from './rules.ts'
import './widget.css'

function flip({ change, today }: App, goal: Goal, id: string) {
  const m = goal.milestones.find((x) => x.id === id)!
  change(`${m.done ? 'Reopened' : 'Finished'} “${m.title}”`, (s) => ({ ...s, goals: changeGoal(s.goals, goal.id, (g) => toggleMilestone(g, id, today)) }))
}

const Start = () => (
  <PageLink className="start" href="/goals" data-glide>
    <span className="start-line" aria-hidden="true"><i /><i /><i /><b><Icon path={PLUS} /></b></span>
    <span data-glide>Where do you want to go?</span>
  </PageLink>
)

export const goals: Widget = {
  id: 'goals',
  name: 'Goals',
  icon: 'M5 21V4h13l-3 4 3 4H5',
  sizes: [[4, 3], [4, 2], [2, 2], [2, 3]],
  first: true,
  bare: true,
  draw: (app, { w, h }) => {
    const open = byNeed(app.state.goals, app.today)
    const all = [...open, ...app.state.goals.filter((g) => !open.includes(g))]
    if (!all.length) return <Start />
    const shown = w === 4 && h === 3 ? all : all.slice(0, h - 1)
    return (
      <>
        <div className="paths">
          {shown.map((g) => (
            <article key={g.id} aria-label={g.title}>
              <h2><PageLink href="/goals">{g.title}</PageLink></h2>
              <Path goal={g} today={app.today} onToggle={(id) => flip(app, g, id)} />
            </article>
          ))}
        </div>
        {all.length > shown.length && <PageLink className="widget-more" href="/goals">{all.length - shown.length} more</PageLink>}
      </>
    )
  },
}

/** The lit stop of the goals that most need one. */
export const next: Widget = {
  id: 'next',
  name: 'Next step',
  icon: 'M12 4l8 8-8 8-8-8z',
  sizes: [[2, 1], [2, 2]],
  draw: (app, { h }) => {
    const steps = byNeed(app.state.goals, app.today).flatMap((goal) => {
      const step = goal.milestones.find((m) => !m.done)
      return step ? [{ goal, step }] : []
    })
    if (!steps.length) return <PageLink className="widget-empty" href="/goals">Plan a next step</PageLink>
    return (
      <ul className="next-steps">
        {steps.slice(0, h === 1 ? 1 : 3).map(({ goal, step }) => (
          <li key={step.id} data-glide>
            <button aria-label={`Finish ${step.title}`} onClick={() => flip(app, goal, step.id)}><Icon path="M5 12.500l4.500 4.500L19 7.500" /></button>
            <PageLink href="/goals"><b>{step.title}</b><span>{goal.title}</span></PageLink>
          </li>
        ))}
      </ul>
    )
  },
}
