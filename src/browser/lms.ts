/** Where a lesson lives in the address, after the #, and its name everywhere else: course id, slash, lesson id. */
export type Key = string
export type Lesson = {
  id: string
  title: string
  minutes: number
  /** Paragraphs. */
  text: string[]
  video?: boolean
  link?: { name: string; url: string }
}
export type Course = {
  id: string
  title: string
  icon: string
  /** The skill it grows on the Tree. */
  skill: string
  sections: { title: string; lessons: Lesson[] }[]
}
export type Progress = {
  done: Key[]
  /** Lessons opened, the latest first. */
  recent: Key[]
}

export const keysOf = (course: Course): Key[] => course.sections.flatMap((s) => s.lessons.map((l) => `${course.id}/${l.id}`))

/** The lesson to carry on with: the last one opened, or the next unfinished one after it, going around to any skipped earlier. */
export function currentIn(course: Course, { done, recent }: Progress): Key | undefined {
  const keys = keysOf(course)
  const at = Math.max(0, keys.indexOf(recent.find((k) => keys.includes(k)) ?? ''))
  return [...keys.slice(at), ...keys.slice(0, at)].find((k) => !done.includes(k))
}

/** The course to carry on with: the last one opened that is not finished, or else the first one that is not. */
export function courseNow(courses: Course[], progress: Progress): Course | undefined {
  const opened = progress.recent.flatMap((k) => courses.find((c) => c.id === k.split('/')[0]) ?? [])
  return [...opened, ...courses].find((c) => currentIn(c, progress))
}

export const visit = (p: Progress, key: Key): Progress => (p.recent[0] === key ? p : { ...p, recent: [key, ...p.recent.filter((k) => k !== key)] })
export const toggleDone = (p: Progress, key: Key): Progress => ({ ...p, done: p.done.includes(key) ? p.done.filter((k) => k !== key) : [...p.done, key] })
