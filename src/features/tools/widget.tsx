import { Icon, MORE } from '../../ui/icons.tsx'
import { PageLink } from '../../ui/nav.tsx'
import type { Widget } from '../home/widget.ts'
import { PICTURES, initial } from './Tools.tsx'
import { levelsOf, type OwnTool } from './rules.ts'

export const tools: Widget = {
  id: 'tools',
  name: 'Pinned tools',
  icon: 'M9 4h6M10 4v5l-3.500 4h11L14 9V4M12 13v7',
  sizes: [[2, 2], [2, 1], [4, 2]],
  draw: ({ state }, { w, h }) => {
    const { pinned } = levelsOf(state)
    const room = w === 4 ? 7 : h === 1 ? 4 : 3
    // The last place leads to the others when there are too many.
    const shown = pinned.length > room ? pinned.slice(0, room - 1) : pinned
    return (
      <>
        {h > 1 && <h2><PageLink href="/tools">Tools</PageLink></h2>}
        {pinned.length ? (
          <ul className="tiles pinned" data-small={h === 1}>
            {shown.map((t) => (
              <li key={t.id}>
                <a href={'url' in t ? t.url : `/tools/${t.id}`} target="_blank" rel="noreferrer" title={t.name} aria-label={`${t.name}, opens a new tab`} data-own={!('url' in t)}>
                  {'url' in t ? initial(t.name) : PICTURES[t.id as OwnTool['id']]}
                </a>
                {h > 1 && <span aria-hidden="true">{t.name}</span>}
              </li>
            ))}
            {pinned.length > shown.length && <li><PageLink className="tile-add" href="/tools" aria-label="All tools"><Icon path={MORE} /></PageLink>{h > 1 && <span aria-hidden="true">{pinned.length - shown.length} more</span>}</li>}
          </ul>
        ) : <PageLink className="widget-empty" href="/tools">Pin a tool</PageLink>}
      </>
    )
  },
}
