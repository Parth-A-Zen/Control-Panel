import type { Feature } from '../../feature.ts'
import { readGone, readPosters, type WallData } from './rules.ts'

export const wall: Feature<WallData> = {
  id: 'wall',
  data: {
    first: {},
    later: { wall: true, wallGone: true },
    read: (saved) => ({
      ...('wall' in saved && { wall: readPosters(saved.wall) }),
      ...('wallGone' in saved && { wallGone: readGone(saved.wallGone) }),
    }),
    about: ({ wall = [] }) => {
      const texts = wall.filter((p) => p.text !== undefined).length
      const some = (n: number, what: string) => (n ? [`${n} ${what}${n === 1 ? '' : 's'}`] : [])
      return [...some(wall.length - texts, 'poster'), ...some(texts, 'text')].join(', ')
    },
  },
}
