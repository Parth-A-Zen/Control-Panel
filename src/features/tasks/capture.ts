import { addDays, dateOf, dayKey, isDay } from '../../core/dates.ts'
import { LONGEST, nextDay, remindFrom, repeatFrom, type Book, type Repeat, type Task } from './rules.ts'

/**
 * Plain words for a task, such as "Pay rent tomorrow 5pm 15m". Only what is clearly meant is taken out of the text. So most is
 * only understood at its end or start, or behind a word such as "on" or "at", and what could be anything stays text.
 */
export type Kind = 'day' | 'time' | 'repeat' | 'length' | 'remind' | 'area' | 'book'
/** `words` is what it was understood from. */
export type Piece = { kind: Kind; words: string }
export type Captured = Pick<Task, 'title' | 'day' | 'time' | 'area' | 'remind' | 'length' | 'repeat'> & { book?: string; pieces: Piece[] }

/** Where something counts: anywhere, at the start or end, only at the end, or only beside another piece. At the start, the last two need another piece beside them. */
type Where = 'any' | 'edge' | 'end' | 'beside'
/** `kept` is one that was turned back into text. It still has its place, so that those beside it stay what they are. */
type Found = Piece & { value: unknown; where: Where; from: number; to: number; kept?: boolean }
type Reader = { kind: Kind; words: RegExp; read: (match: string[], now: Date) => [value: unknown, where: Where] | null }

const WEEKDAY = 'mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?'
const MONTH = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?'
const AMOUNT = '\\d{1,3}\\s*(?:minutes?|mins?|m|hours?|hrs?|h|days?|d)'
const AND = '(?:\\s*,\\s*(?:and\\s+)?|\\s+and\\s+|\\s*&\\s*)'
const weekdayOf = (name: string) => ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'].indexOf(name.slice(0, 2).toLowerCase()) + 1
const monthOf = (name: string) => 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(name.slice(0, 3).toLowerCase()) / 3 + 1
const pad = (n: number | string) => String(n).padStart(2, '0')
/** From the start of a word, up to the end of one. */
const words = (pattern: string) => new RegExp(`(?:${pattern})(?=[,.;]?(?:\\s|$))`, 'iy')

/** The next time this date comes, or in the year that was said. One that has passed is not something to do. */
function dateIn(now: Date, day: string, month: string, year?: string) {
  const today = dayKey(now)
  const first = year ? +year : now.getFullYear()
  for (let y = first; y <= (year ? first : first + 8); y++) { // 29 February can be that far away
    const date = `${y}-${pad(monthOf(month))}-${pad(day)}`
    if (isDay(date) && date >= today) return date
  }
  return ''
}
const time = (hours: number, minutes: string | undefined, where: Where): [string, Where] | null =>
  hours < 24 && +(minutes ?? 0) < 60 ? [`${pad(hours)}:${pad(minutes ?? 0)}`, where] : null
const long = (minutes: number, sure: string | undefined): [number, Where] | null =>
  Number.isInteger(minutes) && minutes > 0 && minutes <= 1440 ? [minutes, sure ? 'any' : 'end'] : null
const sizeOf = (unit: string) => ({ m: 1, h: 60, d: 1440 })[unit[0].toLowerCase()]!

