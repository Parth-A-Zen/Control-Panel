import { clockAt } from '../../../ui/format.ts'
import type { Item } from '../rules.ts'

/** A bar is an event, a diamond a task. */
export const Mark = ({ kind, done = false, colour }: { kind: Item['kind']; done?: boolean; colour?: string }) =>
  <i className="mark" data-kind={kind} data-colour={colour} data-done={done} aria-hidden="true" />

export const keyOf = (item: Item) => `${item.kind}:${item.id}`

export const timeText = ({ start, end }: Pick<Item, 'start' | 'end'>) => (start ? clockAt(start) + (end && ` – ${clockAt(end)}`) : '')

export const spoken = (item: Item) =>
  [{ event: 'Event', task: 'Task' }[item.kind], item.title, timeText(item), item.type?.name, item.done && 'done'].filter(Boolean).join(', ')
