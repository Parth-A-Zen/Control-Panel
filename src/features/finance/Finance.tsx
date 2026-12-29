import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import {
  CATEGORIES, CURRENCIES,
  addEntry, addMonths, amountText, byMonth, changeCurrency, changeEntry, currencyOf, deleteEntry, entriesIn, lastNamed, monthOf, parseAmount, sixMonths, spending, startIn,
  type Category, type Entry, type Finance as Data,
} from './rules.ts'
import { addDays } from '../../core/dates.ts'
import type { State } from '../../core/state.ts'
import { format, longDate, sameYear } from '../../ui/format.ts'
import { Icon } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import './finance.css'

const ICONS: Record<Category, string> = {
  food: 'M6 3v6a2.500 2.500 0 005 0V3M8.500 3v18M17 21v-7h-3V8c0-3 1.300-4.700 3-5z',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  bills: 'M13 3L5.500 13.500H11L10 21l8-11h-5.500z',
  travel: 'M7 4h10a2.500 2.500 0 012.500 2.500V17h-15V6.500A2.500 2.500 0 017 4zM4.500 11h15M7.500 17v3M16.500 17v3M8.500 14h.01M15.500 14h.01',
  health: 'M12 20C6.500 15.800 3.500 12.800 3.500 9.200A4.400 4.400 0 0112 7.200a4.400 4.400 0 018.500 2c0 3.600-3 6.600-8.500 10.800z',
  shopping: 'M5.500 8.500h13l1 11.500h-15zM8.500 8.500V7a3.500 3.500 0 017 0v1.500',
  fun: 'M4 7h16v3a2 2 0 000 4v3H4v-3a2 2 0 000-4zM14.500 7v10',
  learning: 'M12 6.500C10 5 7 4.500 4 5v13c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.5-6 0-8 1.500zM12 6.500v13',
  pay: 'M4 8h16v11.500H4zM9 8V5h6v3M4 13h16',
  other: 'M12 4l8 8-8 8-8-8z',
}
const PLUS = 'M12 5v14M5 12h14'
const MINUS = 'M5 12h14'
const DOWN = 'M7 10l5 5 5-5'
/** How many entries are shown at first, and added each time. All of a very long month would hold up every change. */
const SHOWN = 40

/** The decimal mark of the browser's language. */
const POINT = new Intl.NumberFormat().formatToParts(1.5).find((p) => p.type === 'decimal')?.value === ',' ? ',' : '.'
/** Making one takes about 100 times as long as using it. */
const formats = new Map<string, Intl.NumberFormat>()
/** `sign` is for amounts of which some came in and some went out. */
function money(amount: number, { currency, digits }: Data, sign = false) {
  const key = `${currency}${digits}${sign}`
  if (!formats.has(key)) formats.set(key, new Intl.NumberFormat(undefined, { style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: digits, maximumFractionDigits: digits, signDisplay: sign ? 'exceptZero' : 'auto' }))
  return formats.get(key)!.format(amount / 10 ** digits).replace('-', '−').replace(/[−+](?=\D)/, '$&\u2009') // or it would touch the sign of the currency
}
const signed = (e: Entry) => (e.in ? e.amount : -e.amount)
const monthName = (month: string) => format(`${month}-01`, { month: 'long', year: 'numeric' })
/** How long a bar is. Anything above nothing can be seen. */
const part = (amount: number, most: number) => ({ '--part': amount && Math.max(amount / most, 0.02) }) as CSSProperties

type Props = { finance?: Data; today: string; change: (what: string, change: (state: State) => State) => void }

