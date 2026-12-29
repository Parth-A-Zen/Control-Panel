import { spread, total, within, type Insight, type Period } from '../analytics/rules.ts'
import { Columns, Rows } from '../analytics/shared.tsx'
import { CATEGORIES, spending, type Finance } from './rules.ts'

/** Making one takes about 100 times as long as using it. */
const formats = new Map<string, Intl.NumberFormat>()
function money(amount: number, { currency, digits }: Finance) {
  const key = currency + digits
  if (!formats.has(key)) formats.set(key, new Intl.NumberFormat(undefined, { style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: digits, maximumFractionDigits: digits, trailingZeroDisplay: 'stripIfInteger' }))
  return formats.get(key)!.format(amount / 10 ** digits).replace('-', '−')
}

/** What came in and went out over time, and what it went to. */
export const financeInsight: Insight = {
  path: '/finance',
  read: ({ finance }, period, before) => {
    if (!finance?.entries.length) return null
    const text = (n: number) => money(n, finance)
    const sums = (period: Period, comes: boolean) => spread(period, finance.entries.filter((e) => e.in === comes).map((e) => [e.day, e.amount]))
    const [came, went] = [sums(period, true), sums(period, false)]
    const [cameLast, wentLast] = [total(sums(before, true)), total(sums(before, false))]
    const spent = spending(finance.entries.filter((e) => within(period, e.day)))
    return {
      top: { label: 'Money left', now: total(came) - total(went), before: cameLast - wentLast, text },
      figures: [{ label: 'In', now: total(came), before: cameLast, text }, { label: 'Out', now: total(went), before: wentLast, text }],
      charts: total(came) + total(went) ? [
        <Columns key="money" name="In and out" period={period} beside text={text} series={[{ name: 'Out', values: went }, { name: 'In', values: came }, { name: 'Left', values: came.map((n, i) => n - went[i]), said: true }]} />,
        ...(spent.length ? [<Rows key="spent" name="Spending" rows={spent.map(([c, n]) => ({ id: c, name: CATEGORIES[c], text: text(n), part: n / spent[0][1] }))} />] : []),
      ] : [],
    }
  },
}
