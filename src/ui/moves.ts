import { Component, type RefObject } from 'react'

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Everything that glides when it moves, and fades when it comes or goes. Anything new on a page joins in by being one of these.
 * `data-glide` is for a single piece, such as a text with its content as its key. `data-order` is for one that has others before
 * and after it, such as a day: it slides to the side the next one comes from. In style.css, --from says how far.
 * `data-name` is for one that can turn up elsewhere as a new element: it carries on from where the last one with that name was.
 */
const PIECES = '.page main:not(.skills) > *, .plate, .plate > *, .band, .band > *, .tasks li, .tasks li > :not(label), .widget-more, .tiles li, .tiles li > *, .panels li, .choice > *, .finance-spent i, .rows-line i, .hours i, .week button > *, .toast, .problem, .dock, .dock-time > *, .week > *, .note, .skill-card, [data-glide], [data-order], [data-name], .calendar, .row, .row > .grip, .row-end, .row-end > *, .books li, .books li > *, .panel, .lms-foot > *, .turn, .day > :is(small, .mark), .chip, .timeline-head, .timeline-body, .day-panel > *, .day-panel li, .entry > *, .entry-time > *, .card, .ask, .tool > .tile-more, .skill-card .tile-more'
/** Nothing in these is a piece, which saves looking. */
const WHOLE = 'svg, .chip, .block, [data-whole]'
/** These have a background of their own in ::before, which can change size without stretching what is on it. */
const BOXES = '.plate, .band, .dock, .week > *, .note, .book, .card, .calendar, .day-panel, .timeline-head, .storage-card, .ask, .capture-found > button, .panel, .skill-card'
/** A box that cuts off what is on it at its lower edge, also while that moves. The edge below it counts as well. */
const CUTS = '.capture'
/** Small pictures, which can be stretched a little. */
const PICTURES = '.choice > *, .tool, .poster'
/** What has nothing around it to push, so that its real size can follow. */
const SIZES = '.block, .finance-spent i, .rows-line i'
/** These fill what is left over, so that an edge has to follow what makes them smaller. */
const FILLS = '.day-panel ul'
/** An area of the matrix with all its tasks shown. */
const LONG = '.rows[data-long="true"]'
/** This cuts off only what does not fit. When all of it does, before and after, nothing on its way is cut off. */
const FITS = '.book-list, .new-fields, .skill-body'
/** These cut off what is in them, also what is on its way out. */
const SCROLLERS = `.timeline, .cal-side, .cal-fold > .panel, .day-panel ul, .files-pane, .book-list, .new-fields, .skill-body, ${LONG}`
/** What is in these shows only as far as the box around them has grown, and goes under its edge as that shrinks. */
const EDGES = '.skill-body'
/** In the corner of the box around it, which it goes along with as it comes or goes. */
const CORNER = '.skill-done'
/** What only goes along to where the thing it is on turns up when it is the same there. If not, the old one fades out and the new one in. */
const PARTS = '.panel, .sort-now, .left-acts, .row-end [data-glide], .tasks li > :not(label)'
/** What changes colour or fades by itself. That stops at once when the list around it changes, or when it leaves, so there it is done here. */
const TINTS = 'input[type=checkbox], .title, .task, .tiles button, [data-shown], .grip, .row-more, .row-day, .row-end [data-glide]'
const LOOKS = ['color', 'backgroundColor', 'borderColor', 'textDecorationColor', 'boxShadow', 'opacity', 'scale'] as const
const MOVE = { duration: 500, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
const LEAVE = { duration: 150, easing: 'ease-out', fill: 'forwards' } as const

type Spot = { left: number; top: number; width: number; height: number }
type Seen = Spot & { parent: Element; opacity: string; padding: string; from: string; scroll: number; moving: boolean }

/** Whether the next of two things comes after (1) or before (-1) the last one, or neither. */
export const way = (last = '', next = '') => Math.sign(next.localeCompare(last, undefined, { numeric: true }))
/** How far a piece starts from its new place, on top of what the piece around it already moves. */
export const shift = (was: Spot, is: Spot, around = { x: 0, y: 0 }) => ({ x: was.left - is.left - around.x, y: was.top - is.top - around.y })

const looksOf = (el: Element) => {
  const style = getComputedStyle(el)
  return LOOKS.map((name) => style[name])
}
/** What of its looks is not as it was. Where the browser fades it, that has only just begun and there is nothing. */
const faded = ([el, old]: [Element, string[]]) => {
  const is = looksOf(el)
  return [el as HTMLElement, Object.fromEntries(LOOKS.flatMap((name, i) => (is[i] === old[i] ? [] : [[name, old[i]]])))] as const
}

/** How much is cut off at the right and at the foot. */
const cut = ([right, foot]: number[]) => ({ clipPath: `inset(0px ${right}px ${foot}px 0px)` })

/** How everything in TINTS looked before the change. */
const tints = new Map<Element, string[]>()
let before: Map<HTMLElement, Seen> | null = null
/** Those of FITS where all of it fitted before the change. */
let fitted: HTMLElement[] = []
/** All that is looked at and moved for this change, when that is not the whole page. What moves elsewhere goes on. */
let scope: Element | null = null
let scrolled = 0
let paused = false
/** Pieces on their way to their place, and those on their way out. */
const running = new Map<HTMLElement, Animation[]>()
const leaving = new Map<HTMLElement, Animation>()

/** Makes a change to the page without any of this, for when the whole page is already on the move. */
export function atOnce(change: () => void) {
  paused = true
  try {
    change()
  } finally {
    paused = false
  }
}

/** Whether something is on the screen or about to be. In a long list only those move, and the rest is just there. */
export const near = ({ top, height }: Spot, screen: number) => top < screen * 1.5 && top + height > screen * -0.5

/** Every piece and where it is, from the outside in. What cannot be seen is left out, such as what is inside a row far away. */
function pieces(some: Iterable<Element> = scope ? [scope] : document.body.children, all = new Map<HTMLElement, DOMRect>()) {
  for (const el of some as Iterable<HTMLElement>) {
    if (el.inert) continue
    if (el.matches(PIECES)) {
      const spot = el.getBoundingClientRect()
      if (!spot.width && !spot.height) continue
      all.set(el, spot)
      if (!near(spot, innerHeight) && el.matches('.row')) continue
    }
    if (el.firstElementChild && !el.matches(WHOLE)) pieces(el.children, all)
  }
  return all
}

const outside = (el: Element) => !!scope && el.isConnected && !scope.contains(el)

const fits = (el: Element) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth

function look() {
  const all = pieces()
  fitted = [...document.querySelectorAll<HTMLElement>(FITS)].filter((el) => !outside(el) && (running.has(el) || fits(el)))
  for (const el of leaving.keys()) if (!outside(el)) all.set(el, el.getBoundingClientRect())
  tints.clear()
  for (const [el, spot] of all) if (el.matches('li') && spot.top < innerHeight && spot.bottom > 0) for (const part of el.querySelectorAll(TINTS)) tints.set(part, looksOf(part))
  if (document.activeElement?.matches('button')) tints.set(document.activeElement, looksOf(document.activeElement))
  for (const el of (scope ?? document).querySelectorAll('.start')) tints.set(el, looksOf(el)) // underlined while the mouse is on it
  return new Map([...all].map(([el, spot]): [HTMLElement, Seen] => {
    const { left, top, width, height } = spot
    const seen = { left, top, width, height, parent: el.parentElement!, opacity: '1', padding: '', from: '', scroll: 0, moving: running.has(el) }
    if (!near(spot, innerHeight)) return [el, seen]
    const style = getComputedStyle(el)
    // The box of something turned, such as a diamond, is larger than the thing itself.
    const size = seen.moving && el.matches(BOXES) ? getComputedStyle(el, '::before') : style
    const [, right, foot] = seen.moving && el.matches(EDGES) ? style.clipPath.split(' ').map((part) => parseFloat(part) || 0) : []
    return [el, { ...seen, width: (parseFloat(size.width) || width) - (right ?? 0), height: (parseFloat(size.height) || height) - (foot ?? 0), opacity: style.opacity, padding: style.padding, from: style.getPropertyValue('--from'), scroll: el.matches(SCROLLERS) ? el.scrollTop : 0 }]
  }))
}

function glide(was: Map<HTMLElement, Seen>) {
  // Where a shorter page has scrolled, each piece moves by itself. Moving the page as a whole would drag along what is leaving, and make the page longer with it.
  const slid = scrollY !== scrolled
  const loose = (el: Element) => slid && el.matches('.page > *') && !was.get(el as HTMLElement)?.moving
  /** The piece that something is on. Walking up is much quicker than asking about every piece again. */
  const around = (el: Element) => {
    let up = el.parentElement
    while (up && !spots.has(up)) up = up.parentElement
    return up
  }
  const held = (el: Element) => paused && !!el.closest('.page')
  for (const [el, all] of running) {
    if (outside(el)) continue
    for (const one of all) one.cancel()
    running.delete(el)
  }
  for (const el of leaving.keys()) {
    if (outside(el)) continue
    if (!held(el) && (el.isConnected || el.closest('[data-name] > [inert]'))) {
      el.style.inset = '0 auto auto 0' // or a list that scrolls would count it as something that does not fit
      continue
    }
    leaving.delete(el)
    el.remove()
  }
  const spots = new Map([...pieces()].filter(([el]) => !held(el)))
  // Only the outermost: what is inside comes and goes along with it.
  const outermost = (el: Element) => {
    const up = around(el)
    const old = up && was.get(up)
    return !up || (!!old && near(old, innerHeight))
  }
  const named = new Map([...spots.keys()].flatMap((el) => (el.dataset.name && outermost(el) ? [[el.dataset.name, el] as const] : [])))
  const heirs = new Set<Element>()
  for (const [el, old] of [...was]) {
    const heir = !el.isConnected && !leaving.has(el) && named.get(el.dataset.name!)
    if (!heir) continue
    // Into a list that scrolls it could not be seen arriving, so there it fades.
    const list = heir.closest(LONG)
    if (list && list.scrollHeight > list.clientHeight) continue
    const ghost = el.matches('.ghost') // what was held, which has nothing of the row on it
    const [now, then] = [heir, el].map((one) => [...one.querySelectorAll<HTMLElement>(PARTS)])
    const fresh = new Set(ghost ? [] : now.filter((part) => !then.some((old) => old.isEqualNode(part))))
    for (const part of heir.querySelectorAll(TINTS)) {
      if ([...fresh].some((one) => one.contains(part))) continue
      const twin = [...el.querySelectorAll(TINTS)].find((old) => old.tagName === part.tagName && old.getAttribute('class') === part.getAttribute('class'))
      if (tints.has(twin!)) tints.set(part, tints.get(twin!)!)
    }
    for (const part of then) {
      if (!was.has(part) || now.some((one) => one.isEqualNode(part))) continue
      was.get(part)!.parent = heir
      part.remove()
    }
    was.set(heir, old)
    heirs.add(heir)
    for (const part of leaving.keys()) if (el !== part && el.contains(part)) heir.prepend(part)
    // What was held fades out where it was let go. Anything else is no longer there, also when the list it was in fades out.
    if (!ghost) {
      was.delete(el)
      el.style.visibility = 'hidden'
    }
    // What is on it goes along, wherever that was before.
    const { x, y } = shift(old, spots.get(heir)!)
    const olds = [...el.querySelectorAll<HTMLElement>(`${PARTS}, .row-end > *`)]
    const [buttons, twins] = [heir, el].map((one) => [...one.querySelectorAll<HTMLElement>('.tile-more')])
    for (const [part, spot] of spots) {
      if (part === heir || !heir.contains(part) || fresh.has(part)) continue
      const same = was.get(olds.find((one) => one.isEqualNode(part))!) // it may have been elsewhere on it, such as beside a mark that is gone
      const twin = same ?? was.get(twins[buttons.indexOf(part)]) // its buttons fade from how they were, or they would be gone at once
      was.set(part, { ...old, left: same?.left ?? spot.left + x, top: same?.top ?? spot.top + y, width: spot.width, height: spot.height, opacity: twin?.opacity ?? '1', moving: !!twin })
    }
  }
  for (const el of leaving.keys()) if (!el.isConnected) leaving.delete(el)
  /** What is on something that starts from elsewhere starts there too, also when it ends up far away. */
  const starting = (el: Element, spot: DOMRect) => {
    const up = around(el)
    const old = up && was.get(up)
    return !!old && near({ left: 0, width: 0, top: spot.top + old.top - spots.get(up)!.top, height: spot.height }, innerHeight)
  }
  const come = [...spots].filter(([el, spot]) => !was.has(el) && (near(spot, innerHeight) || starting(el, spot)) && outermost(el)).map(([el]) => el)
  const gone = [...was].filter(([el, old]) => !leaving.has(el) && !el.parentNode && old.parent.isConnected && near(old, innerHeight) && !held(old.parent))
  const grown = (el: Element) => (['width', 'height'] as const).map((side) => (spots.get(el as HTMLElement)?.[side] ?? 0) - (was.get(el as HTMLElement)?.[side] ?? 0))
  const begun: Animation[] = []
  const start = (el: Element, frames: Keyframe[], options: KeyframeAnimationOptions) => {
    const one = el.animate(frames, options)
    begun.push(one)
    return one
  }
  const play = (el: HTMLElement, frames: Keyframe[], options?: KeyframeAnimationOptions) => {
    const one = start(el, frames, { ...MOVE, ...options })
    running.set(el, [...(running.get(el) ?? []), one])
    one.onfinish = () => running.delete(el)
  }
  /** Which way something slides as it takes the place of another, or makes way for it. */
  const slide = (el: HTMLElement, from: string, others: HTMLElement[], parent: Element, side: 1 | -1) => {
    const other = el.dataset.order !== undefined && others.find((o) => o.dataset.order !== undefined && (was.get(o)?.parent ?? o.parentElement) === parent)
    const by = !other ? 1 : side === 1 ? way(other.dataset.order, el.dataset.order) : -way(el.dataset.order, other.dataset.order)
    const [x = '0px', y = '0px'] = from.trim().split(' ')
    return from.trim() && { translate: `calc(${x} * ${by}) calc(${y} * ${by})` }
  }

  // Everything is read before anything is changed, and what is leaving goes back in last, or the browser would have to work the page out again and again.
  const starts = come.map((el) => {
    const style = getComputedStyle(el)
    return [el, slide(el, style.getPropertyValue('--from'), gone.map(([o]) => o), el.parentElement!, 1), style.translate !== 'none'] as const
  })
  const ends = gone.map(([el, old]) => [el, old, slide(el, old.from, come, old.parent, -1)] as const)
  const here = [...tints].filter(([el]) => el.isConnected).map(faded)
  const stay = [...spots].flatMap(([el, is]) => {
    const old = was.get(el)
    if (!old || loose(el) || !(near(old, innerHeight) || near(is, innerHeight))) return []
    const outer = around(el)
    const [last, next] = outer && !loose(outer) ? [was.get(outer), spots.get(outer)] : []
    const { x, y } = shift(old, is, last && next && shift(last, next))
    const moves = Math.abs(x) > 0.5 || Math.abs(y) > 0.5
    // Where the edge comes in from further out, what it goes over is there until then, with room kept for the scrollbar that comes after.
    const wide = el.matches(EDGES) && (is.height < old.height || is.width < old.width) && !el.scrollTop && { overflow: 'visible', paddingRight: `calc(${getComputedStyle(el).paddingRight} + ${el.offsetWidth - el.clientWidth}px)` }
    // Adding to a place of its own is something only the processor can do, so that is kept for those that have one.
    return { el, is, old, x, y, moves, wide, composite: moves && getComputedStyle(el).translate !== 'none' ? 'add' as const : 'replace' as const }
  })
  const fitting = fitted.filter((el) => el.isConnected && fits(el))

  for (const { el, is, old, x, y, moves, wide, composite } of stay) {
    if (wide) play(el, [wide, wide])
    if (moves && el.matches(SIZES)) play(el, [{ zIndex: 1 }, { zIndex: 1 }]) // over the other days on its way
    if (moves && heirs.has(el) && el.matches(PICTURES)) play(el, [{ zIndex: 1 }, { zIndex: 1 }]) // over what it passes
    if (moves && heirs.has(el) && el.matches('.row, .tasks li')) play(el, [{ zIndex: 1, backgroundColor: 'transparent', borderRadius: '1rem' }, { backgroundColor: 'var(--plate)', offset: 0.3 }, { backgroundColor: 'var(--plate)', offset: 0.9 }, { zIndex: 1, backgroundColor: 'transparent', borderRadius: '1rem' }]) // or its words would run through those it passes
    const plate = moves && el.dataset.name && el.closest<HTMLElement>('.plate')
    const home = plate && (was.get(plate) ?? spots.get(plate))
    // Coming from another plate, it goes over the ones on its way, and is not cut off by its own list.
    if (home && (old.left + 1 < home.left || old.top + 1 < home.top || old.left > home.left + home.width || old.top > home.top + home.height)) {
      play(plate, [{ zIndex: 2 }, { zIndex: 2 }]) // also over one with something open in it
      const list = el.closest<HTMLElement>(LONG)
      if (list && list.scrollHeight <= list.clientHeight) play(list, [{ overflow: 'visible' }, { overflow: 'visible' }])
    }
    if (moves) play(el, [{ translate: `${x}px ${y}px` }, { translate: '0px' }], { composite })
    if (old.moving) play(el, [{ opacity: old.opacity, offset: 0 }])
    const [w, h] = [is.width - old.width, is.height - old.height]
    if (el.matches(PICTURES) && Math.abs(w) > 0.5) play(el, [{ scale: `${old.width / is.width} ${old.height / is.height}`, transformOrigin: '0 0' }, { scale: '1', transformOrigin: '0 0' }])
    if (el.matches(BOXES) && (Math.abs(w) > 0.5 || Math.abs(h) > 0.5)) play(el, [{ inset: `0px ${w}px ${h}px 0px` }, { inset: '0px' }], { pseudoElement: '::before' })
    if (el.matches(CUTS) && Math.abs(h) > 0.5) play(el, [h, 0].map((left) => ({ clipPath: `inset(0px 0px calc(${left}px - 0.5rem) round 2rem)` })))
    if (el.matches(EDGES) && (Math.abs(w) > 0.5 || Math.abs(h) > 0.5)) play(el, [cut([w, h]), cut([0, 0])])
    if (el.matches(FILLS) && Math.abs(h) > 0.5) play(el, [{ marginBottom: `${h}px`, offset: 0 }])
    if (el.matches(`${SIZES}, .new-when > *`) && (Math.abs(w) > 0.5 || Math.abs(h) > 0.5)) play(el, [{ width: `${old.width}px`, height: `${old.height}px`, offset: 0 }])
  }
  for (const [el, place, own] of starts) {
    play(el, [{ ...(!own && place), opacity: 0, offset: 0 }])
    if (el.matches(EDGES)) play(el, [cut(grown(el.parentElement!)), cut([0, 0])])
    if (el.matches(CORNER)) play(el, [{ translate: grown(el.parentElement!).map((by) => `${-by}px`).join(' ') }, { translate: '0px' }])
    if (own && place) play(el, [{ ...place, offset: 0 }], { composite: 'add' }) // from its own place, which may be half its width to the left
  }
  for (const [el, old] of gone) {
    el.inert = true
    // Or it would take the choice from the group that replaces it, and be found in place of the real one.
    for (const part of el.querySelectorAll('[name], [id]')) for (const what of ['name', 'id']) part.removeAttribute(what)
    Object.assign(el.style, { position: old.parent.closest(SCROLLERS) ? 'absolute' : 'fixed', margin: '0', padding: old.padding, inset: '0 auto auto 0', width: `${old.width + 0.02 /* it is rounded, and a line that just fits would break */}px`, height: `${old.height}px`, pointerEvents: 'none', viewTransitionName: 'none' })
    old.parent.prepend(el)
  }
  for (const [el, old, place] of ends) {
    const one = start(el, [{ ...(place && { translate: '0px' }), opacity: old.opacity }, { ...place, opacity: 0 }], LEAVE)
    leaving.set(el, one)
    if (el.matches(EDGES)) start(el, [cut([0, 0]), cut(grown(old.parent).map((by) => -by))], MOVE)
    if (el.matches(CORNER)) start(el, [{ translate: '0px' }, { translate: grown(old.parent).map((by) => `${by}px`).join(' ') }], MOVE)
    one.onfinish = () => {
      leaving.delete(el)
      el.remove()
    }
  }
  for (const el of fitting) if ([...running.keys(), ...leaving.keys()].some((one) => el.contains(one))) play(el, [{ overflow: 'visible' }, { overflow: 'visible' }])
  // Last, what is on its way out goes back to where it was on screen, as the pieces around it are now where they start from.
  const out = [...leaving.keys()].filter((el) => !outside(el))
  for (const el of out) el.style.inset = '0 auto auto 0'
  const at = out.map((el) => [el, el.getBoundingClientRect()] as const)
  for (const [el, { scroll }] of was) if (scroll && el.closest('[inert]')) el.scrollTop = scroll // forgotten when it was taken out
  for (const [el, { left, top }] of at) el.style.inset = `${was.get(el)!.top - top}px auto auto ${was.get(el)!.left - left}px`
  const back = [...tints].filter(([el]) => el.closest('[inert]')).map(faded)
  for (const [el, from] of [...here, ...back]) if (Object.keys(from).length) play(el, [{ ...from, offset: 0 }], { duration: 150, easing: 'ease-out' })
  tints.clear()
  // One frame ahead, or the first one would still look like nothing had happened.
  for (const one of begun) one.currentTime = 16
}

/**
 * Put this in a component, and whatever its changes add, take away or move does so smoothly. It shows nothing itself.
 * With `when`, it only looks at changes that also change that, so that typing or dragging does not have to wait for it.
 * With `within`, it only looks at what is in there, for something over a page that does not change along with it.
 */
export class Moves extends Component<{ when?: unknown; within?: RefObject<Element | null> }> {
  getSnapshotBeforeUpdate({ when: last }: { when?: unknown }) {
    const { when, within } = this.props
    if ((when !== undefined && when === last) || matchMedia('(prefers-reduced-motion: reduce)').matches) return null
    scrolled = scrollY
    const wanted = within?.current ?? null
    // Several of these can be in one change. If they look at different things, it is about the whole page.
    if (!before || (scope && scope !== wanted)) {
      scope = before ? null : wanted
      before = look()
    }
    return true
  }
  // The first one does the work for all.
  componentDidUpdate(_: unknown, __: unknown, looked: true | null) {
    if (looked && before) glide(before)
    if (looked) before = null
  }
  render() {
    return null
  }
}
