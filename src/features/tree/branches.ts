import { originAt, type TreeData } from './rules.ts'

/** A branch is named by the turns taken to reach it: '' is the main root, '2.0' the first branch of its third branch. */
export type Id = string
type Point = { x: number; y: number }
export type Branch = Point & {
  id: Id
  name: string
  /** Skill level, 0 to 5. */
  skill: number
  /** Steps from the branch being looked at. */
  depth: number
  labelled: boolean
  /** Everything that moves when the view changes, as plain numbers so that any shape can turn into any other. See SHAPE. */
  shape: number[]
  /** Points along it, to find the branch under the mouse. */
  along: Point[]
}

/**
 * A branch is two joined curves (seven points, x then y), starting exactly where its parent ends.
 * Then: how far its strands spread at the start, middle and end; its size in rem; how solid its colour is; how leafy it is; and how visible.
 */
export const SHAPE = { spread: 14, size: 17, fade: 18, leaf: 19, alpha: 20 } as const

export const parentOf = (id: Id) => id.split('.').slice(0, -1).join('.')
export const isWithin = (id: Id, branch: Id) => !branch || id === branch || id.startsWith(`${branch}.`)

/** Sample branches, to design with. Past these, made-up ones carry on without end. */
const SAMPLE = [
  ['Health', 'Strength', 'Sleep', 'Running'],
  ['Learning', 'Reading', 'Memory', 'Writing'],
  ['Code', 'HTML and CSS', 'JavaScript', 'Databases'],
  ['People', 'Speaking', 'Teaching'],
  ['Money', 'Saving', 'Investing', 'Budgeting'],
]
const FILLER = ['Basics', 'Practice', 'Tools', 'Theory', 'Projects', 'Habits', 'Review', 'Drills', 'Notes', 'People to ask', 'Goals', 'Ideas']
export const hash = (text: string) => [...text].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7)

export function childrenOf(id: Id): Id[] {
  const turns = id ? id.split('.').map(Number) : []
  const count = turns.length === 0 ? SAMPLE.length : turns.length === 1 ? SAMPLE[turns[0]].length - 1 : 2 + (hash(id) % 5 === 0 ? 1 : 0)
  return Array.from({ length: count }, (_, i) => (id ? `${id}.${i}` : `${i}`))
}

export function nameOf(id: Id): string {
  if (!id) return 'Tree'
  const turns = id.split('.').map(Number)
  if (turns.length < 3) return SAMPLE[turns[0]][turns.length === 1 ? 0 : turns[1] + 1]
  // Starting from the parent keeps neighbours from sharing a name.
  return FILLER[(hash(parentOf(id)) + turns[turns.length - 1]) % FILLER.length]
}

const skillOf = (id: Id) => (hash(`${id}!`) >>> 3) % 6

/** How many levels show, wherever you are. They keep their size and fade with depth. */
export const LEVELS = 3
const FADE = [1, 0.85, 0.5, 0.24]
/** Distance from the start for each depth. The first entry is the branch being looked at. */
const FAR_FROM_ROOT = [0, 0.4, 0.71, 0.95]
const FAR_FROM_BRANCH = [0.13, 0.45, 0.74, 0.95]

/** Where branches may go, and how the trunk comes in, for a tree from the bottom left corner, the left side and the bottom. The other five mirror these. */
const D = Math.PI / 180
const SHAPES = {
  corner: { spot: (r: number, t: number): Point => ({ x: 60 + 1400 * r * Math.sin((45 + t * 43) * D), y: 830 - 740 * r * Math.cos((45 + t * 43) * D) }), base: [-40, 940], waist: [70, 830], spread: [Math.SQRT1_2, Math.SQRT1_2], heading: [Math.SQRT1_2, -Math.SQRT1_2] },
  side: { spot: (r: number, t: number): Point => ({ x: 30 + 1440 * r * Math.cos(t * 78 * D), y: 440 + 385 * r * Math.sin(t * 78 * D) }), base: [-40, 440], waist: [70, 440], spread: [0, 1], heading: [1, 0] },
  foot: { spot: (r: number, t: number): Point => ({ x: 800 + 730 * r * Math.sin(t * 78 * D), y: 860 - 760 * r * Math.cos(t * 78 * D) }), base: [800, 940], waist: [800, 830], spread: [1, 0], heading: [0, -1] },
}

const shapeFor = (origin: TreeData['origin']) => {
  const { x, y } = originAt(origin)
  return SHAPES[x === 0.5 ? 'foot' : y === 0.5 ? 'side' : 'corner']
}
/** Which way the strands of a branch lie next to each other. */
export const spreadOf = (origin: TreeData['origin']): Point => {
  const { x, y } = originAt(origin)
  const [a, b] = shapeFor(origin).spread
  return { x: x === 1 ? -a : a, y: y === 0 ? -b : b }
}

