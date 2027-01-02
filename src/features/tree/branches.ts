import { isWaiting, originAt, parentOf, pathTo, type Kind, type Skill, type Skills, type TreeData } from './rules.ts'

/** The id of a skill. '' is the main root, which has those at the top. */
export type Id = string
type Point = { x: number; y: number }
export type Branch = Point & {
  id: Id
  /** What it grows from, or ''. */
  parent: Id
  /** Shortened when it is long or there is little room. The card has all of it. */
  name: string
  kind: Kind
  /** How far it is, from 0 to 1. Always 0 for a branch. */
  part: number
  /** Whether something is to be learned before it. It is drawn hollow. */
  waits: boolean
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
 * Then: how far its strands spread at the start, middle and end; its size in rem; how solid its colour is; how leafy it is; how visible; and on which side its name is.
 */
export const SHAPE = { spread: 14, size: 17, fade: 18, leaf: 19, alpha: 20, side: 21 } as const

export const hash = (text: string) => [...text].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7)

/** How many levels show, wherever you are. They keep their size and fade with depth. */
export const LEVELS = 3
/** How large each kind is, in rems: among the others, and when it is the one being looked at. */
export const REMS: Record<Kind, [among: number, entered: number]> = { branch: [2.875, 3.875], set: [2.25, 3.5], skill: [1.875, 3.25] }
/** The most letters of a name on the tree, and what a near one is shortened to where it would not fit. */
const LETTERS = [32, 20, 14, 9, 6]
const cut = (name: string, letters: number) => (name.length > letters ? `${name.slice(0, letters - 1).trimEnd()}…` : name)
/** Where a name can be: below, above, beside, or a little to one side. */
const SIDES = [[0, 1], [0, -1], [1, 0], [-1, 0], [0.5, 1], [-0.5, 1], [0.5, -1], [-0.5, -1], [1, 0.6], [-1, 0.6], [1, -0.6], [-1, -0.6]]
/** The middle of a name, from the middle of what it belongs to. */
export const nameAt = (across: number, down: number, size: number, width: number, unit: number): Point => ({ x: across * (size * 0.75 + width / 2), y: down * (size * 0.75 + 0.75 * unit) })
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

/** The space there is to draw in, in drawing units. */
export type Room = { w: number; h: number }
export const WHOLE: Room = { w: 1600, h: 900 }
/** The room in so many pixels: as large as the whole one in another shape, but never so large that what is in it gets too small. */
export function roomIn(w: number, h: number): Room {
  const scale = Math.max(0.7, Math.sqrt((w * h) / (WHOLE.w * WHOLE.h)))
  return { w: w / scale, h: h / scale }
}

