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
  /** Chosen when it is added. One from before that has none, and is what is usual in its place. */
  kind?: Kind
  /** Only a skill shows its own. One left from before on a branch or a set stays, for when that is a skill again. */
  level: number
  note?: string
  /** The ids of courses in the LMS. One that was deleted there stays, as it can come back with an undo. */
  courses?: string[]
}
/** In order, for those with the same parent. Not there until the first skill, so that data without it stays the same. */
export type SkillData = { skills?: Skill[] }

/** From large to small. Nothing goes in a smaller one: a branch can hold all three, a set of skills no branch, and a skill only skills. */
export const KINDS = { branch: ['branch', 'branches'], set: ['skill set', 'skill sets'], skill: ['skill', 'skills'] }
export type Kind = keyof typeof KINDS
const ORDER = Object.keys(KINDS) as Kind[]
/** The kinds that something can hold. The top can hold all, as a branch can. */
export const kindsIn = (parent: Kind = 'branch') => ORDER.slice(ORDER.indexOf(parent))
/** What goes in it when nothing else is chosen, and what one is that has no kind saved. */
export const usualIn = (parent?: Kind): Kind => (!parent ? 'branch' : parent === 'branch' ? 'set' : 'skill')
/** A kind that is too large for its place becomes that of what it is in. */
const fitting = (kind: Kind | undefined, parent?: Kind) => (!kind ? usualIn(parent) : kindsIn(parent).includes(kind) ? kind : parent!)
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
  // From the top down, as what each can be depends on what it is in, and back up to add the skills together.
  const standing = new Map<string, Standing>()
  const order = [...(inside.get('') ?? [])]
  for (const s of order) {
    const kind = fitting(s.kind, standing.get(s.parent ?? '')?.kind)
    standing.set(s.id, { kind, count: +(kind === 'skill'), levels: kind === 'skill' ? s.level : 0, part: kind === 'skill' ? s.level / 5 : 0 })
    for (const child of inside.get(s.id) ?? []) order.push(child)
  }
  for (const s of order.reverse()) {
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

/** Last among its neighbours. At the top if what it was meant for is gone by now, and smaller if that can no longer hold its kind. */
export function addSkill(skills: Skill[], { id, name, parent, kind }: Pick<Skill, 'id' | 'name' | 'parent' | 'kind'>): Skill[] {
  const { standing } = treeOf(skills)
  if (standing.has(id)) return skills
  const up = standing.get(parent ?? '')
  return [...skills, { id, ...(up && { parent }), name, ...(kind && { kind: fitting(kind, up?.kind) }), level: 0 }]
}
/** Saves what a skill and all in it are now, so that nothing around them can change that. */
function keepKinds(skills: Skill[], tree: Skills, id: string) {
  const branch = branchOf(tree, id)
  return skills.map((s) => (branch.has(s.id) ? { ...s, kind: tree.standing.get(s.id)!.kind } : s))
}
/** What something can be, with what it is in and what is in it. */
export function kindsFor(tree: Skills, id: string): Kind[] {
  const inside = (tree.inside.get(id) ?? []).map((s) => tree.standing.get(s.id)!.kind)
  return kindsIn(tree.standing.get(parentOf(tree, id))?.kind).filter((kind) => inside.every((one) => kindsIn(kind).includes(one)))
}
export function setKind(skills: Skill[], id: string, kind: Kind): Skill[] {
  const tree = treeOf(skills)
  if (!tree.byId.has(id) || tree.standing.get(id)!.kind === kind || !kindsFor(tree, id).includes(kind)) return skills
  return changeSkill(keepKinds(skills, tree, id), id, { kind })
}
export const changeSkill = (skills: Skill[], id: string, fields: Partial<Omit<Skill, 'id' | 'parent'>>) => skills.map((s) => (s.id === id ? clean({ ...s, ...fields }) : s))
/** The level after choosing one: that one, or one less when it is there already. */
export const levelAt = (now: number, chosen: number) => (now === chosen ? chosen - 1 : chosen)
export const toggleCourse = (skills: Skill[], id: string, course: string) => {
  const linked = skills.find((s) => s.id === id)?.courses ?? []
  const courses = linked.includes(course) ? linked.filter((c) => c !== course) : [...linked, course]
  return changeSkill(skills, id, { courses: courses.length ? courses : undefined })
}
/** Whether something can go in another, or to the top (''), where it is not yet. */
export const canMove = (tree: Skills, id: string, to: string) => tree.byId.has(id) && parentOf(tree, id) !== to && (!to || (tree.byId.has(to) && !isWithin(tree, to, id) && kindsIn(tree.standing.get(to)!.kind).includes(tree.standing.get(id)!.kind)))
/** Moves a skill with everything in it, to the end of another or of the top (''). All stay the kind they are. The same skills if it cannot go there. */
export function moveSkill(skills: Skill[], id: string, to: string): Skill[] {
  const tree = treeOf(skills)
  if (!canMove(tree, id, to)) return skills
  const kept = keepKinds(skills, tree, id)
  return [...kept.filter((s) => s.id !== id), clean({ ...kept.find((s) => s.id === id)!, parent: to || undefined })]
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

/** Repairs what it can, and throws when something that was written would be lost. What is in a missing skill, or in a circle, comes to the top. A kind that is not one is left out, and one too large for its place becomes that of what it is in. */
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
      kind: ORDER.find((k) => k === s.kind),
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
  const { standing } = treeOf(skills)
  for (const s of skills) if (s.kind) s.kind = standing.get(s.id)!.kind
  return skills
}
