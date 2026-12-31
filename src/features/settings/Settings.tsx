import { useEffect, useRef, type ReactNode } from 'react'
import { LAMPS, SPACINGS, THEMES, type State } from '../../core/state.ts'
import { StorageSettings } from '../../storage/StorageSettings.tsx'
import { Icon } from '../../ui/icons.tsx'
import { PAGES, PageLink } from '../../ui/nav.tsx'
import { PANELS, knownPanels, movePanel, type Panel } from '../today/rules.ts'
import { FIRST, GROWTHS, LEAVES, ORIGINS, addFirst, originAt } from '../tree/rules.ts'
import './settings.css'

/** Place and turn of each leaf in the small pictures. */
const MINI_LEAVES = [[62, 71, -80], [92, 56, 15], [40, 77, 25], [106, 46, -95], [78, 64, 20], [82, 62, -85]]

type Edit = (state: State) => State
type Props = { state: State; update: (change: Edit) => void; /** Offers undo. */ change: (what: string, change: Edit) => void }

const iconOf = (path: string) => PAGES.find((p) => p.path === path)!.icon

/** A new section is one more line here. Its id is what the address has after the #. */
const SECTIONS: { id: string; name: string; icon: string; Section: (props: Props) => ReactNode }[] = [
  { id: 'general', name: 'General', icon: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 4v16M12 8.500h7M12 12h8M12 15.500h7', Section: General },
  { id: 'today', name: 'Today', icon: iconOf('/today'), Section: Today },
  { id: 'tree', name: 'Tree', icon: iconOf('/tree'), Section: Tree },
  { id: 'storage', name: 'Storage', icon: 'M4 6.500c0-1.400 3.600-2.500 8-2.500s8 1.100 8 2.500-3.600 2.500-8 2.500-8-1.100-8-2.500zM4 6.500v11c0 1.400 3.600 2.500 8 2.500s8-1.100 8-2.500v-11', Section: StorageSettings },
]

/** One section at a time. App draws this again whenever the address changes, and its Moves slides the sections. */
export function Settings(props: Props) {
  const at = Math.max(0, SECTIONS.findIndex((s) => s.id === location.hash.slice(1)))
  const { id, name, Section } = SECTIONS[at]
  const nav = useRef<HTMLElement>(null)
  const pane = useRef<HTMLDivElement>(null)
  const held = pane.current?.contains(document.activeElement)
  // Going back can take away what had the focus. It then goes to the name of the section that is now open.
  useEffect(() => {
    if (held) nav.current!.querySelector<HTMLElement>('[aria-current]')!.focus({ preventScroll: true })
  }, [id])

  return (
    <main className="settings">
      <h1>Settings</h1>
      <nav ref={nav} className="plate" aria-label="Settings sections">
        <ul>
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <PageLink href={`/settings#${s.id}`} aria-current={s.id === id ? 'page' : undefined}><Icon path={s.icon} />{s.name}</PageLink>
            </li>
          ))}
        </ul>
      </nav>
      <div ref={pane} className="plate">
        <section key={id} data-order={at} aria-label={name}>
          <Section {...props} />
        </section>
      </div>
    </main>
  )
}

function General({ state, update }: Props) {
  return (
    <>
      <Choice name="Theme" options={THEMES} value={state.theme} onPick={(theme) => update((s) => ({ ...s, theme }))}>
        {(theme) => (
          <svg viewBox="0 0 160 90" style={{ colorScheme: theme === 'day' ? 'light' : 'dark' }}>
            <path className="mini-wall" d="M0 0h160v90H0z" />
            <circle className="moon-2" cx="122" cy="26" r="26" />
            <circle className="moon-1" cx="122" cy="26" r="14" />
            <path className="mini-back" d="M0 62l36-30 30 26 28-18 66 34v16H0z" />
            <path className="mini-front" d="M0 78l50-20 40 16 36-12 34 12v16H0z" />
          </svg>
        )}
      </Choice>
      <Choice name="Glow" options={LAMPS} value={state.lamp} onPick={(lamp) => update((s) => ({ ...s, lamp }))}>
        {(lamp) => <svg viewBox="0 0 160 90" data-lamp={lamp}><rect className="mini-low" x="56" y="24" width="48" height="48" rx="13" transform="rotate(45 80 48)" /><rect className="mini-lamp" x="56" y="18" width="48" height="48" rx="13" transform="rotate(45 80 42)" /></svg>}
      </Choice>
      <Choice name="Spacing" options={SPACINGS} value={state.spacing} onPick={(spacing) => update((s) => ({ ...s, spacing }))}>
        {(spacing) => {
          const gap = spacing === 'roomy' ? 14 : 5
          const [w, h] = [(120 - gap) / 2, (66 - gap) / 2]
          return <svg viewBox="0 0 160 90">{[0, 1, 2, 3].map((n) => <rect key={n} className="mini-block" x={20 + (n % 2) * (w + gap)} y={12 + (n >> 1) * (h + gap)} width={w} height={h} rx="7" />)}</svg>
        }}
      </Choice>
    </>
  )
}