/** Lays out everything visible from one branch. That branch always starts at the edge and has all the room. */
export function layout(tree: Skills, focus: Id, origin: TreeData['origin'], room = WHOLE): Branch[] {
  const inside = (id: Id): Skill[] => tree.inside.get(id) ?? []
  const { x: ox, y: oy } = originAt(origin)
  const { spot: spotIn, base, waist, ...shape } = shapeFor(origin)
  const fit = (x: number, y: number): Point => ({ x: (x * room.w) / WHOLE.w, y: (y * room.h) / WHOLE.h })
  const spotAt = (r: number, t: number) => {
    const { x, y } = spotIn(r, t)
    return fit(x, y)
  }
  const [foot, neck] = [base, waist].map(([x, y]) => fit(x, y))
  const far = focus ? FAR_FROM_BRANCH : FAR_FROM_ROOT
  const mirror = (p: Point): Point => ({ x: ox === 1 ? room.w - p.x : p.x, y: oy === 0 ? room.h - p.y : p.y })
  const shifted = (p: Point, by: number): Point => ({ x: p.x + shape.spread[0] * by, y: p.y + shape.spread[1] * by })

  // Share the width out by how many tips each branch ends in. One with nothing in it is a tip itself.
  const tips = (id: Id, depth: number): number => (depth === LEVELS ? 1 : Math.max(1, inside(id).reduce((n, c) => n + tips(c.id, depth + 1), 0)))
  const { even, length } = evenly(spotAt)
  const all: { skill: Skill; depth: number; spot: Point; up: Point[] }[] = []
  const visit = (skill: Skill | undefined, depth: number, from: number, to: number, off: number, index: number, up: Point[]) => {
    const spot = spotAt(far[depth] + off, even((from + to) / 2))
    if (skill) all.push({ skill, depth, spot, up })
    if (depth === LEVELS) return
    const group = inside(skill?.id ?? '')
    const shares = group.map((s) => tips(s.id, depth + 1))
    const share = (to - from) / shares.reduce((n, s) => n + s, 0)
    // Neighbours sit nearer and further in turn, which leaves room for their names. Many side by side take more than two turns, further out when nothing follows there.
    const free = depth + 1 < LEVELS && !group.some((s) => inside(s.id).length)
    const turns = Math.min(Math.max(2, Math.ceil((free ? 110 : 28 * Math.max(...group.map((s) => REMS[tree.standing.get(s.id)!.kind][0]))) / ((share / 2) * length * far[depth + 1]))), free ? Math.floor((1.02 - far[depth + 1]) / 0.07) + 1 : 3)
    const outside = depth + 1 === LEVELS ? turns - 2 : 0
    let start = from
    group.forEach((s, i) => {
      const end = start + share * shares[i]
      const turn = ((turns > 2 ? i + index : i) % turns) - outside
      // No two tips quite line up.
      visit(s, depth + 1, start, end, turn * 0.07 - 0.035 + (depth + 1 === LEVELS ? ((hash(s.id) % 7) - 3) * 0.006 : 0), i, skill ? [...up, spot] : up)
      start = end
    })
  }
  visit(tree.byId.get(focus), 0, -1, 1, 0, 0, [])
  const rems = sizes(all, tree)

  const unit = 16 / 0.8 // a rem, in drawing units, on a laptop screen

  const boughs = inside('')
  /** Many boughs stand closer together, or the trunk would be as wide as the screen. */
  const dense = Math.min(1, 4 / (boughs.length - 1 || 1))
  const branches = all.map(({ skill, depth, spot, up }, n): Branch => {
    const { kind, part } = tree.standing.get(skill.id)!
    let curves: Point[][]
    let spread = [0, 0, 0]
    if (up.length) {
      // Sets off the way its parent was heading, then bends.
      const [before, parent] = [up[up.length - 2] ?? foot, up[up.length - 1]].map(mirror)
      const [only] = curve([parent, mirror(spot)], towards(before, parent), 1)
      curves = [[parent, parent, parent, parent], only]
      if (depth === 1) spread = [3, 3, 1.5]
    } else {
      // Comes in from the edge of the screen. From the main root, the boughs lie side by side and make up the trunk.
      const place = focus ? 0 : (boughs.indexOf(skill) - (boughs.length - 1) / 2) * dense
      const straight = { x: shape.heading[0] * (ox === 1 ? -1 : 1), y: shape.heading[1] * (oy === 0 ? -1 : 1) }
      curves = curve([shifted(foot, place * 75), shifted(neck, place * 32), spot].map(mirror), straight, 2)
      spread = focus ? [24, 9, 2] : [15, 6.5, 2]
    }
    const points = [curves[0][0], ...curves.flatMap((c) => c.slice(1))]
    return {
      id: skill.id, parent: skill.parent ?? '', depth, ...mirror(spot),
      name: cut(skill.name, LETTERS[0]),
      kind, part, waits: isWaiting(tree, skill),
      labelled: false,
      shape: [...points.flatMap((p) => [p.x, p.y]), ...spread, rems[n], FADE[depth], depth === 1 || depth === 2 ? rems[n] / REMS[kind][0] : 0, 1, ...SIDES[0]],
      along: [0.25, 0.4, 0.55, 0.7, 0.85, 1].map((t) => pointOn(curves[1], t)),
    }
  })

  // Names go to the nearest first, and what is near always gets one. The rest have one only where there is room.
  type Box = { left: number; right: number; top: number; bottom: number }
  const boxOf = (x: number, y: number, w: number, h: number): Box => ({ left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2 })
  const meets = (box: Box) => (t: Box) => t.left < box.right && box.left < t.right && t.top < box.bottom && box.top < t.bottom
  const size = (b: Branch) => b.shape[SHAPE.size] * unit
  const nodes = branches.map((b) => boxOf(b.x, b.y, size(b) * 1.1, size(b) * 1.1))
  const solid = nodes.filter((_, n) => branches[n].depth < 2 || (branches[n].depth === 2 && branches[n].kind === 'branch'))
  const names: Box[] = []
  const rank = (b: Branch) => b.depth * 2 - (b.depth === 2 && b.kind === 'branch' ? 1 : 0)
  for (const b of [...branches].sort((m, n) => rank(m) - rank(n))) {
    const name = (among: Box[], sides: number[][], letters: number) => {
      const short = cut(b.name, letters)
      const width = (short.length * 0.5 + 1) * unit
      return sides.some((side) => {
        const at = nameAt(side[0], side[1], size(b), width, unit)
        const box = boxOf(within(b.x + at.x, width, room.w), b.y + at.y, width, 1.3 * unit)
        if (box.top < 0 || box.bottom > room.h || names.some(meets(box)) || among.some(meets(box))) return false
        names.push(box)
        b.name = short
        b.shape.splice(SHAPE.side, 2, ...side)
        return true
      })
    }
    // A near one would rather cover something faint than be cut short.
    b.labelled = rank(b) > 3 ? name(nodes, SIDES.slice(0, 1), LETTERS[0]) : name(nodes, SIDES, LETTERS[0]) || LETTERS.some((letters) => name(solid, SIDES, letters))
  }
  return branches
}

