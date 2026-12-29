import type { ReactNode } from 'react'
import { Panel } from './Panel.tsx'
import { Icon, MORE } from './icons.tsx'
import './tileMenu.css'

/** Here and not in icons.tsx, as importing them loads tileMenu.css, which has to come before the styles of the features. */
export const PEN = 'M4 20l1-4.500L16 4.500 19.500 8 8.500 19z'
export const BIN = 'M5 7h14M10 4h4M7 7l1 13h8l1-13'

/** What else can be done with a tile. It goes last in an element with the class `tile`. */
export function TileMenu({ name, open, setOpen, children }: { name: string; open: boolean; setOpen: (open: boolean) => void; children: ReactNode }) {
  return (
    <>
      <button className="quiet tile-more" aria-label={`More for ${name}`} aria-expanded={open} onClick={() => setOpen(!open)}><Icon path={MORE} /></button>
      {open && <Panel label={`More for ${name}`} close={() => setOpen(false)}>{children}</Panel>}
    </>
  )
}
