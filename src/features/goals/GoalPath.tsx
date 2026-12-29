import type { CSSProperties } from 'react'
import { Icon } from '../../ui/icons.tsx'
import { PageLink } from '../../ui/nav.tsx'
import { pace, paceText, type Goal } from './rules.ts'

const CHECK = 'M5 12.500l4.500 4.500L19 7.500'
const FLAG = 'M7 20V5h10l-2.500 3.500L17 12H7'

/** A goal as a level map: finished stops first, the next one lit, and a ghost where an even pace would be by now. */
export function Path({ goal, today, onToggle }: { goal: Goal; today: string; onToggle: (id: string) => void }) {
  const p = pace(goal, today)
  const stops = [...goal.milestones.filter((m) => m.done), ...goal.milestones.filter((m) => !m.done)]
  const next = stops.find((m) => !m.done)
  const percent = (n: number) => `${n * 100}%`

  return (
    <div className="path" data-state={p.state} style={{ '--n': Math.max(stops.length, 1) } as CSSProperties}>
      <div className="path-track">
        <i className="path-line" />
        <i className="path-done" style={{ width: percent(p.progress) }} />
        {p.state === 'behind' && <i className="path-gap" style={{ left: percent(p.progress), width: percent(p.time - p.progress) }} />}
        {p.state !== 'reached' && <i className="path-ghost" title="Where an even pace would be today" style={{ left: percent(p.time) }} />}
        <ol>
          {stops.map((m, i) => {
            const at = (i + 1) / stops.length
            return (
              <li key={m.id} style={{ left: percent(at), '--at': at } as CSSProperties}>
                <button aria-pressed={!!m.done} aria-label={m.title} data-next={m === next} onClick={() => onToggle(m.id)}>
                  <Icon path={CHECK} shown={!!m.done && i < stops.length - 1} />
                  <Icon path={FLAG} shown={i === stops.length - 1} />
                </button>
                <span className="path-name" aria-hidden="true">{m.title}</span>
              </li>
            )
          })}
          {!stops.length && (
            <li style={{ left: '100%', '--at': 1 } as CSSProperties}>
              <PageLink href="/goals" aria-label={`Add milestones to ${goal.title}`} data-next="true"><Icon path="M12 5v14M5 12h14" /></PageLink>
              <span className="path-name" aria-hidden="true">Add milestones</span>
            </li>
          )}
        </ol>
      </div>
      <span className="sr-only">{paceText(p)}</span>
    </div>
  )
}
