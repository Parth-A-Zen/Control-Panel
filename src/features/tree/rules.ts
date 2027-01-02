import { dayNumber, isDay } from '../../core/dates.ts'
import type { State } from '../../core/state.ts'
import { clean, idOf, listOf, numberOf, percent, textOf, type Link } from '../lms/rules.ts'
import type { Captured } from '../tasks/capture.ts'
import { NO_FILTER, addCaptured, addTask, editTask, findTasks, finishTasks, isFinished, rootOf, toggleTask, withInside, type Task } from '../tasks/rules.ts'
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
/** What each level means, from 0. */
export const MEANINGS = ['Not started', 'Trying it out', 'With help', 'On my own', 'Hard cases too', 'Could teach it']
export const DIFFICULTIES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' }
/** One step of the way to learn a skill. Its id is never used again, so that other things can point to it. */
export type Step = { id: string; name: string; /** The day it was ticked, or only that it was. */ done?: string | true; /** To be done by. */ day?: string; /** The id of its task. While that is there, it has the tick and the day. */ task?: string }
/** Where a branch is to grow, with milestones on the way. It has no end, so nothing says how much of it is done. */
export type Direction = { id: string; name: string; steps?: Step[] }
/** A page of the skill's own. As in the LMS, the address is checked again where it opens. */
export type Resource = Link & { id: string }
/** Something that shows a skill: a page, or by its id a file from Files. The name stays when the file is gone. `day` is when it was added. */
export type Proof = { id: string; name: string; day?: string; url?: string; file?: string }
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
  /** The ids of files in Files, and of tasks. One that was deleted stays as well. */
  files?: string[]
  /** One that repeats goes on as another, which belongs here too: see `tasksIn`. */
  tasks?: string[]
  links?: Resource[]
  // The rest is only shown on a skill too, and waits in the same way.
  difficulty?: keyof typeof DIFFICULTIES
  proof?: Proof[]
  /** The changes of level, one for each day. The days of steps and proof are with those. */
  levels?: { day: string; from: number; to: number }[]
  /** The learning path, in order. On the tree and in the average of a set, how much of it is done counts instead of the level. */
  steps?: Step[]
  start?: string
  finish?: string
  /** The ids of skills to learn first. Never in a circle. */
  needs?: string[]
  /** Only shown on a branch. */
  directions?: Direction[]
}
/** In order, for those with the same parent. Not there until the first skill, so that data without it stays the same. */
export type SkillData = { skills?: Skill[] }
/** The tree until something in it is changed. From then on it is saved, so a branch that was deleted stays away. */
export const FIRST: Skill[] = [
  ['tech', 'Tech'],
  ['art', 'Art'],
  ['philosophy-history', 'Philosophy and History'],
  ['mind-body', 'Mind and Body'],
  ['entrepreneurship-building', 'Entrepreneurship and Building'],
  ['identity', 'Identity'],
  ['commerce-finance', 'Commerce and Finance'],
  ['lifestyle-life-skills', 'Lifestyle and Life Skills'],
].map(([id, name]) => ({ id, name, kind: 'branch', level: 0 }))
/** With the branches it starts with that are not there, last. One of the same name at the top counts as there. */
export function addFirst(skills: Skill[]): Skill[] {
  const [ids, names] = [new Set(skills.map((s) => s.id)), new Set(skills.filter((s) => !s.parent).map((s) => plain(s.name)))]
  const missing = FIRST.filter((s) => !ids.has(s.id) && !names.has(plain(s.name)))
  return missing.length ? [...skills, ...missing] : skills
}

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
/** `count` is how many skills it has, with itself if it is one, and `sum` is how far those are together. `part` is how far it is, from 0 to 1. A branch is never finished, so it has none. */
export type Standing = { kind: Kind; count: number; sum: number; part: number }
/** How far a skill is by itself: its steps, or else its level. */
const partOf = ({ steps, level }: Skill) => (steps?.length ? steps.filter((s) => s.done).length / steps.length : level / 5)
/** Adding parts leaves tiny errors, and all of it has to be exactly 1. */
const FINE = 1e9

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
    const own = kind === 'skill' ? partOf(s) : 0
    standing.set(s.id, { kind, count: +(kind === 'skill'), sum: own, part: own })
    for (const child of inside.get(s.id) ?? []) order.push(child)
  }
  for (const s of order.reverse()) {
    const own = standing.get(s.id)!
    if (own.kind === 'set' && own.count) own.part = Math.round(own.sum * FINE) / (own.count * FINE)
    const up = standing.get(s.parent ?? '')
    if (!up) continue
    up.count += own.count
    up.sum += own.sum
  }
  return { byId: new Map(skills.map((s) => [s.id, s])), inside, standing }
}
/** How many skills something has, such as "12 skills", and for a set how far they are, such as "43%". Nothing without any. */
export const progressOf = ({ kind, count, part }: Standing) => (count ? [`${count} ${KINDS.skill[+(count > 1)]}`, ...(kind === 'set' ? [`${percentOf(part)}%`] : [])] : [])
export const percentOf = (part: number) => percent(Math.round(part * FINE), FINE)
/** Learned well enough for what needs it. */
export const isLearned = (skill: Skill) => skill.level >= 3 || partOf(skill) === 1
/** What to learn before a skill. Only skills count, so one that was made a set is left out until it is a skill again. */
export const needsOf = (tree: Skills, id: string) => {
  const isSkill = (one: string) => tree.standing.get(one)?.kind === 'skill'
  return isSkill(id) ? (tree.byId.get(id)!.needs ?? []).filter(isSkill).map((one) => tree.byId.get(one)!) : []
}
export const missingOf = (tree: Skills, id: string) => needsOf(tree, id).filter((s) => !isLearned(s))
const isNew = (tree: Skills, { id, level }: Skill) => tree.standing.get(id)!.kind === 'skill' && !level && !tree.standing.get(id)!.part
/** Not started, with something to learn first. Nothing stops it from being started all the same. */
export const isWaiting = (tree: Skills, skill: Skill) => isNew(tree, skill) && missingOf(tree, skill.id).length > 0
export const readyIn = (tree: Skills, skills: Skill[]) => skills.filter((s) => isNew(tree, s) && !missingOf(tree, s.id).length)
/** Whether one needs another, itself or through what it needs. One needs itself. */
function reaches(byId: Skills['byId'], id: string, other: string) {
  const all = new Set([id])
  for (const one of all) for (const need of byId.get(one)?.needs ?? []) all.add(need)
  return all.has(other)
}
export const canNeed = (tree: Skills, id: string, other: string) => [id, other].every((one) => tree.standing.get(one)?.kind === 'skill') && !tree.byId.get(id)!.needs?.includes(other) && !reaches(tree.byId, other, id)
/** Adds or takes away something to learn first. The same skills if that would make a circle. */
export function toggleNeed(skills: Skill[], id: string, other: string): Skill[] {
  const tree = treeOf(skills)
  const needs = tree.byId.get(id)?.needs ?? []
  if (needs.includes(other)) return changeSkill(skills, id, { needs: filled(needs.filter((one) => one !== other)) })
  return canNeed(tree, id, other) ? changeSkill(skills, id, { needs: [...needs, other] }) : skills
}

