import { useEffect, useRef, useState } from 'react'
import type { State } from '../../core/state.ts'
import { Icon } from '../../ui/icons.tsx'
import { Moves, calm } from '../../ui/moves.ts'
import { PageLink, go } from '../../ui/nav.tsx'
import { CoursePage } from './CoursePage.tsx'
import { Courses } from './Courses.tsx'
import { LessonPage } from './LessonPage.tsx'
import { Review } from './Review.tsx'
import type { Library } from './Attachments.tsx'
import { BACK } from './parts.tsx'
import { answerQuestion, changeCourse, courseNow, isArchived, lecturesOf, stopAt, visit, type Course, type Place } from './rules.ts'
import './lms.css'

type Edit = (state: State) => State
type Props = Library & {
  courses?: Course[]
  today: string
  /** Makes a change and offers to undo it. */
  change: (what: string, change: Edit) => void
  update: (change: Edit) => void
  /** Like update, for what nobody did on purpose. Keeps the undo that is on offer. */
  look: (change: Edit) => void
}
/** What the pages can do with all the courses. Without words for it, there is nothing to undo. */
export type EditCourses = (what: string, edit: (courses: Course[]) => Course[]) => void

const NONE: Course[] = []
const here = () => location.hash.slice(1)

/** Courses, one course, or one lesson. The part of the address after the # says which, so Back and reloading work. */
export function Lms({ courses = NONE, today, files, folders, tell, change, update, look }: Props) {
  const [key, setKey] = useState(here)
  const main = useRef<HTMLElement>(null)
  const shown = useRef(key)

  useEffect(() => {
    const onMove = () => setKey(here())
    addEventListener('popstate', onMove)
    return () => removeEventListener('popstate', onMove)
  }, [])
  /** What is looked for. It stays while something found is looked at, so that Back leads to the rest. */
  const [words, setWords] = useState('')
  const toField = useRef(false)
  const search = () => {
    const field = document.querySelector<HTMLInputElement>('#lms-find:not([inert] *)')
    field?.focus({ preventScroll: true })
    field?.select()
    field?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'instant' : 'smooth' })
    return !!field
  }
  // The link that was followed is gone, so carry on from the heading of what replaced it, or from what was found there.
  useEffect(() => {
    const [, second, third] = key.split('/')
    const spot = (third || second) && document.getElementById(`at-${third || second}`)
    if (toField.current) search()
    else if (shown.current !== key && spot && main.current!.contains(spot)) {
      spot.focus({ preventScroll: true })
      spot.scrollIntoView({ block: 'center' })
    } else if (shown.current !== key) main.current!.querySelector<HTMLElement>('h1:not([inert])')?.focus({ preventScroll: true })
    toField.current = false
    shown.current = key
  }, [key])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || (e.target as Element).matches('input:not([type=checkbox], [type=radio]), textarea')) return
      e.preventDefault()
      if (search() || !here()) return
      toField.current = true
      go('/lms')
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  // Without a course in front, it is one of the pages for all of them. No course can have that address, as an id is never empty.
  const [first, second, third] = key.split('/')
  const asks = !first && (second === 'review' || second === 'quiz')
  const [id, lectureId] = asks ? [third ?? '', ''] : [first, second]
  const course = courses.find((c) => c.id === id)
  const lecture = course && lecturesOf(course).find((l) => l.id === lectureId)
  const found = !!lecture
  /** A section has the page of its course, which opens with it unfolded. */
  const section = !lecture && course?.sections.find((s) => s.id === lectureId)?.id
  useEffect(() => {
    const at = Date.now()
    if (found && visit(courses, id, lectureId, at) !== courses) look((s) => ({ ...s, courses: visit(s.courses ?? [], id, lectureId, at) }))
  }, [key, found])

  // The player calls this for as long as it is there, so what was saved last is not looked up in what was on screen when it began.
  const newest = useRef(courses)
  newest.current = courses
  const stop = (id: string, lecture: string, place?: Place) => {
    if (stopAt(newest.current, id, lecture, place) !== newest.current) look((s) => ({ ...s, courses: stopAt(s.courses ?? [], id, lecture, place) }))
  }
  const edit: EditCourses = (what, how) => {
    const on: Edit = (s) => ({ ...s, courses: how(s.courses ?? []) })
    if (what) change(what, on)
    else update(on)
  }
  const editCourse = (what: string, how: (course: Course) => Course) => edit(what, (all) => changeCourse(all, id, how))
  const archive = (course: Course) => edit(`${isArchived(course) ? 'Brought back' : 'Archived'} “${course.title}”`, (all) => changeCourse(all, course.id, ({ archived, ...c }) => (archived === undefined ? { ...c, archived: today } : c)))
  const remove = (course: Course) => edit(`Deleted “${course.title}”`, (all) => all.filter((c) => c.id !== course.id))
  const view = !key ? 'all' : asks && (course || second === 'review') ? 'review' : !course || (lectureId && !lecture && !section) ? 'gone' : lecture ? 'lesson' : 'course'

  return (
    // Going deeper slides one way, and coming back the other. From one lesson to the next only what differs moves.
    <main ref={main} key={view === 'lesson' ? `${id}/` : view === 'gone' || view === 'review' ? key : id} className="lms" data-order={view === 'all' ? 0 : view === 'course' ? 1 : 2} data-view={view}>
      <Moves />
      {view === 'all' && <Courses words={words} setWords={setWords} courses={courses} today={today} edit={edit} archive={archive} remove={remove} />}
      {view === 'course' && <CoursePage course={course!} to={section || undefined} now={courseNow(courses) === course} today={today} edit={editCourse} archive={() => archive(course!)} remove={() => { remove(course!); go('/lms') }} />}
      {view === 'lesson' && <LessonPage course={course!} lecture={lecture!} today={today} library={{ files, folders, tell }} edit={editCourse} stop={(place) => stop(id, lectureId, place)} />}
      {view === 'review' && <Review courses={courses} course={second === 'quiz' ? course : undefined} today={today} answer={({ course, lecture, question }, knew) => edit('', (all) => changeCourse(all, course.id, (c) => answerQuestion(c, lecture.id, question.id, knew, today)))} />}
      {view === 'gone' && (
        <>
          <PageLink className="lms-back" href={course ? `/lms#${id}` : '/lms'}><Icon path={BACK} />{course ? course.title : 'All courses'}</PageLink>
          <section className="plate">
            <h1 tabIndex={-1}>This {lectureId ? 'lecture' : 'course'} is not here</h1>
            <p className="empty">It may have been deleted.</p>
          </section>
        </>
      )}
    </main>
  )
}
