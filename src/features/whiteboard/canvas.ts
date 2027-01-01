import { calm } from '../../ui/moves.ts'
import { WIDTHS, around, boxOf, settleStroke, stretch, topAt, touches, type Box, type Item, type Kind } from './rules.ts'

export type Tool = 'select' | 'eraser' | Kind
type Point = { x: number; y: number }
/** Where the board is: a point on it is at `x + z * its own x` on screen. */
type View = Point & { z: number }
/** What the pointer is doing, from when it goes down until it comes up. */
type Act = { move: (at: Point, e: PointerEvent) => void; end: () => void; cancel?: () => void }
/** What the toolbar shows. */
export type Look = { tool: Tool; ink: Item['ink']; size: Item['size']; undo: boolean; redo: boolean; empty: boolean; chosen: number; zoom: number }

/** Each colour by day and by night. */
export const PAINT: Record<Item['ink'], [string, string]> = {
  ink: ['#2f2417', '#ece3d0'],
  red: ['#b5341d', '#f0806b'],
  amber: ['#8f5a00', '#f2b04a'],
  green: ['#2f6d3e', '#82c98d'],
  blue: ['#1f609c', '#70b9ee'],
  violet: ['#6d42ae', '#bb9df7'],
}
/** A sticky note is the same paper day and night, on a darker layer. */
const PAPER: Record<Item['ink'], [string, string]> = {
  ink: ['#fbf4e2', '#b9a77f'],
  red: ['#f4ab9b', '#a8584a'],
  amber: ['#f5cb74', '#a87c2c'],
  green: ['#b0d9ab', '#5f8c61'],
  blue: ['#abd3f0', '#4f7fa3'],
  violet: ['#d2bff6', '#7d66b0'],
}
/** The board itself, as --wall in style.css. */
const WALL = ['#dccdaa', '#10121a']
/** What writing of each size measures, on the board itself and on a note. */
const LETTERS = [22, 34, 56]
const NOTE_LETTERS = [18, 24, 34]
const LEAD = 1.25
const NOTE = 200
const PAD = 18
const FONT = "'Alegreya Sans', 'Segoe UI', sans-serif"

/** The most dots for each of the two pictures, which are 4 bytes each. A larger or denser screen gets slightly softer lines. */
const SHARP = 4.2e6
/** Keeps them in ordinary memory, see canvas.ts in the tree. */
const LEAN: CanvasRenderingContext2DSettings = { willReadFrequently: true }
const [NEAREST, FURTHEST] = [8, 0.1]
const FADE = 180
const STEPS = 300
const BOTH = -2

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const linesOf = (item: Item) => item.text!.split('\n')
/** Writing has no size of its own: it fills its box, so it can be stretched like anything else. */
const letterOf = (item: Item) => (item.kind === 'note' ? NOTE_LETTERS[item.size] : item.h / linesOf(item).length / LEAD)

const ruler = document.createElement('canvas').getContext('2d')!
function widthOf(text: string, letter: number) {
  ruler.font = `500 ${letter}px ${FONT}`
  return ruler.measureText(text).width
}
/** Breaks the text of a note into lines, where a text field would. */
function wrap(text: string, letter: number, width: number): string[] {
  return text.split('\n').flatMap((line) => {
    const lines = ['']
    for (const word of line.match(/\S+\s*|\s+/g) ?? []) {
      if (widthOf(lines.at(-1)! + word.trimEnd(), letter) <= width) lines[lines.length - 1] += word
      else if (widthOf(word.trimEnd(), letter) <= width) lines.push(word)
      else for (const sign of word) widthOf(lines.at(-1)! + sign, letter) <= width ? (lines[lines.length - 1] += sign) : lines.push(sign)
    }
    return lines
  })
}
/** The box that its text needs. A note only ever gets longer. */
function fitText(item: Item, letter = letterOf(item)): Item {
  if (item.kind === 'note') return { ...item, h: Math.max(item.h, wrap(item.text!, letter, item.w - 2 * PAD).length * letter * LEAD + 2 * PAD) }
  const lines = linesOf(item)
  return { ...item, w: Math.max(...lines.map((l) => widthOf(l, letter)), letter / 2), h: lines.length * letter * LEAD }
}

function write(ctx: CanvasRenderingContext2D, lines: string[], letter: number, x: number, y: number) {
  ctx.font = `500 ${letter}px ${FONT}`
  const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = ctx.measureText('x')
  lines.forEach((line, i) => ctx.fillText(line, x, y + letter * LEAD * (i + 0.5) + (up - down) / 2))
}

