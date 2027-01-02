import type { Feature } from '../../feature.ts'

/** The scratch note, which is a widget. The panels are those of a page for today, which is gone. They stay in the data as they are, also for versions that still have it. */
type TodayData = { note: string; panels: { id: string; on: boolean; wide: boolean }[] }

const first: TodayData = {
  note: '',
  panels: [
    { id: 'tasks', on: true, wide: true },
    { id: 'calendar', on: true, wide: false },
    { id: 'note', on: false, wide: false },
    { id: 'week', on: false, wide: true },
  ],
}

export const today: Feature<TodayData> = {
  id: 'today',
  data: {
    first,
    read({ note, panels }) {
      if (typeof note !== 'string' || !Array.isArray(panels)) throw new Error('The note or the panels are damaged')
      // Panels come and go between versions: keep unknown ones for the version that knows them, append new ones.
      const kept = panels.filter((p, i, all) => typeof p?.id === 'string' && all.findIndex((q) => q?.id === p.id) === i)
      return { note, panels: [...kept, ...first.panels.filter((p) => !kept.some((k) => k.id === p.id))] }
    },
  },
}
