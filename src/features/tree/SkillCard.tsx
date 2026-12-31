import { useEffect, useRef, useState, type FormEvent } from 'react'
import { BIN, PEN, TileMenu } from '../../ui/TileMenu.tsx'
import { FOLDER, Icon, SEARCH } from '../../ui/icons.tsx'
import { FindSkill } from './FindSkill.tsx'
import { isArchived, type Course } from '../lms/rules.ts'
import { Completion, Directions, Form, History, Needs, NextStep, ProofList, Resources, SkillDetails, Way, saidMonth } from './SkillDetails.tsx'
import type { StoredFile } from '../files/rules.ts'
import { dayText } from '../tasks/TaskParts.tsx'
import type { Task } from '../tasks/rules.ts'
import { DIFFICULTIES, KINDS, MEANINGS, PIPS, addSkill, branchOf, canMove, changeSkill, deleteSkill, deletedSkill, historyOf, kindsFor, kindsIn, levelAt, missingOf, monthsOf, moveSkill, parentOf, pathTo, progressOf, readyIn, setKind, setLevel, stepSkill, toggleCourse, untouchedSince, usualIn, type Kind, type Skill, type Skills, type Step } from './rules.ts'

const LINES = 'M5 7h14M5 12h14M5 17h9'
const STEPS = 'M4 7l1.500 1.500L9 5M4 16l1.500 1.500L9 14M13 7h7M13 16h7'
const SHAPES = 'M12 4a3.500 3.500 0 100 7 3.500 3.500 0 000-7zM4 14h6v6H4zM17 13.500l3.500 3.500-3.500 3.500-3.500-3.500z'
const CAP = 'M12 5L2.500 9.500 12 14l9.500-4.500zM6.500 11.500V16c1.500 1.500 3.500 2.200 5.500 2.200s4-.7 5.500-2.200v-4.500'

/** Without words for it, there is nothing to undo. */
export type EditSkills = (what: string, how: (skills: Skill[]) => Skill[]) => void
/** The parts of the details of a skill. */
const PARTS = { details: 'Plan', needs: 'Learn first', proof: 'Proof', history: 'History' }
const PART = Object.keys(PARTS) as (keyof typeof PARTS)[]
/** What is open on the card: its menu, or one of the forms that menu leads to. */
export type Open = 'menu' | 'find' | 'ready' | keyof typeof PARTS | 'name' | 'note' | 'courses' | 'move' | 'kind' | null
type Props = { tree: Skills; skills: Skill[]; courses: Course[]; tasks: Task[]; files: StoredFile[]; today: string; toTasks: (id: string, step: Step) => void; here?: Skill; open: Open; setOpen: (open: Open) => void; go: (id: string) => void; edit: EditSkills; across: string; down: string }

