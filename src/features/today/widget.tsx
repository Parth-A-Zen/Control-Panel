import type { App, Widget } from '../home/widget.ts'
import { CalendarPanel, NotePanel, WeekPanel, type View } from './TodayPanels.tsx'

const view = ({ openDay, ...app }: App): View => ({ ...app, pick: openDay })

export const week: Widget = {
  id: 'week',
  name: 'Coming days',
  icon: 'M4 5h4v14H4zM10 5h4v14h-4zM16 5h4v14h-4z',
  sizes: [[4, 2], [2, 2]],
  first: true,
  draw: (app, { w }) => <WeekPanel {...view(app)} days={w === 4 ? 7 : 3} />,
}

export const month: Widget = {
  id: 'month',
  name: 'Month',
  icon: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  sizes: [[2, 3], [2, 1]],
  draw: (app, { h }) => <CalendarPanel {...view(app)} oneWeek={h === 1} />,
}

export const note: Widget = {
  id: 'note',
  name: 'Scratch note',
  icon: 'M5 4h14v11l-5 5H5zM14 20v-5h5',
  sizes: [[2, 2], [2, 3], [4, 2]],
  draw: (app) => <NotePanel {...view(app)} />,
}
