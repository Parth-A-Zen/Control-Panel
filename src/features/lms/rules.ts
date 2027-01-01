import { addDays, dayNumber, isDay } from '../../core/dates.ts'
import { swap } from '../tools/rules.ts'

/** `url` is '' for a provider without a page. Data that was damaged can have anything in it, so it is checked again where it opens. */
export type Link = { name: string; url: string }
export type Lecture = {
  id: string
  title: string
  minutes?: number
  links?: Link[]
  /** The day it was finished, or '' when that is not known. */
  done?: string
  /** What was written about it, as typed. */
  notes?: string
  /** Where its video was stopped. */
  place?: Place
  questions?: Question[]
  files?: Attached[]
}
/** One of Files, by its id there. The name is for when it is gone. */
export type Attached = { id: string; name: string }
/** Something to answer from memory. `step` is how many times in a row it was known, and `due` the day it comes back. */
export type Question = { id: string; ask: string; answer: string; step: number; due?: string }
/** A moment in a video, in whole seconds. `url` is the link it belongs to, and `video` the one it was at, where that is a playlist. */
export type Place = { url: string; at: number; video?: string }
export type Section = {
  id: string
  title: string
  lectures: Lecture[]
  /** How many lectures there will be in all, which keeps space for those that are not here yet. */
  expected?: number
}
export type Course = {
  id: string
  title: string
  /** A name from ICONS. One of another version stays, and shows as a book. */
  icon: string
  about?: string
  /** The provider and the page of the course. */
  from?: Link
  sections: Section[]
  expected?: number
  /** The day it should be finished. */
  finish?: string
  /** The days of the week for it, with Sunday as 0. Without them it is every day. */
  days?: number[]
  /** The day it was put away. It keeps everything, but is no longer carried on with or counted. */
  archived?: string
  /** The lecture opened last, and when. */
  last?: { lecture: string; at: number }
}
/** Not there until the first course, so that data without it stays the same. */
export type LmsData = { courses?: Course[] }

/** The most that a count of lectures or minutes can be. */
export const MOST = 9999

const sum = <T>(all: T[], of: (one: T) => number) => all.reduce((n, one) => n + of(one), 0)
export const lecturesOf = (course: Course): Lecture[] => course.sections.flatMap((s) => s.lectures)
export const isFinished = (l: Lecture) => l.done !== undefined
export const isArchived = (c: Course) => c.archived !== undefined

/** Where a lecture lives in the address, after the #. */
export const keyOf = (course: Course, lecture: Lecture) => `${course.id}/${lecture.id}`

/** The lecture to carry on with: the last one opened, or the next unfinished one after it, going around to any skipped earlier. */
export function currentIn(course: Course): Lecture | undefined {
  const all = lecturesOf(course)
  const at = Math.max(0, all.findIndex((l) => l.id === course.last?.lecture))
  return [...all.slice(at), ...all.slice(0, at)].find((l) => !isFinished(l))
}

/** The course to carry on with: the last one opened that has something left, or else the first one that has. */
export function courseNow(courses: Course[]): Course | undefined {
  return courses.filter((c) => !isArchived(c) && currentIn(c)).sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0))[0]
}

/** How many lectures a section or a course will have. What is there counts when it is more than was expected. */
export const roomIn = (s: Section) => Math.max(s.lectures.length, s.expected ?? 0)
export const sizeOf = (c: Course) => Math.max(sum(c.sections, roomIn), c.expected ?? 0)

/** Lectures finished, those that are here, and all that are expected. */
export type Count = { done: number; here: number; all: number }
export const countIn = (s: Section): Count => ({ done: s.lectures.filter(isFinished).length, here: s.lectures.length, all: roomIn(s) })
export function countOf(courses: Course[]): Count {
  const all = courses.flatMap(lecturesOf)
  return { done: all.filter(isFinished).length, here: all.length, all: sum(courses, sizeOf) }
}
/** Rounded down, so that 100 means all of it. Anything done is at least 1. */
export const percent = (part: number, whole: number) => (part && whole ? Math.min(100, Math.max(1, Math.floor((100 * part) / whole))) : 0)

