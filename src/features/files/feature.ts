import type { Feature } from '../../feature.ts'
import { isFile, isListed, settleItems, type FilesData } from './rules.ts'

export const files: Feature<FilesData> = {
  id: 'files',
  data: {
    first: { files: [], folders: [], trash: [] },
    read({ files = [], folders = [], trash = [] }) {
      const valid =
        Array.isArray(files) && files.every(isFile) &&
        Array.isArray(folders) && folders.every(isListed) &&
        Array.isArray(trash) && trash.every((id) => typeof id === 'string')
      if (!valid) throw new Error('The list of files is damaged')
      const listed = new Set([...files, ...folders].map((f) => f.id))
      return { ...settleItems(files, folders), trash: trash.filter((id) => !listed.has(id)) } // what is listed is never removed
    },
  },
}
