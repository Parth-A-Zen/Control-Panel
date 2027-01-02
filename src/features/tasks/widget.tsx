import { clockAt } from '../../ui/format.ts'
import { Icon, PLUS } from '../../ui/icons.tsx'
import { PageLink } from '../../ui/nav.tsx'
import type { Widget } from '../home/widget.ts'
import { toggleText } from './TaskParts.tsx'
import { leftOver, tasksFor, toggleTask, type Task } from './rules.ts'

export const tasks: Widget = {
  id: 'tasks',
  name: 'Today',
  icon: 'M7 4h10a3 3 0 013 3v10a3 3 0 01-3 3H7a3 3 0 01-3-3V7a3 3 0 013-3zM8 12.500l3 3 5-6',
  sizes: [[4, 2], [2, 2], [2, 3]],
  first: true,
  bare: true,
  draw: ({ state, today, change, update, addTask }, { w, h }) => {
    const tasks = tasksFor(state.tasks, today, today)
    const toggle = (t: Task) => change(toggleText(t, state.tasks, today), (s) => toggleTask(s, t.id, today))
    // All is the one list that has what is left over and today, each with everything that can be done to it.
    const all = { href: '/tasks', onClick: () => { if (state.openBook) update((s) => ({ ...s, openBook: '' })) } }
    const title = <h2><PageLink {...all}>Today</PageLink></h2>
    const left = leftOver(state.tasks, today).length
    const more = left > 0 && <PageLink key="left" {...all} className="left-count" data-glide><span key={left} data-glide>{left} left over</span></PageLink>
    if (w === 4)
      return (
        <>
          <div className="tiles-head">{title}{more}</div>
          <ul className="tiles">
            {tasks.map((t) => (
              <li key={t.id}>
                <button aria-pressed={!!t.done} aria-label={t.title} onClick={() => toggle(t)}>
                  {t.time && <span data-shown={!t.done}>{clockAt(t.time)}</span>}
                  <Icon path="M5 12.500l4.500 4.500L19 7.500" shown={!!t.done || !t.time} />
                </button>
                <span aria-hidden="true">{t.title}</span>
              </li>
            ))}
            <li><button className="tile-add" aria-label="Add a task" onClick={addTask}><Icon path={PLUS} /></button><span aria-hidden="true">Add</span></li>
          </ul>
        </>
      )
    // What is still open comes first, or finished tasks could take all the room.
    const shown = [...tasks.filter((t) => !t.done), ...tasks.filter((t) => t.done)].slice(0, h === 2 ? 3 : 6)
    return (
      <>
        <div className="plate-head">{title}{more}<button className="quiet widget-add" aria-label="Add a task" onClick={addTask}><Icon path={PLUS} /></button></div>
        {shown.length ? (
          <ul className="tasks">
            {shown.map((t) => (
              <li key={t.id}>
                <label>
                  <input type="checkbox" checked={!!t.done} onChange={() => toggle(t)} />
                  <span className="title">{t.title}</span>
                </label>
                {t.time && <span className="when">{clockAt(t.time)}</span>}
              </li>
            ))}
          </ul>
        ) : <p className="empty">Nothing planned.</p>}
        {tasks.length > shown.length && <PageLink {...all} className="widget-more">{tasks.length - shown.length} more</PageLink>}
      </>
    )
  },
}
