import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { PLAYER, tellingOf, tellsOf } from './links.ts'

/** How long YouTube gets to say what is in a playlist. */
const PATIENCE = 25_000
/** How many titles are asked for at once. */
const AT_ONCE = 6

/** The title of a video, from YouTube itself and without a key. Undefined for one that is private or gone. */
async function titleOf(video: string, signal: AbortSignal): Promise<string | undefined> {
  const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${video}`)}`
  try {
    const answer = await fetch(url, { signal, credentials: 'omit' })
    const title = answer.ok && (await answer.json()).title
    return typeof title === 'string' ? title : undefined
  } catch {} // then it gets a number
}

/**
 * Asks YouTube what is in a playlist. Its player tells the videos once it has loaded, and has to be on screen for that. It plays nothing.
 * Only put this on the page when that was asked for.
 */
export function Playlist({ list, done, close }: { list: string; done: (videos: string[], titles: Map<string, string>) => void; close: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const [said, setSaid] = useState('Asking YouTube')
  const [failed, setFailed] = useState(false)
  const live = useRef(done)
  live.current = done
  // As with a video, moves.ts would load it again on its way out.
  useLayoutEffect(() => {
    const player = frame.current!
    if (!player.isConnected) box.current!.prepend(player)
    return () => player.remove()
  }, [])
  useEffect(() => {
    const player = frame.current!
    const over = new AbortController()
    const { signal } = over
    let known = false
    const fail = () => {
      if (known) return
      setSaid('YouTube did not say what is in it. It may be private.')
      setFailed(true)
    }
    const timer = setTimeout(fail, PATIENCE)
    const read = async (videos: string[]) => {
      const titles = new Map<string, string>()
      const left = [...videos]
      setSaid(`Reading ${videos.length} titles`)
      await Promise.all(Array.from({ length: AT_ONCE }, async () => {
        for (let id = left.shift(); id && !signal.aborted; id = left.shift()) {
          const title = await titleOf(id, signal)
          if (title) titles.set(id, title)
        }
      }))
      if (!signal.aborted) live.current(videos, titles)
    }
    addEventListener('message', (e) => {
      if (known || e.source !== player.contentWindow || e.origin !== PLAYER) return
      const videos = tellsOf(e.data)?.playlist
      if (!Array.isArray(videos) || !videos.length) return
      known = true
      clearTimeout(timer)
      setFailed(false)
      void read(videos.map(String))
    }, { signal })
    player.addEventListener('load', () => player.contentWindow?.postMessage(JSON.stringify({ event: 'listening' }), PLAYER), { signal })
    return () => {
      clearTimeout(timer)
      over.abort()
    }
  }, [])
  return (
    <div ref={box} className="lms-playlist" data-glide onKeyDown={(e) => e.key === 'Escape' && close()}>
      <iframe ref={frame} src={tellingOf(`${PLAYER}/embed/videoseries?list=${list}`, location.origin)} title="The playlist on YouTube" referrerPolicy="strict-origin-when-cross-origin" />
      <p role="status">{said}{!failed && '…'}</p>
      <button type="button" className="quiet" onClick={close}>{failed ? 'Close' : 'Cancel'}</button>
    </div>
  )
}
