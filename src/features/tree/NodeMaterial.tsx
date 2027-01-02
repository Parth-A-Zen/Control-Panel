import { useCallback, useEffect, useRef, useState } from 'react'
import { download } from '../../storage/fileStore.ts'
import { sizeText } from '../../ui/format.ts'
import { CLOSE, Icon, PLUS } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { PageLink } from '../../ui/nav.tsx'
import { PEN } from '../../ui/TileMenu.tsx'
import { Preview, gone } from '../files/Preview.tsx'
import { kindName, kindOf, sortItems, type StoredFile } from '../files/rules.ts'
import { openable, siteOf } from '../lms/links.ts'
import { countOf, isArchived, percent, plain } from '../lms/rules.ts'
import type { Given } from './NodePanel.tsx'
import { Pick as PickOne } from './Pick.tsx'
import type { EditSkills } from './SkillCard.tsx'
import { LinkForm, OUT } from './SkillDetails.tsx'
import { addTo, changeIn, changeList, changeSkill, dropFrom, toggleId, type Resource, type Skill } from './rules.ts'

const fits = (name: string, words: string) => {
  const text = plain(name)
  return plain(words).split(/\s+/).every((w) => text.includes(w))
}

/** What there is to learn from: links, files, courses and the note. `add` puts new files in Files, and `coming` is how many are on their way. */
export function NodeMaterial({ here: { id, name, links = [], files: linked = [], courses: taken = [], note = '' }, courses, files, edit, tell, add, coming }: Pick<Given, 'courses' | 'files' | 'tell'> & { here: Skill; edit: EditSkills; add: (files: File[]) => void; coming: number }) {
  /** What is open: the id of a link, or what is being added. */
  const [open, setOpen] = useState('')
  const [shown, setShown] = useState('')
  const chooser = useRef<HTMLInputElement>(null)
  /** The id of what gets the focus once the page has changed. */
  const next = useRef('')
  useEffect(() => {
    if (next.current) document.getElementById(next.current)?.focus({ preventScroll: true })
    next.current = ''
  })
  const close = () => {
    next.current = `edit-${open}`
    setOpen('')
  }
  const toggle = (key: 'courses' | 'files', one: string, called: string) => edit(`${(key === 'files' ? linked : taken).includes(one) ? 'Unlinked' : 'Linked'} “${called}”`, (all) => toggleId(all, id, key, one))
  const save = async (file: StoredFile) => {
    if (!(await download(file))) tell(gone(file.name))
  }
  const findFile = useCallback((words: string) => (sortItems(files.filter((f) => !linked.includes(f.id) && fits(f.name, words)), { by: 'day', down: true }) as StoredFile[]).map((f) => ({ id: f.id, name: f.name, about: '' })), [files, linked])
  const findCourse = useCallback((words: string) => courses.filter((c) => !isArchived(c) && !taken.includes(c.id) && fits(c.title, words)).map((c) => ({ id: c.id, name: c.title, about: '' })), [courses, taken])

  const unlink = (key: 'courses' | 'files', one: string, called: string) => <button className="quiet" aria-label={`Unlink ${called}`} title="Unlink" onClick={() => toggle(key, one, called)}><Icon path={CLOSE} /></button>
  const linkForm = (link?: Resource) => (
    <LinkForm key={link?.id ?? 'link'} link={link} close={close} save={(fields) => {
      const saved = { ...link, id: link?.id ?? crypto.randomUUID(), ...fields }
      edit('', (all) => changeList(all, id, 'links', (list) => (link ? changeIn(list, link.id, saved) : addTo(list, saved))))
    }} remove={link && (() => {
      next.current = 'edit-link'
      setOpen('')
      edit(`Deleted “${link.name || link.url}”`, (all) => changeList(all, id, 'links', (list) => dropFrom(list, link.id)))
    })} />
  )
  const [theirs, here] = [taken.flatMap((one) => courses.find((c) => c.id === one) ?? []), linked.flatMap((one) => files.find((f) => f.id === one) ?? [])]
  const adder = (what: 'link' | 'file' | 'course', name: string) => <button id={`edit-${what}`} className="quiet" aria-label={`Add a ${what}`} onClick={() => setOpen(what)}><Icon path={PLUS} />{name}</button>

  return (
    <>
      <Moves when={`${open} ${coming}`} />
      {theirs.length + here.length + links.length > 0 ? (
        <ul key="all" className="skill-courses" data-glide aria-label="Links, files and courses">
          {links.map((link) => {
            const url = openable(link)
            return link.id === open ? <li key="form" data-glide>{linkForm(link)}</li> : (
              <li key={link.id} data-glide>
                {url ? <a href={url} target="_blank" rel="noopener noreferrer"><span>{link.name || siteOf(url)}<span className="sr-only">, opens a new tab</span></span><Icon path={OUT} /></a> : <p>{link.name || link.url}</p>}
                <button id={`edit-${link.id}`} className="quiet" aria-label={`Edit ${link.name || link.url}`} title="Edit" onClick={() => setOpen(link.id)}><Icon path={PEN} /></button>
              </li>
            )
          })}
          {here.map((file) => (
            <li key={file.id} data-glide>
              <button className="skill-row" onClick={() => (kindOf(file.type) === 'other' ? void save(file) : setShown(file.id))}><span>{file.name}</span><small>{kindName(file)}, {sizeText(file.size)}</small></button>
              {unlink('files', file.id, file.name)}
            </li>
          ))}
          {theirs.map((c) => {
            const { done, all } = countOf([c])
            return (
              <li key={c.id} data-glide>
                <PageLink href={`/lms#${c.id}`}><span>{c.title}</span><b>{percent(done, all)}%</b></PageLink>
                {unlink('courses', c.id, c.title)}
              </li>
            )
          })}
        </ul>
      ) : !open && <p key="none" className="skill-hint" data-glide>Keep what you learn from here. Files can be dropped too.</p>}
      {coming > 0 && <p key="coming" className="skill-hint" data-glide role="status">Saving {coming} {coming === 1 ? 'file' : 'files'}</p>}
      {open === 'link' ? linkForm()
        : open === 'file' ? <PickOne key="file" label="Find a file" find={findFile} close={close} pick={(file, called) => toggle('files', file, called)} more={<button className="quiet" onClick={() => chooser.current!.click()}>From the computer</button>} />
          : open === 'course' ? <PickOne key="course" label="Find a course" find={findCourse} close={close} pick={(course, called) => toggle('courses', course, called)} />
            : <div key="add" className="skill-choice skill-adders" data-glide>{adder('link', 'Link')}{adder('file', 'File')}{courses.length > 0 && adder('course', 'Course')}</div>}
      <input ref={chooser} type="file" multiple hidden onChange={(e) => {
        add([...e.target.files!])
        e.target.value = '' // so that the same file can be chosen again
        close()
      }} />
      {/* Saved as it is typed, like the note on Today. */}
      <textarea key="note" className="skill-words" data-glide rows={3} value={note} placeholder="Write a note" aria-label={`Note on ${name}`} onChange={(e) => { const note = e.target.value || undefined; edit('', (all) => changeSkill(all, id, { note })) }} onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        e.currentTarget.blur()
      }} />
      <Preview file={files.find((f) => f.id === shown) ?? null} close={() => setShown('')} save={(file) => void save(file)} />
    </>
  )
}