const averageOf = (lectures: Lecture[]) => {
  const known = lectures.flatMap((l) => l.minutes ?? [])
  return known.length ? sum(known, Number) / known.length : null
}
export type Time = { done: number; left: number; doneGuessed: boolean; leftGuessed: boolean; average: number }
/** Minutes done and left. Lectures without minutes, and those not here yet, count as the average of their course, or else of all of these. null when nothing is known. */
export function timeOf(courses: Course[]): Time | null {
  const average = averageOf(courses.flatMap(lecturesOf))
  if (average === null) return null
  const time: Time = { done: 0, left: 0, doneGuessed: false, leftGuessed: false, average }
  for (const course of courses) {
    const lectures = lecturesOf(course)
    const each = averageOf(lectures) ?? average
    for (const l of lectures) {
      const [what, guessed] = isFinished(l) ? ['done', 'doneGuessed'] as const : ['left', 'leftGuessed'] as const
      time[what] += l.minutes ?? each
      time[guessed] ||= l.minutes === undefined
    }
    const missing = sizeOf(course) - lectures.length
    time.left += missing * each
    time.leftGuessed ||= missing > 0
  }
  return time
}
/** The lectures finished, with their minutes as above. `minutes` is null when nothing is known. */
export function finishedIn(courses: Course[]) {
  const average = averageOf(courses.flatMap(lecturesOf))
  return courses.flatMap((c) => {
    const lectures = lecturesOf(c)
    const each = averageOf(lectures) ?? average
    return lectures.flatMap((l) => (l.done ? [{ day: l.done, title: l.title, minutes: l.minutes ?? each, guessed: l.minutes === undefined }] : []))
  })
}

/** Lectures a week over the last four weeks, and the day all will be finished at that pace. null until there is a week to go by, with something finished on three days of it. */
export function paceOf(courses: Course[], today: string): { week: number; until: string | null } | null {
  const days = courses.flatMap(lecturesOf).flatMap((l) => (l.done && l.done <= today ? l.done : []))
  if (!days.length) return null
  const first = days.reduce((a, b) => (a < b ? a : b))
  const span = Math.min(28, dayNumber(today) - dayNumber(first) + 1)
  const since = addDays(today, 1 - span)
  const lately = days.filter((d) => d >= since)
  if (span < 7 || new Set(lately).size < 3) return null
  const { done, all } = countOf(courses)
  return { week: (lately.length * 7) / span, until: all > done ? addDays(today, Math.ceil(((all - done) * span) / lately.length)) : null }
}
const WEEK = [0, 1, 2, 3, 4, 5, 6]
/**
 * What it takes from today on to be finished in time, or null without a day for it or with nothing left to do. `days` are the days that are left for it, today too, and `week`
 * and `each` the lectures for a week and for one of those days. `share` is the part of what is left that a week takes. `reached` is null while there is no pace to go by.
 */
export function planOf(course: Course, today: string): { left: number; days: number; week: number; each: number; share: number; short: boolean; reached: boolean | null } | null {
  const { done, all } = countOf([course])
  const left = all - done
  if (!course.finish || !left) return null
  const own = course.days?.length ? course.days : WEEK
  const span = Math.max(0, dayNumber(course.finish) - dayNumber(today) + 1)
  // Day 0 was a Thursday.
  const days = Math.floor(span / 7) * own.length + WEEK.slice(0, span % 7).filter((n) => own.includes((dayNumber(today) + 4 + n) % 7)).length
  const share = days ? Math.min(1, own.length / days) : 1
  const pace = paceOf([course], today)
  return { left, days, week: left * share, each: left / (days || 1), share, short: days <= own.length, reached: pace?.until ? pace.until <= course.finish : null }
}
/** Lectures finished in each of the last eight weeks of seven days, the latest last. */
export function weeksOf(courses: Course[], today: string): number[] {
  const weeks = Array<number>(8).fill(0)
  for (const { done } of courses.flatMap(lecturesOf)) {
    const ago = done ? Math.floor((dayNumber(today) - dayNumber(done)) / 7) : -1
    if (ago >= 0 && ago < 8) weeks[7 - ago]++
  }
  return weeks
}

