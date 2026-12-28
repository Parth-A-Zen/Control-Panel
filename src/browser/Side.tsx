import { Icon, PAGES, PageLink } from './pages.tsx'

/** The way around on wide screens. Narrow ones have only the Dock, which also holds Settings. */
export function Side({ page, behind }: { page: string; behind: number }) {
  return (
    <aside className="side">
      <nav aria-label="Pages">
        {PAGES.filter((p) => p.path !== '/settings').map((p) => (
          <PageLink key={p.path} href={p.path} data-alert={p.path === '/goals' && behind > 0} aria-current={p.path === page ? 'page' : undefined}><Icon path={p.icon} />{p.name}</PageLink>
        ))}
      </nav>
    </aside>
  )
}
