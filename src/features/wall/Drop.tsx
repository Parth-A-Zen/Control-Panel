import { useEffect, useRef, useState } from 'react'

/** Pictures can be dropped anywhere on the page. */
export function Drop({ add }: { add: (files: File[], at: { x: number; y: number }) => void }) {
  const [over, setOver] = useState(false)
  const latest = useRef(add)
  latest.current = add
  useEffect(() => {
    const quit = new AbortController()
    const on = (type: 'dragover' | 'dragleave' | 'drop', what: (e: DragEvent) => void) => addEventListener(type, (e) => e.dataTransfer?.types.includes('Files') && what(e), { signal: quit.signal })
    on('dragover', (e) => {
      e.preventDefault()
      e.dataTransfer!.dropEffect = 'copy'
      setOver(true)
    })
    on('dragleave', (e) => e.relatedTarget || setOver(false))
    on('drop', (e) => {
      e.preventDefault()
      setOver(false)
      latest.current([...e.dataTransfer!.files], { x: e.clientX, y: e.clientY })
    })
    return () => quit.abort()
  }, [])
  return <div className="wall-drop" data-shown={over} aria-hidden="true"><span>Drop to hang</span></div>
}
