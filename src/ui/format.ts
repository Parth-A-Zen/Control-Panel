import { dateOf } from '../core/dates.ts'

const formatters = new Map<string, Intl.DateTimeFormat>()
/** Making one of these takes about 100 times as long as using it, so each is made once, and again after a move to another time zone, which it would not follow. */
export function formatter(options: Intl.DateTimeFormatOptions) {
  const key = JSON.stringify(options) + new Date().getTimezoneOffset()
  if (!formatters.has(key)) formatters.set(key, new Intl.DateTimeFormat(undefined, options))
  return formatters.get(key)!
}

export const format = (day: string, options: Intl.DateTimeFormatOptions) => formatter(options).format(dateOf(day))
export const sameYear = (a: string, b: string) => a.slice(0, 4) === b.slice(0, 4)
export const longDate = (day: string) => format(day, { weekday: 'long', day: 'numeric', month: 'long' })
export const clock = (date: Date) => formatter({ hour: 'numeric', minute: '2-digit' }).format(date)
export const clockAt = (time: string) => clock(new Date(`2000-01-01T${time}`))

export function sizeText(bytes: number) {
  const step = bytes < 1e6 ? 1 : bytes < 1e9 ? 2 : 3
  const size = bytes / 1000 ** step
  return `${size < 10 && step > 1 ? size.toFixed(1) : Math.ceil(size)} ${['KB', 'MB', 'GB'][step - 1]}`
}
export const countText = (count: number) => `${count} ${count === 1 ? 'item' : 'items'}`
