import { useRef } from 'react'
import { addDays, dateOf } from '../../core/dates.ts'
import { format } from '../../ui/format.ts'
import { Icon } from '../../ui/icons.tsx'
import { FLAME } from './Habits.tsx'
import { MILESTONES, streakOf, type Mark } from './rules.ts'
import { plural } from './words.ts'

const FROST = 'M12 4v16M5 8l14 8M19 8L5 16'
const SAY = { kept: 'kept', frozen: 'covered by a freeze', missed: 'not kept', rest: 'nothing planned', open: 'still open', ahead: 'to come' }
/** What is said on the day a milestone is reached. The first one always brings the first freeze. */
const REACHED: Record<number, string> = { 7: 'A whole week, and a freeze. It covers a missed day by itself.', 30: 'Thirty days.', 100: 'A hundred days.', 365: 'A whole year.' }
const and = new Intl.ListFormat('en', { type: 'conjunction' })

/** The last day on which the flame was seen lighting up. It does so with a hop only once a day, and not again after a correction. */
let hopped = ''

/** The streak of all habits together, and the week it is in. */
export function Streak({ all, today }: { all: Mark[][]; today: string }) {
  const streak = streakOf(all)
  const lit = streak.marks[0] === 'kept'
  const was = useRef(lit)
  const hops = useRef(false)
  if (lit !== was.current) {
    hops.current = lit && hopped !== today
    if (lit) hopped = today
    was.current = lit
  }
  const reached = lit && MILESTONES.includes(streak.days)
  const next = MILESTONES.find((m) => m > streak.days)

  const sunday = (7 - dateOf(today).getDay()) % 7
  const week = Array.from({ length: 7 }, (_, i) => {
    const ago = 6 - sunday - i
    return { day: addDays(today, -ago), ago, mark: ago < 0 ? 'ahead' as const : streak.marks[ago] ?? 'rest' as const }
  })
  // Of the last week, and only as long as the streak they saved is still going.
  const lost = streak.marks.indexOf('missed')
  const frozen = [7, 6, 5, 4, 3, 2, 1].filter((ago) => streak.marks[ago] === 'frozen' && (lost < 0 || ago < lost)).map((ago) => format(addDays(today, -ago), { weekday: 'long' }))
  const say =
    reached ? REACHED[streak.days]
    : frozen.length ? `${frozen.length > 1 ? 'Freezes' : 'A freeze'} covered ${and.format(frozen)}.`
    : lit ? ''
    : streak.marks[0] !== 'open' ? 'Nothing is planned today.'
    : streak.days ? 'Any habit you keep today adds a day.'
    : streak.last > 1 ? `Your last streak was ${plural(streak.last, 'day')}. The next one starts with any habit.`
    : 'Any habit you keep lights it.'

  return (
    <section className="plate streak" aria-label="Streak">
      <div className="streak-now">
        <span className="streak-flame" data-lit={lit} data-hops={hops.current} data-reached={reached} aria-hidden="true">
          <svg viewBox="3.5 2 17 18"><path d={FLAME} /><path d={FLAME} /></svg>
          {reached && [0, 1, 2, 3, 4, 5].map((i) => <i key={i} />)}
        </span>
        <p role="status">
          <strong><b key={streak.days} data-order={streak.days}>{streak.days}</b> {streak.days === 1 ? 'day' : 'days'}</strong>
          {say && <span key={say} data-glide>{say}</span>}
        </p>
      </div>
      <ol className="streak-week" aria-label="This week">
        {week.map(({ day, ago, mark }) => (
          <li key={day} data-mark={mark} data-today={!ago}>
            <span aria-hidden="true">{format(day, { weekday: 'narrow' })}</span>
            <i>{mark === 'frozen' && <Icon path={FROST} />}</i>
            <span className="sr-only">{ago ? format(day, { weekday: 'long' }) : 'Today'}, {SAY[mark]}</span>
          </li>
        ))}
      </ol>
      <dl className="streak-more">
        <div><dt>Longest</dt><dd key={streak.best} data-glide>{plural(streak.best, 'day')}</dd></div>
        {next && <div><dt>To {plural(next, 'day')}</dt><dd key={next - streak.days} data-glide>{next - streak.days} to go</dd></div>}
        <div title="Every 7 days earn one, and it covers a missed day by itself"><dt>Freezes</dt><dd key={streak.held} data-glide>{streak.held} of 2</dd></div>
      </dl>
    </section>
  )
}