const READERS: Reader[] = [
  { kind: 'day', words: words('(?:by\\s+)?(today|tomorrow|tmrw|tmr)(?!\\s+(?:morning|afternoon|evening|night)\\b)'), read: ([, name], now) => [addDays(dayKey(now), /^today/i.test(name) ? 0 : 1), 'any'] },
  { kind: 'day', words: words(`((?:on|by)\\s+)?((?:this|next)\\s+)?(${WEEKDAY})`), read: ([, on, which, name], now) => {
    const today = dayKey(now), from = dateOf(today).getDay() || 7, to = weekdayOf(name)
    // Next means the week after this one, which starts on Monday.
    const days = /^next/i.test(which ?? '') ? 7 - from + to : (to - from + 7) % 7 || (which ? 0 : 7)
    return [addDays(today, days), on || which ? 'any' : /^sun$/i.test(name) ? 'beside' : 'end'] // "Get some sun"
  } },
  { kind: 'day', words: words('in\\s+(\\d{1,3})\\s+(days?|weeks?)'), read: ([, count, unit], now) => (+count ? [addDays(dayKey(now), +count * (/^w/i.test(unit) ? 7 : 1)), 'edge'] : null) },
  { kind: 'day', words: words(`((?:on|by)\\s+(?:the\\s+)?)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH})(?:,?\\s+(\\d{4}))?`), read: ([, on, day, month, year], now) => {
    const date = dateIn(now, day, month, year)
    return date ? [date, on ? 'any' : 'edge'] : null
  } },
  { kind: 'day', words: words(`((?:on|by)\\s+)?(${MONTH})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`), read: ([, on, month, day, year], now) => {
    const date = dateIn(now, day, month, year)
    return date ? [date, on ? 'any' : /^ma/i.test(month) ? 'end' : 'edge'] : null // "May 5 people come?"
  } },
  { kind: 'time', words: words('((?:at|by)\\s+)?(\\d{1,2})(?:[:.](\\d\\d))?\\s*(am|pm)'), read: ([, at, hours, minutes, half]) =>
    (+hours >= 1 && +hours <= 12 ? time((+hours % 12) + (/p/i.test(half) ? 12 : 0), minutes, at ? 'any' : 'edge') : null) },
  // One such as 3:16 is more often a verse or a score.
  { kind: 'time', words: words('((?:at|by)\\s+)?(\\d{1,2}):(\\d\\d)'), read: ([, at, hours, minutes]) => (at || hours.length > 1 || +minutes % 5 === 0 ? time(+hours, minutes, at ? 'any' : 'edge') : null) },
  { kind: 'length', words: words('(for\\s+)?(\\d+(?:\\.5)?)\\s*(?:hours?|hrs?|h)(?:\\s*(?:and\\s+)?(\\d{1,2})\\s*(?:minutes?|mins?|m)|\\s?(\\d\\d))?'), read: ([, sure, hours, minutes, rest]) => long(+hours * 60 + +(minutes ?? rest ?? 0), sure) },
  { kind: 'length', words: words('(for\\s+)?(\\d+)\\s*(?:minutes?|mins?)'), read: ([, sure, minutes]) => long(+minutes, sure) },
  // More than that is a distance.
  { kind: 'length', words: words('(for\\s+)?(\\d+)m'), read: ([, sure, minutes]) => (+minutes <= 90 ? long(+minutes, sure) : null) },
  // How it repeats can depend on the day it starts, so that is worked out last.
  { kind: 'repeat', words: words('every\\s+(day|week|month)'), read: ([, kind]) => [(day: string) => repeatFrom(kind.toLowerCase() as Repeat['kind'], day), 'any'] },
  { kind: 'repeat', words: words('daily|weekly|monthly'), read: ([name]) => [(day: string) => repeatFrom(/^d/i.test(name) ? 'day' : /^w/i.test(name) ? 'week' : 'month', day), 'end'] },
  { kind: 'repeat', words: words(`every\\s+(weekday|(?:${WEEKDAY})(?:${AND}(?:${WEEKDAY}))*)`), read: ([, names]) => {
    const days = /^weekday$/i.test(names) ? [1, 2, 3, 4, 5] : [...new Set(names.split(new RegExp(AND, 'i')).map(weekdayOf))].sort()
    return [() => ({ kind: 'week', days }), 'any']
  } },
  { kind: 'remind', words: words(`remind(?:er)?(?:\\s+me)?\\s+(${AMOUNT}(?:${AND}${AMOUNT})*)(?:\\s+before)?`), read: ([, amounts]) => {
    const all = [...amounts.matchAll(/(\d+)\s*([mhd])/gi)].map(([, count, unit]) => +count * sizeOf(unit))
    return all.every((r) => r <= LONGEST * 1440) ? [remindFrom(all), 'any'] : null
  } },
  { kind: 'area', words: words('!!?'), read: ([marks]) => [marks === '!' ? 'plan' : 'now', 'any'] },
]
/** Behind one of these a day, time or length belongs to the text: "Plan for tomorrow", "Sit in the sun", "5pm - 6pm". */
const PART = /(?:^|\s)(?:for|until|till|from|since|before|after|about|around|of|to|than|the|an?|in|within|under|over|per|between|and|or|every|each|another|first|last|next|this|good|black|easter|[-–—&+/])\s+$/i

const neat = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase()

