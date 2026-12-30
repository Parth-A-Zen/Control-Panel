import { clean, idOf, listOf, numberOf, textOf } from '../lms/rules.ts'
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
  level: number
  note?: string
  /** The ids of courses in the LMS. One that was deleted there stays, as it can come back with an undo. */
  courses?: string[]
}
/** In order, for those with the same parent. Not there until the first skill, so that data without it stays the same. */
export type SkillData = { skills?: Skill[] }

/** The skills by id, and those in each by its id. '' has those at the top. */
export type Skills = { byId: Map<string, Skill>; inside: Map<string, Skill[]> }
export function treeOf(skills: Skill[]): Skills {
  const inside = new Map<string, Skill[]>()
  for (const s of skills) {
    const group = inside.get(s.parent ?? '')
    if (group) group.push(s)
    else inside.set(s.parent ?? '', [s])
  }
  return { byId: new Map(skills.map((s) => [s.id, s])), inside }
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