/** Goes from halfway one pair of points to halfway the next, bending at the point between, which makes it smooth. It ends right at the last one. */
function curve(p: number[], piece: (i: number, fx: number, fy: number, cx: number, cy: number, tx: number, ty: number) => void) {
  for (let i = 3, [fx, fy] = p; i < p.length; i += 3) {
    const [cx, cy, , nx, ny] = p.slice(i - 3, i + 2)
    const [tx, ty] = i + 3 === p.length ? [nx, ny] : [(cx + nx) / 2, (cy + ny) / 2]
    piece(i, fx, fy, cx, cy, tx, ty)
    ;[fx, fy] = [tx, ty]
  }
}
const lines = new WeakMap<number[], Path2D>()
/** One line through all points. Kept for what is finished, which is most of the work when a full board moves. */
function lineOf(points: number[], finished: boolean) {
  let line = lines.get(points)
  if (line) return line
  line = new Path2D()
  line.moveTo(points[0], points[1])
  if (points.length === 3) line.lineTo(points[0] + 0.01, points[1]) // a dot, which needs some length to be drawn
  curve(points, (_, _x, _y, cx, cy, tx, ty) => line!.quadraticCurveTo(cx, cy, tx, ty))
  if (finished) lines.set(points, line)
  return line
}

/** `strength` fades it, `old` is how it looked before, with `t` how far it is from there, and `bare` leaves its text to the text field. */
function draw(ctx: CanvasRenderingContext2D, item: Item, night: boolean, { strength = 1, old = item, t = 1, bare = false } = {}) {
  const { kind, x, y, w, h } = item
  const wide = mix(WIDTHS[old.size], WIDTHS[item.size], t)
  const tint = (list: typeof PAINT, i: number) => (old.ink === item.ink ? list[item.ink][i] : `color-mix(in srgb, ${list[item.ink][i]} ${t * 100}%, ${list[old.ink][i]})`)
  let colour = tint(PAINT, +night)
  // A mouse always presses the same, so its line can go down in one.
  const even = !item.points || item.points.length === 3 || lines.has(item.points) || item.points.every((n, i) => i % 3 !== 2 || n === item.points![2])
  if (!even && strength < 1) [colour, strength] = [`color-mix(in srgb, ${colour} ${strength * 100}%, ${WALL[+night]})`, 1] // its pieces overlap, and would show through
  ctx.globalAlpha = strength
  ctx.strokeStyle = ctx.fillStyle = colour
  ctx.lineWidth = wide
  ctx.lineCap = ctx.lineJoin = 'round'
  if (kind === 'pen' && even) {
    ctx.translate(x, y)
    ctx.stroke(lineOf(item.points!, !!item.id))
    ctx.translate(-x, -y)
    return void (ctx.globalAlpha = 1)
  }
  ctx.beginPath()
  if (kind === 'pen') {
    // Pressed harder and softer, each piece has a width of its own.
    const press = (i: number) => wide * (0.35 + 1.3 * item.points![i + 2])
    curve(item.points!, (i, fx, fy, cx, cy, tx, ty) => {
      ctx.beginPath()
      ctx.moveTo(x + fx, y + fy)
      ctx.lineWidth = (press(i - 3) + press(i)) / 2
      ctx.quadraticCurveTo(x + cx, y + cy, x + tx, y + ty)
      ctx.stroke()
    })
  } else if (kind === 'line' || kind === 'arrow') {
    ctx.moveTo(x, y)
    ctx.lineTo(x + w, y + h)
    if (kind === 'arrow') {
      const way = Math.atan2(h, w)
      const head = Math.min(12 + wide * 2.5, Math.hypot(w, h) / 2)
      const tip = (turn: number) => [x + w - head * Math.cos(way + turn), y + h - head * Math.sin(way + turn)] as const
      ctx.moveTo(...tip(0.5))
      ctx.lineTo(x + w, y + h)
      ctx.lineTo(...tip(-0.5))
    }
    ctx.stroke()
  } else if (kind === 'box') {
    ctx.roundRect(x, y, w, h, Math.min(18, w / 3, h / 3))
    ctx.stroke()
  } else if (kind === 'oval') {
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
    ctx.stroke()
  } else if (kind === 'note') {
    for (const [fill, down] of [[tint(PAPER, 1), 7], [tint(PAPER, 0), 0]] as const) {
      ctx.beginPath()
      ctx.roundRect(x, y + down, w, h, 24)
      ctx.fillStyle = fill
      ctx.fill()
    }
    ctx.fillStyle = '#1d1408'
    // Another size breaks its lines elsewhere, so one fades into the other.
    for (const [letter, part] of old.size === item.size ? [[letterOf(item), 1]] : [[letterOf(old), 1 - t], [letterOf(item), t]]) {
      ctx.globalAlpha = strength * part
      if (!bare) write(ctx, wrap(item.text!, letter, w - 2 * PAD), letter, x + PAD, y + PAD)
    }
  } else if (!bare) write(ctx, linesOf(item), letterOf(item), x, y)
  ctx.globalAlpha = 1
}