export function timeText(minutes: number): string {
  const all = Math.round(minutes)
  if (all < 60) return `${all} min`
  if (all >= 600) return `${Math.round(all / 60)} h`
  return `${Math.floor(all / 60)} h${all % 60 ? ` ${all % 60} min` : ''}`
}

/** An estimate says so, and is only as exact as it can be. */
export const guessText = (minutes: number, guessed: boolean) => (guessed && minutes ? `about ${timeText(minutes < 120 ? minutes : Math.round(minutes / 60) * 60)}` : timeText(minutes))

/** Without capitals and accents. Only the marks of Latin, Greek and Cyrillic letters, as in other scripts they are letters of their own. */
export const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
/** The line of a note that one of the words is on, from shortly before it. */
function lineWith(note: string, words: string[]): string {
  const line = note.split('\n').find((l) => words.some((w) => plain(l).includes(w))) ?? ''
  const at = Math.min(...words.map((w) => plain(line).indexOf(w)).filter((i) => i >= 0)) - 40
  return `${at > 0 ? '…' : ''}${line.slice(Math.max(0, at)).trim().slice(0, 200)}`
}
/** Something found, what it is on, and the address of it after the #. */
export type Found = { kind: 'Course' | 'Section' | 'Lecture' | 'Note' | 'Question'; key: string; title: string; where: string }
/** All that has every word: courses first, then what is in them. */
export function searchIn(courses: Course[], words: string): Found[] {
  const all = plain(words).split(/\s+/).filter(Boolean)
  if (!all.length) return []
  const found: Found[] = []
  const look = (kind: Found['kind'], text: string, key: string, title: string, where: string) => {
    const own = plain(text)
    if (all.every((w) => own.includes(w))) found.push({ kind, key, title, where })
  }
  for (const c of courses) {
    look('Course', c.title, c.id, c.title, [c.from?.name, isArchived(c) && 'Archived'].filter(Boolean).join(', '))
    for (const s of c.sections) {
      look('Section', s.title, `${c.id}/${s.id}`, s.title, c.title)
      for (const l of s.lectures) {
        const [key, where] = [keyOf(c, l), `${c.title}, ${l.title}`]
        look('Lecture', l.title, key, l.title, `${c.title}, ${s.title}`)
        if (l.notes) look('Note', l.notes, `${key}/note`, lineWith(l.notes, all), where)
        for (const q of l.questions ?? []) look('Question', `${q.ask}\n${q.answer}`, `${key}/${q.id}`, q.ask, where)
      }
    }
  }
  const order = ['Course', 'Section', 'Lecture', 'Note', 'Question']
  return found.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
}

export const changeCourse = (courses: Course[], id: string, edit: (course: Course) => Course) => courses.map((c) => (c.id === id ? edit(c) : c))
/** One step among those that are archived too, or not. */
export function moveCourse(courses: Course[], id: string, step: -1 | 1): Course[] {
  const course = courses.find((c) => c.id === id)
  if (!course) return courses
  const group = courses.filter((c) => isArchived(c) === isArchived(course))
  return swap(courses, course, group[group.indexOf(course) + step])
}

export const changeSection = (course: Course, id: string, edit: (section: Section) => Section): Course => ({ ...course, sections: course.sections.map((s) => (s.id === id ? edit(s) : s)) })
export const deleteSection = (course: Course, id: string): Course => ({ ...course, sections: course.sections.filter((s) => s.id !== id) })
export function moveSection(course: Course, id: string, step: -1 | 1): Course {
  const at = course.sections.findIndex((s) => s.id === id)
  return at < 0 ? course : { ...course, sections: swap(course.sections, course.sections[at], course.sections[at + step]) }
}

