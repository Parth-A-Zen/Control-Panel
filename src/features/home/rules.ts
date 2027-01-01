/** Where widgets go on Home. Only their order and size are saved; places follow from those, so nothing can overlap or leave a gap that the next one fits in. */
export const COLUMNS = 4

/** Columns across, rows down. */
export type Size = readonly [w: number, h: number]
export type Item = { id: string; w: number; h: number }
export type Placed = Item & { x: number; y: number; across: number; down: number }
/** As it is saved. `phone` is the order in one column, once that was changed. */
export type Layout = { items: Item[]; phone?: string[] }
/** What has to be known of a widget here. The first of its sizes is the usual one. `first` ones are on Home from the start. */
export type Known = { id: string; sizes: readonly Size[]; first?: boolean }

const nearest = <T>(all: readonly T[], far: (one: T) => number) => all.reduce((best, one) => (far(one) < far(best) ? one : best))
export const sizeNear = (sizes: readonly Size[], w: number, h: number) => nearest(sizes, (s) => Math.hypot(s[0] - w, s[1] - h))

/** The next size that is wider or narrower, or higher or lower. */
export function sizeStep(sizes: readonly Size[], { w, h }: Item, dw: number, dh: number): Size | null {
  const those = sizes.filter((s) => (dw ? Math.sign(s[0] - w) === dw : Math.sign(s[1] - h) === dh))
  return those.length ? sizeNear(those, w, h) : null
}

const usual = ({ id, sizes: [[w, h]] }: Known): Item => ({ id, w, h })

/** The saved layout, repaired. Without one, or with one that makes no sense, it is the first. Widgets that only another version knows stay in it. */
export function layoutOf(saved: unknown, known: readonly Known[]): Layout {
  const { items, phone } = (saved ?? {}) as { items?: unknown; phone?: unknown }
  if (!Array.isArray(items) || !items.every((i) => typeof i?.id === 'string')) return { items: known.filter((k) => k.first).map(usual) }
  const once = (items as Item[]).filter((i, at) => items.findIndex((other) => other.id === i.id) === at)
  return {
    ...(saved as Layout),
    items: once.map((i) => {
      const widget = known.find((k) => k.id === i.id)
      if (!widget) return i
      const [w, h] = Number.isFinite(i.w) && Number.isFinite(i.h) ? sizeNear(widget.sizes, i.w, i.h) : widget.sizes[0]
      return { ...i, w, h }
    }),
    phone: Array.isArray(phone) ? phone.filter((id) => typeof id === 'string') : undefined,
  }
}

/** Gives each, in turn, the first place from the top where it fits. In one column each takes one row. */
export function pack(items: readonly Item[], columns: number): Placed[] {
  const taken = new Set<number>()
  return items.map((item) => {
    const across = Math.min(item.w, columns)
    const down = columns === 1 ? 1 : item.h
    for (let at = 0; ; at++) {
      const [x, y] = [at % columns, Math.floor(at / columns)]
      if (x + across > columns) continue
      const cells = Array.from({ length: across * down }, (_, i) => at + (i % across) + Math.floor(i / across) * columns)
      if (cells.some((c) => taken.has(c))) continue
      for (const c of cells) taken.add(c)
      return { ...item, x, y, across, down }
    }
  })
}

/** From the top, and from left to right. */
export const reading = (placed: Placed[]) => placed.toSorted((a, b) => a.y - b.y || a.x - b.x)

/** The widgets that can be shown, in the order they are placed in. */
export function shownOf(layout: Layout, known: readonly Known[], columns: number): Item[] {
  const items = layout.items.filter((i) => known.some((k) => k.id === i.id))
  if (columns > 1) return items
  const ids = [...new Set([...(layout.phone ?? []), ...reading(pack(items, COLUMNS)).map((i) => i.id)])]
  return ids.flatMap((id) => items.find((i) => i.id === id) ?? [])
}

/** Puts one before another, or last. */
export function moveTo<T extends { id: string }>(all: readonly T[], id: string, before: string | null): T[] {
  const one = all.find((i) => i.id === id)
  if (!one || before === id) return [...all]
  const rest = all.filter((i) => i !== one)
  const at = rest.findIndex((i) => i.id === before)
  return rest.toSpliced(at < 0 ? rest.length : at, 0, one)
}
export const nextTo = (items: readonly Item[], id: string) => items[items.findIndex((i) => i.id === id) + 1]?.id ?? null

/** Every place one can go, with how far that is from `x`, `y`. Of two as near, the one that moves the fewest others is nearer. */
function places(items: readonly Item[], id: string, x: number, y: number, columns: number) {
  const now = new Map(pack(items, columns).map((p) => [p.id, p]))
  const rest = items.filter((i) => i.id !== id)
  return [...rest.map((i) => i.id), null].map((before) => {
    const placed = pack(moveTo(items, id, before), columns)
    const at = placed.find((p) => p.id === id)!
    const stirred = placed.filter((p) => p.id !== id && (p.x !== now.get(p.id)!.x || p.y !== now.get(p.id)!.y)).length
    return { before, at, far: Math.hypot(at.x - x, at.y - y) + stirred / 100 }
  })
}

/** What a held widget would dock before, or null for last. `x` and `y` need not be whole. It stays where it is until another place is clearly nearer. */
export function dock(items: readonly Item[], id: string, x: number, y: number, columns: number): string | null {
  const now = nextTo(items, id)
  return nearest(places(items, id, x, y, columns), (p) => p.far - (p.before === now ? 0.2 : 0)).before
}

/** One step to a side. Gives back what it is then before, or undefined if there is nowhere to go. */
export function step(items: readonly Item[], id: string, dx: number, dy: number, columns: number): string | null | undefined {
  const now = pack(items, columns).find((p) => p.id === id)!
  const those = places(items, id, now.x + dx, now.y + dy, columns).filter(({ at }) => (dx ? at.y === now.y && Math.sign(at.x - now.x) === dx : Math.sign(at.y - now.y) === dy))
  return those.length ? nearest(those, (p) => p.far).before : undefined
}

/** Whether two have the same widgets, in the same order and sizes. */
export const same = (a: readonly Item[], b: readonly Item[]) => a.length === b.length && a.every((i, at) => i.id === b[at].id && i.w === b[at].w && i.h === b[at].h)

export const sized = (items: readonly Item[], id: string, [w, h]: Size): Item[] => items.map((i) => (i.id === id ? { ...i, w, h } : i))
/** With another size it stays as near to its place as it can. Gives back what it is then before. */
export function resize(items: readonly Item[], id: string, size: Size, columns: number): string | null {
  const { x, y } = pack(items, columns).find((p) => p.id === id)!
  return dock(sized(items, id, size), id, x, y, columns)
}

// What is saved. Each works on any layout, also one that another tab has just changed.
export function moveWidget(layout: Layout, known: readonly Known[], id: string, before: string | null, columns: number): Layout {
  if (columns > 1) return { ...layout, items: moveTo(layout.items, id, before) }
  return { ...layout, phone: moveTo(shownOf(layout, known, columns), id, before).map((i) => i.id) }
}
export const resizeWidget = (layout: Layout, id: string, size: Size, before: string | null): Layout => ({ ...layout, items: moveTo(sized(layout.items, id, size), id, before) })
export const addWidget = (layout: Layout, widget: Known): Layout => (layout.items.some((i) => i.id === widget.id) ? layout : { ...layout, items: [...layout.items, usual(widget)] })
export const removeWidget = (layout: Layout, id: string): Layout => ({ ...layout, items: layout.items.filter((i) => i.id !== id), phone: layout.phone?.filter((p) => p !== id) })
