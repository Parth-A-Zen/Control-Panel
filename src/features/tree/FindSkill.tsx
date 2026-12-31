import { useState } from 'react'
import { Icon, SEARCH } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { KINDS, findSkills, pathTo, type Skill, type Skills } from './rules.ts'

/** What something is and where, such as "skill in Tech, Programming". */
const whereIs = (tree: Skills, s: Skill) => [KINDS[tree.standing.get(s.id)!.kind][0], ...(s.parent ? [`in ${pathTo(tree, s.parent).map((id) => tree.byId.get(id)!.name).join(', ')}`] : [])].join(' ')

/** Finds one of `among` by its name or note. Before anything is typed it can show others, under a `title`. */
export function FindSkill({ tree, among, label, pick, autoFocus, title, idle = [] }: { tree: Skills; among: Skill[]; label: string; pick: (id: string) => void; autoFocus?: boolean; title?: string; idle?: Skill[] }) {
  const [words, setWords] = useState('')
  const looking = !!words.trim()
  const found = looking ? findSkills(among, words) : idle
  // shortcut: the first 30 only, as nobody reads further. Upgrade when that hides something.
  const shown = found.slice(0, 30)
  const choose = (id: string) => {
    setWords('')
    pick(id)
  }
  return (
    <search onKeyDown={(e) => {
      if (e.key !== 'Escape' || !words) return
      e.stopPropagation()
      setWords('')
    }}>
      <Moves when={words} />
      <form className="find" onSubmit={(e) => {
        e.preventDefault()
        if (looking && found[0]) choose(found[0].id)
      }}>
        <Icon path={SEARCH} />
        <input id="find-skill" autoFocus={autoFocus} type="search" value={words} onChange={(e) => setWords(e.target.value)} placeholder={label} aria-label={label} />
      </form>
      {!looking && title && shown.length > 0 && <h3 key="title" data-glide>{title}</h3>}
      <ul className="skill-found">
        {shown.map((s) => (
          <li key={s.id} data-glide>
            <button className="skill-row" onClick={() => choose(s.id)}>
              <i data-kind={tree.standing.get(s.id)!.kind} /><span>{s.name}</span>
              <small>{whereIs(tree, s)}</small>
            </button>
          </li>
        ))}
      </ul>
      <p className="skill-kind" role="status">{found.length > shown.length ? `The first ${shown.length} of ${found.length}` : looking && (found.length ? `${found.length} found` : 'Nothing found')}</p>
    </search>
  )
}
