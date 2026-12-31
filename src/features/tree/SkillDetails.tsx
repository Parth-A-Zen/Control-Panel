import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent, type ReactNode } from 'react'
import { BIN, PEN } from '../../ui/TileMenu.tsx'
import { follow } from '../../ui/followPointer.ts'
import { format } from '../../ui/format.ts'
import { CLOSE, Icon, PLUS } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { PAGES, PageLink } from '../../ui/nav.tsx'
import { download } from '../../storage/fileStore.ts'
import { Preview } from '../files/Preview.tsx'
import { sortItems, type StoredFile } from '../files/rules.ts'
import { openable, siteOf } from '../lms/links.ts'
import { countOf, percent, type Course } from '../lms/rules.ts'
import { GRIP, dayText } from '../tasks/TaskParts.tsx'
import type { Task } from '../tasks/rules.ts'
import { addressOf } from '../tools/rules.ts'
import { FindSkill } from './FindSkill.tsx'
import type { EditSkills } from './SkillCard.tsx'
import { DIFFICULTIES, MEANINGS, addTo, canNeed, changeIn, changeList, changeSkill, dropFrom, isLate, isLearned, monthsOf, needsOf, percentOf, putIn, timelineOf, toggleNeed, wayOn, linesOf, filled, type Direction, type Event, type Month, type Proof, type Resource, type Skill, type Skills, type Step } from './rules.ts'

const OUT = 'M8 16L17 7M9.500 7H17v7.500'
const TASK = PAGES.find((p) => p.path === '/tasks')!.icon
const NOTHING = { current: null }
const DAYS = { type: 'date', min: '2000-01-01', max: '2999-12-31' }
const NAME = { maxLength: 200, required: true, pattern: '.*\\S.*', autoComplete: 'off' }
const textIn = (data: FormData, name: string) => String(data.get(name) ?? '').trim()
const byDay = (step: Step, today: string) => (isLate(step, today) ? `Late, ${dayText(step.day!, today)}` : dayText(step.day!, today))

/** How much of its path is done. */
export function Completion({ steps, part }: { steps: Step[]; part: number }) {
  return (
    <p className="skill-far" data-glide>
      <span>Completion</span> <small>{steps.filter((s) => s.done).length} of {steps.length} {steps.length === 1 ? 'step' : 'steps'}</small> <b>{percentOf(part)}%</b>
      <i aria-hidden="true" style={{ '--part': part } as CSSProperties} />
    </p>
  )
}

/** The courses and the skill's own links. `more` goes after a link. */
export function Resources({ links, courses, more }: { links: Resource[]; courses: Course[]; more?: (link: Resource) => ReactNode }) {
  return (
    <ul className="skill-courses" data-glide aria-label="Resources">
      {courses.map((c) => {
        const { done, all } = countOf([c])
        return <li key={c.id} data-glide><PageLink href={`/lms#${c.id}`}><span>{c.title}</span><b>{percent(done, all)}%</b></PageLink></li>
      })}
      {links.map((link) => {
        const url = openable(link)
        return (
          <li key={link.id} data-glide>
            {url ? <a href={url} target="_blank" rel="noopener noreferrer"><span>{link.name || siteOf(url)}<span className="sr-only">, opens a new tab</span></span><Icon path={OUT} /></a> : <p>{link.name || link.url}</p>}
            {more?.(link)}
          </li>
        )
      })}
    </ul>
  )
}

/** The next step to take. It opens the details. */
export function NextStep({ steps, today, open }: { steps: Step[]; today: string; open: () => void }) {
  const step = steps.find((s) => !s.done)
  return step && (
    <button className="skill-row" data-glide onClick={open}>
      <small>Next</small>
      <span key={step.id + step.name} data-glide>{step.name}</span>
      {step.day && <small key={step.id + step.day} data-glide data-late={isLate(step, today)}>{byDay(step, today)}</small>}
    </button>
  )
}

