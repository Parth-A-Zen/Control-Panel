/** Where money goes or comes from. `pay` is what amounts coming in are at first, and `other` those going out. */
export const CATEGORIES = { food: 'Food', home: 'Home', bills: 'Bills', travel: 'Travel', health: 'Health', shopping: 'Shopping', fun: 'Fun', learning: 'Learning', pay: 'Pay', other: 'Other' } as const
export type Category = keyof typeof CATEGORIES
/** `amount` is a whole number of the smallest unit and never 0. Whether it came in is in `in`. `day` is a local date (YYYY-MM-DD). */
export type Entry = { id: string; name: string; amount: number; in: boolean; category: Category; day: string }
export type Finance = {
  currency: string
  /** How many decimals the amounts have. More than the currency has when it was changed and an amount would not fit. */
  digits: number
  /** In the order they were added. */
  entries: Entry[]
}
/** Not there until the first entry or choice of currency, so that data without it stays the same. */
export type FinanceData = { finance?: Finance }

/** Each currency with the countries that use it. */
const COUNTRIES: Record<string, string> = {
  EUR: 'AD AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MC ME MT NL PT SI SK SM VA XK', USD: 'EC PR SV US', GBP: 'GB', INR: 'IN',
  AED: 'AE', ARS: 'AR', AUD: 'AU', BDT: 'BD', BHD: 'BH', BRL: 'BR', CAD: 'CA', CHF: 'CH LI', CLP: 'CL', CNY: 'CN', COP: 'CO', CZK: 'CZ', DKK: 'DK', EGP: 'EG', HKD: 'HK', HUF: 'HU', IDR: 'ID', ILS: 'IL', ISK: 'IS', JPY: 'JP', KES: 'KE', KRW: 'KR', KWD: 'KW', LKR: 'LK', MAD: 'MA', MXN: 'MX', MYR: 'MY', NGN: 'NG', NOK: 'NO', NPR: 'NP', NZD: 'NZ', PEN: 'PE', PHP: 'PH', PKR: 'PK', PLN: 'PL', RON: 'RO', RSD: 'RS', SAR: 'SA', SEK: 'SE', SGD: 'SG', THB: 'TH', TND: 'TN', TRY: 'TR', TWD: 'TW', UAH: 'UA', VND: 'VN', ZAR: 'ZA',
}
export const CURRENCIES = Object.keys(COUNTRIES)

/** The currency of the country a language is mostly spoken in. */
export function currencyOf(language: string): string {
  const { region } = new Intl.Locale(language).maximize()
  return CURRENCIES.find((c) => COUNTRIES[c].split(' ').includes(region!)) ?? 'USD'
}
const digitsOf = (currency: string) => new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits!
export const startIn = (currency: string): Finance => ({ currency, digits: digitsOf(currency), entries: [] })

/** Every amount reads as it did before, so 12.50 stays 12.50, even in a currency without decimals. */
export function changeCurrency({ digits, entries }: Finance, currency: string): Finance {
  const own = digitsOf(currency)
  const by = own < digits && entries.some((e) => e.amount % 10 ** (digits - own)) ? 0 : own - digits
  return { currency, digits: digits + by, entries: by ? entries.map((e) => ({ ...e, amount: by > 0 ? e.amount * 10 ** by : e.amount / 10 ** -by })) : entries }
}