export const addLectures = (course: Course, section: string, lectures: Lecture[]) => changeSection(course, section, (s) => ({ ...s, lectures: [...s.lectures, ...lectures] }))
export const changeLecture = (course: Course, id: string, edit: (lecture: Lecture) => Lecture): Course => ({
  ...course, sections: course.sections.map((s) => (s.lectures.some((l) => l.id === id) ? { ...s, lectures: s.lectures.map((l) => (l.id === id ? edit(l) : l)) } : s)),
})
export const deleteLecture = (course: Course, id: string): Course => ({ ...course, sections: course.sections.map((s) => ({ ...s, lectures: s.lectures.filter((l) => l.id !== id) })) })
/** Puts a lecture at a place in a section, or at its end. */
export function putLecture(course: Course, id: string, section: string, at = Infinity): Course {
  const lecture = lecturesOf(course).find((l) => l.id === id)
  if (!lecture || !course.sections.some((s) => s.id === section)) return course
  return changeSection(deleteLecture(course, id), section, (s) => ({ ...s, lectures: s.lectures.toSpliced(at, 0, lecture) }))
}
/** One step up or down, and past the end of its section into the next one. The same course when there is nowhere to go. */
export function stepLecture(course: Course, id: string, step: -1 | 1): Course {
  const from = course.sections.findIndex((s) => s.lectures.some((l) => l.id === id))
  if (from < 0) return course
  const at = course.sections[from].lectures.findIndex((l) => l.id === id) + step
  if (at >= 0 && at < course.sections[from].lectures.length) return putLecture(course, id, course.sections[from].id, at)
  const next = course.sections[from + step]
  return next ? putLecture(course, id, next.id, step > 0 ? 0 : Infinity) : course
}

export const toggleLecture = (course: Course, id: string, today: string) => changeLecture(course, id, ({ done, ...l }) => (done === undefined ? { ...l, done: today } : l))
/**
 * Puts what was typed, which made `is` out of `was`, in the text as it is now. Those differ when another tab saved something at the same moment, and then both stay.
 * What was taken out is only taken out where it still is.
 */
