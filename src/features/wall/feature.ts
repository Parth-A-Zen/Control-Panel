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
    about: ({ wall }) => (wall?.length ? `${wall.length} ${wall.length === 1 ? 'poster' : 'posters'}` : ''),
  },
}
