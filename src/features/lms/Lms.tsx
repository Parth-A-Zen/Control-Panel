import { Fragment, useEffect, useRef, useState } from 'react'
import { Icon } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { PAGES, PageLink } from '../../ui/nav.tsx'
import { courseNow, currentIn, keysOf, toggleDone, visit, type Course, type Key, type Lesson, type Progress } from './rules.ts'
import { COURSES, PROGRESS } from './sample.ts'
import './lms.css'

const CHECK = 'M5 12.500l4.500 4.500L19 7.500'
const BACK = 'M14.500 6l-6 6 6 6'
const NEXT = 'M9.500 6l6 6-6 6'
const TREE = PAGES.find((p) => p.path === '/tree')!.icon

/** Kept while the app is open, so that a visit to another page does not lose it. */
let kept = PROGRESS

const hrefOf = (key: Key) => `/lms#${key}`
const here = () => location.hash.slice(1)
const lessonsOf = (course: Course) => course.sections.flatMap((s) => s.lessons)

/** Courses, one course, or one lesson. The part of the address after the # says which, so Back and reloading work. */
export function Lms() {
  const [key, setKey] = useState(here)
  const [progress, setProgress] = useState(kept)
  const main = useRef<HTMLElement>(null)
  const shown = useRef(key)
  kept = progress

  useEffect(() => {
    const onMove = () => setKey(here())
    addEventListener('popstate', onMove)
    return () => removeEventListener('popstate', onMove)
  }, [])
  // The link that was followed is gone, so carry on from the heading of what replaced it.
  useEffect(() => {
    if (shown.current !== key) main.current!.querySelector<HTMLElement>('h1:not([inert])')!.focus({ preventScroll: true })
    shown.current = key
  }, [key])

  const course = COURSES.find((c) => c.id === key.split('/')[0])
  const at = course ? keysOf(course).indexOf(key) : -1
  useEffect(() => {
    if (at >= 0) setProgress((p) => visit(p, key))
  }, [key, at])

  return (
    // Going deeper slides one way, and coming back the other. From one lesson to the next only what differs moves.
    <main ref={main} key={at >= 0 ? `${course!.id}/` : course?.id} className="lms" data-order={at >= 0 ? 2 : course ? 1 : 0} data-view={at >= 0 ? 'lesson' : course ? 'course' : 'all'}>
      <Moves />
      {!course ? <All progress={progress} />
        : at < 0 ? <OneCourse course={course} progress={progress} />
        : <OneLesson course={course} at={at} progress={progress} toggle={() => setProgress((p) => toggleDone(p, key))} />}
    </main>
  )
}

