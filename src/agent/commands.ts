import { dayKey } from '../core/dates.ts'
import type { State } from '../core/state.ts'
import { itemsOn } from '../features/calendar/rules.ts'
import { amountOf, changeHabit, marksNow, setAmount, slip, targetOn, toggleDay, type Habit } from '../features/habits/rules.ts'
import { amountText, slipText, timesText } from '../features/habits/words.ts'
import { readCapture } from '../features/tasks/capture.ts'
import { addCaptured, editTask, finishTasks, groupTasks, isFinished, repeating, rootOf, toggled, type Task } from '../features/tasks/rules.ts'
import { FIRST, MEANINGS, addSkill, editSkills, pathTo, setLevel, treeOf } from '../features/tree/rules.ts'
import { format } from '../ui/format.ts'

// Everyday things in one short command. All of it is done by the functions the app itself uses.

/** With the weekday and the whole date, so that a misread day is seen. */
const dayText = (day: string) => `${format(day, { weekday: 'short' })} ${day}`
const whenText = ({ day, time }: Pick<Task, 'day' | 'time'>) => (day ? `${dayText(day)}${time && ` at ${time}`}` : 'no day')

type Thing = { id: string; title?: string; name?: string }
const nameOf = ({ title, name = '' }: Thing) => title ?? name
/** Those meant by an id or a name: the exact name, or else a part of it. */
function find<T extends Thing>(all: T[], which: string): T[] {
  const wanted = which.trim().toLowerCase()
  const fits = [(t: T) => t.id === which.trim(), (t: T) => nameOf(t).trim().toLowerCase() === wanted, (t: T) => nameOf(t).toLowerCase().includes(wanted)]
  return fits.map((fit) => all.filter(fit)).find((found) => found.length) ?? []
}
/** The only one of these. `about` tells those with the same name apart. */
function only<T extends Thing>(found: T[], what: string, which: string, about: (t: T) => string = () => ''): T {
  if (!found.length) throw new Error(`There is no ${what} “${which}”. Nothing was changed.`)
  if (found.length > 1) throw new Error(`Several match “${which}”. Nothing was changed. Use the id of one:\n${found.map((t) => `- ${t.id}  ${nameOf(t)}${about(t) && ` (${about(t)})`}`).join('\n')}`)
  return found[0]
}

type Result = { state: State; said: string }
type Act = (state: State, words: string[], today: string, now: Date) => Result

/** The steps of skills take over what became of their tasks, as when the tree is opened. */
const withSteps = (state: State, today: string) => (state.skills ? editSkills(state, (all) => all, today) : state)
const withHabit = (state: State, habit: Habit): State => ({ ...state, habits: changeHabit(state.habits, habit.id, () => habit) })
const current = (habits: Habit[]) => habits.filter((h) => !h.archived)

const addTask: Act = (state, [words], _, now) => {
  const { pieces, ...task } = readCapture(words, now, state.books)
  const from = pieces.length ? `, from ${pieces.map((p) => `“${p.words}”`).join(', ')}` : ''
  return { state: addCaptured(state, task, crypto.randomUUID()), said: `Added “${task.title}” ${task.day ? `for ${whenText(task)}` : 'in the Inbox'}${from}.` }
}

const doneTask: Act = (state, [which], today) => {
  // Among those closed today too, or doing it again could go on to another task with a name like it.
  const found = find(state.tasks.filter((t) => !t.done || t.done === today), which)
  const open = found.filter((t) => !t.done)
  if (found.length && !open.length) return { state, said: `“${found[0].title}” was already ${found[0].cancelled ? 'cancelled' : 'finished'} on ${dayText(today)}.` }
  const task = only(open, 'open task', which, whenText)
  const before = task.id !== which.trim() && state.tasks.some((t) => t.id !== task.id && isFinished(t) && t.done === today && rootOf(t.id) === rootOf(task.id))
  if (before) return { state, said: `“${task.title}” was already finished on ${dayText(today)}. Nothing was changed. To finish the next one too, for ${whenText(task)}, use its id: ${task.id}` }
  const next = repeating(state.tasks, task.id, today).map(([, day]) => ` Next: ${dayText(day)}.`).join('')
  return { state: withSteps(finishTasks(state, task.id, today), today), said: `${toggled(task, state.tasks)} on ${dayText(today)}.${next}` }
}

const planTask: Act = (state, [which, words], today, now) => {
  const task = only(find(state.tasks.filter((t) => !t.done), which), 'open task', which, whenText)
  // Behind a word that is no day or time, which has to be all that is left.
  const read = readCapture(`x ${words}`, now, [])
  const kinds = read.pieces.map((p) => p.kind)
  if (read.title !== 'x' || !kinds.length || !kinds.every((k) => k === 'day' || k === 'time')) throw new Error(`“${words}” is not clear as a day and time. Nothing was changed. Say it such as “tomorrow 5pm”, “on friday” or “5 jan 14:30”.`)
  const day = !kinds.includes('day') && task.day > today ? task.day : read.day
  const time = kinds.includes('time') ? read.time : task.time
  const said = `planned for ${whenText({ day, time })}.`
  if (day === task.day && time === task.time) return { state, said: `“${task.title}” is already ${said}` }
  return { state: withSteps(editTask(state, task.id, { day, time }), today), said: `“${task.title}” is now ${said}` }
}

