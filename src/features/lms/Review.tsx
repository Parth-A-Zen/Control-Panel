import { useEffect, useRef, useState } from 'react'
import { longDate } from '../../ui/format.ts'
import { Icon } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { PageLink } from '../../ui/nav.tsx'
import { BACK, Bar, plural } from './parts.tsx'
import { dueOn, keyOf, questionsIn, type Asked, type Course } from './rules.ts'

const idOf = ({ course, lecture, question }: Asked) => `${course.id}/${lecture.id}/${question.id}`

/** Goes through questions one by one: those that are due, or all of one `course`, which changes nothing about when they come back. */
export function Review({ courses, course, today, answer }: { courses: Course[]; course?: Course; today: string; answer: (asked: Asked, knew: boolean) => void }) {
  const now = course ? questionsIn([course]) : dueOn(courses, today).due
  /** Which ones there are is settled at the start. `at` is the one it has come to. */
  const [round, setRound] = useState(() => ({ all: now.map(idOf), at: 0, knew: 0, not: 0 }))
  /** The question whose answer is shown. It is hidden again for the next one, however that came. */
  const [shown, setShown] = useState('')
  const button = useRef<HTMLButtonElement>(null)
  // One may be gone by now, or be answered in another tab.
  const here = new Map(now.map((a) => [idOf(a), a]))
  const at = round.all.findIndex((id, i) => i >= round.at && here.has(id))
  const id = round.all[at]
  const asked = here.get(id)
  const open = !!id && shown === id

  // What was pressed is gone, so carry on from what replaced it. That reads out the question or the answer too.
  const before = useRef(`${id}${open}`)
  useEffect(() => {
    if (before.current !== `${id}${open}`) (button.current ?? document.querySelector<HTMLElement>('.lms-ask h1:not([inert] *)'))?.focus({ preventScroll: true })
    before.current = `${id}${open}`
  })
  const next = (knew: boolean) => {
    if (!course) answer(asked!, knew)
    setShown('') // or once more with a single question would begin with its answer
    setRound({ ...round, at: at + 1, knew: round.knew + +knew, not: round.not + +!knew })
  }
  const again = dueOn(courses, today)
  return (
    <>
      <Moves />
      <PageLink className="lms-back" href={course ? `/lms#${course.id}` : '/lms'}><Icon path={BACK} />{course ? course.title : 'All courses'}</PageLink>
      <article className="plate lms-ask" aria-label={course ? 'Quiz' : 'Review'}>
        {asked ? (
          <>
            <Bar key="bar" done={at} here={round.all.length} all={round.all.length} />
            <p key="count" className="when"><span className="sr-only">Question </span>{at + 1} of {round.all.length}</p>
            <div key={id} className="lms-card-face" data-order={at}>
              <h1 id="asked" tabIndex={-1}>{asked.question.ask || 'Question'}</h1>
              <p className="when"><PageLink href={`/lms#${keyOf(asked.course, asked.lecture)}`}>{!course && `${asked.course.title}, `}{asked.lecture.title}</PageLink></p>
              {open && <p id="answer" className="lms-answer" data-glide>{asked.question.answer || 'No answer was written'}</p>}
            </div>
            <div key={`${open}`} className="lms-foot" data-glide>
              {open ? (
                <>
                  <button className="lms-button" data-calm="true" onClick={() => next(false)}>Not yet</button>
                  <button ref={button} className="lms-button" aria-describedby="answer" onClick={() => next(true)}>I knew it</button>
                </>
              ) : <button ref={button} className="lms-button" aria-describedby="asked" onClick={() => setShown(id)}>Show answer</button>}
            </div>
          </>
        ) : (
          <div key="end" className="lms-card-face" data-order={round.all.length}>
            <h1 tabIndex={-1}>{round.knew + round.not ? 'That was all of them' : course ? 'No questions yet' : 'Nothing to review today'}</h1>
            {round.knew + round.not > 0 && <p>{round.knew} known, {round.not} not yet{!course && round.not > 0 && ', back tomorrow'}</p>}
            {!course && !again.due.length && again.next && <p className="when">More on {longDate(again.next)}</p>}
            {!course && again.due.length > 0 && <p className="when">{plural(again.due.length, 'more question')} came up meanwhile</p>}
            {(course || again.due.length > 0) && now.length > 0 && <button className="lms-button" onClick={() => setRound({ all: now.map(idOf), at: 0, knew: 0, not: 0 })}>{course ? 'Once more' : 'Go on'}</button>}
          </div>
        )}
      </article>
    </>
  )
}
