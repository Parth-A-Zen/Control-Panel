import { clean, idOf, listOf, numberOf, percent, textOf } from '../lms/rules.ts'
import { withInside } from '../tasks/rules.ts'
import { swap } from '../tools/rules.ts'

export const LEAVES = ['none', 'few', 'many'] as const
export const GROWTHS = ['still', 'quick', 'slow'] as const
export const ORIGINS = ['top-left', 'top', 'top-right', 'left', 'right', 'bottom-left', 'bottom', 'bottom-right'] as const

/** How the tree looks, and how it grows when opened. */
export type TreeData = {
  leaves: (typeof LEAVES)[number]
  growth: (typeof GROWTHS)[number]
  origin: (typeof ORIGINS)[number]
}

/** Where on the screen the tree starts, from 0 to 1 across and down. */
export const originAt = (origin: TreeData['origin']) => ({
  x: origin.endsWith('left') ? 0 : origin.endsWith('right') ? 1 : 0.5,
  y: origin.startsWith('top') ? 0 : origin.startsWith('bottom') ? 1 : 0.5,
})

/** The levels a skill can have, after 0 for not started. */
export const PIPS = [1, 2, 3, 4, 5]
export type Skill = {
  id: string
  /** The skill it is in. Not there at the top. */
  parent?: string
  name: string
  /** Only a skill shows its own. One left from before on a branch or a set stays, for when that is a skill again. */
  level: number
  note?: string
  /** The ids of courses in the LMS. One that was deleted there stays, as it can come back with an undo. */
  courses?: string[]
}
/** In order, for those with the same parent. Not there until the first skill, so that data without it stays the same. */
export type SkillData = { skills?: Skill[] }

/** What something is follows from its place, so it is not saved: a branch at the top, a set of skills in a branch, and skills from there on. */
export type Kind = 'branch' | 'set' | 'skill'
export const KINDS: Record<Kind, [one: string, more: string]> = { branch: ['branch', 'branches'], set: ['skill set', 'skill sets'], skill: ['skill', 'skills'] }
/** What is so many steps from the top. */
export const kindAt = (steps: number): Kind => (['branch', 'set'] as const)[steps] ?? 'skill'
/** `count` is how many skills it has, with itself if it is one. `part` is how far it is, from 0 to 1: its own level, or the average of all the skills in a set. A branch is never finished, so it has none. */
export type Standing = { kind: Kind; count: number; levels: number; part: number }

/** The skills by id, those in each by its id, and how far each is. '' has those at the top. */
export type Skills = { byId: Map<string, Skill>; inside: Map<string, Skill[]>; standing: Map<string, Standing> }
export function treeOf(skills: Skill[]): Skills {
  const inside = new Map<string, Skill[]>()
  for (const s of skills) {
    const group = inside.get(s.parent ?? '')
    if (group) group.push(s)
    else inside.set(s.parent ?? '', [s])
  }
  // From the top down to know what each is, and back up to add the skills together.
  const standing = new Map<string, Standing>()
  const order = (inside.get('') ?? []).map((s) => ({ s, steps: 0 }))
  for (const { s, steps } of order) {
    const kind = kindAt(steps)
    standing.set(s.id, { kind, count: +(kind === 'skill'), levels: kind === 'skill' ? s.level : 0, part: kind === 'skill' ? s.level / 5 : 0 })
    for (const child of inside.get(s.id) ?? []) order.push({ s: child, steps: steps + 1 })
  }
  for (const { s } of order.reverse()) {
    const own = standing.get(s.id)!
    if (own.kind === 'set' && own.count) own.part = own.levels / (own.count * 5)
    const up = standing.get(s.parent ?? '')
    if (!up) continue
    up.count += own.count
    up.levels += own.levels
  }
  return { byId: new Map(skills.map((s) => [s.id, s])), inside, standing }
}
/** How many skills something has, such as "12 skills", and for a set how far they are, such as "43%". Nothing without any. */
export const progressOf = ({ kind, count, levels }: Standing) => (count ? [`${count} ${KINDS.skill[+(count > 1)]}`, ...(kind === 'set' ? [`${percent(levels, count * 5)}%`] : [])] : [])
/** What something is and how far, in words. */
export function saidOf(tree: Skills, id: string): string {
  const own = tree.standing.get(id)!
  const { level } = tree.byId.get(id)!
  return [KINDS[own.kind][0], ...(own.kind === 'skill' ? [level ? `level ${level} of 5` : 'not started'] : progressOf(own))].join(', ')
}
export const parentOf = (tree: Skills, id: string) => tree.byId.get(id)?.parent ?? ''
/** From the top down to the skill itself. */
export function pathTo(tree: Skills, id: string): string[] {
  const path = []
  for (let at = id; at; at = parentOf(tree, at)) path.push(at)
  return path.reverse()
}
export const isWithin = (tree: Skills, id: string, branch: string) => !branch || pathTo(tree, id).includes(branch)
/** A skill and everything in it. */
export function branchOf(tree: Skills, id: string): Set<string> {
  const all = new Set([id])
  for (const one of all) for (const s of tree.inside.get(one) ?? []) all.add(s.id) // a set also goes through what is added on the way
  return all
}

