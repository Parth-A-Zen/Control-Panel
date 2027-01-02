import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import type { State } from '../../core/state.ts'
import { Moves } from '../../ui/moves.ts'
import { NodePanel, type Given, type Look } from './NodePanel.tsx'
import { SkillCard, type Around, type EditSkills, type Open } from './SkillCard.tsx'
import { WHOLE, layout, roomIn, type Branch, type Id } from './branches.ts'
import { painter } from './canvas.ts'
import { FIRST, addStepTask, editSkills, isWaiting, needsOf, originAt, parentOf, pathTo, saidOf, treeOf, withTasks, type Skill, type TreeData } from './rules.ts'
import './tree.css'

type Edit = (state: State) => State
type Props = TreeData & Omit<Given, 'courses'> & { skills?: Skill[]; courses?: Given['courses']; update: (change: Edit) => void }
const NONE: never[] = []
/** The space between the panel and the side of the screen, and between it and the tree, in pixels. */
const BESIDE = 16
/** How wide the panel is beside the tree, or how high it is below it in a narrow window, and what that leaves for the tree. */
function spaceIn(w: number, h: number) {
  if (!matchMedia('(min-width: 60.01rem)').matches) {
    const panel = Math.round(h * 0.55)
    return { panel, w, h: h - panel }
  }
  const panel = Math.round(Math.min(416, innerWidth * 0.4))
  return { panel, w: w - panel - 2 * BESIDE, h }
}