function All({ progress }: { progress: Progress }) {
  const now = courseNow(COURSES, progress)
  const next = now && currentIn(now, progress)!
  const lesson = now && lessonsOf(now)[keysOf(now).indexOf(next!)]
  return (
    <>
      <h1 tabIndex={-1}>LMS</h1>
      {now && lesson ? (
        <PageLink className="plate lms-next" href={hrefOf(next!)} aria-label={`${verb(now, progress)}: ${lesson.title}, ${now.title}`}>
          <span className="lms-from">{now.title}</span>
          <strong>{lesson.title}</strong>
          <Track course={now} progress={progress} at={next} />
          <span className="lms-button">{verb(now, progress)}<Icon path={NEXT} /></span>
        </PageLink>
      ) : (
        <p className="plate lms-next"><strong>Every course is finished</strong></p>
      )}

      <section aria-label="Courses">
        <h2>Courses</h2>
        <ul className="lms-courses">
          {COURSES.map((c) => (
            <li key={c.id}>
              <PageLink className="plate" href={hrefOf(c.id)}>
                <Emblem course={c} progress={progress} now={c === now} />
                <h3>{c.title}</h3>
                <span className="lms-skill"><Icon path={TREE} /><span className="sr-only">Grows </span>{c.skill}</span>
                <Track course={c} progress={progress} at={currentIn(c, progress)} />
              </PageLink>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

function OneCourse({ course, progress }: { course: Course; progress: Progress }) {
  const next = currentIn(course, progress)
  return (
    <>
      <PageLink className="lms-back" href="/lms"><Icon path={BACK} />All courses</PageLink>
      <header className="lms-head">
        <Emblem course={course} progress={progress} now={!!next} />
        <div>
          <h1 tabIndex={-1}>{course.title}</h1>
          <PageLink className="lms-skill" href="/tree" aria-label={`Grows ${course.skill}, open the Tree`}><Icon path={TREE} />{course.skill}</PageLink>
        </div>
        {next && <PageLink className="lms-button" href={hrefOf(next)}>{verb(course, progress)}<Icon path={NEXT} /></PageLink>}
      </header>
      {course.sections.map((s) => (
        <section key={s.title} className="plate" aria-label={s.title}>
          <h2>{s.title}</h2>
          <ol className="lms-lessons">
            {s.lessons.map((l) => {
              const key = `${course.id}/${l.id}`
              const done = progress.done.includes(key)
              return (
                <li key={key} data-state={done ? 'done' : key === next ? 'now' : 'ahead'}>
                  <PageLink href={hrefOf(key)} aria-current={key === next ? 'step' : undefined}>
                    <i className="gem">{done && <Icon path={CHECK} />}</i>
                    <span className="title">{l.title}{done && <span className="sr-only">, finished</span>}</span>
                    <span className="when">{l.minutes} min</span>
                  </PageLink>
                </li>
              )
            })}
          </ol>
        </section>
      ))}
    </>
  )
}

function OneLesson({ course, at, progress, toggle }: { course: Course; at: number; progress: Progress; toggle: () => void }) {
  const keys = keysOf(course)
  const lessons: Lesson[] = lessonsOf(course)
  const lesson = lessons[at]
  const done = progress.done.includes(keys[at])
  return (
    <>
      <PageLink className="lms-back" href={hrefOf(course.id)}><Icon path={BACK} />{course.title}</PageLink>
      <Track course={course} progress={progress} at={keys[at]} />
      <article className="plate">
       <Fragment key={lesson.id}>
        <h1 tabIndex={-1} data-order={at}>{lesson.title}</h1>
        {/* Room for a player. Nothing is loaded yet. */}
        {lesson.video && <div className="lms-video" data-order={at} role="img" aria-label="Video, not added yet"><i className="gem"><Icon path="M9 6.500v11l8.500-5.500z" /></i></div>}
        <div className="lms-text" data-order={at}>{lesson.text.map((t) => <p key={t}>{t}</p>)}</div>
        {lesson.link && (
          <a className="lms-link" data-order={at} href={lesson.link.url} target="_blank" rel="noreferrer">
            <span><b>{lesson.link.name}</b> <span className="when">{new URL(lesson.link.url).hostname}</span></span>
            <Icon path="M8 16L17 7M9.500 7H17v7.500" /><span className="sr-only">, opens a new tab</span>
          </a>
        )}
       </Fragment>
      </article>
      <nav className="lms-foot" aria-label="Lessons">
        {at > 0 && <PageLink className="lms-button" data-calm="true" href={hrefOf(keys[at - 1])} aria-label={`Previous: ${lessons[at - 1].title}`}><Icon path={BACK} />Previous</PageLink>}
        {/* The gold one is always the step to take: finish first, then move on. */}
        <button className="lms-button" data-calm={done} aria-label={done ? 'Finished, reopen this lesson' : undefined} onClick={toggle}><Icon path={CHECK} /><span key={`${done}`} data-glide>{done ? 'Finished' : 'Mark as finished'}</span></button>
        {at < keys.length - 1
          ? <PageLink className="lms-button" data-calm={!done} href={hrefOf(keys[at + 1])} aria-label={`Next: ${lessons[at + 1].title}`}>Next<Icon path={NEXT} /></PageLink>
          : <PageLink className="lms-button" data-calm={!done} href={hrefOf(course.id)}>To the course<Icon path={NEXT} /></PageLink>}
      </nav>
    </>
  )
}

const verb = (course: Course, { done, recent }: Progress) => (keysOf(course).some((k) => done.includes(k) || recent.includes(k)) ? 'Continue' : 'Start')

function Emblem({ course, progress, now }: { course: Course; progress: Progress; now: boolean }) {
  return <i className="gem lms-emblem" data-state={!currentIn(course, progress) ? 'done' : now ? 'now' : 'ahead'}><Icon path={course.icon} /></i>
}

/** A course as a level map: a stop for each lesson, with one of them lit. */
function Track({ course, progress, at }: { course: Course; progress: Progress; at?: Key }) {
  const keys = keysOf(course)
  return (
    <div className="lms-track">
      <span className="sr-only">{keys.filter((k) => progress.done.includes(k)).length} of {keys.length} lessons finished</span>
      <ol aria-hidden="true">
        {keys.map((k) => <li key={k} data-state={progress.done.includes(k) ? 'done' : 'ahead'} data-at={k === at}><i className="gem" /></li>)}
      </ol>
    </div>
  )
}
