import type { CSSProperties } from 'react'
import { Icon } from '../../ui/icons.tsx'
import { PageLink } from '../../ui/nav.tsx'
import type { Widget } from '../home/widget.ts'
import { CHECK, FLAME } from './Habits.tsx'
import { marksNow, changeHabit, runOf, shareOf, toggleDay } from './rules.ts'

export const habits: Widget = {
  id: 'habits',
  name: 'Habits',
  icon: FLAME,
  sizes: [[2, 2], [2, 3], [1, 1]],
  draw: ({ state, today, change }, { w, h }) => {
    const all = state.habits.map((habit) => ({ habit, marks: marksNow(habit, today) }))
    if (w === 1) {
      const share = shareOf(all.map((a) => a.marks), 0)
      return (
        <PageLink className="habit-ring" href="/habits" aria-label={share === null ? 'Habits, nothing for today' : `Habits, ${Math.round(share * 100)}% of today kept`} style={{ '--part': share ?? 0 } as CSSProperties}>
          <Icon path={share === 1 ? CHECK : FLAME} />
        </PageLink>
      )
    }
    const due = all.filter(({ marks }) => marks[0] !== 'rest')
    const shown = [...due.filter(({ marks }) => marks[0] !== 'kept'), ...due.filter(({ marks }) => marks[0] === 'kept')].slice(0, h === 2 ? 3 : 6)
    return (
      <>
        <h2><PageLink href="/habits">Habits</PageLink></h2>
        {shown.length ? (
          <ul className="habits-today">
            {shown.map(({ habit, marks }) => {
              const kept = marks[0] === 'kept'
              const run = runOf(marks)
              return (
                <li key={habit.id} className="habit-week">
                  <button data-today="true" data-mark={marks[0]} aria-pressed={kept} onClick={() => change(`${kept ? 'Cleared' : 'Kept'} “${habit.name}”`, (s) => ({ ...s, habits: changeHabit(s.habits, habit.id, (x) => toggleDay(x, today, today)) }))}><i /><span>{habit.name}</span></button>
                  <span className="habit-run" data-shown={run > 0} role="img" aria-label={`${run} in a row`}><Icon path={FLAME} /><span key={run} data-glide>{run}</span></span>
                </li>
              )
            })}
          </ul>
        ) : <p className="empty">{all.length ? 'A day of rest.' : 'No habits yet.'}</p>}
        {due.length > shown.length && <PageLink className="widget-more" href="/habits">{due.length - shown.length} more</PageLink>}
      </>
    )
  },
}
