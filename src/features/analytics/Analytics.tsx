import { useMemo, useState, type CSSProperties } from 'react'
import { addDays, dateOf } from '../../core/dates.ts'
import type { State } from '../../core/state.ts'
import { format, formatter, longDate, sameYear } from '../../ui/format.ts'
import { Icon, PLUS } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { PAGES, PageLink } from '../../ui/nav.tsx'
import { INSIGHTS } from './insights.ts'
import { LENGTHS, levelOf, periodBefore, periodOf, stepped, type Figure, type Length, type Period } from './rules.ts'
import { walk } from './shared.tsx'
import './analytics.css'

const UP = 'M12 19V5M6 11l6-6 6 6'
const DOWN = 'M12 5v14M6 13l6 6 6-6'
/** How many of the things finished on a day are named. */
const NAMED = 7

type Done = { count: (n: number) => string; titles: string[] }

function nameOf({ by, from, to }: Period, today: string): string {
  if (by === 'year') return from.slice(0, 4)
  if (by === 'month') return format(from, { month: 'long', year: 'numeric' })
  return formatter({ day: 'numeric', month: 'short', ...(!(sameYear(from, today) && sameYear(to, today)) && { year: 'numeric' }) }).formatRange(dateOf(from), dateOf(to))
}

/** Everything the page shows, worked out once for each change of the data or the period. */
function work(state: State, period: Period, before: Period, today: string) {
  const sections = INSIGHTS.flatMap((insight) => {
    const read = insight.read(state, period, before, today)
    return read ? [{ ...insight, ...read, name: PAGES.find((p) => p.path === insight.path)!.name }] : []
  })
  const days = new Map<string, Done[]>()
  for (const { finished } of sections) {
    if (!finished) continue
    for (const [day, all] of Map.groupBy(finished.list(state, period), (f) => f.day)) {
      days.set(day, [...(days.get(day) ?? []), { count: finished.count, titles: all.map((f) => f.title) }])
    }
  }
  return { sections, days, active: sections.some((s) => s.finished) }
}

/** How things are going, over a week, a month or a year. Each section belongs to its feature (insights.ts). */
export function Analytics({ state, today }: { state: State; today: string }) {
  const [by, setBy] = useState<Length>('month')
  /** A day in the period, or null to stay with today. */
  const [day, setDay] = useState<string | null>(null)
  const [period, before] = useMemo(() => {
    const period = periodOf(day ?? today, by, today)
    return [period, periodBefore(period)]
  }, [day, by, today])
  const { sections, days, active } = useMemo(() => work(state, period, before, today), [state, period, before, today])
  const current = period.until === today
  const name = nameOf(period, today)
  const last = current ? `${before.until < before.to ? 'by now ' : ''}last ${by}` : `the ${by} before`
  const turn = (step: -1 | 1) => {
    const next = stepped(period.from, by, step)
    setDay(periodOf(next, by, today).until === today ? null : next)
  }
  const step = (by: -1 | 1, name: string, path: string, end: boolean) => <button className="quiet" aria-label={name} title={name} aria-disabled={end} onClick={() => end || turn(by)}><Icon path={path} /></button>
  const figures = (all: Figure[]) => <dl className="figures" data-glide>{all.map((f) => <Sum key={f.label} figure={f} last={last} />)}</dl>
  const tops = sections.flatMap((s) => s.top ?? [])

  return (
    <main className="analytics">
      <Moves />
      <header>
        <h1>Analytics</h1>
        <div className="lengths" role="group" aria-label="Length" style={{ '--at': LENGTHS.indexOf(by) } as CSSProperties}>
          {LENGTHS.map((l) => <button key={l} aria-pressed={l === by} onClick={() => setBy(l)}>{l[0].toUpperCase() + l.slice(1)}</button>)}
        </div>
        <div className="period">
          {step(-1, `Previous ${by}`, 'M14 7l-5 5 5 5', false)}
          <p aria-live="polite"><span key={period.from + by} data-order={period.from}>{name}</span></p>
          {step(1, `Next ${by}`, 'M10 7l5 5-5 5', current)}
        </div>
      </header>

      {tops.length > 0 && (
        <section className="plate overview" aria-label="Overview">
          {figures(tops)}
          {active && <Activity days={days} period={period} />}
        </section>
      )}
      {sections.map((s) => (
        <section key={s.path} className="plate insight" aria-label={s.name}>
          <div className="insight-head">
            <h2><PageLink href={s.path}>{s.name}<Icon path="M10 7l5 5-5 5" /></PageLink></h2>
            {s.figures && s.charts.length > 0 && figures(s.figures)}
          </div>
          {s.charts.length ? <div className="charts" data-glide>{s.charts}</div> : <p key={by} className="empty">{current ? `Nothing yet this ${by}` : `Nothing in this ${by}`}</p>}
        </section>
      ))}
      {!sections.length && (current ? (
        <PageLink className="start" href="/today">
          <span className="start-line" aria-hidden="true"><i /><i /><i /><b><Icon path={PLUS} /></b></span>
          Finish one thing, and it shows here
        </PageLink>
      ) : <p key={by} className="empty">Nothing in this {by}</p>)}
    </main>
  )
}

