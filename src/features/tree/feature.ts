import type { Feature } from '../../feature.ts'
import { GROWTHS, KINDS, LEAVES, ORIGINS, readSkills, treeOf, type SkillData, type TreeData } from './rules.ts'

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

/** Apart from the look, which refuses all the data when it is damaged. */
export const skills: Feature<SkillData> = {
  id: 'skills',
  data: {
    first: {},
    later: { skills: true },
    read: ({ skills }) => ({ skills: readSkills(skills) }),
    about: ({ skills = [] }) => {
      const all = [...treeOf(skills).standing.values()]
      return Object.entries(KINDS).flatMap(([kind, names]) => {
        const count = all.filter((s) => s.kind === kind).length
        return count ? `${count} ${names[+(count > 1)]}` : []
      }).join(', ')
    },
  },
}
