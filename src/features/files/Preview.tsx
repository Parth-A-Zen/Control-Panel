import { useEffect, useRef, useState } from 'react'
import { folder, read } from '../../storage/fileStore.ts'
import { storage } from '../../storage/sync.ts'
import { Icon, CLOSE } from '../../ui/icons.tsx'
import { kindOf, type Kind, type StoredFile } from './rules.ts'

export const SAVE = 'M12 4v11M7 10.500l5 5 5-5M5 20h14'
export const gone = (name: string) => {
  const { at, name: folder } = storage()
  return ['none', 'off'].includes(at) ? `“${name}” is gone from this browser’s storage.` : at === 'on' ? `“${name}” cannot be found in “${folder}”.` : `Reconnect “${folder}” to open “${name}”.`
}

const FADE = 250

/** A window over the page. It holds on to the last file until it has faded out. */
export function Preview({ file, close, save }: { file: StoredFile | null; close: () => void; save: (file: StoredFile) => void }) {
  const box = useRef<HTMLDialogElement>(null)
  const [last, setLast] = useState<StoredFile | null>(null)
  if (file && file !== last) setLast(file)
  useEffect(() => {
    if (file) {
      if (!box.current!.open) box.current!.showModal()
      return
    }
    box.current!.close()
    const timer = setTimeout(setLast, FADE, null)
    return () => clearTimeout(timer)
  }, [file])
  const kind = last ? kindOf(last.type) : 'other'
  return (
    <dialog
      ref={box}
      className="preview"
      data-kind={kind}
      aria-label={last?.name}
      onClose={close}
      onClick={(e) => e.target === e.currentTarget && close()}
      onKeyDown={(e) => e.stopPropagation()} // the number keys would change the page behind it
    >
      {last && (
        <>
          <header>
            <h2 title={last.name}>{last.name}</h2>
            <button className="quiet" aria-label="Download" title="Download" onClick={() => save(last)}><Icon path={SAVE} /></button>
            <button className="quiet" aria-label="Close" title="Close" autoFocus onClick={close}><Icon path={CLOSE} /></button>
          </header>
          <Contents key={last.id} file={last} kind={kind} />
        </>
      )}
    </dialog>
  )
}

/** How much of a long text is shown. */
const TEXT = 200_000

function Contents({ file, kind }: { file: StoredFile; kind: Kind }) {
  const [url, setUrl] = useState('')
  const [text, setText] = useState('')
  const [problem, setProblem] = useState('')
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let made = ''
    let here = true
    const start = async () => {
      const address = ['sound', 'video'].includes(kind) && folder.address?.(file.id)
      if (address) return setUrl(address)
      const blob = await read(file)
      const words = blob && kind === 'text' ? await blob.slice(0, TEXT).text() : ''
      const start = blob && kind === 'pdf' ? await blob.slice(0, 5).text() : '%PDF-'
      if (!here) return
      if (!blob) setProblem(gone(file.name))
      // A phone may have no way to show a PDF.
      else if (start !== '%PDF-' || (kind === 'pdf' && !navigator.pdfViewerEnabled)) setProblem('This one can only be downloaded.')
      else if (kind === 'text') {
        setText(words || 'Empty')
        setReady(true)
      } else setUrl((made = URL.createObjectURL(blob)))
    }
    void start()
    return () => {
      here = false
      URL.revokeObjectURL(made)
    }
  }, [])
  const failed = () => setProblem('This one can only be downloaded.')
  const shown = { 'data-shown': ready }

  if (problem) return <p className="preview-note" role="alert">{problem}</p>
  if (text) return <pre {...shown} tabIndex={0}>{text}{file.size > TEXT && '\n\n… Download it to read the rest.'}</pre>
  if (!url) return null
  return (
    kind === 'image' ? (
      <img src={url} alt={file.name} draggable={false} {...shown} onError={failed} onLoad={() => {
        // Without its address it cannot be opened in a tab of its own, where the scripts in an SVG would run.
        URL.revokeObjectURL(url)
        setReady(true)
      }} />
    )
    : kind === 'pdf' ? <iframe src={url} title={file.name} {...shown} onLoad={() => setReady(true)} />
    : kind === 'sound' ? <audio src={url} controls {...shown} onLoadedMetadata={() => setReady(true)} onError={failed} />
    : <video src={url} controls playsInline {...shown} onLoadedData={() => setReady(true)} onError={failed} />
  )
}