export function retype(now: string, was: string, is: string): string {
  if (now === was || now === is) return is
  let [from, end] = [0, 0]
  while (from < Math.min(was.length, is.length) && was[from] === is[from]) from++
  while (end < Math.min(was.length, is.length) - from && was.at(-1 - end) === is.at(-1 - end)) end++
  const [old, made] = [was.slice(0, was.length - end), is.slice(from, is.length - end)]
  return now.startsWith(old) ? now.slice(0, from) + made + now.slice(old.length) : now + made
}
/** An empty note is none. */
export const writeNote = (course: Course, id: string, was: string, is: string) => changeLecture(course, id, ({ notes = '', ...l }) => {
  const next = retype(notes, was, is)
  return next ? { ...l, notes: next } : l
})
/** The days until a question comes back, longer each time it is known. */
const GAPS = [1, 3, 7, 16, 35, 90]
/** A new one was just written, so it comes tomorrow. */
export const newQuestion = (id: string, ask: string, answer: string, today: string): Question => ({ id, ask, answer, step: 0, due: addDays(today, GAPS[0]) })
/** Without any left, the lecture is as it was before the first. */
export const editQuestions = (course: Course, lecture: string, edit: (all: Question[]) => Question[]) => changeLecture(course, lecture, ({ questions = [], ...l }) => {
  const next = edit(questions)
  return next.length ? { ...l, questions: next } : l
})
export const attach = (course: Course, lecture: string, { id, name }: Attached) => changeLecture(course, lecture, (l) => (l.files?.some((f) => f.id === id) ? l : { ...l, files: [...(l.files ?? []), { id, name }] }))
/** Takes a file off a lecture. It stays in Files. */
export const detach = (course: Course, lecture: string, id: string) => changeLecture(course, lecture, ({ files = [], ...l }) => {
  const next = files.filter((f) => f.id !== id)
  return next.length ? { ...l, files: next } : l
})
export const isDue = (q: Question, today: string) => !q.due || q.due <= today
export type Asked = { course: Course; lecture: Lecture; question: Question }
export const questionsIn = (courses: Course[]): Asked[] => courses.flatMap((course) => lecturesOf(course).flatMap((lecture) => (lecture.questions ?? []).map((question) => ({ course, lecture, question }))))
/** The questions to go through today, those that wait longest first, and the day the next one comes when there are none. Archived courses are left alone. */
export function dueOn(courses: Course[], today: string): { due: Asked[]; next?: string } {
  const all = questionsIn(courses.filter((c) => !isArchived(c))).sort((a, b) => (a.question.due ?? '').localeCompare(b.question.due ?? ''))
  return { due: all.filter((a) => isDue(a.question, today)), next: all.find((a) => !isDue(a.question, today))?.question.due }
}
/** One that was known comes back after a longer time, and any other starts over. One that is not due was answered in another tab already. */
export const answerQuestion = (course: Course, lecture: string, id: string, knew: boolean, today: string) => editQuestions(course, lecture, (all) => all.map((q) => {
  if (q.id !== id || !isDue(q, today)) return q
  const step = knew ? Math.min(q.step + 1, GAPS.length - 1) : 0
  return { ...q, step, due: addDays(today, GAPS[step]) }
}))
/** Remembers where the video of a lecture was stopped, or forgets it. The same courses when nothing changes. */
export function stopAt(courses: Course[], id: string, lecture: string, place?: Place): Course[] {
  const now = courses.find((c) => c.id === id)?.sections.flatMap((s) => s.lectures).find((l) => l.id === lecture)
  if (!now || JSON.stringify(now.place) === JSON.stringify(place)) return courses
  return changeCourse(courses, id, (c) => changeLecture(c, lecture, ({ place: _, ...l }) => (place ? { ...l, place } : l)))
}
/** Remembers the lecture that is on screen. The same courses when it is the last one already. */
export function visit(courses: Course[], id: string, lecture: string, at: number): Course[] {
  const course = courses.find((c) => c.id === id)
  if (!course || (course.last?.lecture === lecture && courses.every((c) => (c.last?.at ?? 0) <= course.last!.at))) return courses
  return changeCourse(courses, id, (c) => ({ ...c, last: { lecture, at } }))
}

