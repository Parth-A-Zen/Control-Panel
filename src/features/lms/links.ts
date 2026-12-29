import { addressOf } from '../tools/rules.ts'
import { MOST, type Lecture, type Link } from './rules.ts'

/** The full address, if it can be opened. */
export const openable = ({ url }: Link): string | null => (url ? addressOf(url) : null)

const hostOf = (url: string) => new URL(url).hostname.replace(/^(www|m|music)\./, '')
/** What a site is called. */
export function siteOf(url: string): string {
  const host = hostOf(url)
  if (['youtube.com', 'youtu.be', 'youtube-nocookie.com'].includes(host)) return 'YouTube'
  return host === 'ocw.mit.edu' ? 'MIT OpenCourseWare' : host
}

/** "90", "90s" or "1h2m3s" in seconds. */
function secondsOf(text: string | null): number {
  const [all, h, m, s] = text?.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/) ?? []
  return all ? Number(h ?? 0) * 3600 + Number(m ?? 0) * 60 + Number(s ?? 0) : 0
}

/** The player for a video or playlist on YouTube, or null for anything else. */
export function playerOf(url: string): string | null {
  const { pathname, searchParams, hash } = new URL(url)
  if (siteOf(url) !== 'YouTube') return null
  const [first, second] = pathname.split('/').filter(Boolean)
  const id = hostOf(url) === 'youtu.be' ? first : first === 'watch' ? searchParams.get('v') : ['shorts', 'live', 'embed', 'v'].includes(first) ? second : null
  const player = 'https://www.youtube-nocookie.com/embed/'
  if (id && /^[\w-]{11}$/.test(id) && id !== 'videoseries') {
    const start = secondsOf(searchParams.get('t') ?? searchParams.get('start') ?? new URLSearchParams(hash.slice(1)).get('t'))
    return `${player}${id}?autoplay=1${start ? `&start=${start}` : ''}`
  }
  const list = searchParams.get('list')
  return list && /^[\w-]+$/.test(list) && (['playlist', 'watch'].includes(first) || second === 'videoseries') ? `${player}videoseries?list=${list}&autoplay=1` : null
}

/** The most lectures that one line can make. */
const RANGE = 500
/** A link in running text. Without https:// only when it can hardly be anything else. */
const LINK = /(?:https?:\/\/|www\.|(?:m\.)?youtube\.com\/|youtu\.be\/|ocw\.mit\.edu\/)\S+/gi

/** The lectures that typed or pasted text stands for: one for each line, or all of "Lecture 1 to 24". `count` is how many the course has, to name one that is only a link. */
export function lecturesFrom(text: string, count: number): Pick<Lecture, 'title' | 'links'>[] {
  const lines = text.split(/[\r\n]+/).filter((l) => l.trim())
  const [, name, from, to] = (lines.length === 1 && lines[0].trim().match(/^(.*?)(\d{1,4})\s+to\s+(\d{1,4})$/i)) || []
  const many = Number(to) - Number(from) + 1
  if (many > 1 && many <= RANGE) return Array.from({ length: many }, (_, i) => ({ title: name + String(Number(from) + i).padStart(from.length, '0') }))
  return lines.map((line, i) => {
    const links: Link[] = []
    const rest = line.replace(LINK, (found) => {
      // A bracket or a full stop after a link belongs to the text around it.
      const typed = found.replace(/[.,;>\]]+$/, '').replace(/^([^(]*)\).*$/, '$1')
      const url = addressOf(typed)
      if (!url) return found
      links.push({ name: '', url })
      return found.slice(typed.length)
    })
    const title = (links.length ? rest.replace(/\(\s*\)|\[\s*\]|<\s*>/g, ' ').replace(/^[\s\-–—:|]+|[\s\-–—:|]+$/g, '') : rest).replace(/^\s*[-*•]\s+/, '').replace(/\s+/g, ' ').trim()
    return { title: title || `Lecture ${count + i + 1}`, ...(links.length && { links }) }
  })
}

/** A count typed in a field, or nothing. */
export const countOfText = (text: unknown) => Math.min(MOST, Math.max(0, Math.round(Number(text)))) || undefined
