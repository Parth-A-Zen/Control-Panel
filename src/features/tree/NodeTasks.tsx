import { useCallback, useMemo, useState, type FormEvent } from 'react'
import { clockAt } from '../../ui/format.ts'
import { CLOSE, DOWN, Icon } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { PageLink } from '../../ui/nav.tsx'
import { dayText, repeatText, toggleText } from '../tasks/TaskParts.tsx'
import { readCapture } from '../tasks/capture.ts'
import { askForNotices } from '../tasks/notify.ts'
import { NO_FILTER, findTasks, isLeftOver, type Task } from '../tasks/rules.ts'
import type { Given } from './NodePanel.tsx'
import { Pick as PickOne } from './Pick.tsx'
import type { EditSkills } from './SkillCard.tsx'
import { addNodeTask, linkTask, tasksIn, tickTask, unlinkTask, type Skill, type Skills } from './rules.ts'

/** How many closed tasks, and how many of those further in, show at first. */
const [CLOSED, INSIDE] = [20, 5]
const whenOf = ({ day, time, repeat }: Partial<Task>, today: string) => [day && dayText(day, today), time && clockAt(time), repeat && repeatText(repeat)].filter(Boolean).join(', ')

/** The tasks of a branch, set or skill. They are those of Tasks, and only which ones belong here is kept in the tree. */
export function NodeTasks({ tree, here: { id }, tasks, books, today, change, edit }: Pick<Given, 'tasks' | 'books' | 'today' | 'change'> & { tree: Skills; here: Skill; edit: EditSkills }) {
  const { open, closed, inside } = useMemo(() => tasksIn(tree, tasks, id, today), [tree, tasks, id, today])
  const [linking, setLinking] = useState(false)
  const [unfolded, unfold] = useState(false)
  const [all, showAll] = useState(false)
  const find = useCallback((words: string) => {
    const own = new Set(open)
    return findTasks(tasks.filter((t) => !t.done && !own.has(t)), { ...NO_FILTER, words }, today).map((t) => ({ id: t.id, name: t.title, about: whenOf(t, today) }))
  }, [tasks, open, today])

  const row = (task: Task, skill?: Skill) => {
    const late = isLeftOver(task, today)
    const when = task.done ? (task.cancelled ? 'Cancelled' : dayText(task.done, today)) : whenOf(task, today)
    return (
      <li key={task.id} data-glide>
        <input type="checkbox" checked={!!task.done} aria-label={task.title} onChange={() => change(toggleText(task, tasks, today), (s) => tickTask(s, task.id, today))} />
        <PageLink className="skill-row" href={`/tasks#${task.id}`} title="Open in Tasks">
          <span>{task.title}</span>
          {(skill || when) && <small>{skill?.name}{skill && when && ', '}{when && <span data-late={late}>{late && 'Late, '}{when}</span>}</small>}
        </PageLink>
        {!skill && <button className="quiet" aria-label={`Unlink ${task.title}`} title="Unlink" onClick={() => edit(`Unlinked “${task.title}”`, (all) => unlinkTask(all, id, task.id))}><Icon path={CLOSE} /></button>}
      </li>
    )
  }
  return (
    <>
      <Moves when={[linking, unfolded, all].join()} />
      <AddTask key="add" books={books} today={today} add={({ pieces, ...task }) => {
        const added = crypto.randomUUID()
        if (task.remind !== undefined) askForNotices(() => {})
        change(`Added “${task.title}”`, (s) => addNodeTask(s, id, task, added, today))
      }} />
      {open.length > 0 && <ul key="open" className="skill-tasks" data-glide aria-label="Open">{open.map((t) => row(t))}</ul>}
      {!open.length && !closed.length && !inside.length && <p key="none" className="skill-hint" data-glide>What is the first thing to do?</p>}
      {linking ? (
        <PickOne key="link" label="Find a task" find={find} close={() => setLinking(false)} pick={(task, title) => edit(`Linked “${title}”`, (all) => linkTask(all, id, task))} />
      ) : tasks.some((t) => !t.done) && <button key="find" className="skill-row skill-more" data-glide onClick={() => setLinking(true)}>Link a task you have</button>}
      {closed.length > 0 && (
        <section key="closed" data-glide aria-label="Done">
          <button className="skill-fold" aria-expanded={unfolded} onClick={() => unfold(!unfolded)}><span>Done</span><small>{closed.length}</small><Icon path={DOWN} /></button>
          {/* shortcut: the last 20 only, as the rest is in Tasks. Upgrade when someone looks for more here. */}
          {unfolded && <ul className="skill-tasks" data-glide>{closed.slice(0, CLOSED).map((t) => row(t))}</ul>}
        </section>
      )}
      {inside.length > 0 && (
        <section key="inside" className="skill-inside" data-glide aria-label="Further in">
          <h3>Further in</h3>
          <ul className="skill-tasks">{(all ? inside : inside.slice(0, INSIDE)).map(({ task, skill }) => row(task, skill))}</ul>
          {!all && inside.length > INSIDE && <button className="skill-row skill-more" data-glide onClick={() => showAll(true)}>{inside.length - INSIDE} more</button>}
        </section>
      )}
    </>
  )
}

/** Plain words, as in the field that N opens. What was understood shows below it. */
function AddTask({ books, today, add }: Pick<Given, 'books' | 'today'> & { add: (task: ReturnType<typeof readCapture>) => void }) {
  const [text, setText] = useState('')
  const read = useMemo(() => readCapture(text, new Date(), books), [text, books])
  const when = whenOf(read, today)
  return (
    <div data-glide>
      <Moves when={when} />
      <form className="add" onSubmit={(e: FormEvent) => {
        e.preventDefault()
        if (!read.title) return
        add(read)
        setText('')
      }}>
        <input id="new-task" value={text} onChange={(e) => setText(e.target.value)} maxLength={200} autoComplete="off" placeholder="Practise tomorrow 5pm" aria-label="New task" onKeyDown={(e) => {
          if (e.key !== 'Escape' || !text) return
          e.stopPropagation()
          setText('')
        }} />
        <button className="quiet">Add</button>
      </form>
      {when && <p key={when} className="skill-hint skill-heard" data-glide role="status">{when}</p>}
    </div>
  )
}