const damaged = () => new Error('The courses are damaged')
/** Empty places in a list held nothing. Anything else that does not belong there did, so then all of it is set aside. */
export function listOf<T>(list: unknown, read: (one: any, i: number) => T): T[] {
  if (!Array.isArray(list ?? [])) throw damaged()
  return ((list ?? []) as unknown[]).filter((one) => one !== null).map((one, i) => {
    if (typeof one !== 'object' || Array.isArray(one)) throw damaged()
    return read(one, i)
  })
}
export function textOf(v: unknown, or = ''): string {
  if (typeof v === 'object' && v) throw damaged()
  return String(v ?? '').trim() ? String(v) : or
}
/** What was written, whatever became of it. Nothing of it is refused, as that would set all the courses aside. */
const writtenOf = (v: unknown) => (v === undefined || v === null || v === '' ? undefined : typeof v === 'string' ? v : JSON.stringify(v))
export const numberOf = (v: unknown) => {
  const n = typeof v === 'number' || typeof v === 'string' ? Math.round(Number(v)) : 0
  return n > 0 ? Math.min(n, MOST) : undefined
}
/** Something finished on a day that cannot be read is still finished. */
const dayOf = (v: unknown) => (v === undefined || v === null || v === false ? undefined : isDay(v) ? (v as string) : '')
const weekdaysOf = (v: unknown) => {
  const days = Array.isArray(v) ? WEEK.filter((d) => v.includes(d)) : []
  return days.length ? days : undefined
}
const linkOf = (l: any): Link => ({ ...l, name: textOf(l.name), url: textOf(l.url) })
/** One that is not a question holds something that was written, so that is what it asks. */
const questionsOf = (v: unknown): Question[] | undefined => {
  const ids = new Set<string>()
  const all = [v].flat().filter((q) => q !== undefined && q !== null).map((q: any, i): Question => {
    const own = typeof q === 'object' && !Array.isArray(q) ? q : { ask: q }
    const step = Math.round(Number(own.step)) || 0
    return clean({ ...own, id: idOf(ids, own.id, `question-${i + 1}`), ask: writtenOf(own.ask) ?? '', answer: writtenOf(own.answer) ?? '', step: Math.min(Math.max(step, 0), GAPS.length - 1), due: isDay(own.due) ? own.due : undefined })
  })
  return all.length ? all : undefined
}
/** One without a sound id is shown as gone, by whatever was written. */
const filesOf = (v: unknown): Attached[] | undefined => {
  const ids = new Set<string>()
  const all = [v].flat().filter((f) => f !== undefined && f !== null).map((f: any, i): Attached => {
    const own = typeof f === 'object' && !Array.isArray(f) ? f : { name: f }
    return { ...own, id: idOf(ids, own.id, `file-${i + 1}`), name: writtenOf(own.name) ?? 'Untitled' }
  })
  return all.length ? all : undefined
}
const placeOf = (v: any): Place | undefined => (typeof v?.url === 'string' && Number.isFinite(v.at) && v.at >= 0 ? v : undefined)
/** One that is missing, cannot be in an address or is there twice gets another, always the same one. */
export function idOf(ids: Set<string>, id: unknown, or: string) {
  let own = typeof id === 'string' && /^[\w-]+$/.test(id) ? id : or
  while (ids.has(own)) own += '-'
  ids.add(own)
  return own
}
export const clean = <T extends object>(all: T): T => Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined)) as T

/** Repairs what it can, and throws when something that was written would be lost. */
export function readCourses(saved: unknown): Course[] {
  if (!Array.isArray(saved)) throw damaged()
  const ids = new Set<string>()
  return listOf(saved, (c, i): Course => {
    const [own, sections] = [new Set<string>(), new Set<string>()]
    const id = idOf(ids, c.id, `course-${i + 1}`)
    if (typeof (c.from ?? {}) !== 'object') throw damaged()
    return clean({
      ...c, id,
      title: textOf(c.title, 'Untitled'),
      icon: textOf(c.icon, 'book'),
      about: c.about === undefined ? undefined : textOf(c.about),
      from: c.from ? linkOf(c.from) : undefined,
      sections: listOf(c.sections, (s, k): Section => clean({
        ...s,
        id: idOf(sections, s.id, `section-${k + 1}`),
        title: textOf(s.title, 'Untitled'),
        lectures: listOf(s.lectures, (l, n): Lecture => clean({
          ...l,
          id: idOf(own, l.id, `lecture-${k + 1}-${n + 1}`),
          title: textOf(l.title, 'Untitled'),
          minutes: numberOf(l.minutes),
          links: l.links === undefined ? undefined : listOf(l.links, linkOf),
          done: dayOf(l.done),
          notes: writtenOf(l.notes),
          place: placeOf(l.place),
          questions: questionsOf(l.questions),
          files: filesOf(l.files),
        })),
        expected: numberOf(s.expected),
      })),
      expected: numberOf(c.expected),
      finish: isDay(c.finish) ? c.finish : undefined,
      days: weekdaysOf(c.days),
      archived: dayOf(c.archived),
      last: typeof c.last?.lecture === 'string' && Number.isFinite(c.last.at) ? c.last : undefined,
    })
  })
}