/** All that a skill can have beside its name, level and note, to be changed in one place. */
export function SkillDetails({ skill, courses, tasks, today, edit, toTasks }: { skill: Skill; courses: Course[]; tasks: Task[]; today: string; edit: EditSkills; toTasks: (id: string, step: Step) => void }) {
  const { id, steps = [], links = [], start, finish, difficulty } = skill
  /** Whose form is open: the id of a link, or 'plan' or 'link'. */
  const [open, setOpen] = useState('')
  const [asLine, setAsLine] = useState(false)
  /** The id of what gets the focus once the page has changed. */
  const next = useRef('')
  useEffect(() => {
    if (next.current) document.getElementById(next.current)?.focus({ preventScroll: true })
    next.current = ''
  })
  const close = () => {
    next.current = `edit-${open}`
    setOpen('')
  }
  const line = timelineOf(skill, today)
  const inTasks = new Set(tasks.map((t) => t.id))
  const shown = asLine && line.length > 0

  const linkForm = (link?: Resource) => (
    <LinkForm key={link?.id ?? 'link'} link={link} close={close} save={(fields) => {
      const saved = { ...link, id: link?.id ?? crypto.randomUUID(), ...fields }
      edit('', (all) => changeList(all, id, 'links', (list) => (link ? changeIn(list, link.id, saved) : addTo(list, saved))))
    }} remove={link && (() => {
      next.current = 'edit-link'
      setOpen('')
      edit(`Deleted “${link.name || link.url}”`, (all) => changeList(all, id, 'links', (list) => dropFrom(list, link.id)))
    })} />
  )
  const changed = links.find((l) => l.id === open)

  return (
    <div className="skill-details" data-glide onKeyDown={(e) => {
      if (e.key !== 'Escape' || !open) return
      e.stopPropagation() // or all of the details would close too
      close()
    }}>
      <Moves when={[open, shown].join()} />
      <section aria-label="Difficulty">
        <h3>Difficulty</h3>
        <div className="skill-choice">
          {(Object.keys(DIFFICULTIES) as (keyof typeof DIFFICULTIES)[]).map((one) => (
            <button key={one} className="quiet" aria-pressed={one === difficulty} onClick={() => edit('', (all) => changeSkill(all, id, { difficulty: one === difficulty ? undefined : one }))}>{DIFFICULTIES[one]}</button>
          ))}
        </div>
      </section>

      <section aria-label="Learning path" data-glide>
        <h3>Learning path</h3>
        {line.length > 0 && (
          <div key="views" className="skill-choice" data-glide>
            <button className="quiet" aria-pressed={!shown} onClick={() => setAsLine(false)}>Steps</button>
            <button className="quiet" aria-pressed={shown} onClick={() => { setOpen(''); setAsLine(true) }}>Timeline</button>
          </div>
        )}
        {shown ? (
          <ol key="line" className="skill-line" data-glide aria-label="Timeline">
            {line.map(({ what, day, step, gap }) => {
              const late = step ? isLate(step, today) : what === 'finish' && day < today && steps.some((s) => !s.done)
              return (
                <li key={step?.id ?? what} data-glide data-what={what} data-done={!!step?.done} style={{ '--gap': gap } as CSSProperties}>
                  <i aria-hidden="true" />
                  <span>{step?.name ?? what}{step?.done && <span className="sr-only">, done</span>}</span>
                  <small data-late={late}>{late && 'Late, '}{what === 'today' ? format(day, { weekday: 'short', day: 'numeric', month: 'short' }) : dayText(day, today)}</small>
                </li>
              )
            })}
          </ol>
        ) : (
          <PathList key="steps" what="step" list={steps} today={today} change={(how, what = '') => edit(what, (all) => changeList(all, id, 'steps', how))} inTasks={inTasks} toTasks={(step) => toTasks(id, step)} />
        )}
        {open === 'plan' ? (
          <Form key="plan" label="Start and finish" close={close} check={({ elements }) => {
            const [from, to] = ['start', 'finish'].map((name) => elements.namedItem(name) as HTMLInputElement)
            to.setCustomValidity(from.value && to.value && to.value < from.value ? 'This is before the start' : '')
          }} save={(data) => {
            const plan = { start: textIn(data, 'start') || undefined, finish: textIn(data, 'finish') || undefined }
            edit('', (all) => changeSkill(all, id, plan))
          }}>
            <div className="skill-two">
              <label className="skill-field"><span>Start</span><input name="start" autoFocus {...DAYS} defaultValue={start} /></label>
              <label className="skill-field"><span>Finish</span><input name="finish" {...DAYS} defaultValue={finish} /></label>
            </div>
          </Form>
        ) : (
          <button key="dates" id="edit-plan" className="skill-row" data-glide onClick={() => setOpen('plan')}>
            <span>{start || finish ? [start && `Start ${dayText(start, today)}`, finish && `finish ${dayText(finish, today)}`].filter(Boolean).join(', ') : 'Start and finish'}</span>
          </button>
        )}
      </section>

      <section aria-label="Resources" data-glide>
        <h3>Resources</h3>
        {courses.length + links.length > 0 && (
          <Resources courses={courses} links={links.filter((l) => l !== changed)} more={(link) => <button id={`edit-${link.id}`} className="quiet" aria-label={`Edit ${link.name || link.url}`} title="Edit" onClick={() => setOpen(link.id)}><Icon path={PEN} /></button>} />
        )}
        {open === 'link' || changed ? linkForm(changed) : <button key="add" id="edit-link" className="skill-row" data-glide onClick={() => setOpen('link')}>Add a link</button>}
      </section>
    </div>
  )
}

