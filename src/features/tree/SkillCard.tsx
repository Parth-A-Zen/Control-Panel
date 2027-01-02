import { useState, type FormEvent } from 'react'
import { Icon, SEARCH } from '../../ui/icons.tsx'
import { FindSkill } from './FindSkill.tsx'
import { KINDS, addSkill, kindsIn, readyIn, usualIn, type Kind, type Skill, type Skills } from './rules.ts'

/** Without words for it, there is nothing to undo. */
export type EditSkills = (what: string, how: (skills: Skill[]) => Skill[]) => void
/** What is open: the menu, the search, or one of the forms. */
export type Open = 'menu' | 'find' | 'ready' | 'name' | 'move' | 'kind' | 'add' | null
/** `next` is the selector of what gets the focus once the page has changed. */
export type Around = { tree: Skills; skills: Skill[]; open: Open; setOpen: (open: Open) => void; next: (selector: string) => void; go: (id: string) => void; edit: EditSkills }

/** At the start of the tree: a place to add to it, to search it, and to see what is ready to start. */
export function SkillCard({ tree, skills, open, setOpen, next, go, edit, across, down }: Around & { across: string; down: string }) {
  const ready = readyIn(tree, skills)
  const close = () => {
    next('.skill-find')
    setOpen(null)
  }
  return (
    <section
      className="skill-card"
      aria-label="Add to the tree"
      data-across={across}
      data-down={down}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return
        e.stopPropagation()
        close()
      }}
    >
      {skills.length > 0 && (
        <header className="tile" data-glide>
          <b data-glide aria-hidden="true">Tree</b>
          <button className="quiet skill-find" data-glide aria-label="Search the tree" title="Search (/)" aria-expanded={!!open} onClick={() => (open ? close() : setOpen('find'))}><Icon path={SEARCH} /></button>
        </header>
      )}
      {open ? <div key="find" className="skill-body" data-glide><FindSkill key={open} tree={tree} among={skills} label="Search the tree" autoFocus={open === 'find'} title="Ready to start" idle={ready} pick={(id) => {
        next('.skill-find')
        go(id)
      }} /></div> : ready.length > 0 && <div key="body" className="skill-body" data-glide>
        <button className="skill-row" data-glide onClick={() => {
          next('.skill-found button')
          setOpen('ready')
        }}>{ready.length} ready to start</button>
      </div>}
      {!open && <AddSkill key="add" add={(name, kind) => {
        const id = crypto.randomUUID()
        edit(`Added “${name}”`, (all) => addSkill(all, { id, name, kind }))
      }} />}
    </section>
  )
}

/** Each kind with its shape on the tree. Without `set`, the form around it asks what was chosen. */
export function KindChoice({ kinds, now, set }: { kinds: Kind[]; now: Kind; set?: (kind: Kind) => void }) {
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

/** A field that stays, to add one after another. `within` is the kind of what it adds to. */
export function AddSkill({ within, to, add, autoFocus }: { within?: Kind; to?: Skill; autoFocus?: boolean; add: (name: string, kind: Kind) => void }) {
  const [name, setName] = useState('')
  const kinds = kindsIn(within)
  /** What was chosen last, and where. */
  const [last, setLast] = useState<{ at?: string; kind: Kind }>()
  const kind = last && last.at === to?.id && kinds.includes(last.kind) ? last.kind : usualIn(within)
  const what = `New ${KINDS[kind][0]}`
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    add(name.trim(), kind)
    setName('')
  }
  return (
    <form className="add" data-glide onSubmit={submit}>
      {kinds.length > 1 && <KindChoice key={kinds.length} kinds={kinds} now={kind} set={(kind) => setLast({ at: to?.id, kind })} />}
      <input
        id="new-skill"
        autoFocus={autoFocus}
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={200}
        autoComplete="off"
        placeholder={what}
        aria-label={to ? `${what} in ${to.name}` : what}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return
          if (!name) return e.currentTarget.blur()
          e.stopPropagation()
          setName('')
        }}
      />
      <button className="quiet">Add</button>
    </form>
  )
}
