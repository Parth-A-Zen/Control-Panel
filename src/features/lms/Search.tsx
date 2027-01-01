import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { DOWN, Icon, SEARCH } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { PageLink } from '../../ui/nav.tsx'
import { searchIn, type Course } from './rules.ts'

/** How many are shown at first, and with each Show more. */
const SOME = 50

/** The field to search with. */
export const Find = ({ words, setWords }: { words: string; setWords: (words: string) => void }) => (
  <label className="find lms-find">
    <Icon path={SEARCH} />
    <input
      id="lms-find"
      type="search"
      value={words}
      onChange={(e) => setWords(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
        e.preventDefault()
        if (words) setWords('')
        else e.currentTarget.blur()
      }}
      placeholder="Search"
      aria-label="Search courses, lectures, notes and questions"
      title="Search (/)"
    />
  </label>
)

/** What is found takes the place of the courses. The list follows the typing when it is ready. */
export function Results({ courses, words }: { courses: Course[]; words: string }) {
  const asked = useDeferredValue(words)
  const found = useMemo(() => searchIn(courses, asked), [courses, asked])
  const [most, setMost] = useState(SOME)
  const [said, setSaid] = useState('')
  useEffect(() => setMost(SOME), [asked])
  // Only once the typing pauses, or every letter would be answered aloud.
  useEffect(() => {
    const timer = setTimeout(() => setSaid(found.length ? `${found.length} found` : 'Nothing found'), 800)
    return () => clearTimeout(timer)
  }, [found])
  return (
    <section className="plate lms-found" aria-label="Found" data-glide>
      <Moves when={`${asked} ${most}`} />
      {!found.length && <p key="none" className="empty">Nothing found</p>}
      {found.length > 0 && (
        <ul key="found">
          {found.slice(0, most).map((f) => (
            <li key={`${f.kind} ${f.key}`} data-glide>
              <PageLink href={`/lms#${f.key}`}>
                <span><b>{f.title}</b>{f.where && <span className="when">{f.where}</span>}</span>
                <small>{f.kind}</small>
              </PageLink>
            </li>
          ))}
        </ul>
      )}
      {found.length > most && <button key="more" className="quiet lms-more" onClick={() => setMost(most + SOME)}><Icon path={DOWN} />Show more <span className="when">{found.length - most}</span></button>}
      <span className="sr-only" role="status">{said}</span>
    </section>
  )
}
