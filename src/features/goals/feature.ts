import type { Feature } from '../../feature.ts'
import { isGoal, type GoalsData } from './rules.ts'

export const goals: Feature<GoalsData> = {
  id: 'goals',
  data: {
    first: { goals: [] },
    read(saved) {
      const goals = saved.goals ?? [] // added after the first version
      if (!Array.isArray(goals) || !goals.every(isGoal)) throw new Error('The goals are damaged')
      return { goals }
    },
    about: ({ goals }) => `${goals.length} ${goals.length === 1 ? 'goal' : 'goals'}`,
  },
}
