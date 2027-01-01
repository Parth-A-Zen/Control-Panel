import { useEffect, useRef, useState } from 'react'
import { Icon, FOLDER } from '../ui/icons.tsx'
import { Moves } from '../ui/moves.ts'
import { PageLink } from '../ui/nav.tsx'
import { HERE } from './disk.ts'
import { reconnect, useStorage, type Question } from './sync.ts'
import './storage.css'

/** On every page, when saving in the folder goes wrong. A folder that only waits for the browser's permission is told in Settings alone. A tool in a tab of its own has no settings to go to. */
export function StorageNotice({ alone = false }: { alone?: boolean }) {
  const { at, name, why } = useStorage()
  const [text, button] = {
    stuck: [`${why} Changes are kept in ${HERE}.`, 'Try again'],
    asking: [`The folder and ${HERE} have different data. Changes are only kept in ${HERE}.`, 'Choose'],
  }[at as string] ?? []
  return (
    <>
      <Moves when={text ?? ''} />
      {text && (
        <div className="problem storage-notice" role="status">
          {!alone && <PageLink href="/settings#storage" aria-label={`Storage settings, ${name}`}><Icon path={FOLDER} /></PageLink>}
          <span key={text} data-glide><b>{name}</b> {text}</span>
          <button onClick={() => void reconnect()}><span key={button} data-glide>{button}</span></button>
        </div>
      )}
    </>
  )
}

/** A short question over the page, or what is going on while everything is moved. It keeps its last words while it fades out. */
export function Ask() {
  const { question, busy } = useStorage()
  const box = useRef<HTMLDialogElement>(null)
  const [last, setLast] = useState<Partial<Question>>({})
  if (question && question !== last) setLast(question)
  else if (busy && !question && last.title !== busy) setLast({ title: busy })
  const open = !!question || !!busy
  /** The same while it counts. */
  const what = last.choices ? `asks ${last.title}` : 'busy'
  useEffect(() => {
    if (open) {
      box.current!.showModal()
      box.current!.querySelector<HTMLElement>('.quiet')?.focus() // showModal picks the first button, and Enter would then empty the trash
    } else box.current!.close()
  }, [open])
  return (
    <dialog
      ref={box}
      className="ask"
      aria-label={last.title}
      onCancel={(e) => {
        e.preventDefault()
        question?.done(null)
      }}
      onKeyDown={(e) => e.stopPropagation()} // the number keys would change the page behind it
    >
      <Moves when={what} />
      <h2 key={what} data-glide>{last.title}</h2>
      {last.text ? <p key={`${what} text`} data-glide>{last.text}</p> : <i className="ask-busy" data-glide aria-hidden="true" />}
      {last.choices && (
        <div key={`${what} choices`} data-glide>
          {last.choices.map((c) => (
            <button key={c.id} className={c.note && 'ask-pick'} onClick={() => question?.done(c.id)}>{c.name}{c.note && <small>{c.note}</small>}</button>
          ))}
          <button className="quiet" autoFocus onClick={() => question?.done(null)}>{last.choices.length ? 'Not now' : 'Close'}</button>
        </div>
      )}
    </dialog>
  )
}
