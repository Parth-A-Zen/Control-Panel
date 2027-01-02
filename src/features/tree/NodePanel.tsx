import { useEffect, useRef, useState } from 'react'
import type { State } from '../../core/state.ts'
import { addFiles } from '../../storage/sync.ts'
import { BIN, PEN, TileMenu } from '../../ui/TileMenu.tsx'
import { FOLDER, Icon, PLUS, SEARCH } from '../../ui/icons.tsx'
import { whyNot } from '../files/Files.tsx'
import { addItems, typeOf, type StoredFile } from '../files/rules.ts'
import type { Course } from '../lms/rules.ts'
import { dayText } from '../tasks/TaskParts.tsx'
import type { Task } from '../tasks/rules.ts'
import { FindSkill } from './FindSkill.tsx'
import { NodeMaterial } from './NodeMaterial.tsx'
import { NodeProgress, type Fold } from './NodeProgress.tsx'
import { NodeTasks } from './NodeTasks.tsx'
import { AddSkill, KindChoice, type Around } from './SkillCard.tsx'
import { Form } from './SkillDetails.tsx'
import { DIFFICULTIES, KINDS, MEANINGS, PIPS, addSkill, canMove, changeSkill, deleteSkill, deletedSkill, editSkills, kindsFor, levelAt, missingOf, moveSkill, parentOf, pathTo, percentOf, progressOf, setKind, setLevel, stepSkill, toggleId, untouchedSince, type Kind, type Skill, type Skills, type Step } from './rules.ts'

const SHAPES = 'M12 4a3.500 3.500 0 100 7 3.500 3.500 0 000-7zM4 14h6v6H4zM17 13.500l3.500 3.500-3.500 3.500-3.500-3.500z'
const TABS = { tasks: 'Tasks', material: 'Material', progress: 'Progress' }
/** How the panel is looked at, which stays the same from one to the next. `big` is only for a narrow window. */
export type Look = { tab: keyof typeof TABS; fold: Fold; big: boolean }

type Edit = (state: State) => State
/** What the tree gets from the app and passes on. */
export type Given = {
  courses: Course[]
  tasks: Task[]
  books: State['books']
  files: StoredFile[]
  today: string
  /** Makes a change and offers to undo it. */
  change: (what: string, change: Edit) => void
  /** For what finishes by itself, such as a file that is now stored. */
  arrive: (change: Edit) => Promise<void>
  /** Shows a problem at the top of the page. */
  tell: (problem: string) => void
}
type Props = Around & Given & { here: Skill; look: Look; setLook: (look: Look) => void; toTasks: (id: string, step: Step) => void }