/** Lays out everything visible from one branch. That branch always starts at the edge and has the whole screen. */
export function layout(focus: Id, origin: TreeData['origin']): Branch[] {
  const { x: ox, y: oy } = originAt(origin)
  const shape = shapeFor(origin)
  const far = focus ? FAR_FROM_BRANCH : FAR_FROM_ROOT
  const mirror = (p: Point): Point => ({ x: ox === 1 ? 1600 - p.x : p.x, y: oy === 0 ? 900 - p.y : p.y })
  const shifted = (p: readonly number[], by: number): Point => ({ x: p[0] + shape.spread[0] * by, y: p[1] + shape.spread[1] * by })

  // Share the width out by how many tips each branch ends in.
  const tips = (id: Id, depth: number): number => (depth === LEVELS ? 1 : childrenOf(id).reduce((n, c) => n + tips(c, depth + 1), 0))
  const even = evenly(shape.spot)
  const all: { id: Id; depth: number; spot: Point; up: Point[] }[] = []
  const visit = (id: Id, depth: number, from: number, to: number, index: number, up: Point[]) => {
    // Neighbours sit nearer and further in turn, which leaves room for their names, and no two tips quite line up.
    const stagger = depth === 0 ? 0 : (index % 2 ? 0.035 : -0.035) + (depth > 2 ? ((hash(id) % 7) - 3) * 0.006 : 0)
    const spot = shape.spot(far[depth] + stagger, even((from + to) / 2))
    const shown = depth > 0 || !!focus
    if (shown) all.push({ id, depth, spot, up })
    if (depth === LEVELS) return
    const total = tips(id, depth)
    let start = from
    childrenOf(id).forEach((child, i) => {
      const end = start + ((to - from) * tips(child, depth + 1)) / total
      visit(child, depth + 1, start, end, i, shown ? [...up, spot] : up)
      start = end
    })
  }
  visit(focus, 0, -1, 1, 0, [])

  const taken: { left: number; right: number; top: number; bottom: number }[] = []
  const claim = (x: number, y: number, w: number, h: number, force = false) => {
    const box = { left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2 }
    if (!force && taken.some((t) => t.left < box.right && box.left < t.right && t.top < box.bottom && box.top < t.bottom)) return false
    taken.push(box)
    return true
  }
  const unit = 16 / 0.8 // a rem, in drawing units, on a laptop screen

  const boughs = childrenOf('').length
  const branches = all.map(({ id, depth, spot, up }): Branch => {
    let curves: Point[][]
    let spread = [0, 0, 0]
    if (up.length) {
      // Sets off the way its parent was heading, then bends.
      const [before, parent] = [up[up.length - 2] ?? { x: shape.base[0], y: shape.base[1] }, up[up.length - 1]].map(mirror)
      const [only] = curve([parent, mirror(spot)], towards(before, parent), 1)
      curves = [[parent, parent, parent, parent], only]
      if (depth === 1) spread = [3, 3, 1.5]
    } else {
      // Comes in from the edge of the screen. From the main root, the boughs lie side by side and make up the trunk.
      const place = focus ? 0 : Number(id) - (boughs - 1) / 2
      const straight = { x: shape.heading[0] * (ox === 1 ? -1 : 1), y: shape.heading[1] * (oy === 0 ? -1 : 1) }
      curves = curve([shifted(shape.base, place * 75), shifted(shape.waist, place * 32), spot].map(mirror), straight, 2)
      spread = focus ? [24, 9, 2] : [15, 6.5, 2]
    }
    const points = [curves[0][0], ...curves.flatMap((c) => c.slice(1))]
    return {
      id, depth, ...mirror(spot),
      name: nameOf(id),
      skill: skillOf(id),
      labelled: false,
      shape: [...points.flatMap((p) => [p.x, p.y]), ...spread, depth ? 1.875 : 3.25, FADE[depth], depth === 1 || depth === 2 ? 1 : 0, 1],
      along: [0.25, 0.4, 0.55, 0.7, 0.85, 1].map((t) => pointOn(curves[1], t)),
    }
  })

  // Names go to the nearest branches first, and only where there is room.
  const size = (b: Branch) => (b.depth ? 1.875 : 3.25) * unit
  for (const b of branches) claim(b.x, b.y, size(b) * 1.1, size(b) * 1.1, true)
  for (const b of [...branches].sort((m, n) => m.depth - n.depth)) {
    b.labelled = claim(b.x, b.y + size(b) * 0.75 + 0.75 * unit, (b.name.length * 0.5 + 1) * unit, 1.3 * unit)
  }
  return branches
}

