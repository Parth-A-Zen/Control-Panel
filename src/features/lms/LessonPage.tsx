import { Fragment, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { PEN } from '../../ui/TileMenu.tsx'
import { FOLDER, Icon } from '../../ui/icons.tsx'
import { Moves, calm } from '../../ui/moves.ts'
import { PageLink } from '../../ui/nav.tsx'
import { Attachments, Picker, type Library } from './Attachments.tsx'
import { Note, type NoteBox } from './Note.tsx'
import { Questions } from './Questions.tsx'
import { ENDED, PAUSED, PLAYER, PLAYING, momentText, openable, placeIn, playerOf, siteOf, tellingOf, tellsOf, type Start, type Told } from './links.ts'
import { BACK, CHECK, LectureForm, NEXT, NOTE, OUT, Track, linkName, useFocusNext } from './parts.tsx'
import { changeLecture, detach, isFinished, keyOf, lecturesOf, putLecture, timeText, toggleLecture, writeNote, type Course, type Lecture, type Place } from './rules.ts'

const ASK = 'M9 9.500a3 3 0 115 2.200c-1.200 1-2 1.500-2 3M12 18h.01'
const CLOCK = 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 8v4.500l3 2'

type Edit = (what: string, how: (course: Course) => Course) => void
type Props = { course: Course; lecture: Lecture; today: string; library: Library; edit: Edit; stop: Stop }
/** Remembers where the video was stopped. */
type Stop = (place?: Place) => void

export function LessonPage({ course, lecture, today, library, edit, stop }: Props) {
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
            <Lesson lecture={lecture} order={at} today={today} library={library} edit={edit} stop={stop} addLink={() => setEditing(lecture.id)} />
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
function Lesson({ lecture, order, today, library, edit, stop, addLink }: { lecture: Lecture; order: number; today: string; library: Library; edit: Edit; stop: Stop; addLink: () => void }) {
  const links = (lecture.links ?? []).map((link) => {
    const url = openable(link)
    return { link, url, player: url && playerOf(url) }
  })
  /** The video that is on, by its place among the links, and from where it was started. */
  const [on, setOn] = useState<{ link: number; from?: Start } | null>(null)
  /** Whether it tells how far it is. */
  const [told, setTold] = useState(false)
  const video = useRef<Video>(null)
  const note = useRef<NoteBox>(null)
  const [writing, setWriting] = useState(false)
  const [asking, setAsking] = useState(false)
  const [picking, setPicking] = useState(false)
  const focusNext = useFocusNext()
  /** The one that a moment is in when none is on: where it was stopped, or else the first. */
  const main = [links.findIndex((l) => l.player && l.link.url === lecture.place?.url), links.findIndex((l) => l.player)].find((i) => i >= 0)
  const text = lecture.notes ?? ''
  const play = (link: number, from?: Start) => {
    setTold(false)
    setOn({ link, from })
  }
  const jump = (at: number) => {
    if (on && video.current) video.current.seek(at)
    else play(on?.link ?? main!, { at })
    document.getElementById(`video-${on?.link ?? main}`)!.scrollIntoView({ block: 'nearest', behavior: calm() ? 'instant' : 'smooth' })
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
        const place = lecture.place?.url === link.url ? lecture.place : undefined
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
              ? <Frame key={on.from?.at} src={tellingOf(player, location.origin, on.from)} name={name} video={video} told={() => setTold(true)} stop={(told) => stop(placeIn(link.url, told))} />
              : (
                <div className="lms-video">
                  <button aria-label={place ? `Go on with ${name} from ${momentText(place.at)}` : `Play ${name}`} onClick={() => play(i, place)}>
                    <i className="gem"><Icon path="M9 6.500v11l8.500-5.500z" /></i>
                    {place && <span>Go on from {momentText(place.at)}</span>}
                  </button>
                  {place && <button className="quiet" aria-label={`Play ${name} from the start`} onClick={() => play(i)}>Start over</button>}
                </div>
              )}
            {card}
          </div>
        ) : card
      })}
      {!links.length && <button className="lms-link lms-none" data-order={order} onClick={addLink}>Add a link to a video or a page</button>}
      {lecture.files && (
        <Attachments key="files" attached={lecture.files} library={library} order={order} remove={(file) => {
          focusNext.current = 'add-file'
          edit(`Took off “${file.name}”`, (c) => detach(c, lecture.id, file.id))
        }} />
      )}
      {picking && (
        <div key="picker" data-glide>
          <Picker lecture={lecture} library={library} edit={edit} close={() => {
            focusNext.current = 'add-file'
            setPicking(false)
          }} />
        </div>
      )}
      {(text || writing) && <Note key="note" text={text} order={order} box={note} write={(is) => edit('', (c) => writeNote(c, lecture.id, text, is))} jump={main === undefined ? undefined : jump} />}
      {(lecture.questions || asking) && <Questions key="questions" lecture={lecture} order={order} today={today} edit={edit} adding={asking} setAdding={setAsking} />}
      <div key="more" className="lms-tools" data-order={order}>
        {!text && !writing && <button key="note" className="quiet" data-glide onClick={() => open('empty')}><Icon path={NOTE} />Add a note</button>}
        {!asking && <button key="ask" id="add-question" className="quiet" data-glide onClick={() => setAsking(true)}><Icon path={ASK} />Add a question</button>}
        {!picking && <button key="file" id="add-file" className="quiet" data-glide onClick={() => setPicking(true)}><Icon path={FOLDER} />Add a file</button>}
        {told && <button key="time" className="quiet" data-glide onClick={() => video.current && open(video.current.at)}><Icon path={CLOCK} />Add the time</button>}
      </div>
    </>
  )
}

/** How often the place is saved while a video plays. */
const EVERY = 10_000

function Frame({ src, name, video, told, stop }: {
  src: string
  name: string
  video: RefObject<Video | null>
  /** Called once it is known how far it is. */
  told: () => void
  /** Called with all it has said, now and then and when it stops. */
  stop: (told: Told) => void
}) {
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
    let all: Told = {}
    /** One that never played was not stopped anywhere either. */
    let played = false
    const save = () => played && stop(all)
    const onMessage = (e: MessageEvent) => {
      if (e.source !== player.contentWindow || e.origin !== PLAYER) return
      const news = tellsOf(e.data)
      if (!news) return
      const was = all.playerState
      all = { ...all, ...news }
      played ||= all.playerState === PLAYING
      if (all.playerState !== was && [ENDED, PAUSED].includes(all.playerState!)) save()
      if (!Number.isFinite(all.currentTime)) return
      if (video.current) video.current.at = all.currentTime!
      else {
        video.current = { at: all.currentTime!, seek: (to) => (tell('seekTo', to, true), tell('playVideo')) }
        told()
      }
    }
    const timer = setInterval(save, EVERY)
    player.addEventListener('load', ask)
    addEventListener('message', onMessage)
    addEventListener('beforeunload', save) // stateStore.ts writes what waits at pagehide, and asked for that first
    document.addEventListener('visibilitychange', save)
    return () => {
      save()
      clearInterval(timer)
      player.removeEventListener('load', ask)
      removeEventListener('message', onMessage)
      removeEventListener('beforeunload', save)
      document.removeEventListener('visibilitychange', save)
      video.current = null
    }
  }, [])
  return (
    <div ref={box} className="lms-video">
      <iframe ref={frame} src={src} title={name} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
    </div>
  )
}