/** The middle of a name, so that none of it is off the side. */
export const within = (x: number, width: number, all: number) => Math.min(Math.max(x, width / 2), all - width / 2)

/**
 * How large each is, in rems: small enough to stay apart from the nearest. Skills side by side in the same place are alike, and so are all sets and all branches.
 * However crowded it is, a branch stays larger than a set, a set larger than a skill, and nothing is larger than what it is in.
 */
function sizes(all: { skill: Skill; depth: number; spot: Point }[], tree: Skills): number[] {
  const kindOf = (skill: Skill) => tree.standing.get(skill.id)!.kind
  const groupOf = (skill: Skill) => (kindOf(skill) === 'skill' ? `in ${skill.parent}` : kindOf(skill)) // no id has a space in it
  const across = all.filter((a) => a.depth).sort((a, b) => a.spot.x - b.spot.x)
  const room = new Map<string, number>()
  across.forEach((a, i) => {
    for (let j = i + 1; j < across.length && across[j].spot.x - a.spot.x < 24 * REMS.branch[0]; j++) {
      const b = across[j]
      const share = Math.hypot(b.spot.x - a.spot.x, b.spot.y - a.spot.y) / (15 * (REMS[kindOf(a.skill)][0] + REMS[kindOf(b.skill)][0])) // half a rem is 10, and the rim and some air go around it
      for (const { skill } of [a, b]) room.set(groupOf(skill), Math.min(room.get(groupOf(skill)) ?? 1, share))
    }
  })
  const sized = (kind: Kind, group: string, least: number, most: number) => Math.min(Math.max(REMS[kind][0] * (room.get(group) ?? 1), least), most)
  const branch = sized('branch', 'branch', 1.375, Infinity)
  const set = sized('set', 'set', 1, branch * 0.84)
  /** How large the skills came out, for those in them. */
  const above = new Map<string, number>()
  return all.map(({ skill, depth }) => {
    const kind = kindOf(skill)
    if (!depth) return REMS[kind][1]
    if (kind !== 'skill') return kind === 'set' ? set : branch
    const size = sized('skill', groupOf(skill), 0.5, Math.min(set * 0.84, above.get(skill.parent ?? '') ?? Infinity))
    above.set(skill.id, size)
    return size
  })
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
  const even = (t: number) => {
    const want = ((t + 1) / 2) * run[64]
    const i = Math.max(1, run.findIndex((r) => r >= want))
    return (i - 1 + (want - run[i - 1]) / (run[i] - run[i - 1])) / 32 - 1
  }
  return { even, length: run[64] }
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

/** Every id after what it grows from. Things on their way out can still say they grow from what is now in them, which must not go around for ever. */
export function parentsFirst(ids: Iterable<Id>, parent: (id: Id) => Id): Id[] {
  const left = new Set(ids)
  const done: Id[] = []
  const add = (id: Id) => {
    if (!left.delete(id)) return
    add(parent(id))
    done.push(id)
  }
  for (const id of [...left]) add(id)
  return done
}

const startOf = (shape: number[]) => [shape[0], shape[1]]
const tipOf = (shape: number[]) => [shape[12], shape[13]]
/** Moves a shape so that `a` lands on `b`, scaled around it. The strands never spread wider, or a trunk would come apart into strings. */
const carried = (shape: number[], a: number[], b: number[], by: number, alpha: number) =>
  shape.map((n, i) => (i < SHAPE.spread ? b[i % 2] + (n - a[i % 2]) * by : i < SHAPE.size ? n * Math.min(by, 1) : i === SHAPE.alpha ? alpha : n))

/**
 * Where every branch comes from and goes to when the view, the skills or both change. `old` says what a branch grew from before.
 * All move in step, so a branch that starts and ends on its parent's tip is joined to it all the way.
 */
export function travel(now: Map<Id, number[]>, next: Branch[], focus: Id, nextFocus: Id, tree: Skills, old: (id: Id) => Id) {
  const way = wayOf(tree, focus, nextFocus)
  const target = new Map(next.map((b) => [b.id, b.shape]))
  const from = new Map<Id, number[]>()
  const to = new Map(target)
  const above = (id: Id) => (tree.byId.has(id) ? parentOf(tree, id) : old(id))
  const gone = parentsFirst([...now.keys()].filter((id) => !target.has(id)), above)

  // Everything outside the closer view swings around the foot of the branch that fills it.
  const inner = way === 'in' ? nextFocus : focus
  // What leads to that branch stays solid until it is off the screen. The rest fades.
  const leads = new Set<Id>()
  for (let id = inner; id && !leads.has(id); id = above(id)) leads.add(id)
  const pivot = [...leads].find((id) => target.has(id)) ?? ''
  const foot = startOf(target.get(pivot) ?? next[0]?.shape ?? now.get(inner) ?? [])
  const footNow = now.has(inner) ? startOf(now.get(inner)!) : foot
  const footNext = !pivot || pivot === inner ? foot : tipOf(target.get(pivot)!)
  const alpha = (id: Id) => (leads.has(id) ? 1 : 0)

  for (const { id, parent, shape } of next) {
    const joined = from.get(parent)
    from.set(
      id,
      now.has(id)
        ? [...now.get(id)!]
        : joined
          ? carried(shape, startOf(shape), tipOf(joined), way === 'out' ? 3 : 0.4, way === 'out' ? alpha(id) : 1) // sprouts from its parent, or comes back in with it
          : way === 'same'
            ? [...shape] // a new bough grows where it belongs
            : carried(shape, footNext, footNow, 3, alpha(id)), // comes back in from outside
    )
  }
  for (const id of gone) {
    const shape = now.get(id)!
    const parent = to.get(above(id)) ?? to.get(old(id))
    to.set(
      id,
      way === 'in'
        ? carried(shape, footNow, footNext, 3, alpha(id)) // swings out of view
        : parent || way === 'out'
          ? carried(shape, startOf(shape), parent ? tipOf(parent) : footNext, 0.4, shape[SHAPE.alpha]) // draws back into its parent
          : [...shape],
    )
  }
  return { from, to }
}

/** Whether the next view is closer, further out, or the same with other skills in it. */
export const wayOf = (tree: Skills, focus: Id, nextFocus: Id) => (focus === nextFocus ? 'same' : !focus || (tree.byId.has(focus) && pathTo(tree, nextFocus).includes(focus)) ? 'in' : 'out')
