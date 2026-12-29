import { useLayoutEffect, useRef } from 'react'
import type { Task } from '../../tasks/rules.ts'
import type { EventType } from '../rules.ts'
import { EntryForm, type Values } from './EntryForm.tsx'

/** What the card is about, and where on the screen that is. Without an `id` it is new. */
export type Card = { id: string | null; values: Values; at: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'> }

type Props = {
  card: Card
  task?: Task
  types: EventType[]
  usual: EventType
  setValues: (values: Values) => void
  close: () => void
  save: () => void
  /** `valid` is whether what was typed can be kept too. */
  toggle: (valid: boolean) => void
  remove: () => void
}

/** A small card beside what it is about. Clicking away keeps what was typed; Escape drops it. */
export function ItemCard({ card, task, types, usual, setValues, close, save, toggle, remove }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useRef<HTMLInputElement>(null)
  const { at, id, values } = card

  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal() // gives the focus back to where it was once closed
    ;(id ? el : title.current!).focus()
    const { offsetWidth: w, offsetHeight: h } = el
    const x = at.right + 12 + w < innerWidth ? at.right + 12 : at.left - 12 - w > 0 ? at.left - 12 - w : Math.max(12, Math.min(at.right - w - 24, innerWidth - w - 12))
    el.style.left = `${x}px`
    el.style.top = `${Math.max(12, Math.min(at.top, innerHeight - h - 24))}px`
    return () => {
      el.close()
      // Moved to another day, so what had the focus is gone.
      setTimeout(() => {
        if (document.activeElement === document.body) document.querySelector<HTMLElement>(`[data-item="${values.kind}:${id}"]:not([inert] *)`)?.focus()
      })
    }
  }, [])

  const finish = (act: () => void) => {
    act()
    close()
  }

  return (
    <dialog
      ref={dialog}
      className="card"
      tabIndex={-1}
      aria-label={id ? values.title : 'Add to calendar'}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onPointerDown={(e) => {
        e.stopPropagation()
        if (e.target !== e.currentTarget) return
        const form = e.currentTarget.querySelector('form')!
        finish(() => values.title.trim() && form.checkValidity() && save())
      }}
    >
      <EntryForm values={values} onChange={setValues} onSubmit={() => finish(save)} adding={!id} types={types} usual={usual} withDay titleInput={title}>
        {id && (
          <>
            {task && <button type="button" className="quiet" onClick={(e) => finish(() => toggle(e.currentTarget.form!.checkValidity()))}>{task.done ? 'Reopen' : 'Finish'}</button>}
            <button type="button" className="quiet" onClick={() => finish(remove)}>Delete</button>
          </>
        )}
      </EntryForm>
    </dialog>
  )
}
