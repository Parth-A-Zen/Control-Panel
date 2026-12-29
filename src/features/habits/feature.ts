import type { Feature } from '../../feature.ts'
import { isHabit, type HabitsData } from './rules.ts'

export const habits: Feature<HabitsData> = {
  id: 'habits',
  data: {
    first: { habits: [] },
    read({ habits = [] }) {
      if (!Array.isArray(habits) || !habits.every(isHabit)) throw new Error('The habits are damaged')
      return { habits }
    },
    about: ({ habits }) => `${habits.length} ${habits.length === 1 ? 'habit' : 'habits'}`,
  },
}