function Today({ state, update }: Props) {
  const panels = knownPanels(state.panels)
  const change = (id: Panel['id'], part: Partial<Panel>) =>
    update((s) => ({ ...s, panels: s.panels.map((p) => (p.id === id ? { ...p, ...part } : p)) }))

  return (
    <fieldset>
      <legend>Panels on Today</legend>
      <ul className="panels">
        {panels.map((p, i) => (
          <li key={p.id}>
            <label>
              <input type="checkbox" checked={p.on} onChange={() => change(p.id, { on: !p.on })} />
              {PANELS[p.id]}
            </label>
            <button className="quiet" aria-pressed={p.wide} aria-label={`${PANELS[p.id]}, wide`} onClick={() => change(p.id, { wide: !p.wide })}>Wide</button>
            <button className="quiet" disabled={i === 0} aria-label={`Move ${PANELS[p.id]} up`} onClick={() => update((s) => movePanel(s, p.id, -1))}>↑</button>
            <button className="quiet" disabled={i === panels.length - 1} aria-label={`Move ${PANELS[p.id]} down`} onClick={() => update((s) => movePanel(s, p.id, 1))}>↓</button>
          </li>
        ))}
      </ul>
    </fieldset>
  )
}

function Tree({ state, update, change }: Props) {
  const { skills = FIRST } = state
  const missing = addFirst(skills).length - skills.length
  return (
    <>
      <fieldset>
        <legend>Default branches</legend>
        <button className={missing ? undefined : 'quiet'} aria-disabled={!missing} onClick={() => missing && change('Added the default branches', (s) => ({ ...s, skills: addFirst(s.skills ?? FIRST) }))}>
          {missing ? `Add ${missing} to your tree` : 'All on your tree'}
        </button>
      </fieldset>
      <Choice name="Leaves on the tree" options={LEAVES} value={state.leaves} onPick={(leaves) => update((s) => ({ ...s, leaves }))}>
        {(leaves) => (
          <svg viewBox="0 0 160 90">
            <path className="mini-branch" d="M20 80C60 74 100 56 132 22" />
            {MINI_LEAVES.slice(0, { none: 0, few: 2, many: 6 }[leaves]).map(([x, y, turn]) => <path key={x} className="mini-leaf" transform={`translate(${x} ${y}) rotate(${turn}) scale(0.5)`} d="M0 0C10 -17 32 -17 46 0C32 17 10 17 0 0Z" />)}
            <rect className="mini-lamp" x="122" y="12" width="20" height="20" rx="6" transform="rotate(45 132 22)" />
          </svg>
        )}
      </Choice>
      <Choice name="Where it grows from" compass options={ORIGINS} value={state.origin} onPick={(origin) => update((s) => ({ ...s, origin }))}>
        {(origin) => {
          const { x, y } = originAt(origin)
          const middle = Math.atan2(0.5 - y, 0.5 - x)
          return (
            <svg viewBox="0 0 160 90">
              {[-0.55, 0, 0.55].map((turn) => {
                const [a, b] = [x * 160 + Math.cos(middle + turn) * 58, y * 90 + Math.sin(middle + turn) * 58]
                return <g key={turn}><path className="mini-branch" d={`M${x * 160} ${y * 90}L${a} ${b}`} /><rect className="mini-lamp" x={a - 7} y={b - 7} width="14" height="14" rx="4" transform={`rotate(45 ${a} ${b})`} /></g>
              })}
            </svg>
          )
        }}
      </Choice>
      <Choice name="How it grows" options={GROWTHS} value={state.growth} onPick={(growth) => update((s) => ({ ...s, growth }))}>
        {(growth) => (
          <svg viewBox="0 0 160 90" data-growth={growth}>
            {['M10 88C24 60 30 40 34 14', 'M10 88C44 66 62 44 84 20', 'M10 88C60 78 96 64 128 44'].map((d) => <path key={d} className="mini-branch" pathLength={1} d={d} />)}
            {growth !== 'still' && <path className="mini-arrow" d={growth === 'quick' ? 'M118 66l9 8-9 8M132 66l9 8-9 8' : 'M132 66l9 8-9 8'} />}
          </svg>
        )}
      </Choice>
    </>
  )
}

/** Shows each option as a small picture of what it does. */
function Choice<T extends string>({ name, options, value, onPick, compass, children }: { name: string; compass?: boolean; options: readonly T[]; value: T; onPick: (value: T) => void; children: (option: T) => ReactNode }) {
  return (
    <fieldset>
      <legend>{name}</legend>
      <div className="choice" data-compass={compass}>
        {options.map((o) => (
          <label key={o} data-choice={name}>
            <input type="radio" name={name} checked={o === value} onChange={() => onPick(o)} />
            <span aria-hidden="true">{children(o)}</span>
            {o[0].toUpperCase() + o.slice(1).replace('-', ' ')}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