/** What something is and how far, in words. */
export function saidOf(tree: Skills, id: string): string {
  const own = tree.standing.get(id)!
  const { level, steps } = tree.byId.get(id)!
  return [KINDS[own.kind][0], ...(own.kind === 'skill' ? !level && !steps ? ['not started'] : [...(level ? [`level ${level} of 5`] : []), ...(steps ? [`${percentOf(own.part)}% complete`] : [])] : progressOf(own)), ...(isWaiting(tree, tree.byId.get(id)!) ? [`learn ${missingOf(tree, id).map((s) => s.name).join(' and ')} first`] : [])].join(', ')
}
export const parentOf = (tree: Skills, id: string) => tree.byId.get(id)?.parent ?? ''
/** From the top down to the skill itself. */
export function pathTo(tree: Skills, id: string): string[] {
  const path = []
  for (let at = id; at; at = parentOf(tree, at)) path.push(at)
  return path.reverse()
}
export const isWithin = (tree: Skills, id: string, branch: string) => !branch || pathTo(tree, id).includes(branch)
/** Without capitals and accents, as when searching in Tasks. */
const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
/** Those with all the words in their name or note. A name that has them all comes first. */
export function findSkills(skills: Skill[], query: string): Skill[] {
  const words = plain(query).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const has = (text: string) => words.every((w) => text.includes(w))
  const named = (s: Skill) => +has(plain(s.name))
  return skills.filter((s) => has(plain(`${s.name}\n${s.note ?? ''}`))).sort((a, b) => named(b) - named(a))
}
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
/** Changes the level, and keeps the day. Several changes on one day count as one, or none if it ends where it began. */
export function setLevel(skills: Skill[], id: string, level: number, today: string): Skill[] {
  const skill = skills.find((s) => s.id === id)
  if (!skill) return skills
  const { levels = [] } = skill
  const from = levels.find((l) => l.day === today)?.from ?? skill.level
  const others = levels.filter((l) => l.day !== today)
  return changeSkill(skills, id, { level, levels: filled(from === level ? others : [...others, { day: today, from, to: level }].sort((a, b) => a.day.localeCompare(b.day))) })
}
export type Event = { day: string; levels?: number; step?: Step; proof?: Proof; to?: number }
/** What happened to a skill on days that are known, the last first. */
export const historyOf = ({ levels = [], steps = [], proof = [] }: Skill): Event[] => [
  ...levels.map((l) => ({ day: l.day, levels: l.to - l.from, to: l.to })),
  ...steps.flatMap((step) => (typeof step.done === 'string' ? [{ day: step.done, step }] : [])),
  ...proof.flatMap((one) => (one.day ? [{ day: one.day, proof: one }] : [])),
].sort((a, b) => b.day.localeCompare(a.day))
export type Month = { month: string; levels: number; steps: number; proof: number }
/** All of it by month (YYYY-MM), from the first to this one, the last first. No more than a year. */
export function monthsOf(events: Event[], today: string): Month[] {
  const months = new Map<string, Month>()
  const first = events.reduce((least, e) => (e.day < least ? e.day : least), today).slice(0, 7)
  let [year, month] = today.split('-').map(Number)
  for (let i = 0; i < 12; i++) {
    const key = `${year}-${String(month).padStart(2, '0')}`
    if (key < first) break
    months.set(key, { month: key, levels: 0, steps: 0, proof: 0 })
    if (!--month) [year, month] = [year - 1, 12]
  }
  for (const { day, levels, step, proof } of events) {
    const at = months.get(day.slice(0, 7))
    if (!at) continue
    at.levels += levels ?? 0
    at.steps += +!!step
    at.proof += +!!proof
  }
  return [...months.values()]
}
/** The last day something happened to a skill with a level, when that was 90 days ago or more. Nothing when no day is known. */
export function untouchedSince(skill: Skill, today: string): string | undefined {
  const last = skill.level ? historyOf(skill)[0]?.day : undefined
  return last && dayNumber(today) - dayNumber(last) >= 90 ? last : undefined
}
/** Links or unlinks a course or a file. */
export const toggleId = (skills: Skill[], id: string, key: 'courses' | 'files', one: string) => {
  const linked = skills.find((s) => s.id === id)?.[key] ?? []
  return changeSkill(skills, id, { [key]: filled(linked.includes(one) ? linked.filter((c) => c !== one) : [...linked, one]) })
}
export const filled = <T>(list: T[]) => (list.length ? list : undefined)
/** Changes one of the lists of a skill. An empty one is not kept. */
export const changeList = <K extends 'steps' | 'links' | 'directions' | 'proof'>(skills: Skill[], id: string, key: K, how: (list: NonNullable<Skill[K]>) => NonNullable<Skill[K]>) =>
  skills.map((s) => (s.id === id ? clean({ ...s, [key]: filled<unknown>(how(s[key] ?? [])) }) : s))
