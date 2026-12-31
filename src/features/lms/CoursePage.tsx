import { useState, type ClipboardEvent, type CSSProperties, type FormEvent } from 'react'
import { addDays, dayNumber } from '../../core/dates.ts'
import { BIN, PEN, TileMenu } from '../../ui/TileMenu.tsx'
import { format, longDate, sameYear } from '../../ui/format.ts'
import { DOWN, Icon, PLUS } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { PageLink } from '../../ui/nav.tsx'
import { BOX, RETURN, weekText } from './Courses.tsx'
import { Playlist } from './Playlist.tsx'
import { LISTED, lecturesFrom, lecturesOfList, openable, playlistOf } from './links.ts'
import { BACK, Bar, CHECK, CourseForm, Emblem, LOWER, LectureForm, NEXT, NOTE, OUT, SectionForm, Track, UP, linkName, plural, useFocusNext, verb } from './parts.tsx'
import {
  addLectures, changeLecture, changeSection, countIn, countOf, currentIn, deleteLecture, deleteSection, guessText, isArchived, isFinished, keyOf, lecturesOf, moveSection, paceOf, percent, planOf, putLecture, questionsIn, sizeOf, roomIn, stepLecture, timeOf, timeText, toggleLecture, weeksOf,
  type Course, type Lecture, type Section,
} from './rules.ts'

/** A course with more lectures than this opens with only the section that is next unfolded. */
const LONG = 30

type Edit = (what: string, how: (course: Course) => Course) => void
type Props = { course: Course; /** A section to unfold. */ to?: string; now: boolean; today: string; edit: Edit; archive: () => void; remove: () => void }

