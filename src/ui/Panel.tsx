import { useEffect, useRef, type ReactNode } from 'react'
import { calm } from './moves.ts'

/** A few controls under what opened them. Leaving saves and closes it, Escape only closes it. */
export function Panel({ label, close, leave = close, children }: { label: string; close: () => void; leave?: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const leaving = useRef(leave)
  leaving.current = leave
  const opener = () => box.current?.parentElement?.querySelector<HTMLElement>(':is(.row-end, .left-acts, .several-acts > span) > [aria-expanded=true], .book-more, .tile-more, .type-more, .cal-types')
  useEffect(() => {
    box.current!.querySelector<HTMLElement>('button, input')!.focus({ preventScroll: true })
    box.current!.scrollIntoView({ block: 'nearest', behavior: calm() ? 'instant' : 'smooth' })
    const onDown = (e: Event) => {
      const target = e.target as Node
      if (!box.current?.contains(target) && !opener()?.contains(target)) leaving.current()
    }
    addEventListener('pointerdown', onDown)
    return () => removeEventListener('pointerdown', onDown)
  }, [])
  return (
    <div
      ref={box}
      className="panel"
      role="group"
      aria-label={label}
      onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && !opener()?.contains(e.relatedTarget) && leave()}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        opener()?.focus()
        close()
      }}
    >
      {children}
    </div>
  )
}
