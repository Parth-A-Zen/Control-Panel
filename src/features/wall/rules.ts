import { addDays, isDay } from '../../core/dates.ts'
import type { State } from '../../core/state.ts'
import { idOf, listOf, textOf } from '../lms/rules.ts'

/** Everything is measured in widths of the wall, also up and down, so the arrangement is the same on any screen. */
export type Poster = {
  id: string
  /** The name of its picture, which no other one has, such as "Chess final 1f0c9a2b.png". */
  file: string
  /** The top left corner of the frame. */
  x: number
  y: number
  /** How wide the picture in the frame is, and how high for its width. */
  w: number
  shape: number
  /** The highest one is on top. */
  z: number
}
/** The picture of a deleted poster. */
export type Gone = { file: string; day: string }
export type WallData = {
  /** In the order they were hung. Not there until the first one, so that data without it stays the same. */
  wall?: Poster[]
  wallGone?: Gone[]
}
export type Spot = Pick<Poster, 'x' | 'y' | 'w' | 'shape'>
export type Box = { x: number; y: number; w: number; h: number }
export type Corner = 'nw' | 'ne' | 'sw' | 'se'

/** The frame with its mat, on each side. */
export const EDGE = 0.018
/** How long the longer side of a picture can be. */
export const MIN = 0.12
export const MAX = 1 - 2 * EDGE
/** As new ones are hung, and how far apart. */
const USUAL = 0.24
const GAP = 0.025
/** How far down the wall can go. */
const DEEP = 50

const clamp = (v: number, low: number, high: number) => Math.min(Math.max(v, low), high)
const round = (v: number) => Math.round(v * 1e4) / 1e4
const down = (v: number) => Math.floor(v * 1e4 + 1e-6) / 1e4
const number = (v: unknown, or: number) => (typeof v === 'number' && Number.isFinite(v) ? v : or)
const shapeOf = (shape: number) => clamp(round(shape), 0.05, 20)
const widthOf = (w: number, shape: number) => clamp(round(w), down(MIN / Math.max(1, shape)), down(MAX / Math.max(1, shape)))
export const boxOf = ({ x, y, w, shape }: Spot): Box => ({ x, y, w: w + 2 * EDGE, h: w * shape + 2 * EDGE })

/** On the wall, and never off its sides or its top. Gives the same for what it gave. */
function settle<T extends Spot>(p: T): T {
  const shape = shapeOf(p.shape)
  const w = widthOf(p.w, shape)
  return { ...p, x: clamp(round(p.x), 0, down(1 - w - 2 * EDGE)), y: clamp(round(p.y), 0, DEEP), w, shape }
}

export const move = <T extends Spot>(p: T, dx: number, dy: number): T => settle({ ...p, x: p.x + dx, y: p.y + dy })

/** Pulls a corner. The opposite one stays where it is. */
export function resize<T extends Spot>(p: T, corner: Corner, dx: number, dy: number): T {
  const [east, south] = [corner.includes('e'), corner.includes('s')]
  const { x, y, w, h } = boxOf(p)
  // The size whose corner is nearest to the pointer, as far as there is wall.
  const by = ((east ? dx : -dx) + (south ? dy : -dy) * p.shape) / (1 + p.shape ** 2)
  const room = Math.min((east ? 1 - x : x + w) - 2 * EDGE, south ? Infinity : (y + h - 2 * EDGE) / p.shape)
  const next = widthOf(Math.min(p.w + by, down(room)), p.shape)
  return settle({ ...p, w: next, x: east ? x : x + p.w - next, y: south ? y : y + (p.w - next) * p.shape })
}

/** Larger or smaller around its middle. */
export function grow<T extends Spot>(p: T, by: number): T {
  const w = widthOf(p.w * by, p.shape)
  return w === p.w ? p : settle({ ...p, w, x: p.x + (p.w - w) / 2, y: p.y + ((p.w - w) * p.shape) / 2 })
}

const covers = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** Hangs pictures side by side, in as many rows as that takes: around a point, or where nothing hangs yet. `long` is their longer side in pixels, as a tiny one looks bad when it is large. */
export function arrange(pictures: { shape: number; long: number }[], at: { x: number; y: number } | null, others: Box[]): Spot[] {
  const spots = pictures.map(({ shape, long }) => settle({ x: 0, y: 0, w: clamp(long / 1400, MIN, USUAL) / Math.max(1, shape), shape }))
  let [across, top, tall] = [0, 0, 0]
  let row: Spot[] = []
  const wide: number[] = []
  const endRow = () => {
    for (const p of row) p.y = top + (tall - boxOf(p).h) / 2
    wide.push(across - GAP)
    top += tall + GAP
    ;[across, tall, row] = [0, 0, []]
  }
  for (const p of spots) {
    const { w, h } = boxOf(p)
    if (across + w > 1) endRow()
    p.x = across
    row.push(p)
    across += w + GAP
    tall = Math.max(tall, h)
  }
  const first = tall
  endRow()
  const block = { w: Math.max(...wide), h: top - GAP }
  let [x, y] = [0, 0]
  if (at) [x, y] = [clamp(at.x - block.w / 2, 0, 1 - block.w), Math.max(0, at.y - (wide.length > 1 ? 0 : first / 2))]
  else {
    // From the top down, and in each row from the left.
    const low = Math.max(0, ...others.map((o) => o.y + o.h)) + GAP
    const free = () => !others.some((o) => covers({ x: x - GAP / 2, y: y - GAP / 2, w: block.w + GAP, h: block.h + GAP }, o))
    while (y < low && !free()) if ((x += 0.02) + block.w > 1) [x, y] = [0, y + 0.02]
  }
  return spots.map((p) => settle({ ...p, x: p.x + x, y: p.y + y }))
}

