import { Fragment, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { PEN } from '../../ui/TileMenu.tsx'
import { Icon } from '../../ui/icons.tsx'
import { Moves, calm } from '../../ui/moves.ts'
import { PageLink } from '../../ui/nav.tsx'
import { Note, type NoteBox } from './Note.tsx'
import { PLAYER, openable, playerOf, siteOf, tellingOf, tellsOf } from './links.ts'
import { BACK, CHECK, LectureForm, NEXT, NOTE, OUT, Track, linkName, useFocusNext } from './parts.tsx'
import { changeLecture, isFinished, keyOf, lecturesOf, putLecture, timeText, toggleLecture, writeNote, type Course, type Lecture } from './rules.ts'

const CLOCK = 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 8v4.500l3 2'

type Edit = (what: string, how: (course: Course) => Course) => void
type Props = { course: Course; lecture: Lecture; today: string; edit: Edit }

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
            <Lesson lecture={lecture} order={at} edit={edit} addLink={() => setEditing(lecture.id)} />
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

/** A video that is on. */
type Video = {
  /** How far it is, in seconds. */
  at: number
  seek: (at: number) => void
}

/** What a lecture has: its videos and pages, and what was written about it. What it does not have yet is only a word below them. */
function Lesson({ lecture, order, edit, addLink }: { lecture: Lecture; order: number; edit: Edit; addLink: () => void }) {
  const links = (lecture.links ?? []).map((link) => {
    const url = openable(link)
    return { link, url, player: url && playerOf(url) }
  })
  /** The video that is on, by its place among the links, and from where it was started. */
  const [on, setOn] = useState<{ link: number; from?: number } | null>(null)
  /** Whether it tells how far it is. */
  const [told, setTold] = useState(false)
  const video = useRef<Video>(null)
  const note = useRef<NoteBox>(null)
  const [writing, setWriting] = useState(false)
  const first = links.findIndex((l) => l.player)
  const text = lecture.notes ?? ''
  const play = (link: number, from?: number) => {
    setTold(false)
    setOn({ link, from })
  }
  const jump = (at: number) => {
    if (on && video.current) video.current.seek(at)
    else play(on?.link ?? first, at)
    document.getElementById(`video-${on?.link ?? first}`)!.scrollIntoView({ block: 'nearest', behavior: calm() ? 'instant' : 'smooth' })
  }
  // One that was not there yet is ready to be written in, with the moment in it if that is what was asked for.
  const start = useRef<number | 'empty'>(null)
  useEffect(() => {
    if (start.current === 'empty') document.getElementById('at-note')!.focus()
    else if (start.current !== null) note.current!.add(start.current)
    start.current = null
  })
  const open = (at: number | 'empty') => {
    if (note.current && at !== 'empty') return note.current.add(at)
    start.current = at
    setWriting(true)
  }
  return (
    <>
      {links.map(({ link, url, player }, i) => {
        if (!url) return <p key={i + link.url} className="lms-link" data-order={order}><span><b>{link.name}</b> <span className="when">{link.url}</span></span></p>
        const name = linkName(link, url)
        const card = (
          <a key={i + link.url} className="lms-link" data-order={player ? undefined : order} href={url} target="_blank" rel="noreferrer">
            <span><b>{name}</b> {link.name && <span className="when">{siteOf(url)}</span>}</span>
            <Icon path={OUT} /><span className="sr-only">, opens a new tab</span>
          </a>
        )
        return player ? (
          <div key={i + link.url} id={`video-${i}`} className="lms-play" data-order={order}>
            {/* Nothing is asked of YouTube until play is pressed. */}
            {on?.link === i
              ? <Frame key={on.from} src={tellingOf(player, location.origin, on.from)} name={name} video={video} told={() => setTold(true)} />
              : <button className="lms-video" aria-label={`Play ${name}`} onClick={() => play(i)}><i className="gem"><Icon path="M9 6.500v11l8.500-5.500z" /></i></button>}
            {card}
          </div>
        ) : card
      })}
      {!links.length && <button className="lms-link lms-none" data-order={order} onClick={addLink}>Add a link to a video or a page</button>}
      {(text || writing) && <Note key="note" text={text} order={order} box={note} write={(is) => edit('', (c) => writeNote(c, lecture.id, text, is))} jump={first < 0 ? undefined : jump} />}
      <div key="more" className="lms-tools" data-order={order}>
        {!text && !writing && <button key="note" className="quiet" data-glide onClick={() => open('empty')}><Icon path={NOTE} />Add a note</button>}
        {told && <button key="time" className="quiet" data-glide onClick={() => video.current && open(video.current.at)}><Icon path={CLOCK} />Add the time</button>}
      </div>
    </>
  )
}

function Frame({ src, name, video, told }: { src: string; name: string; video: RefObject<Video | null>; told: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  // moves.ts puts what is leaving back for a moment, and the video would load and play again, so it goes first.
  useLayoutEffect(() => {
    const player = frame.current!
    if (!player.isConnected) box.current!.append(player) // React runs this twice while developing
    return () => player.remove()
  }, [])
  // The player says how far it is once it is asked to, by messages that YouTube also uses for its own script.
  useEffect(() => {
    const player = frame.current!
    const say = (what: object) => player.contentWindow?.postMessage(JSON.stringify(what), PLAYER)
    const tell = (func: string, ...args: unknown[]) => say({ event: 'command', func, args })
    const ask = () => say({ event: 'listening' })
    const onMessage = (e: MessageEvent) => {
      if (e.source !== player.contentWindow || e.origin !== PLAYER) return
      const at = tellsOf(e.data)
      if (at === undefined) return
      if (video.current) video.current.at = at
      else {
        video.current = { at, seek: (to) => (tell('seekTo', to, true), tell('playVideo')) }
        told()
      }
    }
    player.addEventListener('load', ask)
    addEventListener('message', onMessage)
    return () => {
      player.removeEventListener('load', ask)
      removeEventListener('message', onMessage)
      video.current = null
    }
  }, [])
  return (
    <div ref={box} className="lms-video">
      <iframe ref={frame} src={src} title={name} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
    </div>
  )
}
