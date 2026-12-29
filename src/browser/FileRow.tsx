import { memo, useEffect, useRef, useState, type RefObject } from 'react'
import { isFolder, kindName, kindOf, type Item, type Kind, type StoredFile } from '../core/files.ts'
import { readPicture } from './fileStore.ts'
import { format, sameYear } from './format.ts'
import { Icon } from './pages.tsx'
import { MORE } from './TaskParts.tsx'

export const FOLDER = 'M4 5.500h5.500l2.500 3h8v10.500H4z'
const SHAPES: Record<Kind, string> = {
  image: 'M4 18l5-7 4 5 2.500-3L20 18zM15.500 7.500h.01',
  pdf: 'M7 7h10M7 11h10M7 15h6',
  text: 'M6 8h12M6 12h12M6 16h7',
  sound: 'M9 17.500V6l9-2v11.500M6.500 15.500a2.300 2.300 0 100 4.600 2.300 2.300 0 000-4.600zM15.500 13.500a2.300 2.300 0 100 4.600 2.300 2.300 0 000-4.600z',
  video: 'M8.500 6v12l10-6z',
  other: 'M7 4h7l4 4v12H7zM14 4v4h4',
}

export function sizeText(bytes: number) {
  const step = bytes < 1e6 ? 1 : bytes < 1e9 ? 2 : 3
  const size = bytes / 1000 ** step
  return `${size < 10 && step > 1 ? size.toFixed(1) : Math.ceil(size)} ${['KB', 'MB', 'GB'][step - 1]}`
}
export const countText = (count: number) => `${count} ${count === 1 ? 'item' : 'items'}`

type Props = {
  item: Item
  today: string
  /** How many things are in this folder. */
  count: number
  /** Selected, and the one the keyboard is at. */
  on: boolean
  at: boolean
  cut: boolean
  /** On its way into storage. */
  coming: boolean
  editing: boolean
  /** Gives back the new name, or the old one to leave it. */
  rename: RefObject<(item: Item, name: string) => void>
}

/** A file or a folder, as a row or a tile. The list it is in handles the mouse and the keyboard, and the style sheet turns one into the other. */
export const FileRow = memo(function FileRow({ item, today, count, on, at, cut, coming, editing, rename }: Props) {
  const { id, name } = item
  const folder = isFolder(item)
  const edited = useRef(false)
  if (editing) edited.current = true
  const kind = folder ? 'folder' : kindOf(item.type)
  return (
    <div id={`item-${id}`} role="option" aria-selected={on} className="file" title={name} data-glide data-id={id} data-into={folder ? id : undefined} data-at={at} data-cut={cut} data-coming={coming}>
      <span className="file-art" data-kind={kind}>
        {folder ? <b /> : <i><Icon path={SHAPES[kind as Kind]} /></i>}
        {kind === 'image' && !coming && <Picture file={item as StoredFile} />}
      </span>
      {editing ? <Rename item={item} done={(next) => rename.current(item, next)} /> : <span className="file-name" data-edited={edited.current || undefined}>{name}</span>}
      <span className="file-day">{format(item.day, { day: 'numeric', month: 'short', ...(!sameYear(item.day, today) && { year: 'numeric' }) })}</span>
      <span className="file-kind">{kindName(item)}</span>
      <span key={`${coming}`} className="file-size" data-glide={coming || undefined}>{coming ? 'Adding' : folder ? countText(count) : sizeText(item.size)}</span>
      {/* The keyboard has the menu key for this. */}
      <span className="file-more" data-more={id} aria-hidden="true"><Icon path={MORE} /></span>
    </div>
  )
})

/** Enter or leaving saves, Escape does not. */
function Rename({ item, done }: { item: Item; done: (name: string) => void }) {
  const over = useRef(false)
  const finish = (name: string) => {
    if (over.current) return // the field also loses the focus as it goes away
    over.current = true
    done(name)
  }
  const ending = item.name.lastIndexOf('.')
  return (
    <input
      className="file-rename"
      autoFocus
      defaultValue={item.name}
      maxLength={200}
      aria-label={`Name of ${item.name}`}
      // Everything but the ending, which says what kind of file it is.
      onFocus={(e) => e.target.setSelectionRange(0, ending > 0 && !isFolder(item) ? ending : item.name.length)}
      onBlur={(e) => finish(e.target.value)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || !['Enter', 'Escape'].includes(e.key)) return
        e.preventDefault()
        e.stopPropagation() // or Enter would also open it
        finish(e.key === 'Enter' ? e.currentTarget.value : item.name)
      }}
    />
  )
}

/** The small picture of an image, only there while it is near the screen: each takes about 1 MB, half of it on the graphics card. */
function Picture({ file }: { file: StoredFile }) {
  const image = useRef<HTMLImageElement>(null)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const [img, art] = [image.current!, image.current!.parentElement!]
    let near = false
    const eye = new IntersectionObserver(async (seen) => {
      near = seen.at(-1)!.isIntersecting
      if (!near) {
        drop()
        return setShown(false)
      }
      const picture = await readPicture(file, () => near).catch(() => null)
      if (picture && near && !img.src) img.src = URL.createObjectURL(picture)
    }, { scrollMargin: '100%' })
    const drop = () => {
      URL.revokeObjectURL(img.src)
      img.removeAttribute('src')
    }
    eye.observe(art)
    return () => {
      near = false
      eye.disconnect()
      drop()
    }
  }, [file.id, file.changed])
  return <img ref={image} alt="" draggable={false} data-shown={shown} onLoad={(e) => {
    URL.revokeObjectURL(e.currentTarget.src) // it stays on screen without
    setShown(true)
  }} />
}
