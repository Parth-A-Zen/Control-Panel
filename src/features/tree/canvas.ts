import { REMS, SHAPE, WHOLE, hash, nameAt, parentsFirst, spreadOf, travel, wayOf, within, type Branch, type Id, type Room } from './branches.ts'
import type { Kind, Skills, TreeData } from './rules.ts'

/** A branch on screen, on its way from one shape to another. */
type Live = {
  branch: Branch
  from: number[]
  to: number[]
  now: number[]
  /** How far along its own length it has grown, and when that changes. */
  grown: number
  growFrom: number
  growTo: number
  growStart: number
  growTime: number
  leaving: boolean
  /** How awake it is, how far light has run up it, and how visible its name is. All 0 to 1. */
  lit: number
  sap: number
  named: number
  /** What it was before its name, its kind or how far it is changed, and how far it has turned into what it is now. */
  was: Branch
  turned: number
}
type Colour = [number, number, number]

const MOVE = 700
/** How far the trunk goes on out of sight, in drawing units. */
const TRUNK = 900
/** The most dots to paint. A larger or denser screen gets a slightly softer tree, or its pictures would take hundreds of megabytes. */
const SHARP = 3.2e6
/** Keeps a picture in ordinary memory. On the graphics card a moving one takes some 100 bytes for each dot, which came to over 1 GB on large screens. */
const LEAN: CanvasRenderingContext2DSettings = { willReadFrequently: true }
const NAMED = [1, 1, 0.8, 0.55]
const LEAF_AT = [0.4, 0.55, 0.7, 0.62, 0.47, 0.78]
/** Which of the three spreads each of the seven points of a branch uses. */
const SPREAD_AT = [0, 0, 1, 1, 1, 2, 2]
const TOKENS = ['wall', 'bark', 'bark-lit', 'low', 'lamp', 'metal', 'rest', 'branch', 'ink', 'muted', 'lit-ink'] as const

const clamp = (n: number) => Math.min(Math.max(n, 0), 1)
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const overshoot = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2
const mix = (a: Colour, b: Colour, t: number): Colour => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const css = (c: Colour) => `rgb(${c[0] | 0} ${c[1] | 0} ${c[2] | 0})`

/** Node sizes to keep ready, in rems: asleep, awake, and the one being looked at. A cell leaves room for the rim. */
const SIZES = Object.fromEntries(Object.entries(REMS).map(([kind, [among, entered]]) => [kind, [among, among * 1.3, entered]])) as Record<Kind, number[]>
const LARGEST = Math.max(...Object.values(SIZES).flat())
const CELL = 1.5
/** The pictures of each kind: empty, which for a branch is all there is, full, finished, the dark rim that goes under them, and hollow for a skill that waits. */
const [EMPTY, FULL, DONE, RIM, HOLLOW] = [0, 1, 2, 3, 4]
const PICTURES = 5
const CHECK = new Path2D('M-0.25 0.02l0.17 0.17L0.26 -0.16')
/** A branch is round, a set of skills square, and a skill a diamond. `half` is how far each reaches up and down from its middle. */
const FORMS: Record<Kind, { path: Path2D; half: number }> = { branch: { path: new Path2D(), half: 0.54 }, set: { path: new Path2D(), half: 0.5 }, skill: { path: new Path2D(), half: 0.59 } }
{
  const square = new Path2D()
  square.roundRect(-0.5, -0.5, 1, 1, 0.28)
  FORMS.branch.path.arc(0, 0, 0.54, 0, 7)
  FORMS.set.path.addPath(square)
  FORMS.skill.path.addPath(square, new DOMMatrix().rotate(45))
}
const KINDS = Object.keys(FORMS) as Kind[]

function put<T>(groups: Map<string, T[]>, key: string, item: T) {
  const group = groups.get(key)
  if (group) group.push(item)
  else groups.set(key, [item])
}
/** A curve never leaves the box around its points. */
function onScreen(p: number[], [left, top, right, bottom]: number[]) {
  let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity]
  for (let i = 0; i < 14; i += 2) {
    if (p[i] < l) l = p[i]
    if (p[i] > r) r = p[i]
    if (p[i + 1] < t) t = p[i + 1]
    if (p[i + 1] > b) b = p[i + 1]
  }
  return r > left && l < right && b > top && t < bottom
}

