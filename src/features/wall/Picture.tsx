import { useEffect, useRef, useState } from 'react'
import { readOwn } from '../../storage/ownFiles.ts'
import { storage } from '../../storage/sync.ts'
import { Icon, CLOSE } from '../../ui/icons.tsx'
import { asPicture, pictureOf } from './pictures.ts'
import { titleOf, type Poster } from './rules.ts'

const whyGone = () => (['locked', 'stuck'].includes(storage().at) ? `“${storage().name}” is not connected` : 'Picture not found')
/** It takes a moment until the folder is open, and a picture that is only late should not seem gone. */
const LATE = 1500

/** The picture on a poster, only there while it is near the screen, as it takes about 8 MB. `again` changes when it is worth another look. */
export function Picture({ id, file, again, loaded }: { id: string; file: string; again: string; loaded: (shape: number) => void }) {
  const image = useRef<HTMLImageElement>(null)
  const [shown, setShown] = useState(false)
  const [gone, setGone] = useState('')
  const look = useRef(() => {})
  useEffect(() => {
    const img = image.current!
    let [near, version, timer] = [false, '', 0]
    look.current = async () => {
      if (!near) return
      const found = await pictureOf(file, () => near).catch(() => null)
      if (!near) return
      clearTimeout(timer)
      if (!found) {
        timer = window.setTimeout(() => {
          setGone(whyGone())
          drop()
        }, LATE)
        return
      }
      setGone('')
      if (found.version === version) return
      version = found.version
      URL.revokeObjectURL(img.src)
      img.src = URL.createObjectURL(found.picture)
    }
    const drop = () => {
      version = ''
      URL.revokeObjectURL(img.src)
      img.removeAttribute('src')
      setShown(false)
    }
    const watch = new IntersectionObserver((seen) => {
      near = seen.at(-1)!.isIntersecting
      if (near) return look.current()
      clearTimeout(timer)
      drop()
    }, { rootMargin: '50%', scrollMargin: '50%' })
    watch.observe(img)
    return () => {
      near = false
      clearTimeout(timer)
      watch.disconnect()
      URL.revokeObjectURL(img.src)
    }
  }, [file])
  useEffect(() => void look.current(), [again])
  return (
    <i>
      <img ref={image} alt="" draggable={false} data-shown={shown} onLoad={({ currentTarget: img }) => {
        URL.revokeObjectURL(img.src) // it stays on screen without
        setShown(true)
        if (img.naturalWidth && img.naturalHeight) loaded(img.naturalHeight / img.naturalWidth)
      }} />
      {gone && <span id={id} className="poster-gone">{gone}</span>}
    </i>
  )
}

const FADE = 250
/** A poster over the page, as large as it fits. A click anywhere closes it. It holds on to the last one until it has faded out. */
export function Large({ poster, close }: { poster: Poster | null; close: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  const [file, setFile] = useState('')
  const [url, setUrl] = useState('')
  const [gone, setGone] = useState('')
  if (poster && poster.file !== file) setFile(poster.file)
  useEffect(() => {
    if (!poster) {
      box.current!.close()
      const timer = setTimeout(setFile, FADE, '')
      return () => clearTimeout(timer)
    }
    if (!box.current!.open) box.current!.showModal()
  }, [!poster])
  useEffect(() => {
    if (!file) return
    let [here, made] = [true, '']
    void readOwn(file).then(async (found) => (found ? asPicture(found.file, file) : (await pictureOf(file, () => here))?.picture)).catch(() => null).then((picture) => {
      if (!here) return
      if (picture) setUrl((made = URL.createObjectURL(picture)))
      else setGone(whyGone())
    })
    return () => {
      here = false
      URL.revokeObjectURL(made)
      setUrl('')
      setGone('')
    }
  }, [file])
  return (
    <dialog
      ref={box}
      className="poster-large"
      aria-label={titleOf({ file })}
      onClose={close}
      onClick={close}
      onKeyDown={(e) => e.stopPropagation()} // the number keys would change the page behind it
    >
      <button className="quiet" aria-label="Close" title="Close" autoFocus><Icon path={CLOSE} /></button>
      {url && <img src={url} alt={titleOf({ file })} draggable={false} onLoad={() => URL.revokeObjectURL(url)} onError={() => setGone('It cannot be shown.')} />}
      {gone && <p role="alert">{gone}</p>}
    </dialog>
  )
}
