import { Icon } from '../ui/icons.tsx'
import { PAGES, PageLink } from '../ui/nav.tsx'

const LEARNING = ['/lms', '/tree']

/** The way around on wide screens. Narrow ones have only the Dock, which also holds Settings. Calendar opens from the clock. */
export function Side({ page, behind }: { page: string; behind: number }) {
  const link = (p: (typeof PAGES)[number]) => (
    <PageLink key={p.path} href={p.path} data-alert={p.path === '/goals' && behind > 0} aria-current={p.path === page ? 'page' : undefined}><Icon path={p.icon} />{p.name}</PageLink>
  )
  return (
    <aside className="side">
      <nav aria-label="Pages">
        {PAGES.filter((p) => !['/calendar', '/settings', ...LEARNING].includes(p.path)).map(link)}
        <div className="side-foot" role="group" aria-label="Learning">{PAGES.filter((p) => LEARNING.includes(p.path)).map(link)}</div>
      </nav>
    </aside>
  )
}
