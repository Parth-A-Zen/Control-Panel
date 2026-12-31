import { useState } from 'react'
import { DOWN, Icon } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { QuestionForm, useFocusNext } from './parts.tsx'
import { editQuestions, newQuestion, type Course, type Lecture } from './rules.ts'

/** The questions of a lecture. The answers stay out of sight until one is opened. `adding` shows an empty one below them. */
export function Questions({ lecture, order, today, edit, adding, setAdding }: {
  lecture: Lecture
  order: number
  today: string
  edit: (what: string, how: (course: Course) => Course) => void
  adding: boolean
  setAdding: (on: boolean) => void
}) {
  const [open, setOpen] = useState<string[]>([])
  const focusNext = useFocusNext()
  const questions = lecture.questions ?? []
  const close = (id: string, next = `at-${id}`) => {
    focusNext.current = next
    setOpen(open.filter((o) => o !== id))
  }
  return (
    <section className="lms-questions" data-order={order} aria-label="Questions">
      <Moves />
      <h2>Questions</h2>
      <ul>
        {questions.map((q, i) => (open.includes(q.id) ? (
          <li key={`edit ${q.id}`} className="lms-edit" data-glide>
            <QuestionForm
              question={q}
              close={() => close(q.id)}
              save={(fields) => edit('Changed a question', (c) => editQuestions(c, lecture.id, (all) => all.map((o) => (o.id === q.id ? { ...o, ...fields } : o))))}
              remove={() => {
                const beside = questions[i + 1] ?? questions[i - 1]
                close(q.id, beside ? `at-${beside.id}` : 'add-question')
                edit('Deleted a question', (c) => editQuestions(c, lecture.id, (all) => all.filter((o) => o.id !== q.id)))
              }}
            />
          </li>
        ) : (
          <li key={q.id} data-glide><button id={`at-${q.id}`} className="lms-question" aria-expanded={false} onClick={() => setOpen([...open, q.id])}><Icon path={DOWN} /><span>{q.ask || 'Question'}</span></button></li>
        )))}
        {adding && (
          <li key="new" className="lms-edit" data-glide>
            <QuestionForm
              close={() => {
                focusNext.current = 'add-question'
                setAdding(false)
              }}
              save={({ ask, answer }) => {
                const id = crypto.randomUUID()
                edit('Added a question', (c) => editQuestions(c, lecture.id, (all) => [...all, newQuestion(id, ask, answer, today)]))
              }}
            />
          </li>
        )}
      </ul>
    </section>
  )
}