export function CoursePage({ course, to, now, today, edit, archive, remove }: Props) {
  const next = currentIn(course)
  const lectures = lecturesOf(course)
  /** The ids of what is being changed: lectures, sections or the course. */
  const [editing, setEditing] = useState<string[]>([])
  const [menu, setMenu] = useState<string | null>(null)
  const [open, setOpen] = useState(() => new Set(course.sections.filter((s) => s.id === to || lectures.length <= LONG || !s.lectures.length || s.lectures.includes(next!)).map((s) => s.id)))
  const focusNext = useFocusNext()
  const unfold = (id: string, on = true) => setOpen((all) => new Set(on ? [...all, id] : [...all].filter((o) => o !== id)))
  const start = (id: string) => {
    setMenu(null)
    setEditing([...editing, id])
  }
  const stop = (id: string) => {
    focusNext.current = `at-${id}`
    setEditing((all) => all.filter((e) => e !== id))
  }
  const menuOf = (id: string) => ({ open: menu === id, setOpen: (on: boolean) => setMenu(on ? id : null) })
  const link = course.from && openable(course.from)
  const asks = questionsIn([course]).length
  const loose = sizeOf(course) - course.sections.reduce((n, s) => n + roomIn(s), 0)

  const row = (section: Section, l: Lecture, i: number) => {
    if (editing.includes(l.id)) {
      return (
        <li key={`edit ${l.id}`} className="lms-edit" data-glide>
          <LectureForm course={course} lecture={l} close={() => stop(l.id)} save={(fields, to) => {
            edit(`Changed “${fields.title}”`, (c) => {
              const changed = changeLecture(c, l.id, (l) => ({ ...l, ...fields }))
              return to === section.id ? changed : putLecture(changed, l.id, to)
            })
            unfold(to)
          }} />
        </li>
      )
    }
    const before = section.lectures[i - 1]
    const done = isFinished(l)
    const move = (by: -1 | 1, name: string, icon: string) => {
      const moved = stepLecture(course, l.id, by)
      return (
        <button id={`step${by} ${l.id}`} aria-label={name} title={name} aria-disabled={moved === course} onClick={() => {
          if (moved === course) return
          focusNext.current = `step${by} ${l.id}` // in another section the menu is a new one
          unfold(moved.sections.find((s) => s.lectures.some((x) => x.id === l.id))!.id)
          edit(`Moved “${l.title}”`, (c) => stepLecture(c, l.id, by))
        }}><Icon path={icon} /></button>
      )
    }
    return (
      <li key={l.id} className="tile lms-row" data-glide data-name={`lecture ${l.id}`} data-state={done ? 'done' : l === next ? 'now' : 'ahead'} data-joined={before && !editing.includes(before.id)} data-lit={before && isFinished(before)} data-open={menu === l.id}>
        <button className="lms-tick" role="checkbox" aria-checked={done} aria-label={`${l.title}, finished`} onClick={() => edit('', (c) => toggleLecture(c, l.id, today))}><i className="gem"><Icon path={CHECK} shown={done} /></i></button>
        <PageLink id={`at-${l.id}`} href={`/lms#${keyOf(course, l)}`} aria-current={l === next ? 'step' : undefined}>
          <span className="title">{l.title}</span>
          {l.notes && <span key="note" className="lms-has" data-glide title="Has notes"><Icon path={NOTE} /><span className="sr-only">, has notes</span></span>}
          {l.minutes && <span className="when">{timeText(l.minutes)}</span>}
        </PageLink>
        <TileMenu name={l.title} {...menuOf(l.id)}>
          <div className="steps">{move(-1, 'Move up', UP)}{move(1, 'Move down', LOWER)}</div>
          <button onClick={() => start(l.id)}><Icon path={PEN} />Edit</button>
          <button onClick={() => {
            const beside = section.lectures[i + 1] ?? before
            focusNext.current = beside ? `at-${beside.id}` : `add-${section.id}`
            setMenu(null)
            edit(`Deleted “${l.title}”`, (c) => deleteLecture(c, l.id))
          }}><Icon path={BIN} />Delete</button>
        </TileMenu>
      </li>
    )
  }

  const part = (s: Section, i: number) => {
    const count = countIn(s)
    const shown = open.has(s.id)
    const step = (by: -1 | 1, name: string, icon: string, end: boolean) => (
      <button aria-label={name} title={name} aria-disabled={end} onClick={() => end || edit(`Moved “${s.title}”`, (c) => moveSection(c, s.id, by))}><Icon path={icon} /></button>
    )
    return (
      <section key={s.id} className="plate lms-section" data-open={menu === s.id || s.lectures.some((l) => l.id === menu)} aria-label={s.title}>
        {editing.includes(s.id) ? (
          <div key="form" data-glide><SectionForm section={s} close={() => stop(s.id)} save={(fields) => edit(`Changed “${fields.title}”`, (c) => changeSection(c, s.id, (s) => ({ ...s, ...fields })))} /></div>
        ) : (
          <div key="head" className="tile lms-section-head">
            <h2><button id={`at-${s.id}`} aria-expanded={shown} onClick={() => unfold(s.id, !shown)}><Icon path={DOWN} /><span className="title">{s.title}</span></button></h2>
            {count.all > 0 && <span className="when">{count.done} of {count.all}</span>}
            <TileMenu name={s.title} {...menuOf(s.id)}>
              <div className="steps">
                {step(-1, 'Move up', UP, i === 0)}
                {step(1, 'Move down', LOWER, i === course.sections.length - 1)}
              </div>
              <button onClick={() => start(s.id)}><Icon path={PEN} />Edit</button>
              <button onClick={() => {
                const beside = course.sections[i + 1] ?? course.sections[i - 1]
                focusNext.current = beside ? `at-${beside.id}` : 'add-section'
                setMenu(null)
                edit(`Deleted “${s.title}”`, (c) => deleteSection(c, s.id))
              }}><Icon path={BIN} />Delete</button>
            </TileMenu>
          </div>
        )}
        {count.all > 0 && <Bar key="bar" {...count} />}
        {shown && (
          <ol key="rows" className="lms-lessons">
            {s.lectures.map((l, i) => row(s, l, i))}
            {count.all > count.here && <Missing key="missing" count={count.all - count.here} />}
          </ol>
        )}
        {shown && <AddLectures key="add" id={`add-${s.id}`} section={s.title} count={lectures.length} add={(made, more = '') => {
          const added = made.map((l) => ({ ...l, id: crypto.randomUUID() }))
          edit(`Added ${added.length === 1 ? `“${added[0].title}”` : plural(added.length, 'lecture')}${more}`, (c) => addLectures(c, s.id, added))
        }} />}
      </section>
    )
  }

  return (
    <>
      <Moves />
      <PageLink className="lms-back" href="/lms"><Icon path={BACK} />All courses</PageLink>
      {editing.includes(course.id) ? (
        <section key="form" className="plate" aria-label="Course">
          <CourseForm course={course} close={() => stop(course.id)} save={(fields) => edit(`Changed “${fields.title}”`, (c) => ({ ...c, ...fields }))} />
        </section>
      ) : (
        <header key="head" className="lms-head tile" data-open={menu === course.id}>
          <Emblem course={course} now={now} />
          <div>
            <h1 id={`at-${course.id}`} tabIndex={-1}>{course.title}</h1>
            {course.about && <p>{course.about}</p>}
            <p className="when">
              {isArchived(course) && <span data-glide>Archived</span>}
              {course.finish && !sizeOf(course) && <span data-glide>Finish by {shortDate(course.finish, today)}</span>}
              {link ? <a href={link} target="_blank" rel="noreferrer">{linkName(course.from!, link)}<Icon path={OUT} /><span className="sr-only">, opens a new tab</span></a> : course.from && <span>{course.from.name || course.from.url}</span>}
              {asks > 0 && <PageLink data-glide href={`/lms#/quiz/${course.id}`}>Quiz, {plural(asks, 'question')}<Icon path={NEXT} /></PageLink>}
            </p>
          </div>
          {next && !isArchived(course) && <PageLink className="lms-button" href={`/lms#${keyOf(course, next)}`}>{verb(course)}<Icon path={NEXT} /></PageLink>}
          <TileMenu name={course.title} {...menuOf(course.id)}>
            <button onClick={() => start(course.id)}><Icon path={PEN} />Edit</button>
            <button onClick={() => { setMenu(null); archive() }}><Icon path={isArchived(course) ? RETURN : BOX} />{isArchived(course) ? 'Bring back' : 'Archive'}</button>
            <button onClick={remove}><Icon path={BIN} />Delete</button>
          </TileMenu>
        </header>
      )}
      {sizeOf(course) > 0 && <Standing key="standing" course={course} today={today} at={next?.id} />}
      {course.sections.map(part)}
      {loose > 0 && <ol key="loose" className="plate lms-lessons"><Missing count={loose} /></ol>}
      <AddLine key="new-section" id="add-section" label="New section" button="Add" add={(title) => {
        const id = crypto.randomUUID()
        edit(`Added “${title}”`, (c) => ({ ...c, sections: [...c.sections, { id, title, lectures: [] }] }))
        unfold(id)
        focusNext.current = `add-${id}`
      }} />
    </>
  )
}