type One = { id: string }
export const addTo = <T extends One>(list: T[], one: T) => (list.some((o) => o.id === one.id) ? list : [...list, one])
export const changeIn = <T extends One>(list: T[], id: string, fields: Partial<T>) => list.map((o) => (o.id === id ? clean({ ...o, ...fields }) : o))
export const dropFrom = <T extends One>(list: T[], id: string) => list.filter((o) => o.id !== id)
/** Puts one before another, or last. */
export function putIn<T extends One>(list: T[], id: string, before: string | null): T[] {
  const moved = list.find((o) => o.id === id)
  if (!moved || id === before) return list
  const rest = dropFrom(list, id)
  const at = rest.findIndex((o) => o.id === before)
  return rest.toSpliced(at < 0 ? rest.length : at, 0, moved)
}

export const isLate = (step: Step, today: string) => !step.done && !!step.day && step.day < today
/** `gap` is its share of all the days, from the one before it. */
export type Mark = { what: 'start' | 'today' | 'step' | 'finish'; day: string; name?: string; step?: Step; gap: number }
/** The plan by day, with today in it. Nothing until it has two different days. */
export function timelineOf({ start, finish, steps = [] }: Skill, today: string): Mark[] {
  const marks: Omit<Mark, 'gap'>[] = [
    ...(start ? [{ what: 'start' as const, day: start }] : []),
    ...steps.flatMap((step) => (step.day ? [{ what: 'step' as const, day: step.day, name: step.name, step }] : [])),
    ...(finish ? [{ what: 'finish' as const, day: finish }] : []),
  ]
  if (new Set(marks.map((m) => m.day)).size < 2) return []
  const order = ['start', 'today', 'step', 'finish']
  const all = [...marks, { what: 'today' as const, day: today }].sort((a, b) => dayNumber(a.day) - dayNumber(b.day) || order.indexOf(a.what) - order.indexOf(b.what))
  const days = dayNumber(all.at(-1)!.day) - dayNumber(all[0].day)
  return all.map((m, i) => ({ ...m, gap: i ? (dayNumber(m.day) - dayNumber(all[i - 1].day)) / days : 0 }))
}

