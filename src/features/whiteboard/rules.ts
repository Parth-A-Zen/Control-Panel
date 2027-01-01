/** What is drawn on a whiteboard: one plain list, from back to front, that can be saved as JSON. */
export const INKS = ['ink', 'red', 'amber', 'green', 'blue', 'violet'] as const
export const WIDTHS = [3, 6, 12] as const

export type Box = { x: number; y: number; w: number; h: number }
export type Kind = 'pen' | 'line' | 'arrow' | 'box' | 'oval' | 'text' | 'note'
/** A line goes from its x and y to a corner w and h away, which can be negative. For all others these are the box around them. */
export type Item = Box & {
  id: string
  kind: Kind
  ink: (typeof INKS)[number]
  /** Which of WIDTHS. For writing, how large it is. */
  size: 0 | 1 | 2
  text?: string
  /** For the pen: across, down and pressure (0 to 1) of each point, counted from x and y. */
  points?: number[]
}

export function boxOf({ x, y, w, h }: Box): Box {
  return { x: Math.min(x, x + w), y: Math.min(y, y + h), w: Math.abs(w), h: Math.abs(h) }
}

/** The box around all of them, or null when there are none. */
export function around(items: Item[]): Box | null {
  if (!items.length) return null
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const { x, y, w, h } of items.map(boxOf)) [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x + w), Math.max(bottom, y + h)]
  return { x: left, y: top, w: right - left, h: bottom - top }
}

const round = (n: number) => Math.round(n * 100) / 100

/** Turns points anywhere on the board into ones counted from the box around them. */
export function settleStroke(points: number[]): Box & { points: number[] } {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (let i = 0; i < points.length; i += 3) [left, top, right, bottom] = [Math.min(left, points[i]), Math.min(top, points[i + 1]), Math.max(right, points[i]), Math.max(bottom, points[i + 1])]
  return { x: round(left), y: round(top), w: round(right - left), h: round(bottom - top), points: points.map((n, i) => round(i % 3 === 0 ? n - left : i % 3 === 1 ? n - top : n)) }
}

/** Moves and stretches something the way that takes one box to another. */
export function stretch(item: Item, from: Box, to: Box): Item {
  const x = from.w ? to.w / from.w : 1
  const y = from.h ? to.h / from.h : 1
  return {
    ...item,
    x: to.x + (item.x - from.x) * x,
    y: to.y + (item.y - from.y) * y,
    w: item.w * x,
    h: item.h * y,
    ...(item.points && (x !== 1 || y !== 1) && { points: item.points.map((n, i) => (i % 3 === 0 ? n * x : i % 3 === 1 ? n * y : n)) }),
  }
}

/** The line it is drawn along, as x and y in turn. */
function outline({ kind, x, y, w, h, points }: Item): number[] {
  if (kind === 'pen') return points!.flatMap((n, i) => (i % 3 === 0 ? x + n : i % 3 === 1 ? y + n : []))
  if (kind === 'oval') return Array.from({ length: 33 }, (_, i) => (i * Math.PI) / 16).flatMap((a) => [x + (w / 2) * (1 + Math.cos(a)), y + (h / 2) * (1 + Math.sin(a))])
  if (kind === 'box') return [x, y, x + w, y, x + w, y + h, x, y + h, x, y]
  return [x, y, x + w, y + h]
}

function away(x: number, y: number, ax: number, ay: number, bx: number, by: number) {
  const [dx, dy] = [bx - ax, by - ay]
  const t = Math.min(Math.max(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0), 1)
  return Math.hypot(x - ax - dx * t, y - ay - dy * t)
}

/** Whether a point is on something, give or take `reach`. With `inside`, the empty middle of a shape counts too. */
export function touches(item: Item, x: number, y: number, reach: number, inside = false): boolean {
  const near = reach + WIDTHS[item.size] / 2
  const box = boxOf(item)
  if (x < box.x - near || y < box.y - near || x > box.x + box.w + near || y > box.y + box.h + near) return false
  if (item.kind === 'text' || item.kind === 'note' || (inside && (item.kind === 'box' || item.kind === 'oval'))) return true
  const line = outline(item)
  if (line.length === 2) return true // a dot
  for (let i = 0; i + 3 < line.length; i += 2) if (away(x, y, line[i], line[i + 1], line[i + 2], line[i + 3]) <= near) return true
  return false
}

/** The one in front at a point. What is drawn goes before the empty middle of a shape. */
export function topAt(items: Item[], x: number, y: number, reach: number): Item | undefined {
  return items.findLast((i) => touches(i, x, y, reach)) ?? items.findLast((i) => touches(i, x, y, reach, true))
}

const KINDS = ['pen', 'line', 'arrow', 'box', 'oval', 'text', 'note'] as const
const texts = new WeakMap<Item, string>()
/** What is saved: one line for each thing. What has not changed since the last time is not worked out again. */
export function boardText(items: Item[]): string {
  const lines = items.map((i) => {
    if (!texts.has(i)) texts.set(i, JSON.stringify(i))
    return texts.get(i)!
  })
  return `{"items": [\n${lines.join(',\n')}\n]}\n`
}

/** Reads what was saved. Throws if anything in it could not be drawn. */
export function parseBoard(text: string): Item[] {
  const items: Item[] | undefined = JSON.parse(text)?.items
  const isNumber = (n: unknown) => typeof n === 'number' && Math.abs(n) < 1e7
  const isItem = (i: Item | null) =>
    !!i && typeof i === 'object' &&
    typeof i.id === 'string' && i.id !== '' &&
    KINDS.includes(i.kind) && INKS.includes(i.ink) && [0, 1, 2].includes(i.size) &&
    [i.x, i.y, i.w, i.h].every(isNumber) &&
    (i.kind === 'text' || i.kind === 'note' ? typeof i.text === 'string' : i.text === undefined) &&
    (i.kind === 'pen' ? Array.isArray(i.points) && i.points.length > 0 && i.points.length % 3 === 0 && i.points.every(isNumber) : i.points === undefined)
  if (!Array.isArray(items) || !items.every(isItem) || new Set(items.map((i) => i.id)).size !== items.length) throw new Error('The board is damaged')
  return items
}
