import type { ReactNode } from 'react'
import { Icon } from '../../ui/icons.tsx'
import { PageLink, VIEWS, type CalendarView } from '../../ui/nav.tsx'

/** The name of what is shown, the way around it, and the way to the other two pages. */
export function CalendarHead({ view, name, order, turn, now, add, fold, children }: { view: CalendarView; name: string; order: string; turn: (step: number) => void; now: () => void; add: (from: HTMLElement) => void; /** The button for what is not beside the page, which is in `children` once open. */ fold: { name: string; open: boolean; set: (open: boolean) => void } | null; children: ReactNode }) {
  return (
    <header>
      <h1 aria-live="polite"><span key={name} data-order={order}>{name}</span></h1>
      <div className="turn">
        <button className="quiet" aria-label={`Previous ${view}`} onClick={() => turn(-1)}><Icon path="M14.500 6l-6 6 6 6" /></button>
        <button className="quiet" onClick={now}>Today</button>
        <button className="quiet" aria-label={`Next ${view}`} onClick={() => turn(1)}><Icon path="M9.500 6l6 6-6 6" /></button>
      </div>
      <nav className="segments" aria-label="Calendar">
        {VIEWS.map((v) => <PageLink key={v} href={`/calendar/${v}`} aria-current={v === view ? 'page' : undefined}>{v[0].toUpperCase() + v.slice(1)}</PageLink>)}
      </nav>
      {fold && <div className="cal-fold" data-glide>
        <button className="cal-types" aria-label={fold.name} title={fold.name} aria-expanded={fold.open} onClick={() => fold.set(!fold.open)}><Icon path="M5 7h.01M5 12h.01M5 17h.01M10 7h9M10 12h9M10 17h9" /></button>
        {children}
      </div>}
      <button className="cal-add" data-glide aria-label="Add" onClick={(e) => add(e.currentTarget)}><Icon path="M12 5v14M5 12h14" /></button>
    </header>
  )
}
