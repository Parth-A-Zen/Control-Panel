import { Fragment, useLayoutEffect, useRef, useState } from 'react'
import { PEN } from '../../ui/TileMenu.tsx'
import { Icon } from '../../ui/icons.tsx'
import { Moves } from '../../ui/moves.ts'
import { PageLink } from '../../ui/nav.tsx'
import { openable, playerOf, siteOf } from './links.ts'
import { BACK, CHECK, LectureForm, NEXT, OUT, Track, linkName, useFocusNext } from './parts.tsx'
import { changeLecture, isFinished, keyOf, lecturesOf, putLecture, timeText, toggleLecture, type Course, type Lecture, type Link } from './rules.ts'

type Props = { course: Course; lecture: Lecture; today: string; edit: (what: string, how: (course: Course) => Course) => void }

export function LessonPage({ course, lecture, today, edit }: Props) {
  const lectures = lecturesOf(course)
  const at = lectures.indexOf(lecture)
  const section = course.sections.find((s) => s.lectures.includes(lecture))!
  const [before, after] = [lectures[at - 1], lectures[at + 1]]
  const done = isFinished(lecture)
  const [editing, setEditing] = useState('')
  const focusNext = useFocusNext()
  return (
    <>
      <Moves />
      <PageLink className="lms-back" href={`/lms#${course.id}`}><Icon path={BACK} />{course.title}</PageLink>
      <Track course={course} at={lecture.id} />
      <article className="plate">
        {editing === lecture.id ? (
          <div key="form" data-glide>
            <LectureForm
              course={course}
              lecture={lecture}
              close={() => {
                focusNext.current = 'edit-lecture'
                setEditing('')
              }}
              save={(fields, to) => edit(`Changed “${fields.title}”`, (c) => {
                const changed = changeLecture(c, lecture.id, (l) => ({ ...l, ...fields }))
                return to === section.id ? changed : putLecture(changed, lecture.id, to)
              })}
            />
          </div>
        ) : (
          <Fragment key={lecture.id}>
            <div className="lms-title" data-order={at}>
              <h1 tabIndex={-1}>{lecture.title}</h1>
              <button id="edit-lecture" className="quiet" aria-label="Edit this lecture" title="Edit" onClick={() => setEditing(lecture.id)}><Icon path={PEN} /></button>
              <p className="when">{section.title}{lecture.minutes && `, ${timeText(lecture.minutes)}`}</p>
            </div>
            {lecture.links?.map((link, i) => <LinkCard key={i + link.url} link={link} order={at} />)}
            {!lecture.links?.length && <button className="lms-link lms-none" data-order={at} onClick={() => setEditing(lecture.id)}>Add a link to a video or a page</button>}
          </Fragment>
        )}
      </article>
      <nav className="lms-foot" aria-label="Lectures">
        {before && <PageLink className="lms-button" data-calm="true" href={`/lms#${keyOf(course, before)}`} aria-label={`Previous: ${before.title}`}><Icon path={BACK} />Previous</PageLink>}
        {/* The gold one is always the step to take: finish first, then move on. */}
        <button className="lms-button" data-calm={done} aria-label={done ? 'Finished, reopen this lecture' : undefined} onClick={() => edit('', (c) => toggleLecture(c, lecture.id, today))}><Icon path={CHECK} /><span key={`${done}`} data-glide>{done ? 'Finished' : 'Mark as finished'}</span></button>
        {after
          ? <PageLink className="lms-button" data-calm={!done} href={`/lms#${keyOf(course, after)}`} aria-label={`Next: ${after.title}`}>Next<Icon path={NEXT} /></PageLink>
          : <PageLink className="lms-button" data-calm={!done} href={`/lms#${course.id}`}>To the course<Icon path={NEXT} /></PageLink>}
      </nav>
    </>
  )
}

function LinkCard({ link, order }: { link: Link; order: number }) {
  const url = openable(link)
  if (!url) return <p className="lms-link" data-order={order}><span><b>{link.name}</b> <span className="when">{link.url}</span></span></p>
  const player = playerOf(url)
  const site = siteOf(url)
  const card = (
    <a className="lms-link" data-order={player ? undefined : order} href={url} target="_blank" rel="noreferrer">
      <span><b>{linkName(link, url)}</b> {link.name && <span className="when">{site}</span>}</span>
      <Icon path={OUT} /><span className="sr-only">, opens a new tab</span>
    </a>
  )
  return player ? <div className="lms-play" data-order={order}><Player src={player} name={linkName(link, url)} />{card}</div> : card
}

/** Nothing is asked of YouTube until play is pressed. */
function Player({ src, name }: { src: string; name: string }) {
  const [on, setOn] = useState(false)
  if (!on) return <button className="lms-video" aria-label={`Play ${name}`} onClick={() => setOn(true)}><i className="gem"><Icon path="M9 6.500v11l8.500-5.500z" /></i></button>
  return <Frame src={src} name={name} />
}

function Frame({ src, name }: { src: string; name: string }) {
  const box = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  // moves.ts puts what is leaving back for a moment, and the video would load and play again, so it goes first.
  useLayoutEffect(() => {
    const player = frame.current!
    if (!player.isConnected) box.current!.append(player) // React runs this twice while developing
    return () => player.remove()
  }, [])
  return (
    <div ref={box} className="lms-video">
      <iframe ref={frame} src={src} title={name} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
    </div>
  )
}