function Sum({ figure: { label, now, before, text = String }, last }: { figure: Figure; last: string }) {
  const value = now === null ? '–' : text(now)
  const was = `${before === null ? 'nothing' : text(before)} ${last}`
  const way = now === null || before === null || text(now) === text(before) ? 0 : now - before
  return (
    <div data-glide>
      <dt>{label}</dt>
      <dd>
        <b key={value} data-glide>{value}</b>
        <small key={Math.sign(way) + was} data-glide>{way !== 0 && <Icon path={way > 0 ? UP : DOWN} />}{was}</small>
      </dd>
    </div>
  )
}

/** Every day of the period as a square, brighter the more was finished on it. The one chosen, or else the busiest, says what it was. */
function Activity({ days, period }: { days: Map<string, Done[]>; period: Period }) {
  const [picked, setPicked] = useState('')
  const counts = new Map([...days].map(([day, all]) => [day, all.reduce((sum, d) => sum + d.titles.length, 0)]))
  const most = Math.max(0, ...counts.values())
  const busiest = [...counts].filter(([, n]) => n === most).map(([day]) => day).sort().at(-1)
  const chosen = picked >= period.from && picked <= period.until ? picked : ''
  const shown = chosen || busiest
  const starts = period.by === 'year' ? Array.from({ length: 12 }, (_, i) => stepped(period.from, 'month', i)) : [period.from]
  return (
    <div className="activity">
      <Moves when={chosen} />
      <div className="activity-days" data-by={period.by} key={period.by + period.from} data-order={period.from} role="group" aria-label="Finished on each day" onKeyDown={(e) => walk(e, 7)}>
        {starts.map((start) => {
          const { from, parts } = period.by === 'year' ? periodOf(start, 'month', period.until) : period
          const first = (dateOf(from).getDay() + 6) % 7
          // In a year every place is there, so that all months are equally high.
          const places = period.by === 'year' ? 37 : first + parts
          return (
            <div key={start} className="squares" data-whole role="group" aria-label={period.by === 'year' ? format(start, { month: 'long' }) : undefined}>
              {period.by === 'year' ? <small aria-hidden="true">{format(start, { month: 'short' })}</small> : Array.from({ length: 7 }, (_, i) => <small key={i} aria-hidden="true">{format(`2024-01-0${i + 1}`, { weekday: 'short' })}</small>)}
              {Array.from({ length: places }, (_, i) => {
                if (i < first || i >= first + parts) return <button key={i} className="blank" disabled aria-hidden="true" />
                const day = addDays(from, i - first)
                const count = counts.get(day) ?? 0
                const what = `${longDate(day)}, ${count} finished`
                return (
                  <button
                    key={i}
                    data-level={levelOf(count, most)}
                    disabled={day > period.until}
                    tabIndex={day === (shown ?? period.until) ? 0 : -1}
                    aria-pressed={day === chosen}
                    aria-label={what}
                    title={what}
                    onClick={() => setPicked(day === chosen ? '' : day)}
                  >
                    {period.by !== 'year' && +day.slice(8)}
                  </button>
                )
              })}
            </div>
          )
        })}
      </div>
      <div className="activity-side">
        <div className="activity-day" aria-live="polite">
          {shown ? <Day key={shown} day={shown} busiest={!chosen} all={days.get(shown) ?? []} /> : <p className="empty" data-glide>Nothing finished</p>}
        </div>
        <p className="activity-key" data-glide aria-hidden="true">Fewer {[0, 1, 2, 3, 4].map((n) => <i key={n} data-level={n} />)} More</p>
      </div>
    </div>
  )
}

function Day({ day, busiest, all }: { day: string; busiest: boolean; all: Done[] }) {
  const titles = all.flatMap((d) => d.titles)
  // One more is only worth a line of its own when there are several.
  const named = titles.length > NAMED + 1 ? titles.slice(0, NAMED) : titles
  return (
    <div data-order={day}>
      {busiest && <small>Busiest day</small>}
      <h3>{longDate(day)}</h3>
      <p>{all.map((d) => d.count(d.titles.length)).join(', ') || 'Nothing finished'}</p>
      <ul>{named.map((t, i) => <li key={i}>{t}</li>)}{titles.length > named.length && <li>and {titles.length - named.length} more</li>}</ul>
    </div>
  )
}