/** A tree to travel through: any branch can be entered, and then has the whole screen. The canvas shows it; the unseen buttons make it work with a keyboard and a screen reader. */
export function Tree({ leaves, growth, origin, skills: saved = FIRST, courses = NONE, update, ...given }: Props) {
  const { tasks, today, change } = given
  const [wanted, setFocus] = useState<Id>('')
  const [times, setTimes] = useState(0)
  /** What is open on the card, for the skill it was opened on. */
  const [opened, setOpened] = useState<{ id: Id; what: Open }>({ id: '', what: null })
  const [look, setLook] = useState<Look>({ tab: 'tasks', fold: 'path', big: false })
  const [screen, setScreen] = useState({ w: 0, h: 0 })
  const main = useRef<HTMLElement>(null)
  const tree = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const paint = useRef<ReturnType<typeof painter>>(null)
  const shown = useRef<{ branches: Branch[]; look: string } | null>(null)
  const lastWheel = useRef(0)
  const from = originAt(origin)
  const skills = useMemo(() => withTasks(saved, tasks), [saved, tasks])
  // shortcut: a step learns what became of its task only when the tree is open, so a task that is ticked and deleted before that leaves its step as it was. Upgrade when Tasks can tell others of a deletion.
  useEffect(() => {
    if (skills !== saved) update((s) => editSkills(s, (all) => all, today))
  }, [skills, saved])
  const all = useMemo(() => treeOf(skills), [skills])

  // When the skill being looked at is gone, the nearest one that remains takes over.
  const path = useRef<Id[]>([])
  const focus = !wanted || all.byId.has(wanted) ? wanted : path.current.findLast((id) => all.byId.has(id)) ?? ''
  if (focus !== wanted) setFocus(focus)
  useLayoutEffect(() => {
    path.current = pathTo(all, focus)
  }, [all, focus])
  const here = all.byId.get(focus)
  const open = opened.id === focus ? opened.what : null
  const setOpen = (what: Open) => setOpened({ id: focus, what })

  // Only what is drawn counts, so that writing a note does not redraw the tree.
  const drawn = useMemo(() => JSON.stringify(skills.map((s) => [s.id, s.parent, s.name, all.standing.get(s.id)!.kind, all.standing.get(s.id)!.part, isWaiting(all, s)])), [skills])
  // With a panel beside it, the tree takes the shape of what is left.
  const space = useMemo(() => spaceIn(screen.w, screen.h), [screen])
  const room = useMemo(() => (focus ? roomIn(space.w, space.h) : WHOLE), [!focus, space])
  const branches = useMemo(() => layout(all, focus, origin, room), [drawn, focus, origin, room])
  useLayoutEffect(() => {
    const measure = () => setScreen((was) => {
      const { clientWidth: w, clientHeight: h } = main.current!
      return was.w === w && was.h === h ? was : { w, h }
    })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(main.current!)
    return () => observer.disconnect()
  }, [])

  // When the tree is wider than the screen, start where it is rooted.
  useLayoutEffect(() => {
    if (focus || matchMedia('(min-width: 75rem)').matches) return // it always fits here, and measuring would hold up the zoom
    const el = main.current!
    // The card covers the foot of the tree here, so what grows there is lifted above it.
    const top = from.y < 1 ? 0 : el.querySelector<HTMLElement>('.skill-card:not([inert])')!.offsetHeight
    el.scrollTo({ left: (el.scrollWidth - el.clientWidth) * from.x, top, behavior: 'instant' }) // the tree glides there by itself
  }, [from.x, from.y, !focus])

  useLayoutEffect(() => {
    paint.current = painter(canvas.current!, tree.current!)
    shown.current = null
    return () => paint.current?.stop()
  }, [])
  useLayoutEffect(() => {
    const look = [leaves, growth, origin].join()
    if (shown.current?.look !== look) paint.current!.open(branches, focus, { leaves, growth, origin }, room)
    else if (shown.current.branches !== branches) paint.current!.turn(branches, focus, all, room)
    shown.current = { branches, look }
  }, [branches, times, leaves, growth, origin])
  const needs = useMemo(() => skills.flatMap((s) => needsOf(all, s.id).map((need): [Id, Id] => [need.id, s.id])), [skills])
  useLayoutEffect(() => paint.current!.link(needs), [String(needs)])

  useEffect(() => {
    // Choosing the tree again while it is showing grows it afresh.
    const regrow = () => {
      shown.current = null
      setFocus('')
      setTimes((n) => n + 1)
    }
    addEventListener('popstate', regrow)
    return () => removeEventListener('popstate', regrow)
  }, [])
  const above = parentOf(all, focus)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && skills.length && !document.querySelector('dialog[open]') && !(e.target as Element).matches('input:not([type=checkbox], [type=radio]), textarea, select')) {
        e.preventDefault()
        return setOpened({ id: focus, what: 'find' })
      }
      if (e.key !== 'Escape') return
      if (open) setOpened({ id: focus, what: null })
      else setFocus(above)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [open, focus, above, !skills.length])

  const edit: EditSkills = (what, how) => {
    const on: Edit = (s) => editSkills(s, how, today)
    if (what) change(what, on)
    else update(on)
  }

  /** What gets the focus once the page has changed. */
  const next = useRef('')
  // Not a layout effect, as a menu that has just opened takes the focus in its own effect.
  useEffect(() => {
    if (next.current) [...document.querySelectorAll<HTMLElement>(next.current)].find((el) => !el.closest('[inert]'))?.focus({ preventScroll: true })
    next.current = ''
  })

  const pointed = useRef<Id | null>(null)
  const point = (id: Id | null) => {
    if (id === pointed.current) return
    pointed.current = id
    paint.current!.point(id)
    main.current!.style.cursor = id === null ? '' : 'pointer'
  }
  /** Goes into a branch. Choosing the one you are already in steps back out of it. */
  const go = (id: Id) => setFocus(id === focus ? above : id)
  /** From the card, which it closes. */
  const goTo = (id: Id) => {
    setOpened({ id, what: null })
    setFocus(id)
  }
  const out = () => setFocus(above)
  const around: Around = { tree: all, skills, open, setOpen, next: (selector) => (next.current = selector), go: goTo, edit }

  /** The branch under the mouse. Close is enough. */
  const under = (e: MouseEvent): Id | null => {
    const box = tree.current!.getBoundingClientRect()
    const [x, y] = [((e.clientX - box.left) / box.width) * room.w, ((e.clientY - box.top) / box.height) * room.h]
    let [best, reach]: [Id | null, number] = [null, 34]
    for (const b of branches) {
      for (const p of b.along) {
        const away = Math.hypot(p.x - x, p.y - y)
        if (away < reach) [best, reach] = [b.id, away]
      }
    }
    return best
  }

  return (
    <main
      ref={main}
      className="skills"
      data-in={!!here}
      style={{ '--panel': `${space.panel}px` } as CSSProperties}
      onPointerMove={(e) => e.pointerType === 'mouse' && point(under(e))}
      onPointerLeave={() => point(null)}
      onScroll={() => paint.current!.scrolled()}
      onWheel={(e) => {
        const el = e.currentTarget
        const quiet = e.timeStamp - lastWheel.current > 200 // one step for each flick, however long it coasts
        lastWheel.current = e.timeStamp
        if (!quiet || Math.abs(e.deltaY) < 4 || tree.current!.clientHeight > el.clientHeight) return
        if (e.deltaY > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) return // there is more to see first
        const target = under(e)
        if (e.deltaY > 0) out()
        else if (target !== null && target !== focus) go(target)
      }}
    >
      <Moves />
      <h1 className="sr-only">Tree</h1>
      <p className="sr-only" role="status">{here && `${here.name}, ${saidOf(all, here.id)}`}</p>
      {here ? (
        <NodePanel key="panel" {...around} {...given} {...{ courses, here, look, setLook }} toTasks={(id, step) => {
          const task = crypto.randomUUID()
          change(`Added “${step.name}” to Tasks`, (s) => addStepTask(s, id, step.id, task))
        }} />
      ) : (
        <SkillCard
          key="card"
          {...around}
          // Kept to the part of the screen the branches leave free.
          across={from.x === 0.5 ? (from.y ? 'left' : 'right') : (from.x === 1) === (from.y !== 0.5) ? 'left' : 'right'}
          down={from.y === 1 ? 'top' : 'bottom'}
        />
      )}
      {!skills.length && <label className="start" data-glide htmlFor="new-skill">Add your first branch</label>}
      <canvas ref={canvas} aria-hidden="true" />
      <div
        ref={tree}
        className="tree"
        data-whole
        style={here ? { width: space.w, height: space.h, aspectRatio: 'auto' } : { margin: `${from.y ? 'auto' : 0} ${from.x === 1 ? 0 : 'auto'} ${from.y === 1 ? 0 : 'auto'} ${from.x ? 'auto' : 0}` }}
        onClick={(e) => {
          const target = under(e)
          if (target === null) out()
          else go(target)
        }}
      >
        {branches.map((b) => (
          <button
            key={b.id}
            id={`skill-${b.id}`}
            data-depth={b.depth}
            style={{ left: `${(b.x / room.w) * 100}%`, top: `${(b.y / room.h) * 100}%` }}
            // The faintest ones are reached by going into a branch first, or there would be too many stops.
            tabIndex={b.depth === 3 ? -1 : undefined}
            aria-label={b.id === focus ? `Back out of ${all.byId.get(b.id)?.name}` : `${all.byId.get(b.id)?.name}, ${saidOf(all, b.id)}`}
            onFocus={(e) => e.currentTarget.matches(':focus-visible') && point(b.id)}
            onClick={(e) => {
              e.stopPropagation()
              go((e.detail && under(e)) || b.id) // with a mouse the nearest one, as these lie over one another where there are many
            }}
          />
        ))}
      </div>
    </main>
  )
}
