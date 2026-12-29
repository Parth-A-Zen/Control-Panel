import type { Feature } from '../../feature.ts'
import { isEvent, type CalendarData } from './rules.ts'

export const calendar: Feature<CalendarData> = {
  id: 'calendar',
  data: {
    first: { events: [] },
    read({ events = [] }) {
      if (!Array.isArray(events) || !events.every(isEvent)) throw new Error('The events are damaged')
      return { events }
    },
  },
}