/**
 * Runs the board inside `stage`, and works only while something changes. `items` is what is on it from the start,
 * `save` gets the whole list after every change that can be undone, and `tell` what the toolbar shows.
 */
export function openBoard(stage: HTMLElement, items: Item[], save: (items: Item[]) => void, tell: (look: Look) => void) {
  const [sheet, wet] = [...stage.querySelectorAll('canvas')]
  const [frame, net] = [...stage.querySelectorAll<HTMLElement>('.wb-frame')]
  const field = stage.querySelector('textarea')!
  /** What is finished, and on top of it what is being drawn, so that drawing never repaints the rest. */
  const [base, top] = [sheet, wet].map((c) => c.getContext('2d', LEAN)!)
  const past: Item[][] = []
  let future: Item[][] = []
  let chosen = new Set<string>()
  let tool: Tool = 'pen'
  let ink: Item['ink'] = 'ink'
  let size: Item['size'] = 0
  let live: Item | null = null
  let wetted = false
  let doomed = new Set<string>()
  let editing: { id: string; before: Item[] } | null = null
  let view: View = { x: 0, y: 0, z: 1 }
  /** Where the board is on its way to. */
  let goal: View | null = null
  let fade: { was: Map<string, Item>; began: number; t: number } | null = null
  let act: Act | null = null
  /** Which pointer does it, or BOTH fingers. */
  let holder = 0
  let spaced = false
  /** Once a pen has been used, fingers move the board and only the pen draws. */
  let penned = false
  const fingers = new Map<number, Point>()
  let dots = 1
  let asked = 0
  let last = 0
  let night = true
  let stale = true

  const inside = (at: Point): Point => ({ x: (at.x - view.x) / view.z, y: (at.y - view.y) / view.z })
  const middle = () => ({ x: stage.clientWidth / 2, y: stage.clientHeight / 2 })
  const picked = () => items.filter((i) => chosen.has(i.id))
  let told = ''
  const report = () => {
    const look: Look = { tool, ink, size, undo: !!past.length, redo: !!future.length, empty: !items.length, chosen: chosen.size, zoom: Math.round((goal ?? view).z * 100) }
    if (told === (told = JSON.stringify(look))) return
    stage.dataset.tool = tool
    tell(look)
  }

  /* Painting */

  const wake = () => {
    if (asked) return
    last = performance.now()
    asked = requestAnimationFrame(step)
  }
  const repaint = () => {
    stale = true
    wake()
  }
  const place = (ctx: CanvasRenderingContext2D) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
    ctx.setTransform(dots * view.z, 0, 0, dots * view.z, dots * view.x, dots * view.y)
  }
  /** Where something is right now, which may be on its way. */
  const shown = (item: Item) => {
    const { was, t } = fade ?? {}
    const old = was?.get(item.id)
    return old && old !== item ? stretch(item, item, { x: mix(old.x, item.x, t!), y: mix(old.y, item.y, t!), w: mix(old.w, item.w, t!), h: mix(old.h, item.h, t!) }) : item
  }
  // shortcut: moving the board repaints all that is in view, smooth to some 150 strokes at once; shift the last picture instead if fuller boards stutter.
  const paintBase = (time: number) => {
    const t = fade ? Math.min(Math.max((time - fade.began) / FADE, 0), 1) : 1
    if (fade) fade.t = t
    const from = inside({ x: 0, y: 0 })
    const to = inside({ x: stage.clientWidth, y: stage.clientHeight })
    const seen = (item: Item) => {
      const b = boxOf(item)
      return b.x < to.x + 40 && b.y < to.y + 40 && b.x + b.w > from.x - 40 && b.y + b.h > from.y - 40
    }
    const weak = (item: Item) => (doomed.has(item.id) ? 0.25 : 1)
    const still = new Set<string>()
    place(base)
    for (const item of items) {
      const old = fade?.was.get(item.id)
      if (fade) still.add(item.id)
      const now = shown(item)
      if (seen(now)) draw(base, now, night, { strength: fade && !old ? t : weak(item), old, t, bare: editing?.id === item.id })
    }
    for (const item of fade?.was.values() ?? []) if (!still.has(item.id) && seen(item)) draw(base, item, night, { strength: weak(item) * (1 - t) })
    if (t === 1) {
      fade = null
      if (!act) doomed.clear()
    }
    stale = !!fade
  }

  function step(time: number) {
    asked = 0
    if (goal) {
      const soon = calm() ? 1 : 1 - Math.exp(-Math.min(Math.max(time - last, 4), 50) / 60)
      // Straight from one to the other, a point that is in the same place in both stays there on the way.
      view = { x: mix(view.x, goal.x, soon), y: mix(view.y, goal.y, soon), z: mix(view.z, goal.z, soon) }
      if (Math.abs(view.x - goal.x) + Math.abs(view.y - goal.y) < 0.3 && Math.abs(view.z / goal.z - 1) < 0.001) [view, goal] = [goal, null]
      stale = true
    }
    last = time
    if (stale) paintBase(time)
    if (live || wetted) place(top) // even clearing it means sending all of it to the screen again
    if (live) draw(top, live, night)
    wetted = !!live
    arrange()
    if (goal || stale) wake()
  }

  let framed = ''
  /** Puts everything that is not painted where it belongs: the dots, the frame around what is selected and the text field. */
  function arrange() {
    // Every second dot fades as the board gets smaller, until only the others are left.
    const near = Math.log2(view.z) - Math.floor(Math.log2(view.z))
    const gap = 24 * 2 ** near
    stage.style.setProperty('--gap-near', `${gap}px`)
    stage.style.setProperty('--fine', `${near * 100}%`)
    stage.style.setProperty('--at', `${view.x - gap / 2}px ${view.y - gap / 2}px`)
    stage.style.setProperty('--at-far', `${view.x - gap}px ${view.y - gap}px`)

    const mine = picked().map(shown)
    const box = around(mine)
    const on = !!box && !editing
    // From one thing to the next it glides, and ends up with the pointer if that is moving it already.
    const framing = on ? [...chosen].join() : ''
    const at = framed && framing && framed !== framing && !calm() ? getComputedStyle(frame) : null
    const from = at && { transform: at.transform, width: at.width, height: at.height }
    framed = framing
    frame.dataset.on = `${on}`
    frame.inert = !on
    if (box && on) {
      const only = mine.length === 1 ? mine[0] : null
      const straight = only?.kind === 'line' || only?.kind === 'arrow'
      const room = straight ? 0 : 8 + (only?.kind === 'text' || only?.kind === 'note' ? 0 : (WIDTHS[Math.max(...mine.map((i) => i.size))] / 2) * view.z)
      Object.assign(frame.style, { width: `${box.w * view.z + 2 * room}px`, height: `${box.h * view.z + 2 * room}px`, transform: `translate(${box.x * view.z + view.x - room}px, ${box.y * view.z + view.y - room}px)` })
      frame.dataset.straight = `${straight}`
      frame.dataset.falls = `${straight && only!.w * only!.h < 0}` // which two corners its ends are at
      if (from) frame.animate([{ ...from, offset: 0 }], { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' })
      frame.style.setProperty('--bin', `${Math.max(-60, room + 12 - box.y * view.z - view.y)}px`) // above it, but on the screen
    }
    const now = editing && items.find((i) => i.id === editing!.id)
    if (now) {
      const note = now.kind === 'note'
      const letter = letterOf(now)
      Object.assign(field.style, { transform: `translate(${now.x * view.z + view.x}px, ${now.y * view.z + view.y}px) scale(${view.z})`, width: `${now.w + (note ? 0 : letter)}px`, height: `${now.h}px`, padding: note ? `${PAD}px` : '0', fontSize: `${letter}px`, color: note ? '#1d1408' : PAINT[now.ink][+night], whiteSpace: note ? 'pre-wrap' : 'pre' })
    }
  }

  /* Changes */

  /** Shows another list. When eased, what is new or gone fades and what moved glides. */
  const show = (next: Item[], eased = false) => {
    if (eased && !calm()) fade = { was: new Map(items.map((i) => [i.id, i])), began: performance.now(), t: 0 }
    items = next
    repaint()
  }
  /** Makes what was done since `before` one step to undo. */
  const keep = (before: Item[]) => {
    if (items !== before) {
      past.push(before)
      if (past.length > STEPS) past.shift()
      future = []
      save(items)
    }
    report()
  }
  const change = (next: Item[]) => {
    const before = items
    show(next, true)
    keep(before)
  }
  const travel = (from: Item[][], to: Item[][]) => {
    if (act || !from.length) return
    to.push(items)
    show(from.pop()!, true)
    chosen = new Set(picked().map((i) => i.id))
    save(items)
    report()
  }
  const choose = (ids: Iterable<string>) => {
    chosen = new Set(ids)
    wake()
    report()
  }
  const take = (next: Tool) => {
    if (act) return
    field.blur()
    tool = next
    if (next !== 'select') chosen.clear()
    wake()
    report()
  }
  const add = (item: Item) => {
    const before = items
    items = [...items, item]
    if (stale || goal) repaint()
    else draw(base, item, night) // in front of all others, so they can stay as they are
    keep(before)
  }
  const edit = (id: string, before = items) => {
    editing = { id, before }
    chosen.clear()
    field.value = items.find((i) => i.id === id)!.text!
    field.hidden = false
    arrange()
    field.focus()
    field.setSelectionRange(field.value.length, field.value.length)
    repaint()
    report()
  }
  const onInput = () => {
    if (!editing) return
    show(items.map((i) => (i.id === editing!.id ? fitText({ ...i, text: field.value }, letterOf(i)) : i)))
    report()
  }
  const onBlur = () => {
    if (!editing) return
    const { id, before } = editing
    editing = null
    field.hidden = true
    const [now, old] = [items, before].map((all) => all.find((i) => i.id === id))
    if (now!.text === old?.text) items = before
    else if (now!.kind === 'text' && !now!.text!.trim()) items = old ? items.filter((i) => i !== now) : before
    choose(items.some((i) => i.id === id) ? [id] : [])
    repaint()
    keep(before)
  }

  /* The pointer */

  const pan = (start: Point): Act => {
    let from = start
    goal = null
    stage.dataset.held = ''
    return {
      move: (at) => {
        view = { ...view, x: view.x + at.x - from.x, y: view.y + at.y - from.y }
        from = at
        repaint()
      },
      end: () => delete stage.dataset.held,
      cancel: () => delete stage.dataset.held,
    }
  }
  const pinch = (): Act => {
    const measure = () => {
      const [a, b] = [...fingers.values()]
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, wide: Math.hypot(a.x - b.x, a.y - b.y) || 1 }
    }
    let from = measure()
    goal = null
    return {
      move: () => {
        if (fingers.size < 2) return // the last finger is only on its way up
        const to = measure()
        const z = limit((view.z * to.wide) / from.wide)
        view = { x: to.x - ((from.x - view.x) * z) / view.z, y: to.y - ((from.y - view.y) * z) / view.z, z }
        from = to
        repaint()
        report()
      },
      end: () => {},
    }
  }
  const stroke = (at: Point, e: PointerEvent): Act => {
    const points: number[] = []
    const push = (p: Point, e: PointerEvent) => {
      const { x, y } = inside(p)
      const n = points.length
      if (n && Math.hypot(x - points[n - 3], y - points[n - 2]) * view.z < 1.5) return
      points.push(x, y, e.pointerType === 'pen' ? e.pressure : 0.5)
      live = { id: '', kind: 'pen', ink, size, x: 0, y: 0, w: 0, h: 0, points }
    }
    push(at, e)
    wake()
    return {
      move: (at, e) => {
        // A pen and a fast mouse report more often than the screen shows.
        const all = e.getCoalescedEvents()
        for (const one of all.length ? all : [e]) push({ x: one.clientX, y: one.clientY }, one)
        wake()
      },
      end: () => {
        live = null
        add({ id: crypto.randomUUID(), kind: 'pen', ink, size, ...settleStroke(points) })
      },
    }
  }
  const shape = (kind: Kind, start: Point): Act => {
    const from = inside(start)
    return {
      move: (at, { shiftKey }) => {
        const to = inside(at)
        let [w, h] = [to.x - from.x, to.y - from.y]
        const straight = kind === 'line' || kind === 'arrow'
        if (shiftKey && straight) {
          const way = (Math.round((Math.atan2(h, w) * 12) / Math.PI) * Math.PI) / 12
          const long = Math.hypot(w, h)
          ;[w, h] = [long * Math.cos(way), long * Math.sin(way)]
        } else if (shiftKey) {
          const side = Math.max(Math.abs(w), Math.abs(h))
          ;[w, h] = [w < 0 ? -side : side, h < 0 ? -side : side]
        }
        const box = { ...from, w, h }
        live = { id: '', kind, ink, size, ...(straight ? box : boxOf(box)) }
        wake()
      },
      end: () => {
        const done = live
        live = null
        if (done && Math.hypot(done.w, done.h) * view.z > 4) add({ ...done, id: crypto.randomUUID() })
      },
    }
  }
  const erase = (start: Point): Act => {
    let from = start
    doomed = new Set()
    const sweep = (to: Point) => {
      const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 5) || 1
      const before = doomed.size
      for (let i = 0; i <= steps; i++) {
        const { x, y } = inside({ x: mix(from.x, to.x, i / steps), y: mix(from.y, to.y, i / steps) })
        for (const item of items) if (!doomed.has(item.id) && touches(item, x, y, 8 / view.z)) doomed.add(item.id)
      }
      from = to
      if (doomed.size !== before) repaint()
    }
    sweep(start)
    return {
      move: sweep,
      end: () => doomed.size && change(items.filter((i) => !doomed.has(i.id))),
      cancel: () => {
        doomed.clear()
        repaint()
      },
    }
  }
  const drag = (start: Point, before: Item[], tap: () => void): Act => {
    const from = inside(start)
    const moving = new Set(chosen)
    let moved = false
    return {
      move: (at) => {
        if (!moved && Math.hypot(at.x - start.x, at.y - start.y) < 4) return
        moved = true
        const to = inside(at)
        show(before.map((i) => (moving.has(i.id) ? { ...i, x: i.x + to.x - from.x, y: i.y + to.y - from.y } : i)))
      },
      end: () => (moved ? keep(before) : tap()),
      cancel: () => show(before),
    }
  }
  const resize = (corner: string, start: Point, before: Item[]): Act => {
    const mine = picked()
    const from = around(mine)!
    const only = mine.length === 1 ? mine[0] : null
    const at0 = inside(start)
    const [left, up] = [corner.includes('w'), corner.includes('n')]
    const straight = only?.kind === 'line' || only?.kind === 'arrow'
    /** Writing and several things at once keep their proportions. */
    const locked = !only || only.kind === 'text'
    const least = (only?.kind === 'note' ? 90 : 8) as number
    return {
      move: (at, { shiftKey }) => {
        const to = inside(at)
        const [dx, dy] = [to.x - at0.x, to.y - at0.y]
        if (straight) {
          // The end that is held follows the pointer, whichever way the line goes.
          const first = left === only!.w >= 0 && (only!.w !== 0 || up === only!.h >= 0)
          const line = first ? { x: only!.x + dx, y: only!.y + dy, w: only!.w - dx, h: only!.h - dy } : { w: only!.w + dx, h: only!.h + dy }
          return show(before.map((i) => (i === only ? { ...i, ...line } : i)))
        }
        let w = Math.max(from.w + (left ? -dx : dx), Math.min(least, from.w))
        let h = Math.max(from.h + (up ? -dy : dy), Math.min(least, from.h))
        if (locked || shiftKey) {
          const by = Math.max(w / (from.w || 1), h / (from.h || 1), 0.05)
          ;[w, h] = [from.w * by, from.h * by]
        }
        const box: Box = { x: left ? from.x + from.w - w : from.x, y: up ? from.y + from.h - h : from.y, w, h }
        show(before.map((i) => (!mine.includes(i) ? i : i.kind === 'note' ? fitText(stretch(i, from, box)) : stretch(i, from, box))))
      },
      end: () => keep(before),
      cancel: () => show(before),
    }
  }
  const lasso = (start: Point, had: Set<string>): Act => {
    const hide = () => (net.dataset.on = 'false')
    return {
      move: (at) => {
        const box = boxOf({ ...start, w: at.x - start.x, h: at.y - start.y })
        Object.assign(net.style, { width: `${box.w}px`, height: `${box.h}px`, transform: `translate(${box.x}px, ${box.y}px)` })
        net.dataset.on = 'true'
        const [from, to] = [inside(box), inside({ x: box.x + box.w, y: box.y + box.h })]
        const within = items.map((i) => [i.id, boxOf(i)] as const).filter(([, b]) => b.x >= from.x && b.y >= from.y && b.x + b.w <= to.x && b.y + b.h <= to.y)
        choose([...had, ...within.map(([id]) => id)])
      },
      end: hide,
      cancel: hide,
    }
  }
  const select = (at: Point, e: PointerEvent): Act => {
    const corner = (e.target as HTMLElement).dataset.corner
    if (corner) return resize(corner, at, items)
    const { x, y } = inside(at)
    const hit = topAt(items, x, y, (e.pointerType === 'mouse' ? 5 : 12) / view.z)
    const had = new Set(e.shiftKey ? chosen : [])
    if (!hit) {
      choose(had)
      return lasso(at, had)
    }
    const again = chosen.has(hit.id)
    if (e.shiftKey && again) {
      had.delete(hit.id)
      choose(had)
      return { move: () => {}, end: () => {} }
    }
    if (!again) choose([...had, hit.id])
    // Pressing one that is selected already is for its text, or picks it out of several.
    return drag(at, items, () => {
      if (!again) return
      if (chosen.size > 1) choose([hit.id])
      else if (hit.text !== undefined) edit(hit.id)
    })
  }
  const put = (kind: 'text' | 'note', at: Point): Act => ({
    move: () => {},
    end: () => {
      const { x, y } = inside(at)
      const before = items
      // On something that is written already, it goes on with that.
      const old = topAt(items, x, y, 0)
      tool = 'select'
      if (old?.text !== undefined && (kind === 'text' || old.kind === 'note')) return edit(old.id)
      const letter = LETTERS[size]
      const item: Item = { id: crypto.randomUUID(), kind, ink, size, text: '', ...(kind === 'note' ? { x: x - NOTE / 2, y: y - NOTE / 2, w: NOTE, h: NOTE } : { x, y: y - (letter * LEAD) / 2, w: letter / 2, h: letter * LEAD }) }
      show([...items, item], true)
      edit(item.id, before)
    },
  })

  const onDown = (e: PointerEvent) => {
    const target = e.target as HTMLElement
    if (target === field || target.closest('button')) return
    field.blur()
    const at = { x: e.clientX, y: e.clientY }
    if (e.pointerType === 'touch') {
      fingers.set(e.pointerId, at)
      if (fingers.size === 2 && (!act || holder === BOTH || fingers.has(holder))) {
        // A second finger means that the first was not meant to draw.
        act?.cancel?.()
        live = null
        act = pinch()
        holder = BOTH
        return wake()
      }
    }
    if (e.pointerType === 'pen') penned = true
    if (act || ![0, 1, 5].includes(e.button)) return
    stage.setPointerCapture(e.pointerId)
    holder = e.pointerId
    goal = null // or the board would slide away from under the pen
    const draws = tool !== 'select' && tool !== 'text' && tool !== 'note'
    if (spaced || e.button === 1 || (penned && draws && e.pointerType === 'touch')) act = pan(at)
    else if (e.button === 5 || tool === 'eraser') act = erase(at)
    else if (tool === 'select') act = select(at, e)
    else if (tool === 'pen') act = stroke(at, e)
    else if (tool === 'text' || tool === 'note') act = put(tool, at)
    else act = shape(tool, at)
  }
  const onMove = (e: PointerEvent) => {
    const at = { x: e.clientX, y: e.clientY }
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, at)
    if (act) return void ((e.pointerId === holder || holder === BOTH) && act.move(at, e))
    if (tool !== 'select' || e.pointerType === 'touch') return
    const { x, y } = inside(at)
    stage.dataset.hit = `${!!topAt(items, x, y, 5 / view.z)}`
  }
  const onUp = (e: PointerEvent) => {
    fingers.delete(e.pointerId)
    if (!act || (holder === BOTH ? fingers.size : e.pointerId !== holder)) return
    const done = act
    act = null
    if (e.type === 'pointercancel') {
      done.cancel?.()
      live = null
    } else done.end()
    wake()
    report()
  }

  /* Zoom */

  const limit = (z: number) => Math.min(Math.max(z, FURTHEST), NEAREST)
  const go = (to: View) => {
    goal = to
    repaint()
    report()
  }
  const zoom = (by: number, at: Point = middle(), slowly = true) => {
    const from = goal ?? view
    const z = limit(from.z * by)
    const to = { x: at.x - ((at.x - from.x) * z) / from.z, y: at.y - ((at.y - from.y) * z) / from.z, z }
    if (slowly) return go(to)
    ;[view, goal] = [to, null]
    repaint()
    report()
  }
  const showAll = () => {
    const box = around(items)
    const { clientWidth: w, clientHeight: h } = stage
    const [side, foot] = [Math.min(80, w / 12), 130] // clear of the toolbar
    if (!box) return go({ x: 0, y: 0, z: 1 })
    const z = limit(Math.min((w - 2 * side) / (box.w || 1), (h - side - foot) / (box.h || 1), 1.5))
    go({ z, x: w / 2 - (box.x + box.w / 2) * z, y: (h + side - foot) / 2 - (box.y + box.h / 2) * z })
  }
  const onWheel = (e: WheelEvent) => {
    e.preventDefault()
    if (act) return
    const by = e.deltaMode ? 33 : 1
    const [dx, dy] = [e.deltaX * by, e.deltaY * by]
    // The notches of a mouse wheel are far apart, so those are smoothed. A touchpad is smooth by itself.
    const slowly = Math.abs(dy) + Math.abs(dx) >= 50
    if (e.ctrlKey || e.metaKey) return zoom(Math.exp(-Math.min(Math.max(dy, -40), 40) * (slowly ? 0.006 : 0.01)), { x: e.clientX, y: e.clientY }, slowly)
    const from = goal ?? view
    const to = { ...from, x: from.x - dx, y: from.y - dy }
    if (slowly) return go(to)
    ;[view, goal] = [to, null]
    repaint()
  }

  /* Around it */

  const undo = () => travel(past, future)
  const redo = () => travel(future, past)
  const remove = () => {
    if (act || !chosen.size) return
    const gone = chosen
    chosen = new Set()
    change(items.filter((i) => !gone.has(i.id)))
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.target === field) {
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) field.blur()
      return
    }
    if (e.key === ' ' && !(document.activeElement as HTMLElement).matches('button:focus-visible')) {
      e.preventDefault()
      spaced = true
      stage.dataset.spaced = ''
    }
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return
    const key = e.key.toLowerCase()
    if (key === 'z' && !e.shiftKey) undo()
    else if (key === 'y' || key === 'z') redo()
    else if (key === 'a') {
      take('select')
      choose(items.map((i) => i.id))
    } else return
    e.preventDefault()
  }
  const onKeyUp = (e: Event) => {
    if (e instanceof KeyboardEvent && e.key !== ' ') return
    spaced = false
    delete stage.dataset.spaced
  }
  const measure = () => {
    const { width, height } = stage.getBoundingClientRect()
    dots = Math.min(devicePixelRatio, 2, Math.sqrt(SHARP / (width * height || 1)))
    const [w, h] = [Math.round(width * dots), Math.round(height * dots)]
    for (const c of [sheet, wet]) if (c.width !== w || c.height !== h) [c.width, c.height] = [w, h]
    // At once: a new size leaves them empty, which would be seen for a moment.
    paintBase(performance.now())
    place(top)
    if (live) draw(top, live, night)
    arrange()
    if (stale) wake()
  }
  const look = () => {
    night = getComputedStyle(document.documentElement).colorScheme === 'dark'
    repaint()
  }

  const watch = new ResizeObserver(measure)
  watch.observe(stage)
  const themed = new MutationObserver(look)
  themed.observe(document.documentElement, { attributeFilter: ['style'] })
  const off = new AbortController()
  const { signal } = off
  stage.addEventListener('pointerdown', onDown, { signal })
  stage.addEventListener('pointermove', onMove, { signal })
  stage.addEventListener('pointerup', onUp, { signal })
  stage.addEventListener('pointercancel', onUp, { signal })
  // Or the browser takes a stroke for a swipe, and then ignores a quick tap on the toolbar after it.
  stage.addEventListener('touchstart', (e) => (e.target as Element).closest('textarea, button') || e.preventDefault(), { signal, passive: false })
  stage.addEventListener('contextmenu', (e) => e.preventDefault(), { signal })
  field.addEventListener('input', onInput, { signal })
  field.addEventListener('blur', onBlur, { signal })
  addEventListener('wheel', onWheel, { signal, passive: false })
  addEventListener('keydown', onKey, { signal })
  addEventListener('keyup', onKeyUp, { signal })
  addEventListener('blur', onKeyUp, { signal })
  document.fonts.addEventListener('loadingdone', repaint, { signal })
  look()
  report()

  return {
    take, undo, redo, remove, showAll,
    zoom: (by: number) => zoom(by),
    /** Another list, from elsewhere. What was being done here ends, and can no longer be undone. */
    load: (next: Item[]) => {
      if (next === items) return
      act?.cancel?.()
      act = live = editing = null
      field.hidden = true
      past.length = 0
      future = []
      chosen.clear()
      show(next, true)
      report()
    },
    clear: () => {
      if (act || !items.length) return
      chosen.clear()
      change([])
    },
    /** For what is selected, and for all that comes after. */
    dress: (to: Partial<Pick<Item, 'ink' | 'size'>>) => {
      ink = to.ink ?? ink
      size = to.size ?? size
      const sized = (i: Item) => (to.size === undefined || i.text === undefined ? { ...i, ...to } : fitText({ ...i, ...to }, i.kind === 'note' ? NOTE_LETTERS[to.size] : LETTERS[to.size]))
      if (chosen.size && picked().some((i) => (to.ink ?? i.ink) !== i.ink || (to.size ?? i.size) !== i.size)) change(items.map((i) => (chosen.has(i.id) ? sized(i) : i)))
      report()
    },
    /** Everything on the board as a picture. */
    picture: () => new Promise<Blob | null>((done) => {
      const box = around(items)
      if (!box) return done(null)
      const [w, h] = [box.w + 96, box.h + 96]
      const scale = Math.min(2, Math.sqrt(1.6e7 / (w * h)), 8000 / Math.max(w, h))
      const canvas = document.createElement('canvas')
      ;[canvas.width, canvas.height] = [Math.ceil(w * scale), Math.ceil(h * scale)]
      const ctx = canvas.getContext('2d', LEAN)!
      ctx.fillStyle = WALL[+night]
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.setTransform(scale, 0, 0, scale, (48 - box.x) * scale, (48 - box.y) * scale)
      for (const item of items) draw(ctx, item, night)
      canvas.toBlob(done)
    }),
    close: () => {
      off.abort()
      watch.disconnect()
      themed.disconnect()
      cancelAnimationFrame(asked)
    },
  }
}