function LinkForm({ link, save, remove, close }: { link?: { name: string; url?: string }; save: (fields: { name: string; url: string }) => void; remove?: () => void; close: () => void }) {
  return (
    <Form label={link ? `Edit ${link.name || link.url}` : 'New link'} close={close} save={(data) => save({ name: textIn(data, 'called'), url: addressOf(textIn(data, 'url'))! })} check={({ elements }) => {
      const url = elements.namedItem('url') as HTMLInputElement
      url.setCustomValidity(!url.value.trim() || addressOf(url.value) ? '' : 'Try something like example.com')
    }} more={remove && <button type="button" className="quiet" aria-label="Delete" title="Delete" onClick={remove}><Icon path={BIN} /></button>}>
      <input name="url" autoFocus defaultValue={link?.url} {...NAME} inputMode="url" autoCapitalize="off" spellCheck={false} maxLength={2000} placeholder="example.com" aria-label="Address" />
      <input name="called" defaultValue={link?.name} maxLength={200} autoComplete="off" placeholder="Its name, if you like" aria-label="Name" />
    </Form>
  )
}

/** What shows that a skill is learned: links, and files from Files, which are only ever read here. */
export function ProofList({ skill: { id, proof = [] }, files, today, edit }: { skill: Skill; files: StoredFile[]; today: string; edit: EditSkills }) {
  /** Whose form is open: the id of one, or 'link' or 'file'. */
  const [open, setOpen] = useState('')
  const [preview, setPreview] = useState('')
  const next = useRef('')
  useEffect(() => {
    if (next.current) document.getElementById(next.current)?.focus({ preventScroll: true })
    next.current = ''
  })
  const close = () => {
    next.current = `edit-${open}`
    setOpen('')
  }
  const fileOf = (one: Proof) => files.find((f) => f.id === one.file)
  const nameOf = (one: Proof) => one.name || fileOf(one)?.name || (one.url && siteOf(openable({ name: '', url: one.url }) ?? 'https://unknown')) || 'Untitled'
  const save = (one: Proof | undefined, fields: Partial<Proof> & { name: string }) => {
    const added = { id: crypto.randomUUID(), day: today, ...fields }
    edit(one ? '' : 'Added proof', (all) => changeList(all, id, 'proof', (list) => (one ? changeIn(list, one.id, fields) : addTo(list, added))))
  }
  const remove = (one: Proof) => () => {
    next.current = 'edit-link'
    setOpen('')
    edit(`Deleted “${nameOf(one)}”`, (all) => changeList(all, id, 'proof', (list) => dropFrom(list, one.id)))
  }
  const formOf = (one?: Proof) => (one ? one.url : open === 'link') ? <LinkForm key={open} link={one} close={close} save={(fields) => save(one, fields)} remove={one && remove(one)} /> : (
    <Form key={open} label={one ? `Edit ${nameOf(one)}` : 'New file'} close={close} save={(data) => {
      const file = one ? one.file : textIn(data, 'file')
      save(one, { name: textIn(data, 'called') || files.find((f) => f.id === file)?.name || one?.name || '', ...(!one && { file }) })
    }} more={one && <button type="button" className="quiet" aria-label="Delete" title="Delete" onClick={remove(one)}><Icon path={BIN} /></button>}>
      {/* A letter chooses here, and is no shortcut. */}
      {!one && <select name="file" autoFocus aria-label="File" onKeyDown={(e) => e.key.length === 1 && e.stopPropagation()}>{sortItems(files, { by: 'day', down: true }).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>}
      <input name="called" autoFocus={!!one} defaultValue={one?.name} maxLength={200} autoComplete="off" placeholder="Its name, if you like" aria-label="Name" />
    </Form>
  )
  const added = (one: Proof) => one.day && <small>Added {dayText(one.day, today).replace(/^(Today|Yesterday)/, (word) => word.toLowerCase())}</small>
  return (
    <section className="skill-details" data-glide aria-label="Proof" onKeyDown={(e) => {
      if (e.key !== 'Escape' || !open) return
      e.stopPropagation() // or all of the details would close too
      close()
    }}>
      <Moves when={open} />
      <ul className="skill-courses skill-proof">
        {proof.map((one) => {
          const [url, file] = [one.url && openable({ name: '', url: one.url }), fileOf(one)]
          return open === one.id ? <li key="form" data-glide>{formOf(one)}</li> : (
            <li key={one.id} data-glide>
              {url ? <a href={url} target="_blank" rel="noopener noreferrer"><span>{nameOf(one)}<span className="sr-only">, opens a new tab</span>{added(one)}</span><Icon path={OUT} /></a>
                : file ? <button className="skill-row" onClick={() => setPreview(file.id)}><span>{nameOf(one)}</span>{added(one)}</button>
                  : <p><span>{nameOf(one)}{one.file && <small>No longer in Files</small>}{added(one)}</span></p>}
              <button id={`edit-${one.id}`} className="quiet" aria-label={`Edit ${nameOf(one)}`} title="Edit" onClick={() => setOpen(one.id)}><Icon path={PEN} /></button>
            </li>
          )
        })}
      </ul>
      {open === 'link' || open === 'file' ? formOf() : (
        <div key="add" className="skill-choice" data-glide>
          <button id="edit-link" className="quiet" onClick={() => setOpen('link')}>Add a link</button>
          {files.length > 0 && <button id="edit-file" className="quiet" onClick={() => setOpen('file')}>Add a file</button>}
        </div>
      )}
      <Preview file={files.find((f) => f.id === preview) ?? null} close={() => setPreview('')} save={(file) => void download(file)} />
    </section>
  )
}

const some = (n: number, one: string) => (n ? [`${n} ${one}${n === 1 ? '' : 's'}`] : [])
/** What happened in a month, in words. */
export const saidMonth = ({ levels, steps, proof }: Month) => [...(levels < 0 ? [`${-levels} down`] : some(levels, 'level')), ...some(steps, 'step'), ...some(proof, 'proof')].join(', ')
/** Growth by month, with a line as long as how much was done. For one skill also each thing. */
export function History({ events, today, each }: { events: Event[]; today: string; each?: boolean }) {
  const months = monthsOf(events, today)
  const much = (m: Month) => Math.max(0, m.levels) + m.steps + m.proof
  const most = Math.max(1, ...months.map(much))
  // shortcut: the last 50 only, which is years for most. Upgrade when someone looks for more.
  const shown = events.slice(0, 50)
  return (
    <section className="skill-details" data-glide aria-label="History">
      {events.length ? (
        <ul className="skill-months" aria-label="By month">
          {months.map((m) => (
            <li key={m.month} data-glide>
              <span>{format(`${m.month}-01`, { month: 'short', ...(m.month.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) })}</span>
              <i aria-hidden="true" style={{ '--part': much(m) / most } as CSSProperties} />
              <small>{saidMonth(m) || 'Nothing'}</small>
            </li>
          ))}
        </ul>
      ) : <p className="skill-hint">Levels, steps and proof show up here from now on.</p>}
      {each && shown.length > 0 && (
        <ul className="skill-events" aria-label="Day by day">
          {shown.map((e) => (
            <li key={`${e.day} ${e.step?.id ?? e.proof?.id ?? 'level'}`} data-glide>
              <span>{e.step ? e.step.name : e.proof ? `Proof: ${e.proof.name || e.proof.url}` : `Level ${e.to}, ${MEANINGS[e.to!].toLowerCase()}`}</span>
              <small>{dayText(e.day, today)}</small>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** What to learn before a skill, found by name. */
export function Needs({ tree, skills, skill: { id, name }, edit, go }: { tree: Skills; skills: Skill[]; skill: Skill; edit: EditSkills; go: (id: string) => void }) {
  const needs = needsOf(tree, id)
  const toggle = (other: Skill, what: string) => {
    document.getElementById('find-skill')!.focus({ preventScroll: true })
    edit(what, (all) => toggleNeed(all, id, other.id))
  }
  return (
    <section className="skill-details" data-glide aria-label="Learn first">
      {needs.length > 0 && (
        <ul key="needs" className="skill-needs" data-glide>
          {needs.map((s) => (
            <li key={s.id} data-glide>
              <button className="skill-row" onClick={() => go(s.id)}>
                <i data-kind="skill" data-hollow={!isLearned(s)} /><span>{s.name}</span>
                <small>{isLearned(s) ? 'Learned' : 'Not learned yet'}{s.steps ? `, ${percentOf(tree.standing.get(s.id)!.part)}%` : s.level > 0 && `, level ${s.level}`}</small>
              </button>
              <button className="quiet" aria-label={`Do not learn ${s.name} first`} title="Remove" onClick={() => toggle(s, `“${name}” no longer needs “${s.name}”`)}><Icon path={CLOSE} /></button>
            </li>
          ))}
        </ul>
      )}
      <FindSkill key="find" tree={tree} among={skills.filter((s) => canNeed(tree, id, s.id))} label="Add a skill to learn first" pick={(other) => toggle(tree.byId.get(other)!, `“${name}” now needs “${tree.byId.get(other)!.name}”`)} />
      <p className="skill-hint">Learned means level 3 or 100% complete.</p>
    </section>
  )
}

/** The directions of a branch, one line for each on the same days. The one that is open has its milestones under it. */
export function Directions({ skill: { id, directions = [] }, today, edit }: { skill: Skill; today: string; edit: EditSkills }) {
  const [open, setOpen] = useState('')
  const days = linesOf(directions, today)
  useEffect(() => document.querySelector<HTMLElement>('.skill-details .skill-row, #new-direction')?.focus({ preventScroll: true }), [])
  return (
    <section className="skill-details" data-glide aria-label="Directions">
      <Moves when={open} />
      <PathList what="direction" list={directions} today={today} change={(how, what = '') => edit(what, (all) => changeList(all, id, 'directions', how))}
        open={open} setOpen={setOpen}
        about={(one) => <Way direction={one} today={today} line={days && { today: days.today, marks: days.lines[directions.findIndex((d) => d.id === one.id)] }} />}
        inside={(one) => <PathList what="milestone" list={one.steps ?? []} today={today} change={(how, what = '') => edit(what, (all) => changeList(all, id, 'directions', (list) => {
          const { steps = [] } = list.find((d) => d.id === one.id) ?? {}
          return changeIn(list, one.id, { steps: filled(how(steps)) })
        }))} />}
      />
    </section>
  )
}

/** What was reached last and what is next, with its line when there is one. The line goes on past the last day, as there is no end. */
export function Way({ direction, today, line }: { direction: Direction; today: string; line?: { today: number; marks: { step: Step; at: number }[] } }) {
  const { reached, next } = wayOn(direction)
  const at = (share: number) => ({ '--at': share }) as CSSProperties
  return (
    <>
      {line && line.marks.length > 0 && (
        <span className="skill-way" aria-hidden="true">
          <b style={at(line.today)} />
          {line.marks.map(({ step, at: share }) => <i key={step.id} data-done={!!step.done} style={at(share)} />)}
        </span>
      )}
      {reached && <small>Reached: {reached.name}</small>}
      {next && <small>Next: {next.name}{next.day && <span data-late={isLate(next, today)}>, {isLate(next, today) ? `late, ${dayText(next.day, today)}` : dayText(next.day, today)}</span>}</small>}
    </>
  )
}

type ListProps<T> = {
  what: 'step' | 'milestone' | 'direction'
  list: T[]
  today: string
  change: (how: (list: T[]) => T[], what?: string) => void
  /** Where each one opens to show what is in it, instead of its form, which then has a button. */
  inside?: (one: T) => ReactNode
  about?: (one: T) => ReactNode
  open?: string
  setOpen?: (id: string) => void
  /** The ids of all tasks, for steps that can be added to them. */
  inTasks?: Set<string>
  toTasks?: (step: Step) => void
}
/** Steps, milestones or directions: add, rename, move and delete, and for the first two a tick and a day. */
function PathList<T extends Step | Direction>({ what, list, today, change, inside, about, open = '', setOpen, inTasks, toTasks }: ListProps<T>) {
  /** Whose form is open. */
  const [form, setForm] = useState('')
  const [drag, setDrag] = useState<{ id: string; before: string | null } | null>(null)
  const next = useRef('')
  useEffect(() => {
    if (next.current) document.getElementById(next.current)?.focus({ preventScroll: true })
    next.current = ''
  })
  const close = () => {
    next.current = `edit-${form}`
    setForm('')
  }
  const hold = (e: PointerEvent<HTMLElement>, id: string) => {
    const rows = e.currentTarget.closest('ol')!
    const body = rows.closest('.skill-body')!
    let before: string | null = null
    follow(e, NOTHING, { current: '' }, ({ y }) => {
      // As if the held one were not in the list, or the others would jump back and forth under it.
      let top = rows.getBoundingClientRect().top
      before = ([...rows.children] as HTMLElement[]).find((row) => {
        if (row.inert || row.dataset.id === id) return false
        top += row.offsetHeight
        return y < top - row.offsetHeight / 2
      })?.dataset.id ?? null
      const edge = body.getBoundingClientRect()
      const from = body.scrollTop
      body.scrollTop += y < edge.top + 32 ? -6 : y > edge.bottom - 32 ? 6 : 0
      setDrag((was) => (was?.before === before ? was : { id, before }))
      return body.scrollTop !== from
    }, () => setDrag(null), () => change((all) => putIn(all, id, before)))
  }
  const formOf = (one: T) => {
    const at = list.indexOf(one)
    const by = (name: string, icon: string, stuck: boolean, before: string | null) => (
      <button type="button" id={`${name} ${one.id}`} className="quiet" aria-label={name} title={name} aria-disabled={stuck} onClick={() => {
        if (stuck) return
        next.current = `${name} ${one.id}` // it may lose the focus as it moves
        change((all) => putIn(all, one.id, before))
      }}><Icon path={icon} /></button>
    )
    return (
      <Form label={`Edit ${one.name}`} close={close} save={(data) => {
        const fields = { name: textIn(data, 'step'), ...(!inside && { day: textIn(data, 'day') || undefined }) } as Partial<T>
        change((all) => changeIn(all, one.id, fields))
      }} more={<>
        {by('Move up', 'M12 19V5M6 11l6-6 6 6', at === 0, list[at - 1]?.id ?? null)}
        {by('Move down', 'M12 5v14M6 13l6 6 6-6', at === list.length - 1, list[at + 2]?.id ?? null)}
        <button type="button" className="quiet" aria-label="Delete" title="Delete" onClick={() => {
          next.current = `new-${what}`
          setForm('')
          change((all) => dropFrom(all, one.id), `Deleted “${one.name}”`)
        }}><Icon path={BIN} /></button>
      </>}>
        <input name="step" autoFocus defaultValue={one.name} {...NAME} aria-label="Name" />
        {!inside && <label className="skill-field"><span>{what === 'step' ? 'To be done by' : 'Planned for'}</span><input name="day" {...DAYS} defaultValue={(one as Step).day} /></label>}
      </Form>
    )
  }
  return (
    <div className="skill-steps" data-glide onKeyDown={(e) => {
      if (e.key !== 'Escape' || !form) return
      e.stopPropagation() // or all of the details would close too
      close()
    }}>
      <Moves when={[form, drag?.id, drag?.before].join()} />
      <ol>
        {(drag ? putIn(list, drag.id, drag.before) : list).map((one) => {
          const step = inside ? undefined : (one as Step)
          const linked = !!step?.task && !!inTasks?.has(step.task)
          const edits = { id: `edit-${one.id}`, 'aria-expanded': form === one.id, onClick: () => (form === one.id ? close() : setForm(one.id)) }
          return (
            <li key={one.id} data-id={one.id} data-glide data-held={drag?.id === one.id}>
              <div className="skill-step">
                <span className="skill-grip" aria-hidden="true" onPointerDown={(e) => hold(e, one.id)}><Icon path={GRIP} /></span>
                {step && <input type="checkbox" checked={!!step.done} aria-label={what === 'step' ? step.name : `Reached ${step.name}`} onChange={() => change((all) => changeIn(all, one.id, { done: step.done ? undefined : today } as unknown as Partial<T>), linked ? `${step.done ? 'Reopened' : 'Finished'} “${step.name}”` : '')} />}
                <button className="skill-row" data-done={!!step?.done} {...(step ? { ...edits, 'aria-description': 'Edit' } : { 'aria-expanded': open === one.id, onClick: () => setOpen!(open === one.id ? '' : one.id) })}>
                  <span key={one.name} data-glide>{one.name}</span>
                  {step?.day && (what === 'step' || !step.done) && <small key={byDay(step, today)} data-glide data-late={isLate(step, today)}>{byDay(step, today)}</small>}
                  {what === 'milestone' && typeof step?.done === 'string' && <small key="reached" data-glide>Reached {dayText(step.done, today)}</small>}
                  {about?.(one)}
                </button>
                {inside && <button className="quiet" aria-label={`Edit ${one.name}`} title="Edit" {...edits}><Icon path={PEN} /></button>}
                {linked ? <PageLink key="open" id={`task-${one.id}`} className="skill-task" href={`/tasks#${step!.task}`} aria-label={`Open ${one.name} in Tasks`} title="Open in Tasks"><Icon path={TASK} /></PageLink>
                  : toTasks && !step!.done && <button key="add" id={`task-${one.id}`} className="quiet" aria-label={`Add ${one.name} to Tasks`} title="Add to Tasks" onClick={() => {
                    next.current = `task-${one.id}`
                    toTasks(step!)
                  }}><Icon path={PLUS} /></button>}
              </div>
              {form === one.id && formOf(one)}
              {open === one.id && inside?.(one)}
            </li>
          )
        })}
      </ol>
      <AddOne what={what} add={(name) => {
        const id = crypto.randomUUID()
        change((all) => addTo(all, { id, name } as T))
      }} />
    </div>
  )
}

/** Without `save`, everything in it is saved as it is changed. `check` looks at what is typed, and `more` goes at its foot. */
export function Form({ label, save, check, close, button = 'Save', more, children }: { label: string; save?: (data: FormData) => void; check?: (form: HTMLFormElement) => void; close: () => void; button?: string; more?: ReactNode; children: ReactNode }) {
  return (
    <form className="skill-form" data-glide aria-label={label} onInput={(e) => check?.(e.currentTarget)} onSubmit={(e) => {
      e.preventDefault()
      save?.(new FormData(e.currentTarget))
      close()
    }}>
      {children}
      <div className="skill-form-end">
        {more && <div>{more}</div>}
        {save && <button type="button" className="quiet" onClick={close}>Cancel</button>}
        <button>{save ? button : 'Done'}</button>
      </div>
    </form>
  )
}

/** Stays, to add one after another. */
function AddOne({ what, add }: { what: string; add: (name: string) => void }) {
  const [name, setName] = useState('')
  return (
    <form className="add" data-glide onSubmit={(e: FormEvent) => {
      e.preventDefault()
      if (!name.trim()) return
      add(name.trim())
      setName('')
    }}>
      <input id={`new-${what}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={200} autoComplete="off" placeholder={`New ${what}`} aria-label={`New ${what}`} onKeyDown={(e) => {
        if (e.key !== 'Escape' || !name) return
        e.stopPropagation()
        setName('')
      }} />
      <button className="quiet">Add</button>
    </form>
  )
}
