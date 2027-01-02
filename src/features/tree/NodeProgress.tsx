import { useMemo, useState, type ReactNode } from 'react'
import { DOWN, Icon } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import type { Given } from './NodePanel.tsx'
import type { Around } from './SkillCard.tsx'
import { Directions, Far, History, Needs, ProofList, SkillPlan, saidMonth } from './SkillDetails.tsx'
import { KINDS, MEANINGS, historyOf, missingOf, monthsOf, needsOf, percentOf, skillsIn, type Kind, type Skill, type Step } from './rules.ts'

const NAMES = { path: 'Learning path', needs: 'Learn first', proof: 'Proof', ways: 'Directions', skills: 'Skills', levels: 'Skills by level', history: 'History' }
/** The one that is unfolded, or '' for none. */
export type Fold = keyof typeof NAMES | ''
const FOLDS: Record<Kind, (keyof typeof NAMES)[]> = { skill: ['path', 'needs', 'proof', 'history'], set: ['skills', 'history'], branch: ['ways', 'levels', 'history'] }
/** How many skills of a set show at first. */
const SOME = 8

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** How it goes, one part unfolded at a time. A branch is never finished, so it only has counts. */
export function NodeProgress({ tree, skills, here, tasks, files, today, edit, go, toTasks, fold, setFold }: Pick<Given, 'tasks' | 'files' | 'today'> & Pick<Around, 'tree' | 'skills' | 'edit' | 'go'> & { here: Skill; fold: Fold; setFold: (fold: Fold) => void; toTasks: (id: string, step: Step) => void }) {
  const { id, steps = [], proof = [], directions = [] } = here
  const { kind, part } = tree.standing.get(id)!
  const among = useMemo(() => (kind === 'skill' ? [] : skillsIn(tree, id)), [tree, id])
  const events = useMemo(() => (kind === 'skill' ? historyOf(here) : among.flatMap(historyOf).sort((a, b) => b.day.localeCompare(a.day))), [here, among])
  const names = FOLDS[kind]
  const open = fold && !names.includes(fold) ? names[0] : fold
  const needs = needsOf(tree, id)
  const missing = missingOf(tree, id).length

  const parts: Record<keyof typeof NAMES, () => [about: string, what: ReactNode]> = {
    path: () => [steps.length ? `${steps.filter((s) => s.done).length} of ${steps.length}` : '', <SkillPlan {...{ skill: here, tasks, today, edit, toTasks }} />],
    needs: () => [missing ? `${missing} to learn` : needs.length ? 'Learned' : '', <Needs {...{ tree, skills, skill: here, edit, go }} />],
    proof: () => [proof.length ? `${proof.length}` : here.level ? 'None yet' : '', <ProofList {...{ skill: here, files, today, edit }} />],
    ways: () => [directions.length ? `${directions.length}` : '', <Directions {...{ skill: here, today, edit }} />],
    skills: () => [`${among.length}`, <SkillList {...{ tree, among, go }} />],
    levels: () => [`${among.length}`, <LevelCounts among={among} />],
    history: () => [events.length ? saidMonth(monthsOf(events, today)[0]) : '', <History events={events} today={today} each={kind === 'skill'} />],
  }
  return (
    <>
      {kind === 'skill' && steps.length > 0 && <Far key="far" name="Completion" about={`${steps.filter((s) => s.done).length} of ${count(steps.length, 'step')}`} part={part} />}
      {kind === 'set' && among.length > 0 && <Far key="far" name="Average" about={count(among.length, 'skill')} part={part} />}
      {kind !== 'skill' && !among.length && <p key="none" className="skill-hint" data-glide>Skills you add inside this {KINDS[kind][0]} are counted here.</p>}
      {names.filter((name) => among.length || !['skills', 'levels'].includes(name)).map((name) => {
        const [about, what] = parts[name]()
        return (
          <section key={name} data-glide aria-label={NAMES[name]}>
            <button className="skill-fold" aria-expanded={open === name} onClick={() => setFold(open === name ? '' : name)}><span>{NAMES[name]}</span><small key={about} data-glide>{about}</small><Icon path={DOWN} /></button>
            {open === name && <div className="skill-folded" data-glide>{what}</div>}
          </section>
        )
      })}
    </>
  )
}

/** Each skill of a set with how far it is, as it counts in the average. */
function SkillList({ tree, among, go }: Pick<Around, 'tree' | 'go'> & { among: Skill[] }) {
  const [all, showAll] = useState(false)
  return (
    <>
      <Moves when={all} />
      <ul className="skill-courses">
        {(all ? among : among.slice(0, SOME)).map((s) => (
          <li key={s.id} data-glide><button className="skill-row skill-share" onClick={() => go(s.id)}><span>{s.name}</span><b>{percentOf(tree.standing.get(s.id)!.part)}%</b></button></li>
        ))}
      </ul>
      {!all && among.length > SOME && <button className="skill-row skill-more" data-glide onClick={() => showAll(true)}>{among.length - SOME} more</button>}
    </>
  )
}

function LevelCounts({ among }: { among: Skill[] }) {
  return (
    <ul className="skill-events">
      {MEANINGS.map((name, level) => [name, among.filter((s) => s.level === level).length] as const).filter(([, n]) => n).map(([name, n]) => <li key={name} data-glide><span>{name}</span><b key={n} data-glide>{n}</b></li>)}
    </ul>
  )
}