const logHabit: Act = (state, [which, amount], today) => {
  const habit = only(find(current(state.habits), which), 'habit', which)
  const goal = targetOn(habit, today).amount?.goal
  if (amount && !goal) throw new Error(`“${habit.name}” has no amount to count. Nothing was changed.`)
  if (amount && !(/^\d+(\.\d\d?)?$/.test(amount) && +amount > 0)) throw new Error(`The amount has to be a number above 0, such as 3 or 1.5, and not “${amount}”. Nothing was changed.`)
  const next = amount
    ? +amount === amountOf(habit, today) ? habit : setAmount(habit, today, +amount, today)
    : habit.done.includes(today) ? habit : goal ? setAmount(habit, today, goal, today) : toggleDay(habit, today, today)
  const how = next.done.includes(today) ? 'Kept' : 'Not kept yet:'
  const said = `${next === habit ? `Already so. ${how}` : how} “${habit.name}” on ${dayText(today)}${goal ? `, ${amountText(next, today)}` : ''}.`
  return { state: next === habit ? state : withHabit(state, next), said }
}

const slipHabit: Act = (state, [which], today) => {
  // As in the app, not while it is paused.
  const avoided = current(state.habits).filter((h) => targetOn(h, today).avoid && marksNow(h, today)[0] !== 'rest')
  const habit = only(find(avoided, which), 'habit to avoid today', which)
  if (habit.slips?.includes(today)) return { state, said: `“${habit.name}” already has a slip on ${dayText(today)}.` }
  return { state: withHabit(state, slip(habit, today)), said: `${slipText(habit)} on ${dayText(today)}.` }
}

const placeIn = (state: State) => {
  const tree = treeOf(state.skills ?? FIRST)
  return { tree, about: ({ id }: Thing) => pathTo(tree, id).slice(0, -1).map((up) => tree.byId.get(up)!.name).join(', ') }
}

const newSkill: Act = (state, [name, , which], today) => {
  const { about } = placeIn(state)
  const parent = which ? only(find(state.skills ?? FIRST, which), 'skill, set or branch', which, about) : undefined
  const skill = { id: crypto.randomUUID(), name: name.trim(), kind: 'skill' as const, parent: parent?.id }
  return { state: editSkills(state, (all) => addSkill(all, skill), today), said: `Added the skill “${skill.name}” ${parent ? `in ${parent.name}` : 'at the top of the tree'}.` }
}

const levelSkill: Act = (state, [which, to], today) => {
  if (!/^[0-5]$/.test(to)) throw new Error(`A level is from 0 to 5, and not “${to}”. Nothing was changed.`)
  const { tree, about } = placeIn(state)
  const skill = only(find([...tree.byId.values()].filter((s) => tree.standing.get(s.id)!.kind === 'skill'), which), 'skill', which, about)
  const level = `at level ${to} of 5 (${MEANINGS[+to]})`
  if (skill.level === +to) return { state, said: `“${skill.name}” is already ${level}.` }
  return { state: editSkills(state, (all) => setLevel(all, skill.id, +to, today), today), said: `“${skill.name}” is ${level} since ${dayText(today)}. It was ${skill.level}.` }
}

/** What follows each, and how many words that can be. */
const ACTS: Record<string, { use: string; counts: number[]; act: Act }> = {
  'add task': { use: '"<plain words>"', counts: [1], act: addTask },
  'done task': { use: '<which>', counts: [1], act: doneTask },
  'plan task': { use: '<which> "<day and time>"', counts: [2], act: planTask },
  'log habit': { use: '<which> [amount]', counts: [1, 2], act: logHabit },
  'slip habit': { use: '<which>', counts: [1], act: slipHabit },
  'add skill': { use: '"<name>" [under <which>]', counts: [1, 3], act: newSkill },
  'level skill': { use: '<which> <0-5>', counts: [2], act: levelSkill },
}
export const USE = ['today', 'show [part ...]', 'change changed.json', 'guide', ...Object.entries(ACTS).map(([name, { use }]) => `${name} ${use}`)].join('\n  ')

/** Does one command. Gives back the same state when there is nothing to change. */
export function act(state: State, [what, kind, ...rest]: string[], now: Date): Result {
  const found = ACTS[`${what} ${kind}`]
  // The field in the app takes only one line too.
  const words = rest.map((w) => w.replace(/[\r\n]+/g, ' '))
  if (!found?.counts.includes(words.length) || words.some((w) => !w.trim()) || (found.act === newSkill && words.length > 1 && words[1] !== 'under')) {
    throw new Error(`Use: ${found ? `${what} ${kind} ${found.use}, with quotes around more than one word` : `\n  ${USE}`}`)
  }
  return found.act(state, words, dayKey(now), now)
}

/** What matters now. */
export function todayText(state: State, saved: string, now: Date): string {
  const today = dayKey(now)
  const { left, now: tasks, inbox } = groupTasks(state.tasks, today)
  const open = tasks.filter((t) => !t.done)
  const habits = state.habits.filter((h) => ['open', 'free'].includes(marksNow(h, today)[0]))
  // Without the types, as one that is hidden in the calendar still happens.
  const events = itemsOn({ events: state.events, tasks: [] }, today, today)
  const line = (name: string, about: string) => `- ${name}${about && ` (${about})`}`
  return [
    `${dayText(today)}. Data saved: ${saved}`,
    `Left over: ${left.length}`, ...left.map((t) => line(t.title, whenText(t))),
    `Tasks today: ${open.length} open, ${tasks.length - open.length} finished`, ...open.map((t) => line(t.title, t.time)),
    `Inbox: ${inbox.length}`,
    `Habits still open: ${habits.length}`, ...habits.map((h) => line(h.name, targetOn(h, today).avoid ? 'to avoid' : [amountText(h, today), timesText(h, marksNow(h, today), today)].filter(Boolean).join(', '))),
    `Events today: ${events.length}`, ...events.map((e) => line(e.title, e.start ? `${e.start} to ${e.end}` : 'all day')),
  ].join('\n')
}
