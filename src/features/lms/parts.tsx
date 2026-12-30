import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { addDays, isDay } from '../../core/dates.ts'
import { format } from '../../ui/format.ts'
import { BIN } from '../../ui/TileMenu.tsx'
import { Icon, PLUS } from '../../ui/icons.tsx'
import { Moves, calm } from '../../ui/moves.ts'
import { addressOf } from '../tools/rules.ts'
import { countOfText, siteOf } from './links.ts'
import { MOST, countOf, currentIn, isFinished, lecturesOf, type Count, type Course, type Lecture, type Link, type Question, type Section } from './rules.ts'

/** What the pages of the LMS are made of. */
export const CHECK = 'M5 12.500l4.500 4.500L19 7.500'
export const BACK = 'M14.500 6l-6 6 6 6'
export const NEXT = 'M9.500 6l6 6-6 6'
export const OUT = 'M8 16L17 7M9.500 7H17v7.500'
export const UP = 'M12 19V5M6 11l6-6 6 6'
export const LOWER = 'M12 5v14M6 13l6 6 6-6'
export const NOTE = 'M6 7h12M6 12h12M6 17h7'
export const CROSS = 'M7 7l10 10M17 7L7 17'

export const ICONS: Record<string, [name: string, path: string]> = {
  book: ['Book', 'M12 6.500C10 5 7 4.500 4 5v13c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.5-6 0-8 1.500zM12 6.500v13'],
  code: ['Code', 'M8 7l-5 5 5 5M16 7l5 5-5 5M13.500 5l-3 14'],
  maths: ['Maths', 'M17.500 5H7l6 7-6 7h10.500'],
  science: ['Science', 'M9.500 4h5M10.500 4v6L5 19h14l-5.500-9V4M7.500 15h9'],
  machine: ['Technology', 'M7 7h10v10H7zM10 3.500V7M14 3.500V7M10 17v3.500M14 17v3.500M3.500 10H7M3.500 14H7M17 10h3.500M17 14h3.500'],
  language: ['Language', 'M4 5h16v11h-9l-4 4v-4H4zM8 9h8M8 12h5'],
  music: ['Music', 'M9 17.500V6l10-2v11.500M9 17.500a2.500 2.500 0 11-5 0 2.500 2.500 0 015 0zM19 15.500a2.500 2.500 0 11-5 0 2.500 2.500 0 015 0z'],
  art: ['Art', 'M4 20c0-3 1.500-4.500 3.500-4.500S11 17 11 18.500 9.500 20 4 20zM10 15L18.500 4.500 20 6l-7.500 10.500'],
  body: ['Health', 'M12 20C6.500 15.800 3.500 12.800 3.500 9.200A4.400 4.400 0 0112 7.200a4.400 4.400 0 018.500 2c0 3.600-3 6.600-8.500 10.800z'],
  money: ['Money', 'M4 19h16M6 15l4-5 4 3 5.500-7.500M15 5h5v5'],
}

