import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { download } from '../../storage/fileStore.ts'
import { sizeText } from '../../ui/format.ts'
import { FOLDER, Icon, SEARCH } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { Preview, gone } from '../files/Preview.tsx'
import { kindName, kindOf, pathOf, sortItems, type FilesData, type StoredFile } from '../files/rules.ts'
import { CHECK, CROSS } from './parts.tsx'
import { attach, detach, plain, type Attached, type Course, type Lecture } from './rules.ts'

/** What the LMS may see of Files. It changes nothing there. */
export type Library = Pick<FilesData, 'files' | 'folders'> & { tell: (problem: string) => void }

/** The files of a lecture. They are only opened here, and stay where they are in Files. */
export function Attachments({ attached, library: { files, tell }, order, remove }: { attached: Attached[]; library: Library; order: number; remove: (file: Attached) => void }) {
  const [shown, setShown] = useState('')
  const save = async (file: StoredFile) => {
    if (!(await download(file))) tell(gone(file.name))
  }
  return (
    <div className="lms-files" data-order={order}>
      <ul aria-label="Files">
        {attached.map((a) => {
          const file = files.find((f) => f.id === a.id)
          const name = file?.name ?? a.name
          return (
            <li key={a.id} className="lms-link" data-glide>
              {file ? (
                <button onClick={() => (kindOf(file.type) === 'other' ? void save(file) : setShown(file.id))}><b>{name}</b> <span className="when">{kindName(file)}, {sizeText(file.size)}</span></button>
              ) : <span><b>{name}</b> <span className="when">no longer in Files</span></span>}
              <button className="quiet" aria-label={`Take ${name} off this lecture`} title="Take off this lecture" onClick={() => remove(a)}><Icon path={CROSS} /></button>
            </li>
          )
        })}
      </ul>
      <Preview file={files.find((f) => f.id === shown) ?? null} close={() => setShown('')} save={(file) => void save(file)} />
    </div>
  )
}

/** How many files are listed at a time. The rest is found by name. */
const SOME = 30

/** Picks from what is in Files, the latest first. */
export function Picker({ lecture, library: { files, folders }, edit, close }: { lecture: Lecture; library: Library; edit: (what: string, how: (course: Course) => Course) => void; close: () => void }) {
  const [words, setWords] = useState('')
  const asked = useDeferredValue(words)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => field.current?.focus(), [])
  const found = useMemo(() => {
    const all = plain(asked).split(/\s+/).filter(Boolean)
    return sortItems(files.filter((f) => all.every((w) => plain(f.name).includes(w))), { by: 'day', down: true }) as StoredFile[]
  }, [files, asked])
  return (
    <section className="lms-edit lms-picker" aria-label="Files to add" onKeyDown={(e) => e.key === 'Escape' && close()}>
      <Moves when={asked} />
      <label className="find">
        <Icon path={SEARCH} />
        <input ref={field} type="search" value={words} onChange={(e) => setWords(e.target.value)} placeholder="Search in Files" aria-label="Search in Files" />
      </label>
      <ul>
        {found.slice(0, SOME).map((f) => {
          const on = !!lecture.files?.some((a) => a.id === f.id)
          return (
            <li key={f.id} data-glide>
              <button aria-pressed={on} onClick={() => (on ? edit(`Took off “${f.name}”`, (c) => detach(c, lecture.id, f.id)) : edit(`Added “${f.name}”`, (c) => attach(c, lecture.id, f)))}>
                <span>{f.name}{f.folder && <span className="when"><Icon path={FOLDER} />{pathOf(folders, f.folder).map((p) => p.name).join(' / ')}</span>}</span>
                <Icon path={CHECK} shown={on} />
              </button>
            </li>
          )
        })}
      </ul>
      {!found.length && <p className="empty">{files.length ? 'Nothing found' : 'There is nothing in Files yet'}</p>}
      {found.length > SOME && <p className="when">{found.length - SOME} more, search to find them</p>}
      <div className="lms-form-end"><button onClick={close}>Done</button></div>
    </section>
  )
}