/** The book named here, behind a #, with or without its spaces. And how long that is. */
function bookAt(text: string, books: Book[]): [Book, number] | null {
  if (text[0] !== '#') return null
  const after = text.slice(1)
  for (const book of books.toSorted((a, b) => b.name.length - a.name.length)) {
    for (const name of [book.name, book.name.replace(/\s/g, '')]) {
      if (after.slice(0, name.length).toLowerCase() === name.toLowerCase() && /^[,.;]?(\s|$)/.test(after.slice(name.length))) return [book, name.length + 1]
    }
  }
  return null
}

/** Everything that could be meant, from left to right. `plain` are words that were turned back into text. */
function look(text: string, now: Date, books: Book[], plain: string[]): Found[] {
  const found: Found[] = []
  for (let at = 0; at < text.length; ) {
    let best: Found | null = null
    if (!/\s/.test(text[at]) && (!at || /\s/.test(text[at - 1]))) {
      const book = bookAt(text.slice(at), books)
      if (book) best = { kind: 'book', words: text.slice(at, at + book[1]), value: book[0].id, where: 'any', from: at, to: at + book[1] }
      const part = PART.test(text.slice(0, at))
      for (const { kind, words, read } of READERS) {
        if (part && kind !== 'area' && kind !== 'remind') continue
        words.lastIndex = at
        const match = words.exec(text)
        const value = match && at + match[0].length > (best?.to ?? 0) ? read(match, now) : null
        if (value) best = { kind, words: match![0], value: value[0], where: value[1], from: at, to: at + match![0].length }
      }
    }
    if (best) found.push({ ...best, kept: plain.includes(neat(best.words)) })
    at = best ? best.to : at + 1
  }
  return found
}

/** Understands what was typed. The same words, moment and books always give the same. `at` is an hour of today that was picked, for when no words say a time. Its piece has no words. */
export function readCapture(text: string, now: Date, books: Book[], plain: string[] = [], at = ''): Captured {
  const today = dayKey(now)
  const picked: Piece[] = at ? [{ kind: 'time', words: '' }] : []
  const all = look(text, now, books, plain)
  const nothing = (from: number, to: number) => /^[\s,.;]*$/.test(text.slice(from, to))
  /** How many pieces follow one another at the start, and the first of those at the end. */
  let start = 0
  while (start < all.length && nothing(all[start - 1]?.to ?? 0, all[start].from)) start++
  let end = all.length
  while (end > 0 && nothing(all[end - 1].to, all[end]?.from ?? text.length)) end--
  const counts = ({ where, kept }: Found, i: number) =>
    !kept && (where === 'any' || (i >= end && (where !== 'beside' || all.length - end > 1)) || (i < start && (where === 'edge' || start > 1)))
  // Of two days the last one is meant: "Prepare for today tomorrow".
  const used = new Map(all.filter(counts).map((f) => [f.kind, f]))
  if (!at && !used.has('day') && !used.has('time') && !used.has('repeat')) used.delete('remind') // there is nothing for it to come before

  let title = text
  for (const { from, to } of [...used.values()].sort((a, b) => b.from - a.from)) title = `${title.slice(0, from)} ${title.slice(to).replace(/^[,.;]/, '')}`
  if (used.size) title = title.replace(/\s+/g, ' ').replace(/^[\s,;]+|[\s,;]+$/g, '')
  if (!title.trim()) return { title: text.trim(), day: at && today, time: at, area: '', pieces: picked }

  const valueOf = <T>(kind: Kind) => used.get(kind)?.value as T | undefined
  const said = valueOf<string>('time')
  const time = said ?? at
  /** The first day on which this time is still to come. */
  const least = said && said < `${pad(now.getHours())}:${pad(now.getMinutes())}` ? addDays(today, 1) : today
  const repeats = valueOf<(day: string) => Repeat>('repeat')
  const day = valueOf<string>('day') ?? (repeats ? nextDay(addDays(least, -1), repeats(least), least) : time ? least : '')
  return {
    title,
    day,
    time,
    area: valueOf<Task['area']>('area') ?? '',
    remind: valueOf<Task['remind']>('remind'),
    length: valueOf<number>('length'),
    repeat: repeats?.(day),
    book: valueOf<string>('book'),
    pieces: [...[...used.values()].sort((a, b) => a.from - b.from).map(({ kind, words }) => ({ kind, words })), ...(said ? [] : picked)],
  }
}