const shortDate = (day: string, today: string) => format(day, { day: 'numeric', month: 'long', ...(!sameYear(day, today) && { year: 'numeric' }) })

/** What it takes to finish in time. */
function PlanPart({ course, today }: { course: Course; today: string }) {
  const plan = planOf(course, today)
  if (!plan || isArchived(course)) return null
  const { left, days, week, each, share, short, reached } = plan
  const time = timeOf([course])
  const [day, passed] = [course.days ? 'study day' : 'day', course.finish! < today]
  return (
    <div className="lms-plan" data-glide>
      <dt>Finish by {shortDate(course.finish!, today)}</dt>
      <dd>
        <b>{short ? `${left} to go` : `${weekText(Math.max(0.1, week))} a week`}</b>
        {passed ? 'that day has passed' : !days ? 'no study day before then' : short ? `${plural(days, day)} left` : [time && guessText(time.left * share, time.leftGuessed), course.days && `${weekText(Math.max(0.1, each))} each study day`].filter(Boolean).join(', ')}
        {days > 0 && reached !== null && <small>{reached ? 'Your pace gets you there' : 'Your pace is too slow for it'}</small>}
      </dd>
    </div>
  )
}

/** How far the course is: of what is here, and of all of it. */
function Standing({ course, today, at }: { course: Course; today: string; at?: string }) {
  const { done, here, all } = countOf([course])
  const time = timeOf([course])
  const pace = paceOf([course], today)
  const weeks = weeksOf([course], today)
  const most = Math.max(...weeks)
  const far = pace?.until && dayNumber(pace.until) - dayNumber(today) > 90
  return (
    <section className="plate lms-standing" aria-label="Progress">
      <Track course={course} at={at} />
      <dl>
        <div><dt>{here < all ? 'Whole course' : 'Finished'}</dt><dd><b>{percent(done, all)}%</b>{done} of {plural(all, 'lecture')}</dd></div>
        {here < all && <div data-glide><dt>What is here</dt><dd><b>{percent(done, here)}%</b>{here ? `${done} of ${here}` : 'nothing yet'}</dd></div>}
        {time && <div data-glide><dt>Time left</dt><dd><b>{guessText(time.left, time.leftGuessed)}</b>{guessText(time.done, time.doneGuessed)} done{(time.leftGuessed || time.doneGuessed) && <small>Unknown ones count as {timeText(time.average)}</small>}</dd></div>}
        {pace && <div data-glide><dt>Lately</dt><dd><b>{weekText(pace.week)} a week</b>{pace.until && `done about ${format(pace.until, far ? { month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short' })}`}</dd></div>}
        <PlanPart course={course} today={today} />
      </dl>
      {most > 0 && (
        <figure className="lms-weeks" data-glide>
          <figcaption>Finished each week</figcaption>
          <ol>
            {weeks.map((n, i) => {
              const from = addDays(today, -7 * (7 - i) - 6)
              return (
                <li key={i}>
                  <span className="sr-only">Seven days from {longDate(from)}: {n}</span>
                  <b aria-hidden="true">{n || ''}</b>
                  <i data-some={n > 0} style={{ '--part': n / most } as CSSProperties} />
                  <small aria-hidden="true">{i % 2 ? '' : format(from, { day: 'numeric', month: 'short' })}</small>
                </li>
              )
            })}
          </ol>
        </figure>
      )}
    </section>
  )
}

