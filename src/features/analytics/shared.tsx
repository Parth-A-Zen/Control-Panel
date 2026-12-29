import { useState, type CSSProperties, type KeyboardEvent } from 'react'
import { addDays, dayNumber } from '../../core/dates.ts'
import { format } from '../../ui/format.ts'
import { Moves } from '../../ui/moves.ts'
import { ceiling, type Period } from './rules.ts'

/** Tab stops once in a chart, and the arrow keys go through it. Up and down take `row` steps. */
export function walk(e: KeyboardEvent<HTMLElement>, row = 1) {
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -row, ArrowDown: row }[e.key]
  if (!step) return
  e.preventDefault()
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[tabindex]')]
  all[all.indexOf(document.activeElement as HTMLElement) + step]?.focus()
}

/** The names of a column: in a few letters under it, and in full. */
function partName({ by, from }: Period, i: number): [string, string] {
  if (by === 'year') {
    const month = `${from.slice(0, 5)}${String(i + 1).padStart(2, '0')}-01`
    return [format(month, { month: 'narrow' }), format(month, { month: 'long' })]
  }
  const day = addDays(from, i)
  return [by === 'week' ? format(day, { weekday: 'short' }) : i % 7 ? '' : String(i + 1), format(day, { weekday: 'short', day: 'numeric', month: 'long' })]
}

/** `low` is for what is worse than it should be, and gets stripes. One that is only `said` is not drawn. */
type Series = { name: string; values: number[]; low?: boolean; said?: boolean }

/** Amounts over the period, on top of each other or `beside` each other. Pointing at a column says what it stands for. */
export function Columns({ name, period, series, text = String, beside = false }: { name: string; period: Period; series: Series[]; text?: (n: number) => string; beside?: boolean }) {
  const drawn = series.filter((s) => !s.said)
  // Always 31 days in a month, so that every day stays in its place.
  const slots = Array.from({ length: period.by === 'month' ? 31 : period.parts }, (_, i) => i)
  const high = (i: number) => drawn.map((s) => s.values[i] ?? 0).reduce((a, b) => (beside ? Math.max(a, b) : a + b), 0)
  const top = ceiling(Math.max(...slots.map(high)))
  const last = period.by === 'year' ? Number(period.until.slice(5, 7)) - 1 : dayNumber(period.until) - dayNumber(period.from)
  return (
    <figure className="chart">
      <figcaption>{name}</figcaption>
      <div className="chart-key" aria-hidden="true">
        {drawn.length > 1 && drawn.map((s, i) => <span key={s.name}><i data-low={s.low} data-second={i > 0} />{s.name}</span>)}
      </div>
      <div className="columns" key={period.by} data-glide data-beside={beside}>
        <span className="columns-top" aria-hidden="true"><span key={text(top)} data-glide>{text(top)}</span></span>
        <ol data-whole aria-label={name} style={{ '--n': slots.length } as CSSProperties} onKeyDown={walk}>
          {slots.map((i) => {
            if (i >= period.parts) return <li key={i} aria-hidden="true" />
            const [short, long] = partName(period, i)
            if (i > last) return <li key={i} aria-hidden="true"><small>{short}</small></li> // still to come
            return (
              <li key={i} tabIndex={i === last ? 0 : -1}>
                <span className="columns-say"><b>{series.map((s) => (series.length > 1 ? `${s.name} ${text(s.values[i])}` : text(s.values[i]))).join(', ')}</b> {long}</span>
                {drawn.map((s, k) => <i key={s.name} data-low={s.low} data-second={k > 0} data-some={s.values[i] > 0} style={{ '--part': s.values[i] / top } as CSSProperties} />)}
                <small aria-hidden="true">{short}</small>
              </li>
            )
          })}
        </ol>
      </div>
    </figure>
  )
}

/** `part` is how long the bar is, from 0 to 1. Below 0 it goes the other way, from the middle. */
type Row = { id: string; name: string; note?: string; text: string; part: number }
const FEW = 6

/** Things side by side, each with its number. With `both`, bars go left or right from the middle. */
export function Rows({ name, rows, both = false }: { name: string; rows: Row[]; both?: boolean }) {
  const [all, setAll] = useState(false)
  const most = rows.length === FEW + 1 ? FEW + 1 : FEW // a button for one more would take the same room
  return (
    <figure className="chart">
      <Moves when={all} />
      <figcaption>{name}</figcaption>
      <ul className="rows-of" data-both={both}>
        {(all ? rows : rows.slice(0, most)).map((r) => (
          <li key={r.id} data-glide>
            <span className="rows-name">{r.name}{r.note && <small>{r.note}</small>}</span>
            <b key={r.text} data-glide>{r.text}</b>
            <span className="rows-line"><i data-low={r.part < 0} data-some={r.part !== 0} style={{ '--part': r.part } as CSSProperties} /></span>
          </li>
        ))}
      </ul>
      {rows.length > most && <button className="quiet" data-glide aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
    </figure>
  )
}