/** The branch, set or skill being looked at, and the place to add more to it. From the main root it only adds. */
export function SkillCard({ tree, skills, courses, tasks, files, today, toTasks, here, open, setOpen, go, edit, across, down }: Props) {
  /** What gets the focus once the page has changed. */
  const next = useRef('')
  // Not a layout effect, as a menu that has just opened takes the focus in its own effect.
  useEffect(() => {
    if (next.current) document.querySelector<HTMLElement>(next.current)?.focus({ preventScroll: true })
    next.current = ''
  })
  const finding = open === 'find' || open === 'ready'
  const close = () => {
    next.current = finding ? '.skill-find' : '.skill-card .tile-more'
    setOpen(null)
  }
  /** One that was put away is only offered to unlink it. */
  const offered = courses.filter((c) => !isArchived(c) || here?.courses?.includes(c.id))
  const own = here && tree.standing.get(here.id)!
  const idle = own?.kind === 'skill' && untouchedSince(here!, today)
  const about = own ? [KINDS[own.kind][0], ...(own.kind !== 'skill' ? progressOf(own) : here.difficulty ? [DIFFICULTIES[here.difficulty]] : []), ...(idle ? [`Not touched since ${dayText(idle, today)}`] : [])] : []
  /** What it can be. */
  const kinds = here ? kindsFor(tree, here.id) : []
  const linked = here?.courses?.flatMap((id) => courses.find((c) => c.id === id) ?? []) ?? []
  /** Only a skill has more than its level, note and courses, and only a branch has directions. */
  const skill = own?.kind === 'skill' ? here : undefined
  const { steps = [], links = [], proof = [] } = skill ?? {}
  /** Few enough to keep the card small. The rest is in the details. */
  const few = links.slice(0, Math.max(0, 3 - linked.length))
  const branch = own?.kind === 'branch' ? here : undefined
  const { directions = [] } = branch ?? {}
  const part = PART.find((one) => one === open)
  const set = own?.kind === 'set' ? here : undefined
  /** All that happened in a set, the last first. */
  const events = set ? [...branchOf(tree, set.id)].filter((id) => tree.standing.get(id)!.kind === 'skill').flatMap((id) => historyOf(tree.byId.get(id)!)) : []
  const month = events.length ? saidMonth(monthsOf(events, today)[0]) : ''
  const detailed = !!(skill ?? branch) && !!part || !!set && part === 'history'
  const missing = skill ? missingOf(tree, skill.id) : []
  const ready = here && !finding ? [] : readyIn(tree, skills)

  const step = (by: -1 | 1, name: string, icon: string) => {
    const end = stepSkill(skills, here!.id, by) === skills
    return <button aria-label={name} title={name} aria-disabled={end} onClick={() => end || edit(`Moved “${here!.name}”`, (all) => stepSkill(all, here!.id, by))}><Icon path={icon} /></button>
  }
  const remove = ({ id }: Skill) => {
    const group = tree.inside.get(parentOf(tree, id))!
    const at = group.findIndex((s) => s.id === id)
    const beside = parentOf(tree, id) || (group[at + 1] ?? group[at - 1])?.id
    next.current = beside ? `[id="skill-${beside}"]` : '#new-skill'
    setOpen(null)
    edit(deletedSkill(skills, id), (all) => deleteSkill(all, id))
  }

  return (
    <section
      className="skill-card"
      aria-label={here ? here.name : 'Add to the tree'}
      data-across={across}
      data-down={down}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return
        e.stopPropagation() // or it would step out of the skill too
        close()
      }}
    >
      {skills.length > 0 && (
        <header className="tile">
          {here ? <nav aria-label="Way back">
            {/* Deep down, only the start and the nearest steps fit. */}
            {['', ...pathTo(tree, here.id).slice(0, -1)].filter((_, i, all) => i === 0 || i > all.length - 3).map((id) => <button key={id} data-glide className="quiet" onClick={() => go(id)}>{tree.byId.get(id)?.name ?? 'Tree'}</button>)}
          </nav> : <b aria-hidden="true">Tree</b>}
          <button className="quiet skill-find" aria-label="Search the tree" title="Search (/)" aria-expanded={finding} onClick={() => (finding ? close() : setOpen('find'))}><Icon path={SEARCH} /></button>
          {here && <TileMenu name={here.name} open={open === 'menu'} setOpen={(on) => setOpen(on ? 'menu' : null)}>
            <div className="steps">
              {step(-1, 'Move earlier', 'M19 12H5M11 6l-6 6 6 6')}
              {step(1, 'Move later', 'M5 12h14M13 6l6 6-6 6')}
            </div>
            <button onClick={() => setOpen(set ? 'history' : 'details')}><Icon path={STEPS} />{skill ? 'Details' : set ? 'History' : 'Directions'}</button>
            <button onClick={() => setOpen('name')}><Icon path={PEN} />Rename</button>
            <button onClick={() => setOpen('note')}><Icon path={LINES} />Note</button>
            {kinds.length > 1 && <button onClick={() => setOpen('kind')}><Icon path={SHAPES} />Type</button>}
            {offered.length > 0 && <button onClick={() => setOpen('courses')}><Icon path={CAP} />Courses</button>}
            {['', ...tree.byId.keys()].some((to) => canMove(tree, here.id, to)) && <button onClick={() => setOpen('move')}><Icon path={FOLDER} />Move</button>}
            <button onClick={() => remove(here)}><Icon path={BIN} />Delete</button>
          </TileMenu>}
        </header>
      )}
      {finding ? <div key="find" className="skill-body" data-glide><FindSkill key={open} tree={tree} among={skills} label="Search the tree" autoFocus={open === 'find'} title="Ready to start" idle={ready} pick={(id) => {
        next.current = '.skill-find'
        go(id)
      }} /></div> : <div key="body" className="skill-body" data-glide>
        {!here && ready.length > 0 && <button key="ready" className="skill-row" data-glide onClick={() => {
          next.current = '.skill-found button'
          setOpen('ready')
        }}>{ready.length} ready to start</button>}
        {here && (open === 'name' ? (
          <Form key="name" label={`Rename ${here.name}`} close={close} save={(data) => {
            const name = String(data.get('name')).trim()
            if (name && name !== here.name) edit(`Renamed “${name}”`, (all) => changeSkill(all, here.id, { name }))
          }}>
            <input name="name" autoFocus onFocus={(e) => e.target.select()} defaultValue={here.name} maxLength={200} required pattern=".*\S.*" autoComplete="off" aria-label="Name" />
          </Form>
        ) : <h2 key="title"><span key={here.id + here.name} data-glide>{here.name}</span></h2>)}
        {here && (
          <p key={`kind ${here.id} ${about}`} className="skill-kind" data-glide>{about.map((text) => <span key={text}>{text}</span>)}</p>
        )}
        {skill && (
          <div key="level" className="pips" data-glide role="group" aria-label={`Level ${skill.level} of 5`}>
            {steps.length > 0 && <span key="word" data-glide aria-hidden="true">Level</span>}
            {PIPS.map((n) => (
              <button key={n} data-on={n <= skill.level} aria-pressed={n === skill.level} aria-label={`Level ${n}, ${MEANINGS[n]}`} title={n === skill.level ? 'One down' : MEANINGS[n]} onClick={() => edit('', (all) => setLevel(all, skill.id, levelAt(skill.level, n), today))}><i /></button>
            ))}
          </div>
        )}
        {skill && skill.level > 0 && !detailed && (
          <button key="meaning" className="skill-row skill-level" data-glide onClick={() => setOpen('proof')}>
            <span key={skill.level} data-glide>{MEANINGS[skill.level]}</span><small key={proof.length} data-glide>{proof.length ? `${proof.length} proof${proof.length > 1 ? 's' : ''}` : 'No proof yet'}</small>
          </button>
        )}
        {steps.length > 0 && <Completion key="far" steps={steps} part={own!.part} />}
        {detailed && skill && (
          <div key="parts" className="skill-choice" data-glide role="group" aria-label="Details">
            {PART.map((one) => <button key={one} autoFocus={one === part} className="quiet" aria-pressed={one === part} onClick={() => setOpen(one)}>{PARTS[one]}</button>)}
          </div>
        )}
        {detailed && (skill ? part === 'needs' ? <Needs key="needs" {...{ tree, skills, skill, edit, go }} /> : part === 'history' ? <History key="history" events={historyOf(skill)} today={today} each /> : part === 'proof' ? <ProofList key="proof" {...{ skill, files, today, edit }} /> : <SkillDetails key="details" {...{ skill, courses: linked, tasks, today, edit, toTasks }} /> : set ? <History key="history" events={events} today={today} /> : <Directions key="directions" {...{ skill: here!, today, edit }} />)}
        {!detailed && events.length > 0 && <button key="month" className="skill-row" data-glide onClick={() => setOpen('history')}><small>This month</small><span>{month || 'Nothing yet'}</span></button>}
        {!detailed && directions.slice(0, 3).map((one) => (
          <button key={one.id} className="skill-row" data-glide onClick={() => setOpen('details')}><span>{one.name}</span><Way direction={one} today={today} /></button>
        ))}
        {!detailed && directions.length > 3 && <button key="ways" className="skill-row" data-glide onClick={() => setOpen('details')}>{directions.length - 3} more</button>}
        {missing.length > 0 && !detailed && (
          <button key="needs" className="skill-row" data-glide onClick={() => setOpen('needs')}>
            <small>Learn first</small>
            <span>{missing.slice(0, 3).map((s) => s.name).join(', ')}{missing.length > 3 && ` and ${missing.length - 3} more`}</span>
          </button>
        )}
        {steps.length > 0 && !detailed && <NextStep key="next" steps={steps} today={today} open={() => setOpen('details')} />}
        {here && !detailed && (open === 'courses' ? (
          <Form key="courses" label="Courses" close={close}>
            <ul>
              {offered.map((c, i) => (
                <li key={c.id}>
                  <label>
                    <input type="checkbox" autoFocus={!i} checked={!!here.courses?.includes(c.id)} onChange={(e) => edit(`${e.target.checked ? 'Linked' : 'Unlinked'} “${c.title}”`, (all) => toggleCourse(all, here.id, c.id))} />
                    <span>{c.title}</span>
                  </label>
                </li>
              ))}
            </ul>
          </Form>
        ) : linked.length + few.length > 0 && <Resources key="resources" courses={linked} links={few} />)}
        {links.length > few.length && !detailed && <button key="more" className="skill-row" data-glide onClick={() => setOpen('details')}>{links.length - few.length} more</button>}
        {here && !detailed && (open === 'note' ? (
          <Form key="note" label="Note" close={close}>
            {/* Saved as it is typed, like the note on Today. */}
            <textarea rows={5} autoFocus onFocus={(e) => e.target.setSelectionRange(e.target.value.length, e.target.value.length)} value={here.note ?? ''} onChange={(e) => { const note = e.target.value || undefined; edit('', (all) => changeSkill(all, here.id, { note })) }} placeholder="Note" aria-label="Note" />
          </Form>
        ) : here.note && <button key="words" className="skill-note" data-glide title="Edit note" onClick={() => setOpen('note')}>{here.note}</button>)}
        {here && open === 'kind' && (
          <Form key="kind" label={`Type of ${here.name}`} close={close} save={(data) => {
            const kind = data.get('kind') as Kind
            if (kind !== own!.kind) edit(`Made “${here.name}” a ${KINDS[kind][0]}`, (all) => setKind(all, here.id, kind))
          }}>
            <KindChoice kinds={kinds} now={own!.kind} />
          </Form>
        )}
        {here && open === 'move' && (
          <Form key="move" label={`Move ${here.name}`} button="Move" close={close} save={(data) => {
            const to = String(data.get('to'))
            if (to !== (here.parent ?? '')) edit(`Moved “${here.name}” to ${to ? `“${tree.byId.get(to)?.name}”` : 'the top'}`, (all) => moveSkill(all, here.id, to))
          }}>
            {/* A letter chooses here, and is no shortcut. */}
            <select name="to" autoFocus aria-label="Move into" defaultValue={here.parent ?? ''} onKeyDown={(e) => e.key.length === 1 && e.stopPropagation()}>
              <option value="">The top</option>
              {places(tree, here.id).map(([s, depth]) => <option key={s.id} value={s.id}>{'\u2003'.repeat(depth)}{s.name}</option>)}
            </select>
          </Form>
        )}
      </div>}
      {detailed && <button key="done" className="skill-done" data-glide onClick={close}>Done</button>}
      {(!open || open === 'menu') && <AddSkill key="add" to={here} within={own?.kind} add={(names, kind) => {
        const made = names.map((name) => ({ id: crypto.randomUUID(), name, kind, parent: here?.id }))
        edit(`Added ${made.length > 1 ? `${made.length} ${KINDS[kind][1]}` : `“${names[0]}”`}`, (all) => made.reduce(addSkill, all))
      }} />}
    </section>
  )
}