/** The skills with the tick and the day of each step that is in Tasks taken from its task. What the step has saved itself is for when the task is gone. The same skills when nothing differs. */
export function withTasks(skills: Skill[], tasks: Task[]): Skill[] {
  if (!skills.some((s) => s.steps?.some((step) => step.task))) return skills
  const byId = new Map(tasks.map((t) => [t.id, t]))
  let same = true
  const all = skills.map((s) => {
    const steps = s.steps?.map((step) => {
      const task = byId.get(step.task!)
      const [done, day] = task ? [isFinished(task) ? task.done! : undefined, task.day || undefined] : [step.done, step.day]
      return step.done === done && step.day === day ? step : clean({ ...step, done, day })
    })
    if (!steps?.some((step, i) => step !== s.steps![i])) return s
    same = false
    return { ...s, steps }
  })
  return same ? skills : all
}
/** Changes the skills. Where that ticks or plans a step that is in Tasks, its task is changed. */
export function editSkills(state: State, how: (skills: Skill[]) => Skill[], today: string): State {
  const before = withTasks(state.skills ?? FIRST, state.tasks)
  const skills = how(before)
  const was = new Map(before.flatMap((s) => s.steps ?? []).map((step) => [step.id, step]))
  let next: State = { ...state, skills }
  for (const step of skills.flatMap((s) => s.steps ?? [])) {
    const task = step.task && was.get(step.id) !== step && was.get(step.id)?.task === step.task && next.tasks.find((t) => t.id === step.task)
    if (!task) continue
    // A cancelled one is closed, but not finished.
    if (step.done && !isFinished(task)) next = finishTasks(task.done ? toggleTask(next, task.id, today) : next, task.id, today)
    if (!step.done && isFinished(task)) next = toggleTask(next, task.id, today)
    if ((step.day ?? '') !== task.day) next = editTask(next, task.id, { day: step.day ?? '' })
  }
  return { ...next, skills: withTasks(skills, next.tasks) }
}
/** Makes a task of a step. Without a day it is in the Inbox. */
export function addStepTask(state: State, id: string, step: string, task: string): State {
  const skill = state.skills?.find((s) => s.id === id)
  const { name, day = '', task: old } = skill?.steps?.find((s) => s.id === step) ?? {}
  if (!name || state.tasks.some((t) => t.id === old)) return state
  return { ...addTask(state, { id: task, title: name, day, time: '', notes: `Skill: ${skill!.name}` }), skills: changeList(state.skills!, id, 'steps', (list) => changeIn(list, step, { task })) }
}