/** Changes one and puts it on top. */
export function raise(wall: Poster[], id: string, how: (poster: Poster) => Poster): Poster[] {
  if (!wall.some((p) => p.id === id)) return wall
  const top = Math.max(...wall.map((p) => (p.id === id ? 0 : p.z)))
  return wall.map((p) => (p.id === id ? { ...how(p), z: Math.max(p.z, top + 1) } : p))
}

/** Hangs posters whose pictures are stored, on top. */
export function hang(state: State, posters: Poster[]): State {
  const wall = state.wall ?? []
  const known = new Set(wall.map((p) => p.id))
  const top = Math.max(0, ...wall.map((p) => p.z))
  return { ...state, wall: [...wall, ...posters.filter((p) => !known.has(p.id)).map((p, i) => ({ ...p, z: top + 1 + i }))] }
}

/** How many days after its poster was deleted a picture goes, at the soonest and at the latest. */
const SOONEST = 7
// shortcut: a picture stays for good when nobody comes by between the two, as so long ago is more likely a wrong clock. Ask the user when leftovers add up.
const LATEST = 60

/** Takes a poster off the wall. Its picture goes some days later, so that an undo brings back both. */
export function takeDown(state: State, id: string, today: string): State {
  const poster = state.wall?.find((p) => p.id === id)
  if (!poster) return state
  const gone = (state.wallGone ?? []).filter((g) => g.day >= addDays(today, -LATEST))
  return { ...state, wall: state.wall!.filter((p) => p !== poster), wallGone: OURS.test(poster.file) ? [...gone, { file: poster.file, day: today }] : gone }
}

/** The pictures that are needed, also by an undo, and those that can go for good. What a poster uses never goes, whatever else the data says. */
export function picturesOf({ wall = [], wallGone = [] }: WallData, today: string): { needed: string[]; gone: string[] } {
  const old = ({ day }: Gone) => day <= addDays(today, -SOONEST) && day >= addDays(today, -LATEST)
  const needed = new Set([...wall, ...wallGone.filter((g) => !old(g))].map((p) => p.file).filter(Boolean))
  const names = new Set([...needed].map((file) => file.toLowerCase())) // capitals make no difference on the disk
  return { needed: [...needed], gone: wallGone.map((g) => g.file).filter((file) => !names.has(file.toLowerCase())) }
}

/** The code that the app puts in a name. The user's own files do not have it. */
const OURS = /^[^/\\]+ [0-9a-f]{8}\.\w+$/
/** What the picture of a new poster is called: as its file was, with a code. So it is never taken for a file of the user's own, or for one from another browser. */
export function pictureName(name: string, code: string): string {
  const [, start, ending] = /^(.*)\.(\w+)$/s.exec(name)!
  const safe = [...start.replace(/[<>:"/\\|?*.\u0000-\u001f]/g, '-').trim()].slice(0, 100).join('')
  return `${safe || 'Poster'} ${code.slice(0, 8)}.${ending.toLowerCase()}`
}
export const titleOf = ({ file }: Pick<Poster, 'file'>) => file.replace(/( [0-9a-f]{8})?\.\w+$/, '') || 'Poster'

/** The pictures that can hang here, by the end of their name. */
const TYPES = new Map(Object.entries({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', svg: 'image/svg+xml' }))
export const typeOf = (name: string) => TYPES.get(/\.(\w+)$/.exec(name)?.[1].toLowerCase() ?? '') ?? ''

/** Repairs what it can, and throws when something that was written would be lost. */
export function readPosters(saved: unknown): Poster[] {
  if (!Array.isArray(saved)) throw new Error('The wall is damaged')
  const ids = new Set<string>()
  return listOf(saved, (p, i): Poster => settle({
    ...p,
    id: idOf(ids, p.id, `poster-${i + 1}`),
    file: textOf(p.file),
    x: number(p.x, 0),
    y: number(p.y, 0),
    w: number(p.w, USUAL),
    shape: number(p.shape, 1),
    z: number(p.z, 0),
  }))
}

/** Only names that the app made up. For any other one nothing is removed. */
export const readGone = (saved: unknown): Gone[] => listOf(saved, (g): Gone => ({ ...g, file: textOf(g.file), day: textOf(g.day) })).filter((g) => OURS.test(g.file) && isDay(g.day))
