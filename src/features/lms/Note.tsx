import { useLayoutEffect, useRef, type Ref } from 'react'
import { momentText, momentsIn, noteMoment } from './links.ts'

export type NoteBox = {
  /** Writes a moment where the cursor is. */
  add: (at: number) => void
}

/**
 * The note of a lecture, saved as it is typed. The same text lies over the field, unseen but for the moments, so that those can be pressed while the rest is written in.
 * It also makes the field as high as what is in it.
 */
export function Note({ text, order, write, jump, box }: { text: string; order: number; write: (text: string) => void; jump?: (at: number) => void; box: Ref<NoteBox> }) {
  const field = useRef<HTMLTextAreaElement>(null)
  /** Where the cursor goes once the text is there. Before the field was ever in use, it counts as being at the end. */
  const cursor = useRef<number>(null)
  const used = useRef(false)
  useLayoutEffect(() => {
    if (cursor.current === null) return
    field.current!.focus({ preventScroll: true }) // the video stays in view
    field.current!.setSelectionRange(cursor.current, cursor.current)
    cursor.current = null
  })
  const add = (at: number) => {
    const made = noteMoment(text, used.current ? field.current!.selectionEnd : text.length, at)
    cursor.current = made.cursor
    write(made.note)
  }
  useLayoutEffect(() => {
    if (typeof box === 'function') box({ add })
    else if (box) box.current = { add }
  })
  return (
    <div className="note lms-note" data-order={order}>
      <textarea ref={field} id="at-note" value={text} placeholder="Notes" aria-label="Notes" onFocus={() => (used.current = true)} onChange={(e) => write(e.target.value)} />
      <div>
        {momentsIn(text).map((part, i) => (part.at === undefined || !jump ? <span key={i} aria-hidden="true">{part.text}</span> : (
          <span
            key={i}
            className="lms-moment"
            role="button"
            tabIndex={0}
            aria-label={`Play from ${momentText(part.at)}`}
            onClick={() => jump(part.at!)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return
              e.preventDefault()
              jump(part.at!)
            }}
          >{part.text}</span>
        )))}
        {/* A line that has only just begun counts too. */}
        {'\u200b'}
      </div>
    </div>
  )
}
