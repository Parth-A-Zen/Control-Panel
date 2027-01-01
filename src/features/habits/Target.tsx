import { useState } from 'react'
import { format } from '../../ui/format.ts'
import { Moves } from '../../ui/moves.ts'
import { replan, targetOf, toggleWeekday, type Habit, type Target as Asks } from './rules.ts'

/** Changes one habit, and offers to undo it. */
export type Edit = (what: string, how: (habit: Habit) => Habit) => void

/** What someone typed as an amount, or null. */
function parse(text: string): number | null {
  const n = Math.round(Number(text.trim().replace(',', '.')) * 100) / 100
  return text.trim() && n >= 0 && n < 1e6 ? n : null
}

/** A number that is saved when the field is left. Anything else than a number goes back to what it was. */
export function Amount({ value, label, zero, save, after }: { value: number; label: string; zero?: boolean; save: (n: number) => void; after?: () => void }) {
  return (
    <input
      key={value} // also follows an undo
      className="habit-amount"
      data-glide
      defaultValue={value}
      inputMode="decimal"
      autoComplete="off"
      maxLength={9}
      aria-label={label}
      onFocus={(e) => e.target.select()}
      onBlur={(e) => {
        const n = parse(e.target.value)
        if (n === null || (!n && !zero)) e.target.value = String(value)
        else if (n !== value) save(n)
      }}
      onKeyDown={(e) => {
        if (!['Enter', 'Escape'].includes(e.key)) return
        e.preventDefault()
        e.stopPropagation() // Escape would also close what it is in
        if (e.key === 'Escape') e.currentTarget.value = String(value)
        if (after) after()
        else e.currentTarget.blur()
      }}
    />
  )
}

/** What a habit asks for: how much, and when. */
export function Target({ habit, today, edit }: { habit: Habit; today: string; edit: Edit }) {
  const { days, times, amount, avoid } = targetOf(habit)
  /** Shown before there is anything to save, as an amount needs a goal first. */
  const [counting, setCounting] = useState(false)
  const set = (change: Partial<Asks>) => edit(`Changed the target of “${habit.name}”`, (h) => replan(h, (t) => ({ ...t, ...change }), today))
  const kind = (name: string, on: boolean, choose: () => void) => <button className="quiet" aria-pressed={on} onClick={() => on || choose()}>{name}</button>
  const goal = (n: number) => {
    setCounting(false)
    set({ amount: { goal: n, unit: amount?.unit ?? '', step: amount?.step ?? 1 }, avoid: undefined })
  }
  return (
    <>
      <Moves when={counting} />
      <div className="habit-asks">
        <div className="habit-kinds" role="group" aria-label="How much">
          {kind('Yes or no', !amount && !counting && !avoid, () => {
            setCounting(false)
            if (amount || avoid) set({ amount: undefined, avoid: undefined })
          })}
          {kind('An amount', !!amount || counting, () => setCounting(true))}
          {kind('Avoid', !!avoid && !counting, () => {
            setCounting(false)
            set({ avoid: true, amount: undefined, times: undefined })
          })}
        </div>
        {!avoid && <div className="habit-kinds" data-glide role="group" aria-label="When">
          {kind('On days', !times, () => set({ times: undefined }))}
          {kind('Times a week', !!times, () => set({ times: 3 }))}
        </div>}
      </div>
      {avoid && !counting && <p key="avoid" className="habit-hint" data-glide>Every day counts as kept, unless you slip. For the flame, tick it today.</p>}
      {(amount || counting) && (
        <div key="amount" className="habit-asks" data-glide>
          <Amount value={amount?.goal ?? 0} label="Goal for a day" save={goal} />
          <input
            key={`unit ${amount?.unit}`}
            defaultValue={amount?.unit}
            disabled={!amount}
            maxLength={20}
            placeholder="glasses, minutes …"
            aria-label="Unit"
            onBlur={(e) => {
              const unit = e.target.value.trim()
              if (amount && unit !== amount.unit) set({ amount: { ...amount, unit } })
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur()
            }}
          />
          <span>a day, a press adds</span>
          <Amount value={amount?.step ?? 1} label="A press adds" save={(step) => amount && set({ amount: { ...amount, step } })} />
        </div>
      )}
      {times ? (
        <div key="times" className="habit-plan" data-glide role="group" aria-label="Times a week">
          {[1, 2, 3, 4, 5, 6, 7].map((n) => <button key={n} className="quiet" aria-pressed={n === times} onClick={() => n === times || set({ times: n })}>{n}</button>)}
        </div>
      ) : (
        <div key="days" className="habit-plan" data-glide role="group" aria-label="Days">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => {
            const day = `2023-01-0${d + 1}` // that month began on a Sunday
            const on = days.includes(d)
            return <button key={d} className="quiet" aria-pressed={on} aria-disabled={on && days.length === 1} aria-label={format(day, { weekday: 'long' })} onClick={() => on && days.length === 1 || edit(`Changed the days of “${habit.name}”`, (h) => toggleWeekday(h, d, today))}>{format(day, { weekday: 'narrow' })}</button>
          })}
        </div>
      )}
    </>
  )
}
