import { dateOf } from '../../../core/dates.ts'
import { format, formatter, sameYear } from '../../../ui/format.ts'
import { go } from '../../../ui/nav.tsx'
import type { Cal } from '../CalendarPage.tsx'
import { Timeline } from './Timeline.tsx'

/** From one day to another, in words. */
export function nameOf(from: string, to: string, today: string) {
  const short = { day: 'numeric', month: 'short' } as const
  // As a range, the browser adds both years when they differ, which is too long.
  if (!sameYear(from, to)) return `${format(from, short)} – ${format(to, short)}`
  return formatter({ ...short, ...(!sameYear(from, today) && { year: 'numeric' }) }).formatRange(dateOf(from), dateOf(to))
}

/** For planning: seven days side by side, using the whole width, to move things between. */
export function Week({ cal }: { cal: Cal }) {
  return (
    <Timeline
      cal={cal}
      days={cal.week}
      onDay={(d) => {
        cal.pick(d)
        go('/calendar/day')
      }}
    />
  )
}