/** All about the branch, set or skill being looked at: what it is above, and its tasks, material and progress below. */
export function NodePanel({ tree, skills, here, open, setOpen, next, go, edit, look, setLook, toTasks, ...given }: Props) {
  const { courses, tasks, books, files, today, change, arrive, tell } = given
  const { id, name } = here
  const own = tree.standing.get(id)!
  const skill = own.kind === 'skill' ? here : undefined
  const finding = open === 'find'
  const close = () => {
    next(finding ? '.skill-find' : open === 'add' ? '.skill-plus' : '.skill-panel .tile-more')
    setOpen(null)
  }
  const idle = skill && untouchedSince(skill, today)
  const about = [KINDS[own.kind][0], ...(!skill ? progressOf(own) : [
    ...(skill.difficulty ? [DIFFICULTIES[skill.difficulty]] : []),
    ...(skill.steps ? [`${percentOf(own.part)}% complete`] : []),
    ...(idle ? [`Not touched since ${dayText(idle, today)}`] : []),
  ])]
  const missing = skill ? missingOf(tree, id) : []

  const remove = () => {
    const group = tree.inside.get(parentOf(tree, id))!
    const at = group.indexOf(here)
    const beside = parentOf(tree, id) || (group[at + 1] ?? group[at - 1])?.id
    next(beside ? `[id="skill-${beside}"]` : '#new-skill')
    setOpen(null)
    edit(deletedSkill(skills, id), (all) => deleteSkill(all, id))
  }

  /** How many files are on their way into Files. */
  const [coming, setComing] = useState(0)
  /** New files are kept in Files like any other, and then linked. */
  const add = async (all: File[]) => {
    if (!all.length) return
    setLook({ ...look, tab: 'material' })
    setComing((n) => n + all.length)
    const [stored, failed]: [StoredFile[], [string, unknown][]] = [[], []]
    await addFiles(all.map((file) => ({ file, entry: { id: crypto.randomUUID(), name: file.name, type: typeOf(file.name), size: file.size, day: today, folder: '' } })), (ready) => {
      stored.push(...ready)
      return arrive((s) => addItems(s, ready))
    }, (entry, error) => void failed.push([entry.name, error]))
    setComing((n) => n - all.length)
    if (stored.length) change(stored.length > 1 ? `Added ${stored.length} files` : `Added “${stored[0].name}”`, (s) => editSkills(s, (list) => stored.reduce((list, file) => toggleId(list, id, 'files', file.id), list), today))
    if (failed.length) tell(`“${failed[0][0]}”${failed.length > 1 ? ` and ${failed.length - 1} more` : ''} not added. ${await whyNot(failed[0][1])}`)
  }
  const over = useDrop(add)

  return (
    <section
      className="skill-card skill-panel"
      aria-label={name}
      data-big={look.big}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return
        e.stopPropagation() // or it would step out of this one too
        close()
      }}
    >
      <SizeHandle big={look.big} set={(big) => setLook({ ...look, big })} />
      <header className="tile" data-glide>
        <nav data-glide aria-label="Way back">
          {/* Deep down, only the start and the nearest steps fit. */}
          {['', ...pathTo(tree, id).slice(0, -1)].filter((_, i, all) => i === 0 || i > all.length - 3).map((up) => <button key={up} data-glide className="quiet" onClick={() => go(up)}>{tree.byId.get(up)?.name ?? 'Tree'}</button>)}
        </nav>
        <button className="quiet skill-plus" data-glide aria-label={`Add inside ${name}`} title="Add inside" aria-expanded={open === 'add'} onClick={() => (open === 'add' ? close() : setOpen('add'))}><Icon path={PLUS} /></button>
        <button className="quiet skill-find" data-glide aria-label="Search the tree" title="Search (/)" aria-expanded={finding} onClick={() => (finding ? close() : setOpen('find'))}><Icon path={SEARCH} /></button>
        <TileMenu name={name} open={open === 'menu'} setOpen={(on) => setOpen(on ? 'menu' : null)}>
          {open === 'menu' && <Menu {...{ tree, skills, here, edit, setOpen, remove }} />}
        </TileMenu>
      </header>
      {finding ? <div key="find" className="skill-body" data-glide><FindSkill tree={tree} among={skills} label="Search the tree" autoFocus pick={(id) => {
        next('.skill-find')
        go(id)
      }} /></div> : <>
        <div key="top" className="skill-top" data-glide>
          {open === 'name' ? (
            <Form key="name" label={`Rename ${name}`} close={close} save={(data) => {
              const next = String(data.get('name')).trim()
              if (next && next !== name) edit(`Renamed “${next}”`, (all) => changeSkill(all, id, { name: next }))
            }}>
              <input name="name" autoFocus onFocus={(e) => e.target.select()} defaultValue={name} maxLength={200} required pattern=".*\S.*" autoComplete="off" aria-label="Name" />
            </Form>
          ) : <h2 key="title" data-glide><span key={id + name} data-glide>{name}</span></h2>}
          <p key={`kind ${id} ${about}`} className="skill-kind" data-glide>{about.map((text) => <span key={text}>{text}</span>)}</p>
          {skill && (
            <div key="level" className="pips" data-glide role="group" aria-label={`Level ${skill.level} of 5`}>
              {PIPS.map((n) => (
                <button key={n} data-on={n <= skill.level} aria-pressed={n === skill.level} aria-label={`Level ${n}, ${MEANINGS[n]}`} title={n === skill.level ? 'One down' : MEANINGS[n]} onClick={() => edit('', (all) => setLevel(all, id, levelAt(skill.level, n), today))}><i /></button>
              ))}
              <small key={`meaning ${skill.level}`} data-glide>{MEANINGS[skill.level]}</small>
            </div>
          )}
          {missing.length > 0 && (
            <button key="needs" className="skill-row" data-glide onClick={() => setLook({ ...look, tab: 'progress', fold: 'needs' })}>
              <small>Learn first</small>
              <span>{missing.slice(0, 3).map((s) => s.name).join(', ')}{missing.length > 3 && ` and ${missing.length - 3} more`}</span>
            </button>
          )}
          {open === 'kind' && (
            <Form key="kind" label={`Type of ${name}`} close={close} save={(data) => {
              const kind = data.get('kind') as Kind
              if (kind !== own.kind) edit(`Made “${name}” a ${KINDS[kind][0]}`, (all) => setKind(all, id, kind))
            }}>
              <KindChoice kinds={kindsFor(tree, id)} now={own.kind} />
            </Form>
          )}
          {open === 'move' && (
            <Form key="move" label={`Move ${name}`} button="Move" close={close} save={(data) => {
              const to = String(data.get('to'))
              if (to !== (here.parent ?? '')) edit(`Moved “${name}” to ${to ? `“${tree.byId.get(to)?.name}”` : 'the top'}`, (all) => moveSkill(all, id, to))
            }}>
              {/* A letter chooses here, and is no shortcut. */}
              <select name="to" autoFocus aria-label="Move into" defaultValue={here.parent ?? ''} onKeyDown={(e) => e.key.length === 1 && e.stopPropagation()}>
                <option value="">The top</option>
                {places(tree, id).map(([s, depth]) => <option key={s.id} value={s.id}>{'\u2003'.repeat(depth)}{s.name}</option>)}
              </select>
            </Form>
          )}
          {open === 'add' && <AddSkill key="add" to={here} within={own.kind} autoFocus add={(name, kind) => {
            const added = crypto.randomUUID()
            edit(`Added “${name}”`, (all) => addSkill(all, { id: added, name, kind, parent: id }))
          }} />}
        </div>
        <div key="tabs" className="skill-tabs" data-glide role="group" aria-label="Parts">
          {(Object.keys(TABS) as Look['tab'][]).map((tab) => <button key={tab} className="quiet" aria-pressed={tab === look.tab} onClick={() => setLook({ ...look, tab })}>{TABS[tab]}</button>)}
        </div>
        {/* Each starts at its top. */}
        <div key={`${id} ${look.tab}`} className="skill-body" data-glide>
          {look.tab === 'tasks' ? <NodeTasks {...{ tree, here, tasks, books, today, change, edit }} />
            : look.tab === 'material' ? <NodeMaterial {...{ here, courses, files, today, edit, tell, add, coming }} />
              : <NodeProgress {...{ tree, skills, here, tasks, files, today, edit, go, toTasks }} fold={look.fold} setFold={(fold) => setLook({ ...look, fold })} />}
        </div>
      </>}
      <div className="skill-drop" data-shown={over} aria-hidden="true"><span>Drop to save in {name}</span></div>
    </section>
  )
}

