import { useImperativeHandle, useMemo, useRef, useState, type FormEvent, type Ref } from 'react'
import { dayKey } from '../../core/dates.ts'
import type { State } from '../../core/state.ts'
import { clockAt } from '../../ui/format.ts'
import { CLOSE, Icon } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { BELL, BOLT, BOOK, CLOCK, DAY, REPEAT, STAR, dayText, remindersText, repeatText } from './TaskParts.tsx'
import { readCapture, type Captured, type Kind } from './capture.ts'
import { askForNotices } from './notify.ts'
import { addTask, lengthText, remindsOf } from './rules.ts'
import './capture.css'

/** What a piece is understood as. A day that nobody said is told with what it follows from. */
function meaning(kind: Kind, { pieces, day, time, area, length, repeat, book, ...task }: Captured, books: State['books'], today: string): [icon: string, text: string] {
  const said = (kind: Kind) => pieces.some((p) => p.kind === kind)
  const on = day && dayText(day, today)
  if (kind === 'day') return [DAY, on]
  if (kind === 'time') return [CLOCK, said('day') ? clockAt(time) : `${on}, ${clockAt(time)}`]
  if (kind === 'repeat') return [REPEAT, repeatText(repeat!) + (said('day') || said('time') ? '' : `, from ${on}`)]
  if (kind === 'length') return [CLOCK, lengthText(length!)]
  if (kind === 'remind') return [BELL, remindersText(remindsOf(task))]
  if (kind === 'book') return [BOOK, books.find((b) => b.id === book)!.name]
  return area === 'now' ? [BOLT, 'Important and urgent'] : [STAR, 'Important']
}

/** One field over any page, for a thought that should not get lost. It is always there, unseen, and opens by itself, so that nothing else has to be drawn for it. */
export function Capture({ books, now, update, ref }: Pick<State, 'books'> & {
  now: Date
  update: (change: (state: State) => State) => void
  /** Opens it, for an hour of today if one is given. */
  ref: Ref<(at?: string) => void>
}) {
  const box = useRef<HTMLDialogElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [at, setAt] = useState('')
  /** Words that were turned back into text. They stay that for as long as they are there. */
  const [plain, setPlain] = useState<string[]>([])
  const [said, setSaid] = useState('')
  const today = dayKey(now)
  const task = useMemo(() => readCapture(text, now, books, plain, at), [text, now, books, plain, at])
  const found = task.pieces.map(({ kind, words }) => ({ kind, words, meant: meaning(kind, task, books, today) }))

  // The browser closes it with Escape, and gives the focus back.
  useImperativeHandle(ref, () => (at = '') => {
    if (box.current!.open) return
    setAt(at)
    setSaid('')
    box.current!.showModal()
    field.current!.select() // what was left here is still there, and typing replaces it
  }, [])

  const type = (text: string) => {
    setText(text)
    setSaid('')
    const words = text.replace(/\s+/g, ' ').toLowerCase()
    setPlain((plain) => (plain.every((p) => words.includes(p)) ? plain : plain.filter((p) => words.includes(p))))
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!task.title) return
    const { pieces, book, ...rest } = task
    const id = crypto.randomUUID()
    if (rest.remind !== undefined) askForNotices(() => {})
    // On top, so that the last one is the first to be seen in the Inbox.
    update((s) => addTask(s, { ...rest, id, book: (s.books.find((b) => b.id === book) ?? s.books[0]).id }, s.tasks[0]?.id))
    type('')
    setAt('')
    setSaid(`Saved “${rest.title}” ${rest.day ? `for ${dayText(rest.day, today)}` : 'in the Inbox'}`)
  }

  return (
    <dialog
      ref={box}
      className="ask capture"
      aria-label="New task"
      onPointerDown={(e) => {
        const { left, right, top, bottom } = box.current!.getBoundingClientRect()
        if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom) box.current!.close()
      }}
      onKeyDown={(e) => e.stopPropagation()} // the number keys would change the page behind it
    >
      <Moves within={box} when={`${found.map((f) => f.meant[1])} ${said} ${!text}`} />
      <form onSubmit={submit}>
        <input ref={field} value={text} onChange={(e) => type(e.target.value)} maxLength={200} autoComplete="off" enterKeyHint="done" placeholder="What needs doing?" aria-label="New task" />
      </form>
      <div className="capture-found">
        {found.map(({ kind, words, meant: [icon, name] }) => (
          <button
            key={kind}
            data-glide
            aria-label={words ? `${name}. Keep “${words}” as text` : `${name}. Remove`}
            title={words ? `Keep “${words}” as text` : 'Remove'}
            onClick={() => {
              if (words) setPlain([...plain, words.trim().replace(/\s+/g, ' ').toLowerCase()])
              else setAt('')
              field.current!.focus()
            }}
          >
            <Icon path={icon} /><span key={name} data-glide>{name}</span><i data-glide><Icon path={CLOSE} /></i>
          </button>
        ))}
        {!found.length && !said && <p key={text ? 'enter' : 'hint'} data-glide>{text ? 'Enter saves it' : 'Such as “Pay rent tomorrow 5pm 15m”'}</p>}
        {said && <p key={said} data-glide>{said}</p>}
      </div>
      <p className="sr-only" role="status">{said || found.map((f) => f.meant[1]).join(', ')}</p>
    </dialog>
  )
}