function pointOn([a, p, q, b]: Point[], t: number): Point {
  const u = 1 - t
  const mix = (k: 'x' | 'y') => u * u * u * a[k] + 3 * u * u * t * p[k] + 3 * u * t * t * q[k] + t * t * t * b[k]
  return { x: mix('x'), y: mix('y') }
}

const towards = (a: Point, b: Point): Point => {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
  return { x: (b.x - a.x) / length, y: (b.y - a.y) / length }
}

/** Equal steps across the fan would bunch up where the screen is short, so measure along the curve instead. */
function evenly(spot: (r: number, t: number) => Point) {
  const steps = Array.from({ length: 65 }, (_, i) => spot(1, i / 32 - 1))
  const run = [0]
  for (let i = 1; i < steps.length; i++) run.push(run[i - 1] + Math.hypot(steps[i].x - steps[i - 1].x, steps[i].y - steps[i - 1].y))
  return (t: number) => {
    const want = ((t + 1) / 2) * run[64]
    const i = Math.max(1, run.findIndex((r) => r >= want))
    return (i - 1 + (want - run[i - 1]) / (run[i] - run[i - 1])) / 32 - 1
  }
}

/** A smooth line through the points: at each one it heads from the point before towards the point after. */
function curve(points: Point[], first: Point, straight: number) {
  const heading = points.map((_, n) => {
    return n < straight ? first : towards(points[Math.max(n - 1, 0)], points[Math.min(n + 1, points.length - 1)])
  })
  return points.slice(1).map((b, n) => {
    const a = points[n]
    const reach = Math.hypot(b.x - a.x, b.y - a.y) * 0.4
    return [a, { x: a.x + heading[n].x * reach, y: a.y + heading[n].y * reach }, { x: b.x - heading[n + 1].x * reach, y: b.y - heading[n + 1].y * reach }, b]
  })
}

/** How many steps a branch is from the main root. */
export const stepsTo = (id: Id) => (id ? id.split('.').length : 0)

const startOf = (shape: number[]) => [shape[0], shape[1]]
const tipOf = (shape: number[]) => [shape[12], shape[13]]
/** Moves a shape so that `a` lands on `b`, scaled around it. The strands never spread wider, or a trunk would come apart into strings. */
const carried = (shape: number[], a: number[], b: number[], by: number, alpha: number) =>
  shape.map((n, i) => (i < SHAPE.spread ? b[i % 2] + (n - a[i % 2]) * by : i < SHAPE.size ? n * Math.min(by, 1) : i === SHAPE.alpha ? alpha : n))

/**
 * Where every branch comes from and goes to when the view changes.
 * All move in step, so a branch that starts and ends on its parent's tip is joined to it all the way.
 */
export function travel(now: Map<Id, number[]>, next: Branch[], focus: Id, nextFocus: Id) {
  const inwards = isWithin(nextFocus, focus)
  const target = new Map(next.map((b) => [b.id, b.shape]))
  const from = new Map<Id, number[]>()
  const to = new Map(target)
  const gone = [...now.keys()].filter((id) => !target.has(id)).sort((a, b) => stepsTo(a) - stepsTo(b))

  // Everything outside the closer view swings around the foot of the branch that fills it.
  const inner = inwards ? nextFocus : focus
  let pivot = inner
  while (pivot && !target.has(pivot)) pivot = parentOf(pivot)
  const footNow = startOf(now.get(inner) ?? target.get(pivot) ?? next[0].shape)
  const end = target.get(pivot) ?? next[0].shape
  const footNext = pivot === inner ? startOf(end) : tipOf(end)
  // What leads to that branch stays solid until it is off the screen. The rest fades.
  const alpha = (id: Id) => (isWithin(inner, id) ? 1 : 0)

  for (const { id, shape } of next) {
    const parent = parentOf(id)
    from.set(
      id,
      now.has(id)
        ? [...now.get(id)!]
        : from.has(parent) && id
          ? carried(shape, startOf(shape), tipOf(from.get(parent)!), inwards ? 0.4 : 3, inwards ? 1 : alpha(id)) // sprouts from its parent, or comes back in with it
          : carried(shape, footNext, footNow, 3, alpha(id)), // comes back in from outside
    )
  }
  for (const id of gone) {
    const shape = now.get(id)!
    const parent = to.get(parentOf(id))
    to.set(
      id,
      inwards
        ? carried(shape, footNow, footNext, 3, alpha(id)) // swings out of view
        : carried(shape, startOf(shape), parent && parentOf(id) !== id ? tipOf(parent) : footNext, 0.4, shape[SHAPE.alpha]), // draws back into its parent
    )
  }
  return { from, to }
}