const Missing = ({ count }: { count: number }) => <li className="lms-missing" data-glide><i className="gem" /><span key={count} data-glide>{count} more expected</span></li>

/** A field that stays, to add one after another. */
function AddLine({ id, label, hint = label, button, add, typed, paste }: { id: string; label: string; hint?: string; button: string; add: (text: string) => void; typed?: (text: string) => void; paste?: (e: ClipboardEvent) => void }) {
  const [text, setText] = useState('')
  const type = (text: string) => {
    setText(text)
    typed?.(text)
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    add(text.trim())
    type('')
  }
  return (
    <form className="add lms-add" onSubmit={submit}>
      <input id={id} value={text} onChange={(e) => type(e.target.value)} onPaste={paste} maxLength={3000} autoComplete="off" placeholder={hint} aria-label={label} />
      <button className="quiet">{button}</button>
    </form>
  )
}

function AddLectures({ id, section, count, add }: { id: string; section: string; count: number; add: (made: ReturnType<typeof lecturesFrom>, more?: string) => void }) {
  const [many, setMany] = useState(1)
  /** The playlist that the link typed here is to, and the one that is being read. */
  const [list, setList] = useState<string | null>(null)
  const [reading, setReading] = useState<string | null>(null)
  const typed = (text: string) => {
    const made = lecturesFrom(text, count)
    setMany(made.length)
    setList(made.length === 1 && made[0].links?.length === 1 ? playlistOf(made[0].links[0].url) : null)
  }
  /** Goes up to empty the field. */
  const [round, setRound] = useState(0)
  const focusNext = useFocusNext()
  const stop = () => {
    focusNext.current = id
    setReading(null)
  }
  return (
    <>
    <AddLine
      key={`line ${round}`}
      id={id}
      label={`New lecture in ${section}`}
      hint="New lecture, or Lecture 1 to 24"
      // Says it before it happens.
      button={many > 1 ? `Add ${many}` : 'Add'}
      typed={typed}
      add={(text) => add(lecturesFrom(text, count))}
      paste={(e) => {
        const text = e.clipboardData.getData('text')
        if (!/[\r\n]/.test(text.trim())) return
        e.preventDefault()
        add(lecturesFrom(text, count))
      }}
    />
    {/* Nothing is asked of YouTube until this is pressed. */}
    {list && !reading && <button type="button" className="quiet lms-more" data-glide onClick={() => setReading(list)}><Icon path={PLUS} />Add every video of the playlist</button>}
    {reading && (
      <Playlist key={reading} list={reading} close={stop} done={(videos, titles) => {
        const made = lecturesOfList(videos, titles, count)
        if (made.length) add(made, videos.length >= LISTED ? `, YouTube tells only the first ${LISTED}` : '')
        setMany(1)
        setList(null)
        setRound(round + 1)
        stop()
      }} />
    )}
    </>
  )
}