export function Finance({ finance, today, change: changeState }: Props) {
  const [guess] = useState(() => startIn(currencyOf(navigator.language)))
  const data = finance ?? guess
  const { entries } = data
  const now = monthOf(today)
  const [picked, setPicked] = useState<string | null>(null)
  const [category, setCategory] = useState<Category | null>(null)
  const [limit, setLimit] = useState(SHOWN)
  /** The entry being edited. */
  const [open, setOpen] = useState<string | null>(null)
  /** What gets the focus once the page has changed. */
  const focusNext = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (focusNext.current) document.getElementById(focusNext.current)?.focus()
    focusNext.current = null
  })
  const change = (what: string, edit: (data: Data) => Data) => changeState(what, (s) => ({ ...s, finance: edit(s.finance ?? guess) }))

  const month = picked ?? now
  const months = useMemo(() => byMonth(entries), [entries])
  const inMonth = useMemo(() => entriesIn(entries, month), [entries, month])
  const spent = useMemo(() => spending(inMonth), [inMonth])
  // A category without spending in this month waits for one that has some.
  const only = spent.some(([c]) => c === category) ? category : null
  const chosen = only ? inMonth.filter((e) => e.category === only) : inMonth
  const shown = chosen.slice(0, limit)
  const sums = months.get(month) ?? { in: 0, out: 0 }
  const left = sums.in - sums.out
  const six = sixMonths(month, now)
  const most = Math.max(1, ...six.flatMap((m) => Object.values(months.get(m) ?? {})))
  const [first, last] = useMemo(() => {
    const all = [...months.keys()].sort()
    return [all[0], all.at(-1)]
  }, [months])
  const ends = { '-1': [addMonths(now, -5), first].sort()[0] >= month, 1: [now, last ?? now].sort()[1] <= month }

  const go = (to: string) => {
    setPicked(to === now ? null : to)
    setOpen(null)
    setLimit(SHOWN)
  }
  /** Goes to where an entry now is, or it would seem to be gone. */
  const follow = (e: Entry) => {
    if (monthOf(e.day) !== month) go(monthOf(e.day))
    if (e.category !== only) setCategory(null)
    const place = entries.filter((x) => monthOf(x.day) === monthOf(e.day) && x.day >= e.day).length + 1
    setLimit((limit) => Math.max(limit, place))
  }
  const step = (by: -1 | 1, name: string, path: string) => (
    <button className="quiet" aria-label={name} title={name} aria-disabled={ends[by]} onClick={() => ends[by] || go(addMonths(month, by))}><Icon path={path} /></button>
  )
  const dayName = (day: string) => (day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : sameYear(day, today) ? longDate(day) : format(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))

  return (
    <main className="finance">
      <Moves />
      <header>
        <h1>Finance</h1>
        <Choice
          label="Currency"
          hint="Changes only the sign, not the amounts"
          value={data.currency}
          options={(CURRENCIES.includes(data.currency) ? CURRENCIES : [data.currency, ...CURRENCIES]).map((c) => [c, currencyName(c)])}
          pick={(currency) => change(`Now in ${currency}. Only the sign changed`, (d) => changeCurrency(d, currency))}
        >
          <Glide text={data.currency} />
        </Choice>
      </header>

      <Line
        data={data}
        today={today}
        save={(e) => {
          change(`Added “${e.name}”`, (d) => addEntry(d, e))
          follow(e)
        }}
      />

      {entries.length ? (
        <>
          <section className="plate finance-month" aria-label="Month">
            <div className="finance-sums">
              <div className="plate-head">
                <h2 aria-live="polite"><span key={month} data-order={month}>{monthName(month)}</span></h2>
                {step(-1, 'Previous month', 'M14 7l-5 5 5 5')}
                {step(1, 'Next month', 'M10 7l5 5-5 5')}
              </div>
              <p className="finance-left">
                <strong><Glide text={money(left, data)} /></strong>
                <Glide text={left < 0 ? 'overspent' : 'left'} />
              </p>
              <dl>
                <div><dt><i data-in="true"><Icon path={PLUS} /></i>In</dt><dd><Glide text={money(sums.in, data)} /></dd></div>
                <div><dt><i><Icon path={MINUS} /></i>Out</dt><dd><Glide text={money(sums.out, data)} /></dd></div>
              </dl>
            </div>
            <div className="finance-six" role="group" aria-label="Six months, in and out">
              <div className="finance-key" aria-hidden="true"><span>In</span><span>Out</span></div>
              {six.map((m) => {
                const sum = months.get(m) ?? { in: 0, out: 0 }
                const what = `${monthName(m)}, in ${money(sum.in, data)}, out ${money(sum.out, data)}`
                return (
                  <button key={m} data-glide aria-pressed={m === month} aria-label={what} title={what} onClick={() => go(m)}>
                    <span className="finance-bars"><i data-in="true" style={part(sum.in, most)} /><i style={part(sum.out, most)} /></span>
                    <span>{format(`${m}-01`, { month: 'short' })}</span>
                  </button>
                )
              })}
            </div>
          </section>

          <section className="plate finance-spent" aria-label="Spending by category">
            <div className="plate-head"><h2>Spending</h2></div>
            {spent.length ? (
              <ul>
                {spent.map(([c, amount]) => (
                  <li key={c} data-glide>
                    <button aria-pressed={only === c} data-dim={!!only && only !== c} onClick={() => setCategory(only === c ? null : c)}>
                      <Icon path={ICONS[c]} />
                      <span>{CATEGORIES[c]}</span>
                      <span className="finance-amount"><Glide text={money(amount, data)} /></span>
                      <i style={part(amount, spent[0][1])} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="empty" data-glide>Nothing spent this month.</p>}
          </section>

          <section className="plate finance-entries" aria-label="Entries">
            <div className="plate-head">
              <h2><Glide text={only ? CATEGORIES[only] : 'Entries'} /></h2>
              {only && <button className="quiet" data-glide onClick={() => setCategory(null)}>Show all</button>}
            </div>
            {shown.length ? (
              <ul key={month} data-order={month}>
                {shown.flatMap((e, i) => [
                  e.day !== shown[i - 1]?.day && <li key={e.day} className="finance-day" data-glide><h3>{dayName(e.day)}</h3></li>,
                  <li key={e.id} data-glide>
                    {open === e.id ? (
                      <Line
                        key={[...Object.values(e), data.digits].join()} // also follows an undo
                        entry={e}
                        data={data}
                        today={today}
                        save={(next) => {
                          change(`Changed “${e.name}”`, (d) => changeEntry(d, next))
                          follow(next)
                        }}
                        close={() => {
                          focusNext.current = `entry-${e.id}`
                          setOpen(null)
                        }}
                        remove={() => {
                          const next = shown[i + 1] ?? shown[i - 1]
                          focusNext.current = next ? `entry-${next.id}` : 'new-amount'
                          setOpen(null)
                          change(`Deleted “${e.name}”`, (d) => deleteEntry(d, e.id))
                        }}
                      />
                    ) : (
                      <button id={`entry-${e.id}`} key={`${e.name}${e.amount}${e.in}${e.category}${data.currency}`} className="finance-entry" data-glide data-whole aria-description="Edit" onClick={() => setOpen(e.id)}>
                        <span className="finance-icon"><Icon path={ICONS[e.category]} /></span>
                        <span className="finance-name">{e.name}<small>{CATEGORIES[e.category]}</small></span>
                        <span className="finance-amount" data-in={e.in}>{money(signed(e), data, true)}</span>
                      </button>
                    )}
                  </li>,
                ])}
              </ul>
            ) : <p key={`${month} empty`} className="empty" data-order={month}>Nothing this month.</p>}
            {chosen.length > limit && <button className="quiet finance-more" data-glide onClick={() => setLimit(limit + SHOWN)}>Show more</button>}
          </section>
        </>
      ) : (
        <label className="start" htmlFor="new-amount">
          <span className="start-line" aria-hidden="true"><i /><i /><i /><b><Icon path={PLUS} /></b></span>
          Start with today
        </label>
      )}
    </main>
  )
}

/** Fades from one text to the next. */
const Glide = ({ text }: { text: string }) => <span key={text} className="finance-text" data-glide>{text}</span>

let names: Intl.DisplayNames | undefined
const currencyName = (code: string) => `${code}, ${(names ??= new Intl.DisplayNames(undefined, { type: 'currency' })).of(code)}`

/** The browser's own list of choices, unseen over what shows the one chosen. */
function Choice<T extends string>({ label, hint, value, options, pick, children }: { label: string; hint?: string; value: T; options: (readonly [T, string])[]; pick: (value: T) => void; children: ReactNode }) {
  return (
    <span className="finance-pick" title={hint}>
      {children}
      <Icon path={DOWN} />
      <select aria-label={label} aria-description={hint} value={value} onChange={(e) => pick(e.target.value as T)} onKeyDown={(e) => e.key.length === 1 && e.stopPropagation() /* a letter chooses here, and is no shortcut */}>
        {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </span>
  )
}

type LineProps = { data: Data; today: string; entry?: Entry; save: (entry: Entry) => void; close?: () => void; remove?: () => void }

/** One line to add an entry, or to change the one it is given. */
function Line({ data: { currency, digits, entries }, today, entry, save, close, remove }: LineProps) {
  const [amount, setAmount] = useState(entry ? amountText(entry.amount, digits, POINT) : '')
  const [name, setName] = useState(entry?.name ?? '')
  // What was not chosen here follows the last entry with the same name, and the day follows today.
  const [chosen, setChosen] = useState<Partial<Pick<Entry, 'category' | 'in' | 'day'>>>(entry ?? {})
  const like = entry ? undefined : lastNamed(entries, name)
  const comes = chosen.in ?? like?.in ?? false
  const category = chosen.category ?? (like?.in === comes ? like.category : comes ? 'pay' : 'other')
  const day = chosen.day ?? today
  const form = useRef<HTMLFormElement>(null)
  /** Once closed, the focus leaving must not save again. */
  const closed = useRef(false)
  const value = parseAmount(amount, digits, POINT)

  /** False if something is missing. */
  const keep = () => {
    if (value === null || !form.current!.checkValidity()) return false
    const next = { id: entry?.id ?? crypto.randomUUID(), name: name.trim(), amount: value, in: comes, category, day }
    if (!entry || (Object.keys(next) as (keyof Entry)[]).some((k) => next[k] !== entry[k])) save(next)
    return true
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    closed.current = !!entry
    if (!keep()) return
    if (close) return close()
    setAmount('')
    setName('')
    setChosen({})
    form.current!.querySelector('input')!.focus()
  }
  const leave = (how?: () => void) => {
    closed.current = true
    how?.()
  }

  return (
    <form
      ref={form}
      className="finance-line"
      data-glide
      aria-label={entry ? `Edit ${entry.name}` : 'New entry'}
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && entry) leave(close)
      }}
      onBlur={(e) => {
        if (entry && !closed.current && document.hasFocus() && !e.currentTarget.contains(e.relatedTarget)) keep()
      }}
    >
      <Moves when={category} />
      <input
        ref={(el) => el?.setCustomValidity(value === null ? `An amount, such as ${amountText(1250, digits, POINT)}` : '')}
        id={entry ? undefined : 'new-amount'}
        className="finance-typed"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        autoFocus={!!entry}
        inputMode="decimal"
        autoComplete="off"
        maxLength={20}
        placeholder="Amount"
        aria-label={`Amount in ${currency}`}
      />
      <input className="finance-what" value={name} onChange={(e) => setName(e.target.value)} required pattern=".*\S.*" maxLength={80} autoComplete="off" placeholder="What for?" aria-label="Name" />
      <Choice label="Category" value={category} options={Object.entries(CATEGORIES) as [Category, string][]} pick={(category) => setChosen({ ...chosen, category })}>
        <span key={category} className="finance-chosen" data-glide><Icon path={ICONS[category]} />{CATEGORIES[category]}</span>
      </Choice>
      <span className="finance-way" role="group" aria-label="In or out" data-in={comes}>
        <button type="button" aria-pressed={!comes} onClick={() => setChosen({ ...chosen, in: false })}><Icon path={MINUS} />Out</button>
        <button type="button" aria-pressed={comes} onClick={() => setChosen({ ...chosen, in: true })}><Icon path={PLUS} />In</button>
      </span>
      <input type="date" value={day} onChange={(e) => setChosen({ ...chosen, day: e.target.value })} required min="1970-01-01" max="9999-12-31" aria-label="Date" />
      <button className="finance-save">{entry ? 'Save' : 'Add'}</button>
      {remove && <button type="button" className="quiet" aria-label="Delete" title="Delete" onClick={() => leave(remove)}><Icon path="M5 7h14M10 4h4M7 7l1 13h8l1-13" /></button>}
    </form>
  )
}