/** What was typed as a whole number of the smallest unit, or null if it is not an amount. `point` is the decimal mark of the language, and settles what 1,234 means. */
export function parseAmount(typed: string, digits: number, point = '.'): number | null {
  const text = typed.trim().replace(/[\s'’]/g, ' ')
  const grouped = (t: string) => /^[1-9]\d{0,2}(?:([., ])(?:\d{2,3}\1)*\d{3})$/.test(t) // also 1,00,000, as in India
  const marks = text.match(/[.,]/g) ?? []
  const last = marks.at(-1)!
  const whole = !marks.length || (grouped(text) && (marks.length > 1 || last !== point))
  const [front, back] = whole ? [text, ''] : [text.slice(0, text.lastIndexOf(last)), text.slice(text.lastIndexOf(last) + 1)]
  if (!(/^\d+$/.test(front) || grouped(front) || (!front && back)) || front.includes(last) !== (whole && marks.length > 0) || !/^\d*$/.test(back) || back.length > digits) return null
  const number = front.replace(/\D/g, '')
  return number.length > 11 ? null : Number(number + back.padEnd(digits, '0')) || null // 11, or sums would no longer be exact
}
/** An amount as someone would type it. */
export function amountText(amount: number, digits: number, point = '.'): string {
  const text = String(amount).padStart(digits + 1, '0')
  return digits ? `${text.slice(0, -digits)}${point}${text.slice(-digits)}` : text
}

export function addEntry(finance: Finance, entry: Entry): Finance {
  return { ...finance, entries: [...finance.entries, entry] }
}
export function changeEntry(finance: Finance, entry: Entry): Finance {
  return { ...finance, entries: finance.entries.map((e) => (e.id === entry.id ? entry : e)) }
}
export function deleteEntry(finance: Finance, id: string): Finance {
  return { ...finance, entries: finance.entries.filter((e) => e.id !== id) }
}

/** The last one added with the same name. */
export function lastNamed(entries: Entry[], name: string): Entry | undefined {
  const like = name.trim().toLowerCase()
  return like ? entries.findLast((e) => e.name.toLowerCase() === like) : undefined
}

export const monthOf = (day: string) => day.slice(0, 7)
export function addMonths(month: string, count: number): string {
  const [y, m] = month.split('-').map(Number)
  const all = y * 12 + m - 1 + count
  return `${String(Math.floor(all / 12)).padStart(4, '0')}-${String((all % 12) + 1).padStart(2, '0')}`
}
/** Six months in a row with the month in view among them, ending as close to now as that allows. */
export function sixMonths(month: string, now: string): string[] {
  const latest = addMonths(month, 5)
  const end = now < month ? month : now < latest ? now : latest
  return [-5, -4, -3, -2, -1, 0].map((n) => addMonths(end, n))
}

export type Sums = { in: number; out: number }
export function byMonth(entries: Entry[]): Map<string, Sums> {
  const months = new Map<string, Sums>()
  for (const e of entries) {
    const month = monthOf(e.day)
    if (!months.has(month)) months.set(month, { in: 0, out: 0 })
    months.get(month)![e.in ? 'in' : 'out'] += e.amount
  }
  return months
}
/** The entries of a month, newest day first, and on a day the last one added first. */
export function entriesIn(entries: Entry[], month: string): Entry[] {
  return entries.filter((e) => monthOf(e.day) === month).reverse().sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))
}
/** What went out for each category, largest first. */
export function spending(entries: Entry[]): [Category, number][] {
  const sums = new Map<Category, number>()
  for (const e of entries) if (!e.in) sums.set(e.category, (sums.get(e.category) ?? 0) + e.amount)
  return [...sums].sort(([, a], [, b]) => b - a)
}

/** In UTC, which is much quicker to check than a local date. */
const isDay = (v: unknown) => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && new Date(v).getUTCDate() === Number(v.slice(8))
const isEntry = (e: Entry | null) =>
  !!e && typeof e.id === 'string' && typeof e.name === 'string' && Number.isSafeInteger(e.amount) && e.amount > 0 && typeof e.in === 'boolean' && Object.hasOwn(CATEGORIES, e.category) && isDay(e.day)

export function isFinance(f: Finance | null): boolean {
  return !!f && /^[A-Z]{3}$/.test(f.currency) && Number.isInteger(f.digits) && f.digits >= 0 && f.digits <= 4 && Array.isArray(f.entries) && f.entries.every(isEntry)
}
