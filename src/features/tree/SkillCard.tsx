import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { BIN, PEN, TileMenu } from '../../ui/TileMenu.tsx'
import { FOLDER, Icon } from '../../ui/icons.tsx'
import { PageLink } from '../../ui/nav.tsx'
import { countOf, isArchived, percent, type Course } from '../lms/rules.ts'
import { KINDS, PIPS, addSkill, branchOf, changeSkill, deleteSkill, deletedSkill, kindAt, levelAt, moveSkill, parentOf, pathTo, progressOf, stepSkill, toggleCourse, type Skill, type Skills } from './rules.ts'

const LINES = 'M5 7h14M5 12h14M5 17h9'
const CAP = 'M12 5L2.500 9.500 12 14l9.500-4.500zM6.500 11.500V16c1.500 1.500 3.500 2.200 5.500 2.200s4-.7 5.500-2.200v-4.500'

/** Without words for it, there is nothing to undo. */
export type EditSkills = (what: string, how: (skills: Skill[]) => Skill[]) => void
/** What is open on the card: its menu, or one of the forms that menu leads to. */
export type Open = 'menu' | 'name' | 'note' | 'courses' | 'move' | null
type Props = { tree: Skills; skills: Skill[]; courses: Course[]; here?: Skill; open: Open; setOpen: (open: Open) => void; go: (id: string) => void; edit: EditSkills; across: string; down: string }

/** The branch, set or skill being looked at, and the place to add more to it. From the main root it only adds. */
export function SkillCard({ tree, skills, courses, here, open, setOpen, go, edit, across, down }: Props) {
  /** What gets the focus once the page has changed. */
  const next = useRef('')
  // Not a layout effect, as a menu that has just opened takes the focus in its own effect.
  useEffect(() => {
    if (next.current) document.querySelector<HTMLElement>(next.current)?.focus({ preventScroll: true })
    next.current = ''
  })
  const close = () => {
    next.current = '.skill-card .tile-more'
    setOpen(null)
  }
  /** One that was put away is only offered to unlink it. */
  const offered = courses.filter((c) => !isArchived(c) || here?.courses?.includes(c.id))
  const own = here && tree.standing.get(here.id)!
  const about = own ? [KINDS[own.kind][0], ...(own.kind === 'skill' ? [] : progressOf(own))] : []
  /** What is added here. */
  const kind = KINDS[kindAt(here ? pathTo(tree, here.id).length : 0)][0]
  const linked = here?.courses?.flatMap((id) => courses.find((c) => c.id === id) ?? []) ?? []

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
      aria-label={here ? here.name : `New ${kind}`}
      data-across={across}
      data-down={down}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return
        e.stopPropagation() // or it would step out of the skill too
        close()
      }}
    >
      {here && (
        <header className="tile">
          <nav aria-label="Way back">
            {/* Deep down, only the start and the nearest steps fit. */}
            {['', ...pathTo(tree, here.id).slice(0, -1)].filter((_, i, all) => i === 0 || i > all.length - 3).map((id) => <button key={id} data-glide className="quiet" onClick={() => go(id)}>{tree.byId.get(id)?.name ?? 'Tree'}</button>)}
          </nav>
          <TileMenu name={here.name} open={open === 'menu'} setOpen={(on) => setOpen(on ? 'menu' : null)}>
            <div className="steps">
              {step(-1, 'Move earlier', 'M19 12H5M11 6l-6 6 6 6')}
              {step(1, 'Move later', 'M5 12h14M13 6l6 6-6 6')}
            </div>
            <button onClick={() => setOpen('name')}><Icon path={PEN} />Rename</button>
            <button onClick={() => setOpen('note')}><Icon path={LINES} />Note</button>
            {offered.length > 0 && <button onClick={() => setOpen('courses')}><Icon path={CAP} />Courses</button>}
            {skills.length > branchOf(tree, here.id).size || here.parent ? <button onClick={() => setOpen('move')}><Icon path={FOLDER} />Move</button> : null}
            <button onClick={() => remove(here)}><Icon path={BIN} />Delete</button>
          </TileMenu>
        </header>
      )}
      <div className="skill-body">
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
        {own?.kind === 'skill' && here && (
          <div key="level" className="pips" data-glide role="group" aria-label={`Level ${here.level} of 5`}>
            {PIPS.map((n) => (
              <button key={n} data-on={n <= here.level} aria-pressed={n === here.level} aria-label={`Level ${n}`} title={n === here.level ? 'One down' : `Level ${n}`} onClick={() => edit('', (all) => changeSkill(all, here.id, { level: levelAt(here.level, n) }))}><i /></button>
            ))}
          </div>
        )}
        {here && (open === 'courses' ? (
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
        ) : linked.length > 0 && (
          <ul key="linked" className="skill-courses" data-glide aria-label="Courses">
            {linked.map((c) => {
              const { done, all } = countOf([c])
              return <li key={c.id} data-glide><PageLink href={`/lms#${c.id}`}><span>{c.title}</span><b>{percent(done, all)}%</b></PageLink></li>
            })}
          </ul>
        ))}
        {here && (open === 'note' ? (
          <Form key="note" label="Note" close={close}>
            {/* Saved as it is typed, like the note on Today. */}
            <textarea rows={5} autoFocus onFocus={(e) => e.target.setSelectionRange(e.target.value.length, e.target.value.length)} value={here.note ?? ''} onChange={(e) => { const note = e.target.value || undefined; edit('', (all) => changeSkill(all, here.id, { note })) }} placeholder="Note" aria-label="Note" />
          </Form>
        ) : here.note && <button key="words" className="skill-note" data-glide title="Edit note" onClick={() => setOpen('note')}>{here.note}</button>)}
        {here && open === 'move' && (
          <Form key="move" label={`Move ${here.name}`} button="Move" close={close} save={(data) => {
            const to = String(data.get('to'))
            if (to !== (here.parent ?? '')) edit(`Moved “${here.name}” to ${to ? `“${tree.byId.get(to)?.name}”` : 'the top'}`, (all) => moveSkill(all, here.id, to))
          }}>
            {/* A letter chooses here, and is no shortcut. */}
            <select name="to" autoFocus aria-label="Move into" defaultValue={here.parent ?? ''} onKeyDown={(e) => e.key.length === 1 && e.stopPropagation()}>
              <option value="">The top{own!.kind === 'branch' ? '' : ', as a branch'}</option>
              {places(tree, here.id).map(([s, depth]) => <option key={s.id} value={s.id}>{'\u2003'.repeat(depth)}{s.name}{kindAt(depth + 1) === own!.kind ? '' : `, as a ${KINDS[kindAt(depth + 1)][0]}`}</option>)}
            </select>
          </Form>
        )}
      </div>
      {(!open || open === 'menu') && <AddSkill key="add" kind={kind} to={here} add={(name) => {
        const id = crypto.randomUUID()
        edit(`Added “${name}”`, (all) => addSkill(all, { id, name, parent: here?.id }))
      }} />}
    </section>
  )
}

