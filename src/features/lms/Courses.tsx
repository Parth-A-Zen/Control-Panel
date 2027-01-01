import { Fragment, useState } from 'react'
import { BIN, PEN, TileMenu } from '../../ui/TileMenu.tsx'
import { DOWN, Icon, PLUS } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { PageLink, go } from '../../ui/nav.tsx'
import type { EditCourses } from './Lms.tsx'
import { Find, Results } from './Search.tsx'
import { CourseForm, Emblem, NEXT, Track, plural, useFocusNext, verb } from './parts.tsx'
import { changeCourse, countOf, courseNow, currentIn, dueOn, guessText, isArchived, keyOf, moveCourse, paceOf, percent, timeOf, type Course } from './rules.ts'

export const BOX = 'M4 5h16v4H4zM5.500 9v10.500h13V9M10 13h4'
export const RETURN = 'M9 7l-5 5 5 5M4 12h10a5 5 0 015 5v2'

type Props = { words: string; setWords: (words: string) => void; courses: Course[]; today: string; edit: EditCourses; archive: (course: Course) => void; remove: (course: Course) => void }

export function Courses({ words, setWords, courses, today, edit, archive, remove }: Props) {
  const [menu, setMenu] = useState<string | null>(null)
  /** The courses being changed. '' is for a new one. */
  const [editing, setEditing] = useState<string[]>([])
  const [old, setOld] = useState(false)
  const focusNext = useFocusNext()
  const [active, archived] = [courses.filter((c) => !isArchived(c)), courses.filter(isArchived)]
  const now = courseNow(courses)
  const lecture = now && currentIn(now)!
  const count = countOf(active)
  const adding = editing.includes('')
  const due = dueOn(courses, today).due.length

  const open = (id: string) => {
    setMenu(null)
    setEditing([...editing, id])
  }
  const close = (id: string) => {
    focusNext.current = id ? `course-${id}` : 'new-course'
    setEditing((all) => all.filter((e) => e !== id))
  }
  const leave = (course: Course, group: Course[], how: (course: Course) => void) => {
    const at = group.indexOf(course)
    focusNext.current = group.length > 1 ? `course-${(group[at + 1] ?? group[at - 1]).id}` : 'new-course'
    setMenu(null)
    how(course)
  }

  const card = (c: Course, i: number, group: Course[]) => {
    if (editing.includes(c.id)) {
      return (
        <li key={`edit ${c.id}`} className="lms-wide plate" data-glide>
          <CourseForm course={c} close={() => close(c.id)} save={(fields) => edit(`Changed “${fields.title}”`, (all) => changeCourse(all, c.id, (c) => ({ ...c, ...fields })))} />
        </li>
      )
    }
    const { done, here, all } = countOf([c])
    const step = (by: -1 | 1, name: string, icon: string, end: boolean) => (
      <button aria-label={name} title={name} aria-disabled={end} onClick={() => end || edit(`Moved “${c.title}”`, (all) => moveCourse(all, c.id, by))}><Icon path={icon} /></button>
    )
    return (
      <li key={c.id} className="tile lms-card" data-glide data-name={`course ${c.id}`} data-open={menu === c.id}>
        <PageLink id={`course-${c.id}`} className="plate" data-whole href={`/lms#${c.id}`}>
          <Emblem course={c} now={c === now} />
          <h3>{c.title}</h3>
          {c.from?.name && <span className="when">{c.from.name}</span>}
          <Track course={c} at={currentIn(c)?.id} />
          <span className="lms-count">{all ? <><b>{percent(done, all)}%</b> {done} of {all}{here < all && <span className="when">, {here} here</span>}</> : <span className="when">No lectures yet</span>}</span>
        </PageLink>
        <TileMenu name={c.title} open={menu === c.id} setOpen={(on) => setMenu(on ? c.id : null)}>
          <div className="steps">
            {step(-1, 'Move earlier', 'M19 12H5M11 6l-6 6 6 6', i === 0)}
            {step(1, 'Move later', 'M5 12h14M13 6l6 6-6 6', i === group.length - 1)}
          </div>
          <button onClick={() => open(c.id)}><Icon path={PEN} />Edit</button>
          <button onClick={() => leave(c, group, archive)}><Icon path={isArchived(c) ? RETURN : BOX} />{isArchived(c) ? 'Bring back' : 'Archive'}</button>
          <button onClick={() => leave(c, group, remove)}><Icon path={BIN} />Delete</button>
        </TileMenu>
      </li>
    )
  }

  return (
    <>
      <Moves />
      <header className="lms-top">
        <h1 tabIndex={-1}>LMS</h1>
        {courses.length > 0 && <button id="new-course" className="lms-button" data-calm={!!now} aria-expanded={adding} onClick={() => (adding ? close('') : open(''))}><Icon path={PLUS} />New course</button>}
      </header>
      {adding && (
        <section className="plate" data-glide aria-label="New course">
          <CourseForm
            close={() => close('')}
            save={(fields) => {
              const id = crypto.randomUUID()
              const section = { id: crypto.randomUUID(), title: 'Lectures', lectures: [] }
              edit(`Created “${fields.title}”`, (all) => [...all, { id, ...fields, sections: [section] }])
              go(`/lms#${id}`)
            }}
          />
        </section>
      )}
      {courses.length > 0 && <Find key="find" words={words} setWords={setWords} />}
      {!courses.length && !adding && (
        <button id="new-course" className="start" onClick={() => open('')}>
          Make your first course
        </button>
      )}

      {words.trim() && courses.length > 0 ? <Results key="found" courses={courses} words={words} /> : <Fragment key="all">
      {now && lecture ? (
        <PageLink key={now.id} data-glide className="plate lms-next" href={`/lms#${keyOf(now, lecture)}`} aria-label={`${verb(now)}: ${lecture.title}, ${now.title}`}>
          <span className="lms-from">{now.title}</span>
          <strong key={lecture.id} data-glide>{lecture.title}</strong>
          <Track course={now} at={lecture.id} />
          <span className="lms-button">{verb(now)}<Icon path={NEXT} /></span>
        </PageLink>
      ) : count.here > 0 && (
        <p className="plate lms-next"><strong>{count.done === count.all ? 'Every course is finished' : 'All that is here is finished'}</strong></p>
      )}

      {due > 0 && (
        <PageLink key="due" data-glide data-whole className="plate lms-due" href="/lms#/review">
          <span><b>{plural(due, 'question')}</b> to review</span>
          <span className="lms-button" data-calm="true">Review<Icon path={NEXT} /></span>
        </PageLink>
      )}

      {active.length > 0 && (
        <section aria-label="Courses">
          <h2>Courses</h2>
          {count.all > 0 && <Summary courses={active} today={today} />}
          <ul className="lms-courses">{active.map(card)}</ul>
        </section>
      )}
      {archived.length > 0 && (
        <section aria-label="Archived">
          <button className="quiet lms-fold" aria-expanded={old} onClick={() => setOld(!old)}><Icon path={DOWN} />Archived <span className="when">{archived.length}</span></button>
          {old && <ul className="lms-courses" data-glide>{archived.map(card)}</ul>}
        </section>
      )}
      </Fragment>}
    </>
  )
}

/** How all the courses stand, on one line. */
function Summary({ courses, today }: { courses: Course[]; today: string }) {
  const { done, all } = countOf(courses)
  const time = timeOf(courses)
  const pace = paceOf(courses, today)
  return (
    <p className="lms-summary" data-glide>
      <span><b>{percent(done, all)}%</b> {done} of {plural(all, 'lecture')}</span>
      {time && time.left > 0 && <span>{guessText(time.left, time.leftGuessed)} left</span>}
      {pace && <span>{weekText(pace.week)} a week lately</span>}
    </p>
  )
}
export const weekText = (n: number) => (n < 10 ? n.toFixed(1).replace(/\.0$/, '') : String(Math.round(n)))
