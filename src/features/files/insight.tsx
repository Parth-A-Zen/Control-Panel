import { countText, sizeText } from '../../ui/format.ts'
import type { Insight } from '../analytics/rules.ts'
import { Rows } from '../analytics/shared.tsx'
import { byKind, type Kind } from './rules.ts'

const NAMES: Record<Kind, string> = { image: 'Images', pdf: 'PDFs', text: 'Text', sound: 'Sound', video: 'Videos', other: 'Other' }
const LARGEST = 5

/** What takes up the space. Only what is there now is known, so earlier periods have nothing to show. */
export const filesInsight: Insight = {
  path: '/files',
  read: ({ files }, period, _, today) => {
    if (!files.length || period.until !== today) return null
    const kinds = byKind(files)
    const large = files.toSorted((a, b) => b.size - a.size).slice(0, LARGEST)
    return {
      charts: [
        <Rows key="kinds" name="Space used, today" rows={kinds.map((k) => ({ id: k.kind, name: NAMES[k.kind], note: countText(k.count), text: sizeText(k.size), part: k.size / (kinds[0].size || 1) }))} />,
        <Rows key="large" name="Largest files" rows={large.map((f) => ({ id: f.id, name: f.name, text: sizeText(f.size), part: f.size / (large[0].size || 1) }))} />,
      ],
    }
  },
}
