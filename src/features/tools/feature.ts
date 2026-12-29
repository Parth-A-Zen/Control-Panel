import type { Feature } from '../../feature.ts'
import { isTool, settlePins, type ToolsData } from './rules.ts'

export const tools: Feature<ToolsData> = {
  id: 'tools',
  data: {
    first: { tools: [], pinned: [] },
    read({ tools = [], pinned = [] }) {
      if (!Array.isArray(tools) || !tools.every(isTool) || !Array.isArray(pinned)) throw new Error('The tools are damaged')
      return { tools, pinned: settlePins(pinned) }
    },
  },
}