/** Where something can go or is, in the order of the tree, with how deep each is. */
function places(tree: Skills, id: string): [Skill, number][] {
  const found: [Skill, number][] = []
  const left = (tree.inside.get('') ?? []).map((s): [Skill, number] => [s, 0]).reverse()
  for (let at = left.pop(); at; at = left.pop()) {
    const [skill, depth] = at
    if (skill.id !== parentOf(tree, id) && !canMove(tree, id, skill.id)) continue // nothing in it is larger, so that cannot hold it either
    found.push(at)
    left.push(...(tree.inside.get(skill.id) ?? []).map((s): [Skill, number] => [s, depth + 1]).reverse())
  }
  return found
}

/** Each kind with its shape on the tree. Without `set`, the form around it asks what was chosen. */
function KindChoice({ kinds, now, set }: { kinds: Kind[]; now: Kind; set?: (kind: Kind) => void }) {
  return (
    <fieldset className="kinds" data-glide>
      <legend className="sr-only">Type</legend>
      {kinds.map((kind) => (
        <label key={kind}>
          <input type="radio" name="kind" value={kind} {...(set ? { checked: kind === now, onChange: () => set(kind) } : { defaultChecked: kind === now, autoFocus: kind === now })} />
          <i data-kind={kind} /><span>{KINDS[kind][0]}</span>
        </label>
      ))}
    </fieldset>
  )
}

