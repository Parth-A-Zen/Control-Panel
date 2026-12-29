import type { Item } from '../core/calendar.ts'
import { clockAt } from './format.ts'
import { Icon, PAGES } from './pages.tsx'

const FLAG = PAGES.find((p) => p.path === '/goals')!.icon

/** A bar is an event, a diamond a task, a flag a goal. */
export const Mark = ({ kind, done = false }: { kind: Item['kind']; done?: boolean }) =>
  kind === 'goal' ? <Icon path={FLAG} /> : <i className="mark" data-kind={kind} data-done={done} aria-hidden="true" />

export const keyOf = (item: Item) => `${item.kind}:${item.id}`

export const timeText = ({ start, end }: Pick<Item, 'start' | 'end'>) => (start ? clockAt(start) + (end && ` – ${clockAt(end)}`) : '')

export const spoken = (item: Item) =>
  [{ event: 'Event', task: 'Task', goal: 'Goal to reach' }[item.kind], item.title, timeText(item), item.done && 'done'].filter(Boolean).join(', ')