/** Paints the tree. It works only while something is moving, and picks up from wherever things are if interrupted. */
export function painter(canvas: HTMLCanvasElement, tree: HTMLElement) {
  const screen = canvas.getContext('2d', LEAN)!
  /** The whole tree asleep, painted once, with its nodes apart so that an awake branch can go between. Pointing at a branch then costs only that branch. */
  const [restingWood, restingNodes] = [0, 1].map(() => document.createElement('canvas').getContext('2d', LEAN)!)
  let rested = false
  const sheet = document.createElement('canvas').getContext('2d', LEAN)!
  let sheetCell = 0
  let ctx = screen
  let live: Live[] = []
  let byId = new Map<Id, Live>()
  let ordered: Live[] = []
  let look: TreeData = { leaves: 'few', growth: 'quick', origin: 'bottom-left' }
  let near: Id | null = null
  let focus: Id = ''
  let moveStart = -Infinity
  let frame = 0
  let last = 0
  let colours = {} as Record<(typeof TOKENS)[number], Colour>
  let room = WHOLE
  let view = { scale: 1, x: 0, y: 0, dpr: 1 }
  /** From what is learned first to what needs it, and how visible that is. `on` is false once it is no longer so. */
  let links: { from: Id; to: Id; on: boolean; shown: number }[] = []
  const widths = new Map<string, number>()
  const calm = matchMedia('(prefers-reduced-motion: reduce)')

  const measure = () => {
    const [mine, its] = [canvas.getBoundingClientRect(), tree.getBoundingClientRect()]
    const dpr = Math.min(devicePixelRatio, 2, Math.sqrt(SHARP / (mine.width * mine.height || 1))) // sharper than 2 cannot be seen, and costs a lot
    const [w, h] = [Math.round(mine.width * dpr), Math.round(mine.height * dpr)]
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h]
    view = { scale: its.width / room.w, x: its.left - mine.left, y: its.top - mine.top, dpr }
    rested = false
  }
  const recolour = () => {
    for (const fade of document.documentElement.getAnimations()) if (fade instanceof CSSTransition) fade.finish() // a theme on its way would be read halfway
    for (const name of TOKENS) {
      canvas.style.color = `var(--${name})`
      colours[name] = getComputedStyle(canvas).color.match(/[\d.]+/g)!.slice(0, 3).map(Number) as Colour
    }
  }

  const wake = () => {
    if (frame) return
    last = performance.now()
    frame = requestAnimationFrame(step)
  }
  const scrolled = () => {
    measure()
    wake()
  }
  const refresh = () => {
    recolour()
    scrolled()
    drawSheet()
  }

  function step(time: number) {
    const pass = clamp((time - last) / 50) * 50 // a frame can carry a time from just before it was asked for
    last = time
    const t = calm.matches ? 1 : clamp((time - moveStart) / MOVE)
    const eased = ease(t)
    const soon = calm.matches ? 1 : 1 - Math.exp(-pass / 65)
    let busy = t < 1
    const towards = (value: number, target: number) => {
      const next = value + (target - value) * soon
      if (Math.abs(target - next) < 0.01) return target
      busy = true
      return next
    }

    // The way from the root to the branch that is pointed at.
    const onWay = new Set<Id>()
    for (let id = near; id !== null && byId.has(id) && !onWay.has(id); id = id === focus ? null : byId.get(id)!.branch.parent) onWay.add(id)
    const lit = new Set<Id>()
    for (const l of ordered) {
      for (let i = 0; i < l.now.length; i++) l.now[i] = l.from[i] + (l.to[i] - l.from[i]) * eased
      const g = calm.matches ? 1 : clamp((time - l.growStart) / l.growTime)
      l.grown = l.growFrom + (l.growTo - l.growFrom) * (1 - (1 - g) ** 3)
      if (g < 1) busy = true
      // Nothing hangs in the air: a branch shows only once its parent reaches all the way to it.
      const holder = byId.get(l.branch.parent)
      if (holder) l.grown *= clamp((holder.grown - 0.97) / 0.03)
      const { id, parent, depth, labelled } = l.branch
      const awake = near !== null && near !== focus && !l.leaving && (id === near || lit.has(parent))
      if (awake) lit.add(id)
      if (l.turned < 1) {
        l.turned = calm.matches ? 1 : Math.min(1, l.turned + pass / 250)
        busy = true
      }
      l.lit = towards(l.lit, awake ? 1 : 0)
      l.named = towards(l.named, l.leaving || l.grown < 0.9 ? 0 : id === near || (awake && labelled) ? 1 : labelled ? NAMED[depth] : 0)
      // Light runs from the root to the branch, one stretch after another.
      const before = byId.get(parent)
      if (l.leaving || !onWay.has(id)) l.sap = towards(l.sap, 0)
      else if (l.sap < 1) {
        if (calm.matches) l.sap = 1
        else if (!before || before.sap >= 1) l.sap = Math.min(1, l.sap + pass / 170)
        busy = true
      }
    }
    // Only those of the skill that is pointed at, or else looked at.
    for (const l of links) l.shown = towards(l.shown, l.on && [l.from, l.to].includes(near ?? focus) ? 1 : 0)
    links = links.filter((l) => l.on || l.shown)
    if (t === 1 && live.some((l) => l.leaving && (l.grown === 0 || l.now[SHAPE.alpha] === 0))) show(live.filter((l) => !l.leaving))
    if (t === 1 && live.every((l) => l.grown === 1 && l.turned === 1 && !l.leaving)) drawAwake()
    else {
      rested = false
      clear()
      draw(live)
    }
    drawLinks()
    frame = busy ? requestAnimationFrame(step) : 0
  }

  const show = (next: Live[]) => {
    live = next
    byId = new Map(live.map((l) => [l.branch.id, l]))
    ordered = parentsFirst(byId.keys(), (id) => byId.get(id)?.branch.parent ?? '').map((id) => byId.get(id)!)
  }

  const clear = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
  }

  function drawAwake() {
    const rest = (l: Live) => (l.branch.labelled ? NAMED[l.branch.depth] : 0)
    if (!rested) {
      const asleep = live.map((l) => ({ ...l, lit: 0, sap: 0, named: rest(l) }))
      for (const layer of [restingWood, restingNodes]) {
        ctx = layer
        if (layer.canvas.width !== canvas.width || layer.canvas.height !== canvas.height) [layer.canvas.width, layer.canvas.height] = [canvas.width, canvas.height]
        else clear()
        draw(asleep, layer === restingWood ? 'wood' : 'nodes')
      }
      ctx = screen
      rested = true
    }
    clear()
    const awake = live.filter((l) => l.lit >= 0.02 || l.sap >= 0.02 || l.named > rest(l) + 0.01)
    ctx.drawImage(restingWood.canvas, 0, 0)
    draw(awake, 'wood')
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = 1
    ctx.drawImage(restingNodes.canvas, 0, 0)
    draw(awake, 'nodes')
  }

  function draw(some: Live[], part: 'all' | 'wood' | 'nodes' = 'all') {
    const over = part !== 'all' && ctx === screen // on top of the resting tree, which already has the sleeping branches
    const { scale, dpr } = view
    const rem = 16 / scale
    const k = scale * dpr
    const [left, top] = [view.x * dpr, view.y * dpr]
    const plain = () => ctx.setTransform(k, 0, 0, k, left, top)
    plain()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const spread = spreadOf(look.origin)
    const solid = (l: Live) => l.now[SHAPE.fade] + (1 - l.now[SHAPE.fade]) * l.lit
    const bark = (l: Live, tone = 1) => css(mix(colours.wall, mix(colours.bark, colours['bark-lit'], l.lit), Math.min(1, solid(l) * tone)))
    const edges = [-left / k - 60, -top / k - 60, (canvas.width - left) / k + 60, (canvas.height - top) / k + 60]
    const seen = some.filter((l) => l.now[SHAPE.alpha] > 0.01 && l.grown > 0 && onScreen(l.now, edges))
    // Awake branches go over sleeping ones.
    const layers = [seen.filter((l) => l.lit < 0.02), seen.filter((l) => l.lit >= 0.02)]

    for (const layer of part === 'nodes' ? [] : over ? [layers[1]] : layers) {
      // Everything that looks the same is painted in one go, which is much faster than one by one.
      const strokes = new Map<string, [Live, number][]>()
      for (const l of layer) {
        const bundle = Math.max(l.now[SHAPE.spread], l.now[SHAPE.spread + 1], l.now[SHAPE.spread + 2]) > 0.2
        for (const strand of bundle ? [-2, 2, -1, 1, 0] : [0]) put(strokes, `${bark(l, [1, 0.82, 1.12][(strand + 2) % 3])}|${l.now[SHAPE.alpha].toFixed(2)}|${(8 + 5 * l.lit).toFixed(1)}`, [l, strand])
      }
      for (const [key, same] of strokes) {
        const [colour, alpha, width] = key.split('|')
        ctx.strokeStyle = colour
        ctx.globalAlpha = +alpha
        ctx.lineWidth = +width
        ctx.beginPath()
        for (const [l, strand] of same) trace(l.now, l.grown, spread, strand)
        ctx.stroke()
      }

      const count = { none: 0, few: 3, many: 6 }[look.leaves]
      const leaves = new Map<string, Live[]>()
      if (count) for (const l of layer) if (l.now[SHAPE.leaf] >= 0.05) put(leaves, `${bark(l, 1.1)}|${l.now[SHAPE.alpha].toFixed(2)}`, l)
      for (const [key, same] of leaves) {
        const [colour, alpha] = key.split('|')
        ctx.fillStyle = colour
        ctx.globalAlpha = +alpha
        ctx.beginPath()
        for (const l of same) {
          const h = hash(l.branch.id)
          const heading = Math.atan2(l.now[13] - l.now[7], l.now[12] - l.now[6])
          for (let n = 0; n < count; n++) {
            const size = clamp((l.grown - LEAF_AT[n]) * 4) * l.now[SHAPE.leaf] * (0.45 + ((h + n * 5) % 5) / 14) * (1 + 0.5 * l.lit)
            if (size < 0.02) continue
            const [x, y] = at(l.now, LEAF_AT[n])
            const turn = heading + (n % 2 ? 0.84 : -0.84)
            const [cos, sin] = [Math.cos(turn) * size * k, Math.sin(turn) * size * k]
            ctx.setTransform(cos, sin, -sin, cos, left + x * k, top + y * k)
            ctx.moveTo(0, 0)
            ctx.bezierCurveTo(10, -17, 32, -17, 46, 0)
            ctx.bezierCurveTo(32, 17, 10, 17, 0, 0)
          }
        }
        plain()
        ctx.fill()
      }
    }

    ctx.strokeStyle = css(colours.lamp)
    ctx.lineWidth = 7
    for (const l of seen) {
      if (l.sap < 0.02 || part === 'nodes') continue
      ctx.globalAlpha = l.now[SHAPE.alpha]
      ctx.beginPath()
      trace(l.now, Math.min(l.sap, l.grown), spread, 0)
      ctx.stroke()
    }

    ctx.globalAlpha = 1
    if (part === 'wood') return

    const moving = part === 'all'
    const whole = (n: number, from: number) => (moving ? n : (Math.round(n * k + from) - from) / k) // sharp when still
    for (const layer of layers) {
      for (const l of layer) {
        const size = l.now[SHAPE.size] * overshoot(clamp(l.grown * 1.25)) * (1 + 0.3 * l.lit)
        if (size < 0.05) continue
        const [x, y] = at(l.now, reached(l.now, l.grown)[1]) // rides on the tip as it grows
        /** From one height of the picture to another, 0 to 1. The cut falls on a whole dot, or a line would show there. */
        const paste = (kind: Kind, picture: number, from = 0, to = 1) => {
          const found = SIZES[kind].findIndex((s) => s >= size - 0.01)
          const row = found < 0 ? 2 : found
          const cell = Math.ceil(SIZES[kind][row] * 16 * dpr * CELL)
          const box = (cell / k) * (size / SIZES[kind][row])
          const start = whole(y - box / 2, top)
          const [a, b] = [from, to].map((n) => (n % 1 ? ((Math.round((start + n * box) * k + top) - top) / k - start) / box : n))
          if (b > a) ctx.drawImage(sheet.canvas, (KINDS.indexOf(kind) * PICTURES + picture) * sheetCell, row * sheetCell + a * cell, cell, (b - a) * cell, whole(x - box / 2, left), start + a * box, box, (b - a) * box)
        }
        const { was, branch, turned } = l
        const filled = was.part + (branch.part - was.part) * turned
        const done = +(was.part === 1) + (+(branch.part === 1) - +(was.part === 1)) * turned
        const node = ({ kind, waits }: Branch, alpha: number) => {
          const plain = kind === 'branch'
          ctx.globalAlpha = l.now[SHAPE.alpha] * alpha
          paste(kind, RIM)
          ctx.globalAlpha *= solid(l)
          // Filled from the bottom up.
          const line = plain || filled <= 0 ? 1 : filled >= 1 ? 0 : 0.5 + (FORMS[kind].half * (1 - 2 * filled)) / CELL
          if (plain || done < 1) {
            paste(kind, waits ? HOLLOW : EMPTY, 0, line)
            paste(kind, FULL, line)
          }
          ctx.globalAlpha *= done
          if (done && !plain) paste(kind, DONE)
        }
        const same = was.kind === branch.kind && was.waits === branch.waits
        // The new look comes in over the old one, which only then goes, or the wood would show through both.
        if (!same && turned < 1) node(was, Math.min(1, 2 - 2 * turned))
        node(branch, same ? 1 : Math.min(1, 2 * turned))
      }
    }

    // In the dots of the page, as a font of another size is slow the first time, and the scale changes beside the panel.
    ctx.setTransform(dpr, 0, 0, dpr, left, top)
    ctx.font = `500 15px 'Alegreya Sans', 'Segoe UI', sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const layer of layers) {
      for (const l of layer) {
        if (l.named < 0.02) continue
        // The old name fades out before the new one fades in.
        const changing = l.was.name !== l.branch.name
        const { name } = changing && l.turned < 0.5 ? l.was : l.branch
        // So does one that goes to another side, which would cross what it belongs to.
        const aside = Math.max(Math.abs(l.now[SHAPE.side]), Math.abs(l.now[SHAPE.side + 1]))
        const named = l.named * (changing ? Math.abs(1 - 2 * l.turned) : 1) * clamp(2 * aside - 1)
        let width = widths.get(name)
        if (width === undefined) widths.set(name, (width = ctx.measureText(name).width / 16))
        const at = nameAt(l.now[SHAPE.side], l.now[SHAPE.side + 1], l.now[SHAPE.size] * (1 + 0.16 * l.lit) * rem, (width + 1) * rem, rem)
        const tip = l.now[12]
        // One that is off the side takes its name along, or the names would pile up at the edge.
        const [x, y] = [within(tip + at.x, (width + 1) * rem, room.w) + tip - within(tip, 0, room.w), l.now[13] + at.y].map((n) => n * scale)
        ctx.globalAlpha = l.now[SHAPE.alpha] * Math.min(1, named * 1.6)
        ctx.fillStyle = css(colours.wall)
        ctx.beginPath()
        ctx.roundRect(x - (width / 2 + 0.5) * 16, y - 10, (width + 1) * 16, 20, 10)
        ctx.fill()
        ctx.globalAlpha = l.now[SHAPE.alpha] * named
        ctx.fillStyle = css(mix(colours.muted, colours.ink, l.lit))
        ctx.fillText(name, x, y)
      }
    }
    ctx.globalAlpha = 1
  }

  /** Thin lines with an arrow, over the tree. */
  function drawLinks() {
    const { scale, dpr, x, y } = view
    const rem = 16 / scale
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, x * dpr, y * dpr)
    ctx.strokeStyle = css(colours.ink)
    ctx.lineWidth = 0.125 * rem
    ctx.lineCap = ctx.lineJoin = 'round'
    for (const { from, to, shown } of links) {
      const [a, b] = [byId.get(from), byId.get(to)]
      if (shown < 0.02 || !a || !b) continue
      const [ax, ay, bx, by] = [a.now[12], a.now[13], b.now[12], b.now[13]]
      const bend = { x: (ax + bx) / 2 - (by - ay) * 0.15, y: (ay + by) / 2 + (bx - ax) * 0.15 }
      /** Just outside a node, on the way to the bend. */
      const edge = (l: Live) => {
        const [dx, dy] = [bend.x - l.now[12], bend.y - l.now[13]]
        const by = Math.min(0.5, ((l.now[SHAPE.size] * 0.75 + 0.25) * rem) / (Math.hypot(dx, dy) || 1))
        return [l.now[12] + dx * by, l.now[13] + dy * by]
      }
      const [start, end] = [edge(a), edge(b)]
      const heading = Math.atan2(end[1] - bend.y, end[0] - bend.x)
      ctx.globalAlpha = shown * Math.min(a.grown * a.now[SHAPE.alpha], b.grown * b.now[SHAPE.alpha])
      ctx.beginPath()
      ctx.moveTo(start[0], start[1])
      ctx.quadraticCurveTo(bend.x, bend.y, end[0], end[1])
      for (const turn of [-2.6, 2.6]) {
        ctx.moveTo(end[0], end[1])
        ctx.lineTo(end[0] + Math.cos(heading + turn) * 0.625 * rem, end[1] + Math.sin(heading + turn) * 0.625 * rem)
      }
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }

  /** The pictures of each kind of node, in each of its sizes. */
  function drawSheet() {
    const { dpr } = view
    sheetCell = Math.ceil(LARGEST * 16 * dpr * CELL) + 2
    sheet.canvas.width = sheetCell * KINDS.length * PICTURES
    sheet.canvas.height = sheetCell * 3
    KINDS.forEach((kind, k) => SIZES[kind].forEach((rems, row) => {
      const size = rems * 16 * dpr
      const middle = Math.ceil(size * CELL) / 2
      for (const picture of kind === 'branch' ? [EMPTY, RIM] : [EMPTY, FULL, DONE, RIM, HOLLOW]) {
        const place = (by: number, down = 0) => sheet.setTransform(size * by, 0, 0, size * by, (k * PICTURES + picture) * sheetCell + middle, row * sheetCell + middle + size * down)
        const fill = (name: (typeof TOKENS)[number]) => {
          sheet.fillStyle = css(colours[name])
          sheet.fill(FORMS[kind].path)
        }
        if (picture === RIM) {
          place(1.22)
          fill('wall')
          continue
        }
        place(1, 0.1)
        fill('low')
        place(1)
        fill(kind === 'branch' ? 'branch' : picture === EMPTY || picture === HOLLOW ? 'rest' : picture === FULL ? 'lamp' : 'metal')
        if (picture === HOLLOW) {
          place(0.6)
          fill('wall')
        }
        if (picture !== DONE) continue
        sheet.strokeStyle = css(colours['lit-ink'])
        sheet.lineWidth = 0.07
        sheet.lineCap = 'round'
        sheet.stroke(CHECK)
      }
    }))
  }

  /** Adds one strand of a branch to the path, up to a share of its length. */
  function trace(shape: number[], share: number, side: { x: number; y: number }, strand: number) {
    const p: number[] = []
    for (let i = 0; i < 7; i++) {
      const by = strand * shape[SHAPE.spread + SPREAD_AT[i]]
      p.push(shape[i * 2] + side.x * by, shape[i * 2 + 1] + side.y * by)
    }
    // The trunk goes on below its foot, which shows where the tree is lifted above the card, and as the panel over it comes and goes.
    const on = TRUNK / (Math.hypot(p[2] - p[0], p[3] - p[1]) || Infinity)
    ctx.moveTo(p[0] - on * (p[2] - p[0]), p[1] - on * (p[3] - p[1]))
    ctx.lineTo(p[0], p[1])
    const [first, second] = reached(shape, share)
    if (Math.hypot(p[6] - p[0], p[7] - p[1]) > 1) curveTo(p, 0, first)
    if (second > 0) curveTo(p, 6, second)
  }

  /** How far along each of its two curves a branch gets with a share of its whole length. */
  function reached(p: number[], share: number) {
    if (share >= 1) return [1, 1]
    const [first, second] = [Math.hypot(p[6] - p[0], p[7] - p[1]), Math.hypot(p[12] - p[6], p[13] - p[7])]
    const reach = share * (first + second)
    return [first ? clamp(reach / first) : 1, second ? clamp((reach - first) / second) : 1]
  }

  /** One curve, cut off at t. */
  function curveTo(p: number[], i: number, t: number) {
    if (t === 1) return ctx.bezierCurveTo(p[i + 2], p[i + 3], p[i + 4], p[i + 5], p[i + 6], p[i + 7])
    const cut = (k: number) => {
      const [a, b, c, d] = [p[i + k], p[i + 2 + k], p[i + 4 + k], p[i + 6 + k]]
      const ab = a + (b - a) * t
      const bc = b + (c - b) * t
      const abc = ab + (bc - ab) * t
      const cd = c + (d - c) * t
      const bcd = bc + (cd - bc) * t
      return [ab, abc, abc + (bcd - abc) * t]
    }
    const [x, y] = [cut(0), cut(1)]
    ctx.bezierCurveTo(x[0], y[0], x[1], y[1], x[2], y[2])
  }

  const at = (p: number[], t: number) => {
    const u = 1 - t
    const on = (k: number) => u * u * u * p[6 + k] + 3 * u * u * t * p[8 + k] + 3 * u * t * t * p[10 + k] + t * t * t * p[12 + k]
    return [on(0), on(1)]
  }

  const grows = (delay: number, time: number) => {
    const instant = look.growth === 'still'
    const pace = look.growth === 'slow' ? 2.4 : 1
    return { grown: instant ? 1 : 0, growFrom: instant ? 1 : 0, growTo: 1, growStart: performance.now() + delay * pace, growTime: time * pace }
  }
  const settled = { grown: 1, growFrom: 1, growTo: 1, growStart: 0, growTime: 1 }
  const asleep = { leaving: false, lit: 0, sap: 0, named: 0, turned: 1 }

  // The pictures of the nodes only depend on the canvas, and the tree also changes size beside the panel.
  const observer = new ResizeObserver((all) => (all.some((e) => e.target === canvas) ? refresh() : scrolled()))
  observer.observe(canvas)
  observer.observe(tree)
  const dark = matchMedia('(prefers-color-scheme: dark)')
  dark.addEventListener('change', refresh)
  document.fonts.load("500 16px 'Alegreya Sans'").then(() => {
    widths.clear()
    rested = false
    wake()
  })

  return {
    scrolled,
    /** Grows the whole tree from nothing. */
    open(branches: Branch[], at: Id, next: typeof look, size: Room) {
      room = size
      look = next
      focus = at
      near = null
      moveStart = -Infinity
      show(branches.map((branch) => ({ branch, was: branch, from: branch.shape, to: branch.shape, now: [...branch.shape], ...asleep, ...grows((branch.depth - 1) * 560, 700) })))
      refresh()
    },
    /** Moves to another branch, or to other skills in the same one, keeping everything attached to its parent all the way. */
    turn(branches: Branch[], nextFocus: Id, tree: Skills, size: Room) {
      if (size !== room) {
        // In another room all of it starts from where it is on the screen.
        const { scale, x, y } = view
        room = size
        measure()
        const by = scale / view.scale
        const off = [(x - view.x) / view.scale, (y - view.y) / view.scale]
        const moved = (shape: number[]) => shape.map((n, i) => (i < SHAPE.spread ? n * by + off[i % 2] : i < SHAPE.size ? n * by : n))
        live = live.map((l) => ({ ...l, to: moved(l.to), now: moved(l.now) }))
        byId = new Map(live.map((l) => [l.branch.id, l]))
      }
      const way = wayOf(tree, focus, nextFocus)
      const was = byId
      const { from, to } = travel(new Map(live.map((l) => [l.branch.id, l.now])), branches, focus, nextFocus, tree, (id) => was.get(id)?.branch.parent ?? '')
      const now = performance.now()
      const firstNew = Math.min(...branches.filter((b) => !was.has(b.id)).map((b) => b.depth))
      const staying = branches.map((branch): Live => {
        const old = was.get(branch.id)
        const changed = old && (old.branch.name !== branch.name || old.branch.kind !== branch.kind || old.branch.part !== branch.part || old.branch.waits !== branch.waits)
        const motion = old
          ? { grown: old.grown, growFrom: old.grown, growTo: 1, growStart: now, growTime: 400 }
          : way === 'in'
            ? grows(180 + (branch.depth - firstNew) * 260, 320)
            : way === 'same'
              ? { grown: 0, growFrom: 0, growTo: 1, growStart: now + 180 + (branch.depth - firstNew) * 260, growTime: 420 }
              : settled
        const start = from.get(branch.id)!
        return {
          ...asleep, was: branch, ...(old && { lit: old.lit, sap: old.sap, named: old.named, was: old.was, turned: old.turned }),
          ...(changed && { was: old.turned < 0.5 ? old.was : old.branch, turned: 0 }), branch, from: start, to: branch.shape, now: [...start], ...motion,
        }
      })
      const kept = new Set(branches.map((b) => b.id))
      const gone = live.filter((l) => !kept.has(l.branch.id))
      const last = Math.max(...gone.map((l) => l.branch.depth))
      const leaving = gone.map((l): Live => {
        if (way === 'same' && l.leaving && l.growTo) return { ...l, from: [...l.now] } // still swinging out of view
        return { ...l, from: [...l.now], to: to.get(l.branch.id)!, leaving: true, growFrom: l.grown, growTo: way === 'in' ? l.grown : 0, growStart: now + (way === 'in' ? 0 : (last - l.branch.depth) * 150), growTime: 380 }
      })

      if (way !== 'same' || !kept.has(near ?? '')) near = null
      focus = nextFocus
      moveStart = now
      rested = false
      show([...leaving, ...staying])
      wake()
      // What has the focus goes along with its node, or its outline would wait at the end of the way.
      const held = document.activeElement?.closest('.tree button')
      const on = held && byId.get(held.id.slice('skill-'.length))
      if (on && !calm.matches) held.animate([{ translate: [0, 1].map((i) => `${(on.from[12 + i] - on.to[12 + i]) * view.scale}px`).join(' ') }, { translate: '0px' }], { duration: MOVE, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' }) // as ease()
    },
    link(next: [Id, Id][]) {
      const old = new Map(links.map((l) => [`${l.from} ${l.to}`, l]))
      const now = next.map(([from, to]) => ({ from, to, on: true, shown: old.get(`${from} ${to}`)?.shown ?? 0 }))
      const kept = new Set(now.map((l) => `${l.from} ${l.to}`))
      links = [...now, ...links.filter((l) => !kept.has(`${l.from} ${l.to}`)).map((l) => ({ ...l, on: false }))]
      if (links.length) wake()
    },
    point(id: Id | null) {
      if (id === near) return
      near = id
      wake()
    },
    stop() {
      cancelAnimationFrame(frame)
      frame = -1 // so that nothing wakes it again
      // Given back at once, or several screens' worth of pictures would wait for the browser to clean up.
      for (const { canvas } of [screen, restingWood, restingNodes, sheet]) canvas.width = 0
      observer.disconnect()
      dark.removeEventListener('change', refresh)
    },
  }
}