export const plural = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`
export const linkName = (link: Link, url: string) => link.name || siteOf(url)
/** What to call the step to take next. */
export const verb = (course: Course) => (course.last || lecturesOf(course).some(isFinished) ? 'Continue' : 'Start')

/** Gives the focus to the element with this id, once the page has changed. */
export function useFocusNext() {
  const next = useRef('')
  // Not a layout effect, as a menu that has just opened takes the focus in its own effect.
  useEffect(() => {
    if (next.current) document.getElementById(next.current)?.focus()
    next.current = ''
  })
  return next
}

export function Emblem({ course, now }: { course: Course; now: boolean }) {
  const { done, all } = countOf([course])
  return <i className="gem lms-emblem" data-state={all && done === all ? 'done' : now && currentIn(course) ? 'now' : 'ahead'}><Icon path={(ICONS[course.icon] ?? ICONS.book)[1]} /></i>
}

/** The most lectures that get a stop of their own. */
const STOPS = 16

/** A course as a level map: a stop for each lecture, with one of them lit, and empty ones for those that are not here yet. A long one becomes a bar with a notch for each. */
export function Track({ course, at }: { course: Course; at?: string }) {
  const lectures = lecturesOf(course)
  const count = countOf([course])
  const place = lectures.findIndex((l) => l.id === at)
  return (
    <div className="lms-track">
      <span className="sr-only">{count.done} of {plural(count.all, 'lecture')} finished{count.here < count.all && `, ${count.here} are here`}</span>
      {count.all > STOPS ? <Bar {...count} at={place} /> : (
        <ol key="stops" data-glide aria-hidden="true">
          {lectures.map((l) => <li key={l.id} data-glide data-state={isFinished(l) ? 'done' : 'ahead'} data-at={l.id === at}><i className="gem" /></li>)}
          {Array.from({ length: count.all - count.here }, (_, i) => <li key={i} data-glide data-state="missing"><i className="gem" /></li>)}
        </ol>
      )}
    </div>
  )
}

/** Finished, here and expected, on one line. `at` lights the place of a lecture. */
export function Bar({ done, here, all, at = -1 }: Count & { at?: number }) {
  return (
    <div className="lms-bar" data-glide aria-hidden="true" style={{ '--n': all, '--here': here / (all || 1), '--done': done / (all || 1), '--at': (at + 0.5) / (all || 1) } as CSSProperties}>
      <span><i /><i data-done /></span>
      {at >= 0 && <i className="gem" data-lit />}
    </div>
  )
}

export function Field({ name, hint, children }: { name: string; hint?: string; children: ReactNode }) {
  return <label className="lms-field"><span>{name}{hint && <small> {hint}</small>}</span>{children}</label>
}
const TITLE = { name: 'title', required: true, pattern: '.*\\S.*', maxLength: 300, autoComplete: 'off' }
const ADDRESS = { inputMode: 'url', autoCapitalize: 'off', autoComplete: 'off', spellCheck: false, maxLength: 2000 } as const
const Number = ({ name, value }: { name: string; value?: number }) => <input name={name} type="number" min={1} max={MOST} step={1} defaultValue={value} />

/** Checks an address with the name before it. A name alone is only enough where `alone` says so. */
function wrongLink(name: string, url: string, alone: boolean) {
  if (url.trim()) return addressOf(url) ? '' : 'Try something like example.com'
  return name.trim() && !alone ? 'Add the address' : ''
}

/** A form that takes the place of what it changes, or of the button that opened it. */
function Form({ label, save, close, button = 'Save', children }: { label: string; save: (data: FormData) => void; close: () => void; button?: string; children: ReactNode }) {
  const form = useRef<HTMLFormElement>(null)
  // By itself, the focus would make the page jump to the form.
  useEffect(() => {
    const first = form.current!.querySelector('input')!
    first.focus({ preventScroll: true })
    first.select()
    form.current!.scrollIntoView({ block: 'nearest', behavior: calm() ? 'instant' : 'smooth' })
  }, [])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    for (const url of form.current!.querySelectorAll<HTMLInputElement>('[name=url]')) {
      url.setCustomValidity(wrongLink(url.closest('.lms-two')!.querySelector<HTMLInputElement>('[name=name]')!.value, url.value, 'alone' in url.dataset))
    }
    if (!form.current!.reportValidity()) return
    save(new FormData(form.current!))
    close()
  }
  return (
    <form
      ref={form}
      className="lms-form"
      noValidate
      aria-label={label}
      onSubmit={submit}
      onKeyDown={(e) => e.key === 'Escape' && close()}
      onInput={(e) => form.current!.querySelectorAll<HTMLInputElement>('[name=url]').forEach((url) => (e.target as HTMLInputElement).name.match(/url|name/) && url.setCustomValidity(''))}
    >
      {children}
      <div className="lms-form-end">
        <button type="button" className="quiet" onClick={close}>Cancel</button>
        <button>{button}</button>
      </div>
    </form>
  )
}
const text = (data: FormData, name: string) => String(data.get(name) ?? '').trim()
const finishIn = (data: FormData): Pick<Course, 'finish' | 'days'> => {
  const [finish, days] = [text(data, 'finish'), data.getAll('days').map((n) => +String(n)).sort()]
  return { finish: isDay(finish) ? finish : undefined, days: isDay(finish) && days.length && days.length < 7 ? days : undefined }
}
const linksIn = (data: FormData): Link[] => {
  const names = data.getAll('name')
  return data.getAll('url').flatMap((url, i) => {
    const link = { name: String(names[i]).trim(), url: addressOf(String(url)) ?? '' }
    return link.name || link.url ? [link] : []
  })
}

/** The days of the week, Monday first, as the calendars have them. */
const WEEKDAYS = Array.from({ length: 7 }, (_, i) => [(i + 1) % 7, addDays('2024-01-01', i)] as const)

export type CourseFields = Pick<Course, 'title' | 'icon' | 'about' | 'from' | 'expected' | 'finish' | 'days'>
export function CourseForm({ course, save, close }: { course?: Course; save: (fields: CourseFields) => void; close: () => void }) {
  const [finish, setFinish] = useState(!!course?.finish)
  return (
    <Form
      label={course ? `Edit ${course.title}` : 'New course'}
      button={course ? 'Save' : 'Create course'}
      close={close}
      save={(data) => save({ title: text(data, 'title'), icon: text(data, 'icon'), about: text(data, 'about') || undefined, from: linksIn(data)[0], expected: countOfText(data.get('expected')), ...finishIn(data) })}
    >
      <Moves when={finish} />
      <Field name="Title"><input {...TITLE} defaultValue={course?.title} /></Field>
      <fieldset className="lms-icons">
        <legend className="sr-only">Picture</legend>
        {Object.entries(ICONS).map(([id, [name, path]]) => (
          <label key={id} title={name}>
            <input type="radio" name="icon" value={id} defaultChecked={id === (course?.icon ?? 'book')} aria-label={name} />
            <span><Icon path={path} /></span>
          </label>
        ))}
        {/* One of another version stays, unless another is picked. */}
        {course && !(course.icon in ICONS) && <input type="radio" name="icon" value={course.icon} defaultChecked hidden />}
      </fieldset>
      <div className="lms-two">
        <Field name="From" hint="optional"><input name="name" defaultValue={course?.from?.name} maxLength={100} autoComplete="off" placeholder="Site, school or teacher" /></Field>
        <Field name="Its page" hint="optional"><input name="url" data-alone defaultValue={course?.from?.url} {...ADDRESS} placeholder="example.com" /></Field>
      </div>
      <Field name="About" hint="optional"><input name="about" defaultValue={course?.about} maxLength={500} autoComplete="off" /></Field>
      <div className="lms-two">
        <Field name="Lectures in all" hint="also those you do not have yet"><Number name="expected" value={course?.expected} /></Field>
        <Field name="Finish by" hint="optional"><input name="finish" type="date" max="9999-12-31" defaultValue={course?.finish} onInput={(e) => setFinish(!!e.currentTarget.value)} /></Field>
      </div>
      {finish && (
        <fieldset className="lms-icons lms-days" data-glide>
          <legend><b>Study days</b> <small>any day, unless you choose</small></legend>
          {WEEKDAYS.map(([n, day]) => (
            <label key={n}>
              <input type="checkbox" name="days" value={n} defaultChecked={course?.days?.includes(n)} aria-label={format(day, { weekday: 'long' })} />
              <span aria-hidden="true">{format(day, { weekday: 'short' })}</span>
            </label>
          ))}
        </fieldset>
      )}
    </Form>
  )
}

export type SectionFields = Pick<Section, 'title' | 'expected'>
export function SectionForm({ section, save, close }: { section: Section; save: (fields: SectionFields) => void; close: () => void }) {
  return (
    <Form label={`Edit ${section.title}`} close={close} save={(data) => save({ title: text(data, 'title'), expected: countOfText(data.get('expected')) })}>
      <Field name="Section"><input {...TITLE} defaultValue={section.title} /></Field>
      <Field name="Lectures in all" hint="also those you do not have yet"><Number name="expected" value={section.expected} /></Field>
    </Form>
  )
}

export type QuestionFields = Pick<Question, 'ask' | 'answer'>
export function QuestionForm({ question, save, close, remove }: { question?: Question; save: (fields: QuestionFields) => void; close: () => void; remove?: () => void }) {
  return (
    <Form label={question ? `Edit ${question.ask}` : 'New question'} button={question ? 'Save' : 'Add question'} close={close} save={(data) => save({ ask: text(data, 'ask'), answer: text(data, 'answer') })}>
      <Field name="Question"><input {...TITLE} name="ask" maxLength={1000} defaultValue={question?.ask} /></Field>
      <Field name="Answer"><textarea name="answer" defaultValue={question?.answer} /></Field>
      {remove && <button type="button" className="quiet lms-more" onClick={remove}><Icon path={BIN} />Delete</button>}
    </Form>
  )
}

export type LectureFields = Pick<Lecture, 'title' | 'minutes' | 'links'>
/** `save` also gets the section that was chosen. */
export function LectureForm({ course, lecture, save, close }: { course: Course; lecture: Lecture; save: (fields: LectureFields, section: string) => void; close: () => void }) {
  const [links, setLinks] = useState(() => (lecture.links?.length ? lecture.links : [{ name: '', url: '' }]).map((link, id) => ({ ...link, id })))
  const added = useRef(false)
  const home = course.sections.find((s) => s.lectures.includes(lecture))?.id
  return (
    <Form
      label={`Edit ${lecture.title}`}
      close={close}
      save={(data) => save({ title: text(data, 'title'), minutes: countOfText(data.get('minutes')), links: linksIn(data) }, String(data.get('section') ?? home))}
    >
      <Moves when={links} />
      <Field name="Lecture"><input {...TITLE} defaultValue={lecture.title} /></Field>
      <div className="lms-two">
        <Field name="Minutes" hint="optional"><Number name="minutes" value={lecture.minutes} /></Field>
        {course.sections.length > 1 && (
          <Field name="Section">
            {/* A letter chooses here, and is no shortcut. */}
            <select name="section" defaultValue={home} onKeyDown={(e) => e.key.length === 1 && e.stopPropagation()}>{course.sections.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select>
          </Field>
        )}
      </div>
      {links.map((link, i) => (
        <div key={link.id} className="lms-two" data-glide>
          <Field name="Link" hint="YouTube plays here"><input name="url" ref={(el) => { if (el && added.current && i === links.length - 1) { added.current = false; el.focus() } }} defaultValue={link.url} {...ADDRESS} placeholder="youtube.com/…" /></Field>
          <Field name="Its name" hint="optional"><input name="name" defaultValue={link.name} maxLength={200} autoComplete="off" /></Field>
          <button type="button" className="quiet" aria-label={`Remove link ${i + 1}`} title="Remove" onClick={() => setLinks(links.filter((l) => l !== link))}><Icon path={CROSS} /></button>
        </div>
      ))}
      <button type="button" className="quiet lms-more" onClick={() => { added.current = true; setLinks([...links, { name: '', url: '', id: Math.max(-1, ...links.map((l) => l.id)) + 1 }]) }}><Icon path={PLUS} />Add a link</button>
    </Form>
  )
}