/** Those in something, at any depth, that are skills. */
export const skillsIn = (tree: Skills, id: string) => [...branchOf(tree, id)].filter((one) => one !== id && tree.standing.get(one)!.kind === 'skill').map((one) => tree.byId.get(one)!)
const sameRow = (a = '', b = '') => rootOf(a) === rootOf(b)
/** The tasks of something, with those of its steps, by day and the closed ones apart. `inside` are the open ones of what is in it. Each is there once, where it is nearest. */
export function tasksIn(tree: Skills, tasks: Task[], id: string, today: string) {
  const owners = new Map<string, Skill>()
  for (const one of branchOf(tree, id)) {
    const skill = tree.byId.get(one)!
    const steps = tree.standing.get(one)!.kind === 'skill' ? skill.steps ?? [] : []
    for (const task of [...(skill.tasks ?? []), ...steps.flatMap((s) => s.task ?? [])]) if (!owners.has(rootOf(task))) owners.set(rootOf(task), skill)
  }
  const found = findTasks(tasks.filter((t) => owners.has(rootOf(t.id))), NO_FILTER, today).map((task) => ({ task, skill: owners.get(rootOf(task.id))! }))
  const own = found.filter((f) => f.skill.id === id).map((f) => f.task)
  return { open: own.filter((t) => !t.done), closed: own.filter((t) => t.done), inside: found.filter((f) => f.skill.id !== id && !f.task.done) }
}
export const linkTask = (skills: Skill[], id: string, task: string) => skills.map((s) => (s.id === id ? { ...s, tasks: [...(s.tasks ?? []).filter((t) => !sameRow(t, task)), task] } : s))
/** Lets go of a task, also where it is that of a step. The task and the step stay. */
export const unlinkTask = (skills: Skill[], id: string, task: string) =>
  skills.map((s) => (s.id === id ? clean({ ...s, tasks: filled((s.tasks ?? []).filter((t) => !sameRow(t, task))), steps: s.steps?.map((step) => (sameRow(step.task, task) ? clean({ ...step, task: undefined }) : step)) }) : s))
/** Adds what was understood from plain words, and links it. */
export function addNodeTask(state: State, id: string, captured: Omit<Captured, 'pieces'>, task: string, today: string): State {
  const next = addCaptured(state, captured, task)
  return next === state ? state : editSkills(next, (all) => linkTask(all, id, task), today)
}
/** Ticks or reopens a task, and its step along with it. */
export const tickTask = (state: State, task: string, today: string) => editSkills(toggleTask(state, task, today), (all) => all, today)

/** How far a direction got: what was reached last, and what comes next. */
export function wayOn({ steps = [] }: Direction): { reached?: Step; next?: Step } {
  const dayOf = ({ done }: Step) => (typeof done === 'string' ? done : '')
  return { reached: steps.filter((s) => s.done).reduce<Step | undefined>((last, s) => (last && dayOf(last) > dayOf(s) ? last : s), undefined), next: steps.find((s) => !s.done) }
}
/** Directions on the same days, from 0 to 1: a milestone stands where it was reached, or else where it is planned. Nothing until there are two different days. */
export function linesOf(directions: Direction[], today: string): { today: number; lines: { step: Step; at: number }[][] } | undefined {
  const lines = directions.map(({ steps = [] }) => steps.flatMap((step) => {
    const day = typeof step.done === 'string' ? step.done : step.done ? undefined : step.day
    return day ? [{ step, at: dayNumber(day) }] : []
  }))
  const days = [dayNumber(today), ...lines.flat().map((m) => m.at)]
  const [from, to] = [Math.min(...days), Math.max(...days)]
  return from === to ? undefined : { today: (dayNumber(today) - from) / (to - from), lines: lines.map((line) => line.map((m) => ({ ...m, at: (m.at - from) / (to - from) }))) }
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
  return skills.filter((s) => !gone.has(s.id)).map((s) => (s.needs?.some((n) => gone.has(n)) ? clean({ ...s, needs: filled(s.needs.filter((n) => !gone.has(n))) }) : s))
}
/** What deleting is about to do, for the undo message. */
export const deletedSkill = (skills: Skill[], id: string) => withInside('Deleted', skills.find((s) => s.id === id)!.name, branchOf(treeOf(skills), id).size - 1)