/** Last among its neighbours. At the top if what it was meant for is gone by now. */
export function addSkill(skills: Skill[], { id, name, parent }: Pick<Skill, 'id' | 'name' | 'parent'>): Skill[] {
  if (skills.some((s) => s.id === id)) return skills
  return [...skills, { id, ...(skills.some((s) => s.id === parent) && { parent }), name, level: 0 }]
}
export const changeSkill = (skills: Skill[], id: string, fields: Partial<Omit<Skill, 'id' | 'parent'>>) => skills.map((s) => (s.id === id ? clean({ ...s, ...fields }) : s))
/** The level after choosing one: that one, or one less when it is there already. */
export const levelAt = (now: number, chosen: number) => (now === chosen ? chosen - 1 : chosen)
export const toggleCourse = (skills: Skill[], id: string, course: string) => {
  const linked = skills.find((s) => s.id === id)?.courses ?? []
  const courses = linked.includes(course) ? linked.filter((c) => c !== course) : [...linked, course]
  return changeSkill(skills, id, { courses: courses.length ? courses : undefined })
}
/** Moves a skill with everything in it, to the end of another or of the top (''). The same skills if it cannot go there or is there already. */
export function moveSkill(skills: Skill[], id: string, to: string): Skill[] {
  const tree = treeOf(skills)
  const skill = tree.byId.get(id)
  if (!skill || (skill.parent ?? '') === to || (to && (!tree.byId.has(to) || isWithin(tree, to, id)))) return skills
  return [...skills.filter((s) => s !== skill), clean({ ...skill, parent: to || undefined })]
}
/** One step among its neighbours. */
export function stepSkill(skills: Skill[], id: string, step: -1 | 1): Skill[] {
  const skill = skills.find((s) => s.id === id)
  if (!skill) return skills
  const group = skills.filter((s) => s.parent === skill.parent)
  return swap(skills, skill, group[group.indexOf(skill) + step])
}
export function deleteSkill(skills: Skill[], id: string): Skill[] {
  const gone = branchOf(treeOf(skills), id)
  return skills.filter((s) => !gone.has(s.id))
}
/** What deleting is about to do, for the undo message. */
export const deletedSkill = (skills: Skill[], id: string) => withInside('Deleted', skills.find((s) => s.id === id)!.name, branchOf(treeOf(skills), id).size - 1)

/** Repairs what it can, and throws when something that was written would be lost. What is in a missing skill, or in a circle, comes to the top. */
export function readSkills(saved: unknown): Skill[] {
  if (!Array.isArray(saved)) throw new Error('The skills are damaged')
  const ids = new Set<string>()
  const skills = listOf(saved, (s, i): Skill => {
    if (!Array.isArray(s.courses ?? [])) throw new Error('The skills are damaged')
    const courses = [...new Set<string>(s.courses)].filter((c) => typeof c === 'string')
    return clean({
      ...s,
      id: idOf(ids, s.id, `skill-${i + 1}`),
      parent: typeof s.parent === 'string' && s.parent ? s.parent : undefined,
      name: textOf(s.name, 'Untitled'),
      level: Math.min(numberOf(s.level) ?? 0, 5),
      note: textOf(s.note) || undefined,
      courses: courses.length ? courses : undefined,
    })
  })
  const { byId } = treeOf(skills)
  const sound = new Set<string>()
  for (const s of skills) {
    const path = new Set<string>()
    for (let at = s; !sound.has(at.id); at = byId.get(at.parent!)!) {
      path.add(at.id)
      if (path.has(at.parent!) || !byId.has(at.parent!)) delete at.parent
      if (!at.parent) break
    }
    for (const id of path) sound.add(id)
  }
  return skills
}
