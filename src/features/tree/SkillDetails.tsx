import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent, type ReactNode } from 'react'
import { BIN, PEN } from '../../ui/TileMenu.tsx'
import { follow } from '../../ui/followPointer.ts'
import { format } from '../../ui/format.ts'
import { Icon } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { PageLink } from '../../ui/nav.tsx'
import { openable, siteOf } from '../lms/links.ts'
import { countOf, percent, type Course } from '../lms/rules.ts'
import { GRIP, dayText } from '../tasks/TaskParts.tsx'
import { addressOf } from '../tools/rules.ts'
import type { EditSkills } from './SkillCard.tsx'
import { DIFFICULTIES, addTo, changeIn, changeList, changeSkill, dropFrom, isLate, percentOf, putIn, timelineOf, type Resource, type Skill, type Step } from './rules.ts'

const OUT = 'M8 16L17 7M9.500 7H17v7.500'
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
export function SkillDetails({ skill, courses, today, edit }: { skill: Skill; courses: Course[]; today: string; edit: EditSkills }) {
  const { id, steps = [], links = [], start, finish, difficulty } = skill
  /** Whose form is open: the id of a step or a link, or 'plan' or 'link'. */
  const [open, setOpen] = useState('')
  const [asLine, setAsLine] = useState(false)
  const [drag, setDrag] = useState<{ step: string; before: string | null } | null>(null)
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
  const shown = asLine && line.length > 0
  const inOrder = drag ? putIn(steps, drag.step, drag.before) : steps

  const move = (step: string, before: string | null) => edit('', (all) => changeList(all, id, 'steps', (list) => putIn(list, step, before)))
  const hold = (e: PointerEvent<HTMLElement>, step: string) => {
    const list = e.currentTarget.closest('ol')!
    const body = list.closest('.skill-body')!
    let before: string | null = null
    follow(e, NOTHING, { current: '' }, ({ y }) => {
      // As if the held one were not in the list, or the others would jump back and forth under it.
      let top = list.getBoundingClientRect().top
      before = ([...list.children] as HTMLElement[]).find((row) => {
        if (row.inert || row.dataset.id === step) return false
        top += row.offsetHeight
        return y < top - row.offsetHeight / 2
      })?.dataset.id ?? null
      const edge = body.getBoundingClientRect()
      const from = body.scrollTop
      body.scrollTop += y < edge.top + 32 ? -6 : y > edge.bottom - 32 ? 6 : 0
      setDrag((was) => (was?.before === before ? was : { step, before }))
      return body.scrollTop !== from
    }, () => setDrag(null), () => move(step, before))
  }
  const remove = (focus: string, what: string, how: (skills: Skill[]) => Skill[]) => {
    next.current = focus
    setOpen('')
    edit(`Deleted “${what}”`, how)
  }

  const stepForm = (step: Step) => {
    const at = steps.indexOf(step)
    const by = (name: string, icon: string, stuck: boolean, before: string | null) => (
      <button type="button" id={`${name} ${step.id}`} className="quiet" aria-label={name} title={name} aria-disabled={stuck} onClick={() => {
        if (stuck) return
        next.current = `${name} ${step.id}` // it may lose the focus as it moves
        move(step.id, before)
      }}><Icon path={icon} /></button>
    )
    return (
      <Form label={`Edit ${step.name}`} close={close} save={(data) => {
        const fields = { name: textIn(data, 'step'), day: textIn(data, 'day') || undefined }
        edit('', (all) => changeList(all, id, 'steps', (list) => changeIn(list, step.id, fields)))
      }} more={<>
        {by('Move up', 'M12 19V5M6 11l6-6 6 6', at === 0, steps[at - 1]?.id ?? null)}
        {by('Move down', 'M12 5v14M6 13l6 6 6-6', at === steps.length - 1, steps[at + 2]?.id ?? null)}
        <button type="button" className="quiet" aria-label="Delete" title="Delete" onClick={() => remove('new-step', step.name, (all) => changeList(all, id, 'steps', (list) => dropFrom(list, step.id)))}><Icon path={BIN} /></button>
      </>}>
        <input name="step" autoFocus defaultValue={step.name} {...NAME} aria-label="Step" />
        <label className="skill-field"><span>To be done by</span><input name="day" {...DAYS} defaultValue={step.day} /></label>
      </Form>
    )
  }
  const linkForm = (link?: Resource) => (
    <Form key={link?.id ?? 'link'} label={link ? `Edit ${link.name || link.url}` : 'New link'} close={close} save={(data) => {
      const saved = { ...link, id: link?.id ?? crypto.randomUUID(), name: textIn(data, 'called'), url: addressOf(textIn(data, 'url'))! }
      edit('', (all) => changeList(all, id, 'links', (list) => (link ? changeIn(list, link.id, saved) : addTo(list, saved))))
    }} check={({ elements }) => {
      const url = elements.namedItem('url') as HTMLInputElement
      url.setCustomValidity(!url.value.trim() || addressOf(url.value) ? '' : 'Try something like example.com')
    }} more={link && <button type="button" className="quiet" aria-label="Delete" title="Delete" onClick={() => remove('edit-link', link.name || link.url, (all) => changeList(all, id, 'links', (list) => dropFrom(list, link.id)))}><Icon path={BIN} /></button>}>
      <input name="url" autoFocus defaultValue={link?.url} {...NAME} inputMode="url" autoCapitalize="off" spellCheck={false} maxLength={2000} placeholder="example.com" aria-label="Address" />
      <input name="called" defaultValue={link?.name} maxLength={200} autoComplete="off" placeholder="Its name, if you like" aria-label="Name" />
    </Form>
  )
  const changed = links.find((l) => l.id === open)

  return (
    <div className="skill-details" data-glide onKeyDown={(e) => {
      if (e.key !== 'Escape' || !open) return
      e.stopPropagation() // or all of the details would close too
      close()
    }}>
      <Moves when={[open, shown, drag?.step, drag?.before].join()} />
      <section aria-label="Difficulty">
        <h3>Difficulty</h3>
        <div className="skill-choice">
          {(Object.keys(DIFFICULTIES) as (keyof typeof DIFFICULTIES)[]).map((one, i) => (
            <button key={one} autoFocus={!i} className="quiet" aria-pressed={one === difficulty} onClick={() => edit('', (all) => changeSkill(all, id, { difficulty: one === difficulty ? undefined : one }))}>{DIFFICULTIES[one]}</button>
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
          <div key="steps" className="skill-steps" data-glide>
            <ol>
              {inOrder.map((step) => (
                <li key={step.id} data-id={step.id} data-glide data-held={drag?.step === step.id}>
                  {/* Room is left at the end for one more small button. */}
                  <div className="skill-step">
                    <span className="skill-grip" aria-hidden="true" onPointerDown={(e) => hold(e, step.id)}><Icon path={GRIP} /></span>
                    <input type="checkbox" checked={!!step.done} aria-label={step.name} onChange={() => edit('', (all) => changeList(all, id, 'steps', (list) => changeIn(list, step.id, { done: step.done ? undefined : today })))} />
                    <button id={`edit-${step.id}`} className="skill-row" data-done={!!step.done} aria-expanded={open === step.id} aria-description="Edit" onClick={() => (open === step.id ? close() : setOpen(step.id))}>
                      <span key={step.name} data-glide>{step.name}</span>
                      {step.day && <small key={byDay(step, today)} data-glide data-late={isLate(step, today)}>{byDay(step, today)}</small>}
                    </button>
                  </div>
                  {open === step.id && stepForm(step)}
                </li>
              ))}
            </ol>
            <AddStep add={(name) => {
              const step = { id: crypto.randomUUID(), name }
              edit('', (all) => changeList(all, id, 'steps', (list) => addTo(list, step)))
            }} />
          </div>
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
function AddStep({ add }: { add: (name: string) => void }) {
  const [name, setName] = useState('')
  return (
    <form className="add" data-glide onSubmit={(e: FormEvent) => {
      e.preventDefault()
      if (!name.trim()) return
      add(name.trim())
      setName('')
    }}>
      <input id="new-step" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} autoComplete="off" placeholder="New step" aria-label="New step" onKeyDown={(e) => {
        if (e.key !== 'Escape' || !name) return
        e.stopPropagation()
        setName('')
      }} />
      <button className="quiet">Add</button>
    </form>
  )
}