/** In a narrow window the panel can be made larger and smaller, with a click or by pulling it. */
function SizeHandle({ big, set }: { big: boolean; set: (big: boolean) => void }) {
  const from = useRef(0)
  return (
    <button
      className="skill-size"
      aria-label={big ? 'Make smaller' : 'Make larger'}
      aria-expanded={big}
      onPointerDown={(e) => {
        from.current = e.clientY
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onClick={(e) => {
        const by = e.detail ? e.clientY - from.current : 0
        set(Math.abs(by) > 20 ? by < 0 : !big)
      }}
    ><i /></button>
  )
}

/** Files can be dropped anywhere on the page. Gives back whether some are held over it. */
function useDrop(add: (files: File[]) => void) {
  const [over, setOver] = useState(false)
  const latest = useRef(add)
  latest.current = add
  useEffect(() => {
    const quit = new AbortController()
    const on = (type: 'dragover' | 'dragleave' | 'drop', what: (e: DragEvent) => void) => addEventListener(type, (e) => e.dataTransfer?.types.includes('Files') && what(e), { signal: quit.signal })
    on('dragover', (e) => {
      e.preventDefault()
      e.dataTransfer!.dropEffect = 'copy'
      setOver(true)
    })
    on('dragleave', (e) => e.relatedTarget || setOver(false))
    on('drop', (e) => {
      e.preventDefault()
      setOver(false)
      latest.current([...e.dataTransfer!.files])
    })
    return () => quit.abort()
  }, [])
  return over
}

/** Apart, so that what can be done is only worked out while it is open. */
function Menu({ tree, skills, here, edit, setOpen, remove }: Pick<Props, 'tree' | 'skills' | 'here' | 'edit' | 'setOpen'> & { remove: () => void }) {
  const { id, name } = here
  const step = (by: -1 | 1, label: string, icon: string) => {
    const end = stepSkill(skills, id, by) === skills
    return <button aria-label={label} title={label} aria-disabled={end} onClick={() => end || edit(`Moved “${name}”`, (all) => stepSkill(all, id, by))}><Icon path={icon} /></button>
  }
  return (
    <>
      <div className="steps">
        {step(-1, 'Move earlier', 'M19 12H5M11 6l-6 6 6 6')}
        {step(1, 'Move later', 'M5 12h14M13 6l6 6-6 6')}
      </div>
      <button onClick={() => setOpen('name')}><Icon path={PEN} />Rename</button>
      {kindsFor(tree, id).length > 1 && <button onClick={() => setOpen('kind')}><Icon path={SHAPES} />Type</button>}
      {['', ...tree.byId.keys()].some((to) => canMove(tree, id, to)) && <button onClick={() => setOpen('move')}><Icon path={FOLDER} />Move</button>}
      <button onClick={remove}><Icon path={BIN} />Delete</button>
    </>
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
