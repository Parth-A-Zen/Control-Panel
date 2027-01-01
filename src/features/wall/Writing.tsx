import { useEffect, useRef } from 'react'
import { fit, type Poster } from './rules.ts'

/** There while nothing is written yet. */
const HINT = 'Write here'
const MOST = 500

/** How much room a text takes, in the size of its letters. */
function measure(text: string, font: string, first = (_: string) => {}) {
  const probe = document.createElement('span')
  probe.className = 'wall-letters wall-probe'
  probe.dataset.font = font
  probe.textContent = text
  document.body.append(probe)
  first(getComputedStyle(probe).font)
  const { width, height } = probe.getBoundingClientRect()
  probe.remove()
  return { em: width / 100, shape: height / width }
}
/** The same text in another font, once that is here to be measured. */
export async function inFont(p: Poster, font: string): Promise<Poster> {
  let load: Promise<unknown> | null = null
  measure(p.text!, font, (style) => (load = document.fonts.load(style, p.text)))
  await Promise.resolve(load).catch(() => {}) // without it, another font shows and is what there is to measure
  return { ...fit(p, measure(p.text!.trim() || HINT, font)), font }
}

/** Writes on the wall itself. `lay` shows how large it gets, and `done` comes once: after Escape or when anything else is chosen. `here` says that the focus should stay on it. */
export function Writing({ p, lay, done }: { p: Poster; lay: (next: Poster) => void; done: (next: Poster, here: boolean) => void }) {
  const field = useRef<HTMLTextAreaElement>(null)
  const finish = useRef((_: boolean) => {})
  useEffect(() => {
    const el = field.current!
    let next = p
    let open = true
    const look = () => {
      const text = el.value.trim()
      lay((next = { ...fit(p, measure(text || HINT, p.font!)), text }))
    }
    finish.current = (here) => {
      if (!open) return
      open = false
      done(next, here)
    }
    const quit = new AbortController()
    const { signal } = quit
    el.addEventListener('input', look, { signal })
    document.fonts.addEventListener('loadingdone', look, { signal })
    addEventListener('beforeunload', () => finish.current(false), { signal }) // at pagehide the data is saved for the last time, which may come first
    look()
    el.focus({ preventScroll: true })
    el.setSelectionRange(el.value.length, el.value.length)
    return () => {
      quit.abort()
      if (next.text !== p.text) finish.current(false) // the page was left some other way
    }
  }, [])
  return (
    <textarea
      ref={field}
      id={`poster-${p.id}`}
      className="wall-letters"
      data-font={p.font}
      aria-label="Text"
      placeholder={HINT}
      defaultValue={p.text}
      maxLength={MOST}
      rows={1}
      spellCheck={false}
      onBlur={(e) => document.activeElement === e.currentTarget || finish.current(false)} // it still has it when only the window lost it
      onKeyDown={(e) => {
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) finish.current(true)
      }}
    />
  )
}
