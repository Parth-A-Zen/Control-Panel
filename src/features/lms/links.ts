import { addressOf } from '../tools/rules.ts'
import { MOST, type Lecture, type Link, type Place } from './rules.ts'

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

const isVideo = (id: string) => /^[\w-]{11}$/.test(id) && id !== 'videoseries'
/** The player for a video or playlist on YouTube, or null for anything else. */
export function playerOf(url: string): string | null {
  const { pathname, searchParams, hash } = new URL(url)
  if (siteOf(url) !== 'YouTube') return null
  const [first, second] = pathname.split('/').filter(Boolean)
  const id = hostOf(url) === 'youtu.be' ? first : first === 'watch' ? searchParams.get('v') : ['shorts', 'live', 'embed', 'v'].includes(first) ? second : null
  const player = 'https://www.youtube-nocookie.com/embed/'
  if (id && isVideo(id)) {
    const start = secondsOf(searchParams.get('t') ?? searchParams.get('start') ?? new URLSearchParams(hash.slice(1)).get('t'))
    return `${player}${id}?autoplay=1${start ? `&start=${start}` : ''}`
  }
  const list = searchParams.get('list')
  return list && /^[\w-]+$/.test(list) && (['playlist', 'watch'].includes(first) || second === 'videoseries') ? `${player}videoseries?list=${list}&autoplay=1` : null
}

/** The id of the playlist that a link on YouTube is to, or that its video is played from. */
export function playlistOf(url: string): string | null {
  const player = playerOf(url)
  const list = player && new URL(url).searchParams.get('list')
  return list && /^[\w-]+$/.test(list) ? list : null
}
/** The most of a playlist that the player tells. */
export const LISTED = 200
/** The lectures for the videos of a playlist. One without a known title is named by its number. */
export const lecturesOfList = (videos: string[], titles: Map<string, string>, count: number): Pick<Lecture, 'title' | 'links'>[] =>
  videos.filter(isVideo).map((id, i) => ({ title: titles.get(id)?.trim().slice(0, 300) || `Lecture ${count + i + 1}`, links: [{ name: '', url: `https://www.youtube.com/watch?v=${id}` }] }))

/** The site that the player is on, which is the only one that is listened to and spoken with. */
export const PLAYER = 'https://www.youtube-nocookie.com'
/** Where a video starts: a moment, and in a playlist also which one of it. */
export type Start = Partial<Pick<Place, 'at' | 'video'>>
/** The player for this page: it tells how far it is, and does what it is told. */
export const tellingOf = (player: string, page: string, { at, video }: Start = {}) => {
  const url = new URL(player)
  if (video && isVideo(video)) url.pathname = `/embed/${video}`
  if (at) url.searchParams.set('start', String(at))
  url.searchParams.set('enablejsapi', '1')
  url.searchParams.set('origin', page)
  return url.href
}

/** What a player says of itself. Later messages have only what changed. */
export type Told = { currentTime?: number; duration?: number; playerState?: number; playlist?: string[] | null; playlistIndex?: number; videoData?: { video_id?: string } }
export const [ENDED, PLAYING, PAUSED] = [0, 1, 2]
export function tellsOf(message: unknown): Told | undefined {
  try {
    const { info } = JSON.parse(String(message))
    return typeof info === 'object' && info ? info : undefined
  } catch {} // not one of those
}

/** So close to the start or the end, in seconds, there is nothing to go back to. */
const [EARLY, LATE] = [5, 20]
/** The place to come back to, or none when it has only begun or is as good as over. */
export function placeIn(url: string, { currentTime, duration = 0, playerState, playlist, playlistIndex = 0, videoData }: Told): Place | undefined {
  const at = Math.floor(currentTime ?? 0)
  const last = !playlist || playlistIndex === playlist.length - 1
  if ((at < EARLY && playlistIndex < 1) || (last && (playerState === ENDED || (duration > 0 && duration - at < LATE)))) return
  const video = videoData?.video_id
  return { url, at, ...(playlist && video && isVideo(video) && { video }) }
}

const two = (n: number) => String(n).padStart(2, '0')
/** A moment in a video, such as 12:34 or 1:02:03. */
export function momentText(seconds: number): string {
  const all = Math.floor(seconds)
  const [h, m, s] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60]
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}
const MOMENT = /(?<!\d:?)(?:(\d{1,2}):([0-5]\d)|(\d{1,3})):([0-5]\d)(?!:?\d)/g
/** A text in pieces, with the moments in it apart. Together they are the text again. */
export function momentsIn(text: string): { text: string; at?: number }[] {
  let from = 0
  const all: { text: string; at?: number }[] = []
  for (const found of text.matchAll(MOMENT)) {
    const [own, h, m, only, s] = found
    if (found.index > from) all.push({ text: text.slice(from, found.index) })
    all.push({ text: own, at: Number(h ?? 0) * 3600 + Number(m ?? only) * 60 + Number(s) })
    from = found.index + own.length
  }
  return from < text.length ? [...all, { text: text.slice(from) }] : all
}
/** Puts a moment in a note where the cursor is, ready to write behind it. At the end of what is written it starts a line. */
export function noteMoment(note: string, cursor: number, seconds: number): { note: string; cursor: number } {
  const [before, after] = [note.slice(0, cursor), note.slice(cursor)]
  const made = `${!before || /\s$/.test(before) ? '' : after ? ' ' : '\n'}${momentText(seconds)}${/^\s/.test(after) ? '' : ' '}`
  return { note: before + made + after, cursor: cursor + made.length }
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