/** Where a skill can go, in the order of the tree, with how deep each is. */
function places(tree: Skills, id: string): [Skill, number][] {
  const found: [Skill, number][] = []
  const left = (tree.inside.get('') ?? []).map((s): [Skill, number] => [s, 0]).reverse()
  for (let at = left.pop(); at; at = left.pop()) {
    const [skill, depth] = at
    if (skill.id === id) continue
    found.push(at)
    left.push(...(tree.inside.get(skill.id) ?? []).map((s): [Skill, number] => [s, depth + 1]).reverse())
  }
  return found
}

/** Without `save`, everything in it is saved as it is changed. */
function Form({ label, save, close, button = 'Save', children }: { label: string; save?: (data: FormData) => void; close: () => void; button?: string; children: ReactNode }) {
  return (
    <form className="skill-form" data-glide aria-label={label} onSubmit={(e) => {
      e.preventDefault()
      save?.(new FormData(e.currentTarget))
      close()
    }}>
      {children}
      <div className="skill-form-end">
        {save && <button type="button" className="quiet" onClick={close}>Cancel</button>}
        <button>{save ? button : 'Done'}</button>
      </div>
    </form>
  )
}

/** A field that stays, to add one after another. */
function AddSkill({ kind, to, add }: { kind: string; to?: Skill; add: (name: string) => void }) {
  const [name, setName] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    add(name.trim())
    setName('')
  }
  return (
    <form className="add" data-glide onSubmit={submit}>
      <input
        id="new-skill"
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={200}
        autoComplete="off"
        placeholder={`New ${kind}`}
        aria-label={to ? `New ${kind} in ${to.name}` : `New ${kind}`}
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