const wordsOf = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '')
const idsOf = (list: unknown) => filled([...new Set(Array.isArray(list) ? list : [])].filter((one): one is string => typeof one === 'string' && !!one))
const dayOf = (v: unknown) => (isDay(v) ? (v as string) : undefined)
/** What can still be read of a list. A text alone becomes the `main` field of one. */
const partsOf = (list: unknown, main: string): any[] => (Array.isArray(list) ? list : []).flatMap((one) => (wordsOf(one) ? { [main]: one } : typeof one === 'object' && one && !Array.isArray(one) ? one : []))
const readSteps = (list: unknown, id: string, ids: Set<string>) => filled(partsOf(list, 'name').map((one, i): Step => clean({ ...one, id: idOf(ids, one.id, `${id}-step-${i + 1}`), name: wordsOf(one.name) || 'Untitled', done: dayOf(one.done) ?? (one.done ? true : undefined), day: dayOf(one.day), task: typeof one.task === 'string' && one.task ? one.task : undefined })))
/** The details of a skill or a branch. Damage in one is no reason to set all the skills aside, so each is repaired by itself, or left out. */
const readDetails = (s: any, id: string, ids: Set<string>) => ({
  difficulty: typeof s.difficulty === 'string' && Object.hasOwn(DIFFICULTIES, s.difficulty) ? s.difficulty : undefined,
  start: dayOf(s.start),
  finish: dayOf(s.finish),
  steps: readSteps(s.steps, id, ids),
  levels: filled((Array.isArray(s.levels) ? s.levels : []).filter((one: any, i: number, all: any[]) => dayOf(one?.day) && [one.from, one.to].every((n) => [0, ...PIPS].includes(n)) && all.findIndex((other) => other?.day === one.day) === i).sort((a: any, b: any) => a.day.localeCompare(b.day))),
  proof: filled(partsOf(s.proof, 'url').map((one, i): Proof => clean({ ...one, id: idOf(ids, one.id, `${id}-proof-${i + 1}`), name: wordsOf(one.name), day: dayOf(one.day), url: wordsOf(one.url) || undefined, file: wordsOf(one.file) || undefined })).filter((one) => one.name || one.url || one.file)),
  directions: filled(partsOf(s.directions, 'name').map((one, i): Direction => {
    const own = idOf(ids, one.id, `${id}-direction-${i + 1}`)
    return clean({ ...one, id: own, name: wordsOf(one.name) || 'Untitled', steps: readSteps(one.steps, own, ids) })
  })),
  links: filled(partsOf(s.links, 'url').map((one) => ({ ...one, name: wordsOf(one.name), url: wordsOf(one.url) })).filter((one) => one.name || one.url).map((one, i): Resource => ({ ...one, id: idOf(ids, one.id, `${id}-link-${i + 1}`) }))),
})

/** Repairs what it can, and throws when something that was written would be lost. What is in a missing skill, or in a circle, comes to the top. A kind that is not one is left out, and one too large for its place becomes that of what it is in. */
export function readSkills(saved: unknown): Skill[] {
  if (!Array.isArray(saved)) throw new Error('The skills are damaged')
  const [ids, within] = [new Set<string>(), new Set<string>()]
  const skills = listOf(saved, (s, i): Skill => {
    if (!Array.isArray(s.courses ?? [])) throw new Error('The skills are damaged')
    const courses = [...new Set<string>(s.courses)].filter((c) => typeof c === 'string')
    const id = idOf(ids, s.id, `skill-${i + 1}`)
    return clean({
      ...s,
      ...readDetails(s, id, within),
      id,
      parent: typeof s.parent === 'string' && s.parent ? s.parent : undefined,
      name: textOf(s.name, 'Untitled'),
      kind: ORDER.find((k) => k === s.kind),
      level: Math.min(numberOf(s.level) ?? 0, 5),
      note: textOf(s.note) || undefined,
      courses: courses.length ? courses : undefined,
      files: idsOf(s.files),
      tasks: idsOf(s.tasks),
      needs: Array.isArray(s.needs) ? s.needs : undefined,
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
  // One after another, so that only the need that closes a circle is left out.
  const wanted = skills.map((s) => s.needs ?? [])
  for (const s of skills) delete s.needs
  skills.forEach((s, i) => {
    for (const need of new Set(wanted[i])) if (byId.has(need) && !reaches(byId, need, s.id)) (s.needs ??= []).push(need)
  })
  const { standing } = treeOf(skills)
  for (const s of skills) if (s.kind) s.kind = standing.get(s.id)!.kind
  return skills
}