/** A field that stays, to add one after another, or a pasted list with one on each line. `within` is the kind of what it adds to. */
function AddSkill({ within, to, add }: { within?: Kind; to?: Skill; add: (names: string[], kind: Kind) => void }) {
  const [name, setName] = useState('')
  const kinds = kindsIn(within)
  /** What was chosen last, and where. */
  const [last, setLast] = useState<{ at?: string; kind: Kind }>()
  const kind = last && last.at === to?.id && kinds.includes(last.kind) ? last.kind : usualIn(within)
  const what = `New ${KINDS[kind][0]}`
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    add([name.trim()], kind)
    setName('')
  }
  return (
    <form className="add" data-glide onSubmit={submit}>
      {kinds.length > 1 && <KindChoice key={kinds.length} kinds={kinds} now={kind} set={(kind) => setLast({ at: to?.id, kind })} />}
      <input
        id="new-skill"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onPaste={(e) => {
          const names = e.clipboardData.getData('text').split('\n').map((n) => n.trim().slice(0, 200)).filter(Boolean)
          if (names.length < 2) return
          e.preventDefault()
          add(names, kind)
        }}
        maxLength={200}
        autoComplete="off"
        placeholder={what}
        aria-label={to ? `${what} in ${to.name}` : what}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return
          e.stopPropagation()
          setName('')
          e.currentTarget.blur()
        }}
      />
      <button className="quiet">Add</button>
    </form>
  )
}
