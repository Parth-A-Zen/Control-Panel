import { Icon } from '../../ui/icons.tsx'
import { PageLink, VIEWS, type CalendarView } from '../../ui/nav.tsx'

/** The name of what is shown, the way around it, and the way to the other two pages. */
export function CalendarHead({ view, name, order, turn, now, add }: { view: CalendarView; name: string; order: string; turn: (step: number) => void; now: () => void; add: (from: HTMLElement) => void }) {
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
      <button className="cal-add" aria-label="Add" onClick={(e) => add(e.currentTarget)}><Icon path="M12 5v14M5 12h14" /></button>
    </header>
  )
}
