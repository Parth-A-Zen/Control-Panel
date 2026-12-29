import type { Feature } from '../../feature.ts'
import { GROWTHS, LEAVES, ORIGINS, type TreeData } from './rules.ts'

const first: TreeData = { leaves: 'few', growth: 'quick', origin: 'bottom-left' }

export const tree: Feature<TreeData> = {
  id: 'tree',
  data: {
    first,
    read({ leaves = first.leaves, growth = first.growth, origin = first.origin }) {
      if (!LEAVES.includes(leaves) || !GROWTHS.includes(growth) || !ORIGINS.includes(origin)) throw new Error('The look of the tree is damaged')
      return { leaves, growth, origin }
    },
  },
}
